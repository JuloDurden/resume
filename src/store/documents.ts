import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { del, get, set } from 'idb-keyval'
import type { Alert, AnyDoc, Company, FeedItem, Identity, JobEdit, JobReview, MarkState, MatchProfile, Offer, WatchState, MailKind } from '../types'
import { applyIdentity } from '../lib/identity'
import { uid } from '../lib/ids'
import { migrate, shortenDocNames } from '../lib/migrate'
import { EMPTY_WATCH, differs, mergeData, type DataSet } from '../lib/merge'
export { migrate }

const idbStorage: StateStorage = {
  getItem: async (name) => (await get<string>(name)) ?? null,
  setItem: async (name, value) => {
    await set(name, value)
  },
  removeItem: async (name) => {
    await del(name)
  },
}

interface History {
  past: AnyDoc[]
  future: AnyDoc[]
  lastPush: number
}

export interface DocsState {
  docs: Record<string, AnyDoc>
  offers: Record<string, Offer>
  watch: WatchState
  /** Suppressions récentes (id -> date), utiles à la synchronisation */
  deleted: Record<string, number>
  hydrated: boolean
  history: Record<string, History>
  lastBackup?: number
  add: (doc: AnyDoc) => void
  update: <T extends AnyDoc>(id: string, fn: (d: T) => T, opts?: { coalesce?: boolean; history?: boolean }) => void
  remove: (id: string) => void
  duplicate: (id: string) => string | undefined
  importDocs: (docs: AnyDoc[], offers?: Offer[]) => number
  undo: (id: string) => void
  redo: (id: string) => void
  markBackup: () => void
  saveOffer: (o: Offer) => void
  setAlerts: (alerts: Alert[]) => void
  mark: (id: string, s: MarkState, title?: string) => void
  markMany: (ids: string[], s: MarkState, titles?: Record<string, string>) => void
  setExcludes: (terms: string[]) => void
  /** email de Gmail sans candidature : ignoré, rattaché à une candidature, ou remis à examiner (undefined) */
  markMail: (id: string, m?: { s: 'ignored' | 'linked'; offer?: string }) => void
  /** type corrigé à la main (accusé de réception, refus...) d'un email lu dans Gmail */
  setMailKind: (id: string, kind: MailKind) => void
  setProfile: (p: MatchProfile) => void
  /** enregistre l'identité et la reporte dans tous les documents */
  setIdentity: (i: Identity) => void
  addReviews: (r: Record<string, JobReview>) => void
  addManual: (i: FeedItem) => void
  setCompanies: (c: Company[]) => void
  setText: (id: string, text: string) => void
  setEdit: (id: string, e: Omit<JobEdit, 'at'>) => void
  setTrackFor: (ids: string[], track: string) => void
  removeOffer: (id: string) => void
  /** Fusionne des données venues d'ailleurs (GitHub, autre onglet) sans jamais écraser une modification plus récente. Renvoie true si l'état local a changé. */
  mergeIn: (data: DataSet) => boolean
}

const MAX_HISTORY = 80

export const useDocs = create<DocsState>()(
  persist(
    (setState, getState) => ({
      docs: {},
      offers: {},
      watch: EMPTY_WATCH,
      deleted: {},
      hydrated: false,
      history: {},
      // un nouveau document reçoit l'identité des Réglages (nom, photo, coordonnées, signature)
      add: (doc) => setState((s) => ({ docs: { ...s.docs, [doc.id]: applyIdentity(doc, s.watch.identity, true, undefined, doc.offerId ? s.offers[doc.offerId]?.title : undefined) } })),
      update: (id, fn, opts) =>
        setState((s) => {
          const cur = s.docs[id]
          if (!cur) return s
          const next = { ...(fn(cur as never) as AnyDoc), updatedAt: Date.now() }
          if (opts?.history === false) return { docs: { ...s.docs, [id]: next } }
          const h = s.history[id] ?? { past: [], future: [], lastPush: 0 }
          const now = Date.now()
          const coalesce = opts?.coalesce !== false && now - h.lastPush < 700
          const past = coalesce && h.past.length ? h.past : [...h.past, cur].slice(-MAX_HISTORY)
          return {
            docs: { ...s.docs, [id]: next },
            history: { ...s.history, [id]: { past, future: [], lastPush: now } },
          }
        }),
      remove: (id) =>
        setState((s) => {
          const docs = { ...s.docs }
          delete docs[id]
          return { docs, deleted: { ...s.deleted, [id]: Date.now() } }
        }),
      duplicate: (id) => {
        const cur = getState().docs[id]
        if (!cur) return
        const copy = structuredClone(cur)
        copy.id = uid()
        copy.name = `${cur.name} (copie)`
        copy.createdAt = copy.updatedAt = Date.now()
        // la copie d'un CV de référence est un CV de candidature
        if (copy.kind === 'resume') delete copy.reference
        getState().add(copy)
        return copy.id
      },
      importDocs: (docs, offers = []) => {
        let n = 0
        setState((s) => {
          const all = { ...s.docs }
          const allOffers = { ...s.offers }
          for (const o of offers) {
            if (!o?.id) continue
            if (!allOffers[o.id] || (allOffers[o.id].updatedAt ?? 0) < (o.updatedAt ?? 0)) allOffers[o.id] = structuredClone(o)
          }
          for (const d of docs) {
            if (!d || (d.kind !== 'resume' && d.kind !== 'letter')) continue
            const doc = structuredClone(d)
            const existing = doc.id ? all[doc.id] : undefined
            if (existing) {
              // document identique déjà présent : rien à importer
              if (JSON.stringify({ ...existing, updatedAt: 0 }) === JSON.stringify({ ...doc, updatedAt: 0 })) continue
              doc.id = uid()
              doc.name = `${doc.name} (importé)`
            }
            if (!doc.id) doc.id = uid()
            doc.updatedAt = Date.now()
            all[doc.id] = doc
            n++
          }
          return migrate({ docs: all, offers: allOffers })
        })
        return n
      },
      undo: (id) =>
        setState((s) => {
          const h = s.history[id]
          const cur = s.docs[id]
          if (!h || !h.past.length || !cur) return s
          const prev = { ...h.past[h.past.length - 1], updatedAt: Date.now() }
          return {
            docs: { ...s.docs, [id]: prev },
            history: { ...s.history, [id]: { past: h.past.slice(0, -1), future: [cur, ...h.future], lastPush: 0 } },
          }
        }),
      redo: (id) =>
        setState((s) => {
          const h = s.history[id]
          const cur = s.docs[id]
          if (!h || !h.future.length || !cur) return s
          const nxt = { ...h.future[0], updatedAt: Date.now() }
          return {
            docs: { ...s.docs, [id]: nxt },
            history: { ...s.history, [id]: { past: [...h.past, cur], future: h.future.slice(1), lastPush: 0 } },
          }
        }),
      markBackup: () => setState({ lastBackup: Date.now() }),
      setAlerts: (alerts) => setState((s) => ({ watch: { ...s.watch, alerts, alertsAt: Date.now() } })),
      mark: (id, st, t) => setState((s) => ({ watch: { ...s.watch, marks: { ...s.watch.marks, [id]: { s: st, at: Date.now(), ...(t ? { t } : {}) } } } })),
      markMany: (ids, st, titles) =>
        setState((s) => {
          const at = Date.now()
          const marks = { ...s.watch.marks }
          for (const id of ids) marks[id] = { s: st, at, ...(titles?.[id] ? { t: titles[id] } : {}) }
          return { watch: { ...s.watch, marks } }
        }),
      setIdentity: (identity) =>
        setState((s) => {
          const now = Date.now()
          const docs = { ...s.docs }
          // coordonnées masquées ou réaffichées depuis le dernier enregistrement : reportées dans les documents
          const before = s.watch.identity?.hidden ?? []
          const after = identity.hidden ?? []
          const vis = { hide: after.filter((k) => !before.includes(k)), show: before.filter((k) => !after.includes(k)) }
          for (const [id, d] of Object.entries(s.docs)) {
            const n = applyIdentity(d, identity, false, vis)
            if (n !== d) docs[id] = { ...n, updatedAt: now }
          }
          return { docs, watch: { ...s.watch, identity, identityAt: now } }
        }),
      markMail: (id, m) =>
        // remis à examiner : un rattachement vide (garde une date plus récente pour la fusion entre navigateurs)
        setState((s) => ({ watch: { ...s.watch, mailMarks: { ...(s.watch.mailMarks ?? {}), [id]: m ? { ...m, kind: s.watch.mailMarks?.[id]?.kind, at: Date.now() } : { s: 'linked', offer: '', kind: s.watch.mailMarks?.[id]?.kind, at: Date.now() } } } })),
      setMailKind: (id, kind) =>
        setState((s) => {
          const cur = s.watch.mailMarks?.[id]
          return { watch: { ...s.watch, mailMarks: { ...(s.watch.mailMarks ?? {}), [id]: { s: cur?.s ?? 'linked', offer: cur?.offer ?? '', kind, at: Date.now() } } } }
        }),
      setProfile: (profile) => setState((s) => ({ watch: { ...s.watch, profile, profileAt: Date.now() } })),
      setCompanies: (companies) => setState((s) => ({ watch: { ...s.watch, companies, companiesAt: Date.now() } })),
      setEdit: (id, e) => setState((s) => ({ watch: { ...s.watch, edits: { ...(s.watch.edits ?? {}), [id]: { ...e, at: Date.now() } } } })),
      setText: (id, text) =>
        setState((s) => {
          const texts = { ...(s.watch.texts ?? {}) }
          if (text.trim()) texts[id] = text.trim().slice(0, 7000)
          else delete texts[id]
          // la candidature issue de cette annonce reçoit le texte collé si le sien est vide ou plus court (document Annonce du dossier)
          const t = text.trim()
          let offers = s.offers
          for (const o of Object.values(s.offers)) {
            if ((o.sourceId === id || o.jobIds?.includes(id)) && t.length > (o.description?.trim().length ?? 0)) {
              offers = { ...offers, [o.id]: { ...o, description: t, updatedAt: Date.now() } }
            }
          }
          return { watch: { ...s.watch, texts }, offers }
        }),
      setTrackFor: (ids, track) =>
        setState((s) => {
          const at = Date.now()
          const trackFor = { ...(s.watch.trackFor ?? {}) }
          for (const id of ids) trackFor[id] = { v: track, at }
          return { watch: { ...s.watch, trackFor } }
        }),
      // une annonce ajoutée à la main revient dans « À trier », même si elle avait été masquée ou supprimée auparavant
      addManual: (i) =>
        setState((s) => {
          const marks = { ...s.watch.marks }
          const m = marks[i.id]
          if (m && (m.s === 'deleted' || m.s === 'hidden')) marks[i.id] = { ...m, s: 'none', at: Date.now() }
          return { watch: { ...s.watch, marks, manual: [...(s.watch.manual ?? []).filter((x) => x.id !== i.id), i] } }
        }),
      addReviews: (r) => setState((s) => ({ watch: { ...s.watch, reviews: { ...(s.watch.reviews ?? {}), ...r } } })),
      setExcludes: (terms) => setState((s) => ({ watch: { ...s.watch, excludes: terms, alertsAt: Date.now() } })),
      saveOffer: (o) =>
        setState((s) => {
          const prev = s.offers[o.id]
          const st = o.status ?? 'todo'
          // date de passage à chaque statut, pour les statistiques et les relances. Une date restée d'un passage
          // précédent au même statut (refus annulé puis remis) est remplacée ; la date d'envoi, elle, est gardée.
          const changed = !prev || prev.status !== o.status
          const stale = !!prev && st !== 'applied' && o.statusAt?.[st] !== undefined && o.statusAt?.[st] === prev.statusAt?.[st]
          const statusAt = changed && (!o.statusAt?.[st] || stale) ? { ...o.statusAt, [st]: Date.now() } : o.statusAt
          return { offers: { ...s.offers, [o.id]: { ...o, statusAt, updatedAt: Date.now() } } }
        }),
      removeOffer: (id) =>
        setState((s) => {
          const offers = { ...s.offers }
          delete offers[id]
          const docs = Object.fromEntries(
            Object.entries(s.docs).map(([k, d]) => [k, d.offerId === id ? ({ ...d, offerId: undefined, updatedAt: Date.now() } as AnyDoc) : d]),
          )
          return { offers, docs, deleted: { ...s.deleted, [id]: Date.now() } }
        }),
      mergeIn: (data) => {
        const s = getState()
        const cur: DataSet = { docs: s.docs, offers: s.offers, deleted: s.deleted, watch: s.watch }
        const m = mergeData(cur, data)
        if (!differs(cur, m)) return false
        setState({ docs: m.docs, offers: m.offers, deleted: m.deleted, watch: m.watch ?? s.watch })
        return true
      },
    }),
    {
      name: 'resume-app-docs',
      version: 2,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ docs: s.docs, offers: s.offers, deleted: s.deleted, watch: s.watch, lastBackup: s.lastBackup }) as unknown as DocsState,
      migrate: (persisted) => persisted as DocsState,
      onRehydrateStorage: () => () => {
        const s = useDocs.getState()
        const m = migrate({ docs: s.docs, offers: s.offers ?? {} })
        const named = Object.keys(m.docs).length ? shortenDocNames(m.docs, m.offers) : null
        useDocs.setState({ ...m, ...(named ? { docs: named } : {}), deleted: s.deleted ?? {}, watch: s.watch ?? EMPTY_WATCH, hydrated: true })
      },
    },
  ),
)

export function useDoc<T extends AnyDoc>(id: string | undefined): T | undefined {
  return useDocs((s) => (id ? (s.docs[id] as T | undefined) : undefined))
}

export function useOffer(id: string | undefined): Offer | undefined {
  return useDocs((s) => (id ? s.offers[id] : undefined))
}

if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {})
}

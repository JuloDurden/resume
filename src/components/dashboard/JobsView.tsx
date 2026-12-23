import { LEVELS } from '../../lib/tools'
import { docNameFor } from '../../lib/filename'
import { GradeBadge } from './Grade'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { strip } from '../../lib/ats'
import { loadRomeIndex } from '../../lib/rome'
import { buildRomeNear, type RomeNear } from '../../lib/romeNear'
import { Wrench, Merge, Pencil, Bookmark, CalendarCheck2, CalendarX2, FileInput, Inbox, Folder, List, Square, SquareCheck, SquareMinus, Rows3, ListFilter, Link2, Plus, Pin, ShieldBan, Flag, Wand2, BellRing, BookOpen, CalendarClock, Ban, Trash2, X, Target, Sparkles, Check, AlertTriangle, ArrowDownWideNarrow, Briefcase, ChevronDown, ChevronUp, Clock, Euro, ExternalLink, Eye, EyeOff, MapPin, MoreVertical, Send, RefreshCw, Search, Settings2, Star } from 'lucide-react'
import type { FeedItem, JobReview, JobStatus, MarkState, Offer, ResumeDoc } from '../../types'
import { useNavigate } from 'react-router-dom'
import { uid } from '../../lib/ids'
import { companyKey, groupJobs, titleKey } from '../../lib/dedupe'
import { JOB_STATUS } from '../../lib/jobs'
import { benchFor, compareSalary, fmtK, fmtSalary, salaryBenchmarks, salaryOf, type Salary, type SalaryBench } from '../../lib/salary'
import { redFlags, type RedFlag } from '../../lib/redflags'
import { applyLearning, deptOf, titleSimilarity, locationOf, placeName, regionOf, REGIONS, prefFor, bestReference, learnFromMarks, geocode, matchBest, resolveProfile, scoreClass, type MatchResult } from '../../lib/match'
import { ClaudeRankModal } from './MatchTools'
import { AddJobModal } from './AddJobModal'
import { useDocs } from '../../store/documents'
import { useFeed } from '../../store/feed'
import { useSync } from '../../store/sync'
import { ago, offerFromItem, runWatchAndWait } from '../../lib/watch'
import { GitHubError, loadConfig } from '../../lib/github'
import { useRomeDrawer } from '../RomeDrawer'
import { CvPickModal, useCvRanking } from './CvPick'
import { AlertsModal } from './AlertsModal'
import { Menu, MenuItem, Modal, Segmented, confirmAction, toast } from '../ui'
import { useCountUp } from '../../lib/useCountUp'
import { ExpandSearch } from './Expand'
import { FolderBoard, FolderCard, FolderOpen, type FolderLook } from './Folders'

/** au-delà, une annonce dont le lien n'a pas été vérifié récemment est présumée expirée */
const EXPIRE_DAYS = 30
type Filter = 'new' | 'fav' | 'applied' | 'hidden' | 'out' | 'expired'

/** Recherche France Travail d'un métier autour de Montpellier (code commune 34172), rayon proche du périmètre choisi. */
export function ftJobsUrl(label: string, km = 30) {
  const rayon = [10, 20, 30, 40, 50, 100].find((r) => r >= km) ?? 100
  return `https://candidat.francetravail.fr/offres/recherche?motsCles=${encodeURIComponent(label)}&lieux=34172&rayon=${rayon}&offresPartenaires=true&tri=0`
}

/** Types de contrat transmis en anglais par certains sites (données structurées schema.org). */
const CONTRACT_LABEL: Record<string, string> = { FULL_TIME: 'Temps plein', PART_TIME: 'Temps partiel', CONTRACTOR: 'Freelance', TEMPORARY: 'CDD ou intérim', INTERN: 'Stage', PER_DIEM: 'À la journée', VOLUNTEER: 'Bénévolat', OTHER: 'Autre contrat' }

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Vrai si l'annonce contient un des termes exclus (au début d'un mot, sans tenir compte des accents). */
export function excluded(item: FeedItem, terms: string[], titleOnly = false): boolean {
  if (!terms.length) return false
  const hay = ` ${norm(titleOnly ? item.title : `${item.title} ${item.company ?? ''} ${item.contract ?? ''}`).replace(/[^a-z0-9]+/g, ' ')} `
  return terms.some((t) => {
    const k = norm(t).replace(/[^a-z0-9]+/g, ' ').trim()
    return k && hay.includes(` ${k}`)
  })
}

function TermInput({ terms, onAdd, placeholder }: { terms: string[]; onAdd: (t: string[]) => void; placeholder: string }) {
  const [v, setV] = useState('')
  const add = () => {
    const parts = v
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x && !terms.some((t) => norm(t) === norm(x)))
    if (parts.length) onAdd(parts)
    setV('')
  }
  return (
    <input
      className="exclude-input"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ',') {
          e.preventDefault()
          add()
        }
      }}
      onBlur={add}
      placeholder={placeholder}
    />
  )
}

/** Filtre rapide replié en bouton : il s'ouvre pour saisir des mots, et reste ouvert tant qu'un mot filtre la liste. */
function ExpandFilter({ terms, onChange, count, onPin, banned, onManage }: { terms: string[]; onChange: (t: string[]) => void; count: number; onPin: (t: string) => void; banned: number; onManage: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const show = open || terms.length > 0
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', out)
    return () => document.removeEventListener('pointerdown', out)
  }, [open])
  return (
    <div ref={ref} className={`xfilter${show ? ' open' : ''}`}>
      <button
        className={`icon-btn${terms.length ? ' on' : ''}`}
        onClick={() => {
          setOpen(!open || !!terms.length)
          requestAnimationFrame(() => ref.current?.querySelector<HTMLInputElement>('.exclude-input')?.focus())
        }}
        title="Filtrer : masque le temps de la visite les annonces dont le titre, l'entreprise ou le contrat contient ces mots"
        aria-label="Filtrer les annonces"
      >
        <ListFilter size={16} />
      </button>
      {show && (
        <div className="xfilter-body">
          {terms.map((t) => (
            <span key={t} className="exclude-chip">
              {t}
              <button title={`Exclure « ${t} » définitivement (titre des annonces)`} onClick={() => onPin(t)}>
                <Pin size={12} />
              </button>
              <button title={`Ne plus filtrer « ${t} »`} onClick={() => onChange(terms.filter((x) => x !== t))}>
                <X size={12} />
              </button>
            </span>
          ))}
          <TermInput terms={terms} onAdd={(p) => onChange([...terms, ...p])} placeholder={terms.length ? 'Ajouter un mot' : 'ex. alternance, B2B (Entrée)'} />
          {count > 0 && <span className="muted small nowrap">{count} masquée{count > 1 ? 's' : ''}</span>}
          <button className="icon-btn xs" onClick={onManage} title={`Mots exclus définitivement (${banned})`} aria-label="Mots exclus définitivement">
            <ShieldBan size={14} />
          </button>
        </div>
      )}
    </div>
  )
}

/** Pastille dont la largeur suit son contenu en douceur : elle s'étire quand des boutons apparaissent et se resserre quand ils partent. */
function Morph({ className, children }: { className: string; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null)
  const [w, setW] = useState<number>()
  useLayoutEffect(() => {
    const el = inner.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.offsetWidth))
    ro.observe(el)
    setW(el.offsetWidth)
    return () => ro.disconnect()
  }, [])
  return (
    <div className={`morph ${className}`} style={{ width: w }}>
      <div ref={inner} className="morph-in">
        {children}
      </div>
    </div>
  )
}

/** Favori, masquer, expirée : un seul bouton qui se déplie sur les trois choix ; un choix l'applique et le replie. */
function MarkPicker({ mark, expired, onFav, onHide, onExpire }: { mark: string; expired: boolean; onFav: () => void; onHide: () => void; onExpire: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', out)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', out)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const fav = mark === 'fav'
  const hidden = mark === 'hidden'
  const act = (f: () => void) => () => {
    f()
    setOpen(false)
  }
  // l'icône repliée signale l'état en cours (favori, masquée ou expirée)
  const state = fav ? 'favori' : hidden ? 'masquée' : expired ? 'expirée' : ''
  return (
    <div ref={ref} className="pick-wrap">
      <Morph className={`fo-pick${open ? ' open' : ''}`}>
        {open ? (
          <>
            <button className={`fo-ic${fav ? ' on' : ''}`} onClick={act(onFav)} title={fav ? 'Retirer des favoris' : 'Mettre en favori'} aria-label="Favori" aria-pressed={fav}>
              <Star size={17} fill={fav ? 'currentColor' : 'none'} />
            </button>
            <button className={`fo-ic${hidden ? ' on' : ''}`} onClick={act(onHide)} title={hidden ? 'Restaurer' : 'Masquer'} aria-label={hidden ? 'Restaurer' : 'Masquer'}>
              {hidden ? <Eye size={17} /> : <EyeOff size={17} />}
            </button>
            <button className={`fo-ic${expired ? ' on' : ''}`} onClick={act(onExpire)} title={expired ? 'Toujours en ligne : la remettre dans les annonces à trier' : "Signaler l'annonce comme expirée (elle n'accepte plus les candidatures)"} aria-label={expired ? 'Toujours en ligne' : 'Signaler expirée'}>
              {expired ? <CalendarCheck2 size={17} /> : <CalendarX2 size={17} />}
            </button>
          </>
        ) : (
          <button className={`fo-ic${state ? ' on' : ''}`} onClick={() => setOpen(true)} title={`Classer l'annonce : favori, masquer, expirée${state ? ` (actuellement ${state})` : ''}`} aria-label="Classer l'annonce" aria-expanded={false}>
            <Bookmark size={17} fill={fav ? 'currentColor' : 'none'} />
          </button>
        )}
      </Morph>
    </div>
  )
}

/** Fusionner des annonces en double : une seule est gardée, avec pour chaque information la version choisie. */
function MergeJobsModal({ items, onClose, onMerge }: { items: FeedItem[]; onClose: () => void; onMerge: (base: FeedItem, e: { title?: string; company?: string; location?: string; url?: string; salary?: string }, text: string) => void }) {
  const textOf = (i: FeedItem) => (i.fullText || i.description || '').trim()
  // annonce de base : celle qui a le texte le plus complet (son identifiant est conservé)
  const best = [...items].sort((a, b) => textOf(b).length - textOf(a).length)[0]
  const FIELDS = [
    ['title', 'Intitulé', (i: FeedItem) => i.title],
    ['company', 'Entreprise', (i: FeedItem) => i.company ?? ''],
    ['location', 'Lieu', (i: FeedItem) => (/^https?:/.test(i.location ?? '') ? '' : (i.location ?? ''))],
    ['salary', 'Salaire', (i: FeedItem) => i.salary ?? ''],
    ['url', "Lien de l'annonce", (i: FeedItem) => i.url ?? ''],
    ['text', "Texte de l'annonce", textOf],
  ] as const
  type Key = (typeof FIELDS)[number][0]
  // valeurs distinctes par information ; par défaut, celle de l'annonce de base, sinon la première non vide
  const options = Object.fromEntries(
    FIELDS.map(([k, , get]) => {
      const vals: { v: string; from: string[] }[] = []
      for (const i of items) {
        const v = get(i).trim()
        if (!v) continue
        const same = vals.find((x) => x.v.toLowerCase() === v.toLowerCase())
        if (same) same.from.push(i.id)
        else vals.push({ v, from: [i.id] })
      }
      return [k, vals]
    }),
  ) as Record<Key, { v: string; from: string[] }[]>
  const [pick, setPick] = useState<Record<Key, number>>(() => Object.fromEntries(FIELDS.map(([k]) => [k, Math.max(0, options[k].findIndex((o) => o.from.includes(best.id)))])) as Record<Key, number>)
  const val = (k: Key) => options[k][pick[k]]?.v ?? ''
  const site = (id: string) => {
    const i = items.find((x) => x.id === id)
    try {
      return i?.url ? new URL(i.url).hostname.replace(/^www\./, '') : 'ajout manuel'
    } catch {
      return 'ajout manuel'
    }
  }
  const differs = FIELDS.filter(([k]) => options[k].length > 1)
  const same = FIELDS.filter(([k]) => options[k].length === 1)
  // l'annonce gardée est celle d'où vient le texte choisi (son identifiant, ses alertes et son historique)
  const base = items.find((i) => options.text[pick.text]?.from.includes(i.id)) ?? best
  return (
    <Modal
      open
      onClose={onClose}
      title={`Fusionner ${items.length} annonces`}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" onClick={() => onMerge(base, { title: val('title'), company: val('company'), location: val('location'), url: val('url'), salary: val('salary') || undefined }, val('text'))}>
            <Merge size={14} /> Fusionner
          </button>
        </>
      }
    >
      <div className="merge">
        <p className="muted small">Une seule annonce est gardée ; les autres sont supprimées et ne reviendront pas avec la veille. Pour chaque information qui diffère, choisissez la version à conserver.</p>
        {differs.length === 0 && <p className="merge-same">Ces annonces sont identiques : la fusion garde simplement la plus complète.</p>}
        {differs.map(([k, label]) => (
          <fieldset key={k} className="merge-field">
            <legend>{label}</legend>
            {options[k].map((o, n) => (
              <label key={n} className={`merge-opt${pick[k] === n ? ' on' : ''}`}>
                <input type="radio" name={`merge-${k}`} checked={pick[k] === n} onChange={() => setPick((p) => ({ ...p, [k]: n }))} />
                <span className="merge-v">{k === 'text' ? `${o.v.slice(0, 180)}${o.v.length > 180 ? '…' : ''}` : o.v}</span>
                <em className="merge-from">
                  {k === 'text' ? `${o.v.length} caractères · ` : ''}
                  {o.from.map(site).join(', ')}
                </em>
              </label>
            ))}
          </fieldset>
        ))}
        {same.length > 0 && (
          <p className="merge-same">
            Identique partout : {same.map(([, l]) => l.toLowerCase()).join(', ')}.
          </p>
        )}
      </div>
    </Modal>
  )
}

/** Modifier une annonce : intitulé, entreprise, lieu, lien et texte complet (la note est recalculée). */
function EditJobModal({ item, onClose, onSave }: { item: FeedItem; onClose: () => void; onSave: (e: { title?: string; company?: string; location?: string; url?: string }, text: string) => void }) {
  const [title, setTitle] = useState(item.title)
  const [company, setCompany] = useState(item.company ?? '')
  const [location, setLocation] = useState(/^https?:/.test(item.location ?? '') ? '' : item.location ?? '')
  const [url, setUrl] = useState(item.url ?? '')
  const [text, setText] = useState(item.fullText ?? item.description ?? '')
  return (
    <Modal
      open
      onClose={onClose}
      title="Modifier l'annonce"
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={!title.trim()} onClick={() => onSave({ title: title.trim(), company: company.trim(), location: location.trim(), url: url.trim() }, text)}>
            Enregistrer
          </button>
        </>
      }
    >
      <div className="job-edit">
        <label>
          <span>Intitulé</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="job-edit-row">
          <label>
            <span>Entreprise</span>
            <input className="input" value={company} onChange={(e) => setCompany(e.target.value)} />
          </label>
          <label>
            <span>Lieu</span>
            <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="ex. Montpellier (34)" />
          </label>
        </div>
        <label>
          <span>Lien de l'annonce</span>
          <input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </label>
        <label>
          <span>Texte de l'annonce</span>
          <textarea className="input" rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder="Texte complet de l'annonce (Ctrl+A, Ctrl+C sur la page de l'annonce, puis coller ici)" />
        </label>
      </div>
    </Modal>
  )
}

type Density = 'folders' | 'cards' | 'compact' | 'detailed'
type PickOption<T> = { value: T; icon: typeof Folder; title: string; label: string }
const VIEWS: PickOption<Density>[] = [
  { value: 'folders', icon: Folder, label: 'Dossiers', title: 'Dossiers : les annonces regroupées par note, sur un plan à zoomer' },
  { value: 'compact', icon: List, label: 'Liste', title: 'Liste : une ligne par annonce, les critères décisifs seulement' },
  { value: 'detailed', icon: Rows3, label: 'Détaillé', title: 'Détaillé : tous les critères et toutes les actions sur chaque carte' },
]
/** Un seul bouton, à l'icône du choix en cours (et sa pastille) ; au clic, tous les choix se déplient. */
function IconPicker<T extends string>({ value, onChange, options, badge, what }: { value: T; onChange: (v: T) => void; options: PickOption<T>[]; badge?: number; what: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', out)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', out)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const cur = options.find((v) => v.value === value) ?? options[0]
  const Cur = cur.icon
  const dot = badge !== undefined && badge > 0 && <i className="pick-badge">{badge}</i>
  return (
    <div ref={ref} className="pick-wrap">
     <Morph className={`bar-group view-picker${open ? ' open' : ''}`}>
      {open ? (
        options.map((v) => {
          const I = v.icon
          const on = v.value === cur.value
          return (
            <button
              key={v.value}
              className={`icon-btn${on ? ' on' : ''}`}
              title={v.title}
              aria-label={v.label}
              aria-pressed={on}
              onClick={() => {
                onChange(v.value)
                setOpen(false)
              }}
            >
              <I size={16} />
              {on && dot}
            </button>
          )
        })
      ) : (
        <button className="icon-btn" onClick={() => setOpen(true)} title={`${what} : ${cur.title} (cliquer pour changer)`} aria-label={`${what} : ${cur.label}`} aria-expanded={false}>
          <Cur size={16} />
          {dot}
        </button>
      )}
     </Morph>
    </div>
  )
}

/** Liste des mots exclus définitivement, avec le nombre d'annonces retirées par chacun. */
function BannedModal({ open, onClose, terms, onChange, all }: { open: boolean; onClose: () => void; terms: string[]; onChange: (t: string[]) => void; all: FeedItem[] }) {
  return (
    <Modal open={open} onClose={onClose} title="Mots exclus définitivement">
      <div className="form-stack">
        <p className="muted small">
          Toute annonce dont le <strong>titre</strong> contient un de ces mots est retirée de la liste, sans être supprimée : retirez le mot pour la voir à nouveau. Les favoris et les candidatures ne sont jamais retirés. La liste est synchronisée entre vos navigateurs.
        </p>
        <div className="exclude-bar">
          <TermInput terms={terms} onAdd={(p) => onChange([...terms, ...p])} placeholder="Ajouter un mot, ex. immobilier (Entrée pour valider)" />
        </div>
        {terms.length ? (
          <ul className="banned-list">
            {terms.map((t) => {
              const n = all.filter((i) => excluded(i, [t], true)).length
              return (
                <li key={t}>
                  <strong>{t}</strong>
                  <span className="muted small">
                    {n} annonce{n > 1 ? 's' : ''} retirée{n > 1 ? 's' : ''}
                  </span>
                  <button className="btn sm ghost" onClick={() => onChange(terms.filter((x) => x !== t))}>
                    <Eye size={13} /> Retirer le mot
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="muted small">Aucun mot exclu pour le moment.</p>
        )}
      </div>
    </Modal>
  )
}

/** Recherche web de l'offre (intitulé, entreprise, ville), quand le lien de l'email ne mène plus à l'annonce. */
const findUrl = (i: FeedItem) => {
  const title = i.title.replace(/\s*[(-]?\s*\b[hfHF]\s*\/\s*[hfHF](\s*\/\s*\w+)?\s*\)?/g, '').trim()
  return `https://www.google.com/search?q=${encodeURIComponent([`"${title}"`, i.company, (i.location ?? '').replace(/\(.*?\)/g, '').trim(), 'emploi'].filter(Boolean).join(' '))}`
}

type SalaryInfo = { s?: Salary; cmp?: ReturnType<typeof compareSalary>; bench?: SalaryBench }
const benchLabel = (b: SalaryBench) => `médiane « ${b.family} »${b.region ? `, ${REGIONS[b.region] ?? 'région'}` : ', toutes régions'} : ${fmtK(b.median)} (${b.n} annonces)`

function Insights({ salary, flags }: { salary?: SalaryInfo; flags: RedFlag[] }) {
  return (
    <div className="insights">
      <div className="insight-row">
        <Euro size={13} />
        {salary?.s ? (
          <span>
            Salaire : <strong>{fmtSalary(salary.s)}</strong> brut annuel
            {salary.cmp ? <span className={`sal-cmp ${salary.cmp.tone}`}> {salary.cmp.label}</span> : <span className="muted"> (pas encore assez d'annonces comparables pour situer ce salaire)</span>}
          </span>
        ) : salary?.bench ? (
          <span>
            Salaire non indiqué. Repère : <strong>{fmtK(salary.bench.median)}</strong> brut annuel, {benchLabel(salary.bench).replace(/ : .*?\(/, ' (')}
          </span>
        ) : (
          <span className="muted">Salaire non indiqué, et pas encore assez d'annonces comparables pour donner un repère.</span>
        )}
      </div>
      {flags.length > 0 && (
        <div className="flags">
          <strong>
            <Flag size={13} /> Points à surveiller ({flags.length})
          </strong>
          <ul>
            {flags.map((f) => (
              <li key={f.label} className={`lvl${f.level}`}>
                <b>{f.label}</b>
                {f.quote && <em> {f.quote}</em>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Candidature envoyée sans Resume (site de l'employeur, autre outil) : date d'envoi et où elle en est. */
function ExternalApplyModal({ item, onClose, onSave }: { item: FeedItem; onClose: () => void; onSave: (at: number, status: JobStatus) => void }) {
  const today = new Date()
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const [date, setDate] = useState(iso(today))
  const [status, setStatus] = useState<JobStatus>('applied')
  return (
    <Modal
      open
      onClose={onClose}
      title={`Déjà postulé : ${item.title}`}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button
            className="btn primary"
            disabled={!date}
            onClick={() => {
              const [y, m, d] = date.split('-').map(Number)
              onSave(new Date(y, m - 1, d, 12).getTime(), status)
              onClose()
            }}
          >
            Enregistrer la candidature
          </button>
        </>
      }
    >
      <div className="form-stack">
        <p className="muted small">La candidature est ajoutée à l'onglet Candidatures avec l'annonce{item.company ? ` de ${item.company}` : ''}, et l'annonce passe dans « Postulées ».</p>
        <label className="field">
          <span className="field-label">Date de candidature</span>
          <input className="input" type="date" value={date} max={iso(today)} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div className="field">
          <span className="field-label">Où en est-elle ?</span>
          <Segmented
            value={status}
            onChange={setStatus}
            options={[
              { value: 'applied' as JobStatus, label: 'Envoyée, sans réponse' },
              { value: 'interview' as JobStatus, label: 'Entretien' },
              { value: 'rejected' as JobStatus, label: 'Refusée' },
              { value: 'offer' as JobStatus, label: 'Proposition' },
            ]}
          />
        </div>
        {status === 'rejected' && <p className="muted small">Aucune relance ne sera proposée ; le refus compte dans vos statistiques de candidatures.</p>}
      </div>
    </Modal>
  )
}

/** Rattacher l'annonce à une candidature déjà créée (offres triées par proximité avec l'annonce). */
function LinkPicker({ offers, item, onPick, icon }: { offers: Offer[]; item: FeedItem; onPick: (o: Offer) => void; icon?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  const sorted = useMemo(
    () => [...offers].sort((a, b) => Number(companyKey(b.company) === companyKey(item.company)) - Number(companyKey(a.company) === companyKey(item.company)) || titleSimilarity(item.title, b.title ?? '') - titleSimilarity(item.title, a.title ?? '')),
    [offers, item],
  )
  return (
    <span className={`link-picker${icon ? ' as-icon' : ''}`} ref={ref}>
      {icon ? (
        <button className={`fo-ic${open ? ' on' : ''}`} onClick={() => setOpen((o) => !o)} title="Rattacher cette annonce à une candidature existante" aria-label="Rattacher à une candidature" aria-expanded={open}>
          <Link2 size={17} />
        </button>
      ) : (
        <button className="btn sm ghost" onClick={() => setOpen((o) => !o)} title="Vous avez déjà postulé : rattacher cette annonce à la candidature existante">
          <Link2 size={13} /> Déjà postulé
        </button>
      )}
      {open && (
        <div className={`menu link-menu${icon ? ' up' : ''}`}>
          {icon && <div className="link-menu-head muted small">Rattacher à la candidature…</div>}
          {sorted.slice(0, 12).map((o) => (
            <button
              key={o.id}
              className="menu-item"
              onClick={() => {
                setOpen(false)
                onPick(o)
              }}
            >
              <strong>{o.title ?? 'Sans titre'}</strong>
              <span className="muted small">
                {o.company ?? ''} · {JOB_STATUS[o.status ?? 'todo']}
              </span>
            </button>
          ))}
        </div>
      )}
    </span>
  )
}

/** Coller le texte d'une annonce que le site ne fournit pas (France Travail, Glassdoor...) : la note est recalculée. */
function PasteText({ item }: { item: FeedItem & { pasted?: boolean } }) {
  const setText = useDocs((s) => s.setText)
  const [open, setOpen] = useState(false)
  const [v, setV] = useState('')
  const short = !item.fullText || item.fullText.length < 600 || !!item.facts?.summaryOnly
  if (!short && !item.pasted) return null
  if (item.pasted && !open)
    return (
      <p className="muted small">
        Texte collé par vous.{' '}
        <button className="link" onClick={() => setText(item.id, '')}>
          Retirer
        </button>
      </p>
    )
  return open ? (
    <div className="paste-box">
      <textarea className="input" rows={7} value={v} onChange={(e) => setV(e.target.value)} placeholder="Ouvrez l'annonce, copiez tout son texte (Ctrl+A, Ctrl+C) et collez-le ici." autoFocus />
      <div className="row-gap">
        <button
          className="btn sm primary"
          disabled={v.trim().length < 200}
          onClick={() => {
            setText(item.id, v)
            setOpen(false)
            toast.ok('Texte enregistré : note recalculée')
          }}
        >
          Enregistrer le texte
        </button>
        <button className="btn sm ghost" onClick={() => setOpen(false)}>
          Annuler
        </button>
      </div>
    </div>
  ) : (
    <p className="muted small">
      {item.fullText ? 'Seul un résumé de cette annonce a pu être lu.' : "Le site ne fournit pas le texte de cette annonce."}{' '}
      <button className="link" onClick={() => setOpen(true)}>
        Coller le texte de l'annonce
      </button>
    </p>
  )
}

/** Texte de l'annonce avec les passages surlignés (comparaison sans accents, sans casse, espaces regroupés). */
function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  const parts = useMemo(() => {
    if (!terms.length) return [{ t: text, hl: false }]
    let norm = ''
    const pos: number[] = []
    let space = false
    for (let k = 0; k < text.length; k++) {
      const c = strip(text[k])
      if (/\s/.test(c)) {
        if (space) continue
        space = true
        norm += ' '
        pos.push(k)
        continue
      }
      space = false
      for (const ch of c) {
        norm += ch
        pos.push(k)
      }
    }
    const ranges: [number, number][] = []
    for (const term of terms) {
      const q = strip(term).replace(/\s+/g, ' ').trim()
      if (q.length < 2) continue
      for (let from = 0, at = norm.indexOf(q); at >= 0; from = at + q.length, at = norm.indexOf(q, from)) {
        // mot entier seulement (« formation » ne surligne pas « transformation ») ; la fin d'un long extrait peut couper un mot
        if (/[a-z0-9]/.test(norm[at - 1] ?? '')) continue
        let len = q.length
        // pluriel accepté (« formations », « outils »)
        if (q.length <= 40 && /[sx]/.test(norm[at + len] ?? '') && !/[a-z0-9]/.test(norm[at + len + 1] ?? '')) len++
        if (q.length <= 40 && /[a-z0-9]/.test(norm[at + len] ?? '')) continue
        ranges.push([pos[at], pos[at + len - 1] + 1])
      }
    }
    ranges.sort((a, b) => a[0] - b[0])
    const out: { t: string; hl: boolean }[] = []
    let cur = 0
    for (const [a, b] of ranges) {
      if (b <= cur) continue
      const start = Math.max(a, cur)
      if (start > cur) out.push({ t: text.slice(cur, start), hl: false })
      out.push({ t: text.slice(start, b), hl: true })
      cur = b
    }
    out.push({ t: text.slice(cur), hl: false })
    return out
  }, [text, terms])
  return (
    <>
      {parts.map((p, k) =>
        p.hl ? (
          <mark key={k} className="jc-hl">
            {p.t}
          </mark>
        ) : (
          p.t
        ),
      )}
    </>
  )
}

/** Critères de la note, visibles sans déplier l'annonce ; un clic surligne le passage de l'annonce qui le justifie.
 *  limit : carte compacte, seulement les critères décisifs (problèmes d'abord, puis points forts nets). */
function MatchChips({ m, active, onFocus, textLoc, limit }: { m: MatchResult; active?: string; onFocus: (key: string, terms: string[]) => void; textLoc?: string; limit?: number }) {
  const pct = (v: number) => `${Math.round(v * 100)} %`
  const skillTerms = m.skills?.matched.map((x) => m.skills?.quotes?.[x] ?? x) ?? []
  const focus = (key: string, terms: (string | undefined)[]) => {
    const t = terms.filter((x): x is string => !!x)
    return t.length
      ? {
          role: 'button',
          tabIndex: 0,
          'data-active': active === key || undefined,
          onClick: () => onFocus(key, t),
          onKeyDown: (e: React.KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onFocus(key, t)
            }
          },
        }
      : {}
  }
  const compact = !!limit
  // prio : 0 = bloquant, 1 = problème, 2 = point fort net, 3 = information ; skip = masqué en carte compacte
  type Chip = { key: string; prio: number; skip?: boolean; el: React.ReactElement }
  const chips: Chip[] = []
  if (m.out)
    chips.push({
      key: 'out',
      prio: 0,
      el: (
        <span key="out" className="no" title={m.out}>
          <AlertTriangle size={12} /> {/contrat/.test(m.out) ? `${m.out.split(' : ')[0]} non recherché` : /métier éloigné/.test(m.out) ? 'Métier éloigné' : /secteur écarté/.test(m.out) ? 'Secteur écarté' : /cuisine/.test(m.out) ? 'Cuisine et restauration' : /technique/.test(m.out) ? 'Trop technique' : 'Hors périmètre'}
        </span>
      ),
    })
  const tCls = m.title.ignored ? 'mid' : m.title.v >= 0.75 ? 'ok' : m.title.v >= 0.4 ? 'mid' : 'no'
  if (m.title.ignored)
    chips.push({
      key: 'title',
      prio: 4,
      el: (
        <span key="title" className={tCls} title={`Annonce ajoutée à la main : son intitulé (${pct(m.title.v)} de correspondance) n'entre pas dans la note`}>
          <Target size={12} /> {compact ? 'Intitulé non noté' : 'Intitulé non noté (ajout manuel)'}
        </span>
      ),
    })
  else chips.push({
    key: 'title',
    prio: m.title.other || m.title.v < 0.4 ? 1 : m.title.v >= 0.75 ? 2 : 3,
    el: (
      <span key="title" className={tCls} title={`Intitulé comparé à vos métiers visés${m.title.target ? ` (${m.title.target})` : ''}`}>
        <Target size={12} />{' '}
        {compact ? (m.title.other ? `Autre métier : ${m.title.other}` : m.title.target?.startsWith('transmission') ? 'Formation dans votre domaine' : m.title.v >= 0.75 ? 'Intitulé visé' : m.title.v >= 0.4 ? 'Intitulé proche' : 'Intitulé éloigné') : <>Intitulé {pct(m.title.v)}{m.title.target && m.title.v > 0 ? ` (${m.title.target})` : ''}{m.title.other ? `, autre métier : « ${m.title.other} »` : ''}</>}
      </span>
    ),
  })
  if (m.skills)
    chips.push({
      key: 'skills',
      prio: m.skills.v >= 0.5 ? 2 : m.skills.v < 0.25 ? 1 : 3,
      el: (
        <span key="skills" className={m.skills.v >= 0.5 ? 'ok' : m.skills.v >= 0.25 ? 'mid' : 'no'} title={`${m.skills.matched.join(', ') || 'Aucune compétence du CV trouvée'}${skillTerms.length ? "\nCliquez pour les surligner dans l'annonce" : ''}`} {...focus('skills', skillTerms)}>
          <Check size={12} /> {m.skills.matched.length} compétence{m.skills.matched.length > 1 ? 's' : ''}{compact ? '' : ` retrouvée${m.skills.matched.length > 1 ? 's' : ''}`}
        </span>
      ),
    })
  else
    chips.push({
      key: 'text',
      prio: 3,
      el: (
        <span key="text" className="na" title="Le texte complet de l'annonce n'est pas disponible : la note est incomplète. Ouvrez l'annonce pour coller son texte.">
          {compact ? 'Texte incomplet' : 'Compétences : texte indisponible'}
        </span>
      ),
    })
  chips.push({
    key: 'level',
    prio: m.level.v <= 0.45 ? 1 : m.level.v >= 0.8 && m.level.kind !== 'neutral' ? 2 : 4,
    skip: m.level.kind === 'neutral',
    el: (
      <span key="level" className={m.level.v >= 0.8 ? 'ok' : m.level.v >= 0.45 ? 'mid' : 'no'} title={`${m.level.quote ? `« ${m.level.quote} »\n` : ''}Niveau visé pour ce métier : ${m.level.pref === 'junior' ? 'junior ou débutant' : m.level.pref === 'senior' ? 'confirmé ou management' : 'tous niveaux'} (réglable dans chaque alerte ou profil)${m.level.quote ? "\nCliquez pour surligner le passage dans l'annonce" : ''}`} {...focus('level', [m.level.quote])}>
        {m.level.label}
      </span>
    ),
  })
  if (m.lacks)
    chips.push({
      key: 'lacks',
      prio: m.lacks.strong.length ? 1 : 3,
      el: (
        <span key="lacks" className={m.lacks.strong.length ? 'no' : 'mid'} title={`Exigences que vous n'avez jamais pratiquées (réglables dans votre profil de recherche) : ${m.lacks.found.join(', ')}${m.lacks.strong.length ? `\nDemandées nettement : ${m.lacks.strong.join(', ')}` : '\nSimplement mentionnées'}\nNote × ${m.lacks.factor.toFixed(2)}`}>
          <Ban size={12} /> {compact ? `Non pratiqué : ${m.lacks.found.join(', ')}` : `Demande ce que vous n'avez pas pratiqué : ${m.lacks.found.join(', ')}`}
        </span>
      ),
    })
  if (m.tech) {
    const pc = Math.round(m.tech.coverage * 100)
    const miss = m.tech.tools.filter((t) => t.required && (t.level === undefined || t.level === 0)).map((t) => t.name)
    const todo = m.tech.tools.filter((t) => t.level === undefined).length
    chips.push({
      key: 'tech',
      prio: m.tech.few ? (miss.length ? 3 : 4) : m.tech.out || pc < 50 ? 1 : 3,
      el: (
        <span key="tech" className={m.tech.few && !miss.length ? 'ok' : m.tech.few && todo ? 'mid' : m.tech.out || pc < 34 ? 'no' : pc < 60 ? 'mid' : 'ok'} title={`Outils demandés (Mes outils, page Métiers) :\n${m.tech.tools.map((t) => `${t.name} : ${t.level === undefined ? 'à classer' : LEVELS[t.level]}${t.required ? '' : ' (apprécié)'}`).join('\n')}${todo ? `\n${todo} outil${todo > 1 ? 's' : ''} encore à classer` : ''}`}>
          <Wrench size={12} /> {m.tech.few ? m.tech.tools.map((t) => `${t.name} : ${t.level === undefined ? 'à classer' : LEVELS[t.level].toLowerCase()}`).join(' · ') : m.tech.out ? `Trop technique · ${pc} %` : compact ? `Outils ${pc} %` : `Technicité : ${pc} % des outils couverts`}
          {!compact && !m.tech.few && miss.length > 0 && <em> · {miss.slice(0, 3).join(', ')}{miss.length > 3 ? '…' : ''}</em>}
        </span>
      ),
    })
  }
  const km = Number(/(\d+)\s*km/.exec(m.place.label)?.[1] ?? NaN)
  chips.push({
    key: 'place',
    prio: m.place.v < 0.5 ? 1 : 4,
    skip: m.place.v >= 0.5 && (Number.isNaN(km) || km <= 15),
    el: (
      <span key="place" className={m.place.v >= 0.85 ? 'ok' : m.place.v >= 0.5 ? 'mid' : 'no'} {...focus('place', [textLoc])}>
        <MapPin size={12} /> {m.place.label}
      </span>
    ),
  })
  if (m.degree)
    chips.push({
      key: 'degree',
      prio: 1,
      el: (
        <span key="degree" className="no" title={m.degree.quote ? "Cliquez pour surligner le passage dans l'annonce" : undefined} {...focus('degree', [m.degree.quote])}>
          <AlertTriangle size={12} /> Bac+{m.degree.required} {m.degree.strict ? (compact ? 'exigé · rang D' : 'exigé : candidature impossible, rang D') : 'demandé'}
        </span>
      ),
    })
  if (m.pay?.tone === 'below')
    chips.push({
      key: 'pay',
      prio: 1,
      el: (
        <span key="pay" className="no" title={m.pay.label}>
          <Euro size={12} /> {compact ? 'Sous vos prétentions' : m.pay.label}
        </span>
      ),
    })
  if (m.learned)
    chips.push({
      key: 'learned',
      prio: 4,
      // déjà compté dans la note : visible seulement dans le détail
      skip: true,
      el: (
        <span key="learned" className={m.learned > 0 ? 'ok' : 'no'} title="Selon les annonces que vous avez mises en favori, en candidature ou masquées">
          {m.learned > 0 ? '+' : ''}
          {m.learned} selon vos choix
        </span>
      ),
    })
  const list = compact
    ? chips
        .filter((c) => !c.skip)
        .map((c, k) => ({ ...c, k }))
        .sort((a, b) => a.prio - b.prio || a.k - b.k)
        .slice(0, m.out ? 1 : limit)
    : chips
  return <div className={`match-chips compact${compact ? ' mini' : ''}`}>{list.map((c) => c.el)}</div>
}

/** Note de l'annonce en tête de carte : chiffre, jauge et profil retenu. */
function ScoreBlock({ match, review, onClick, flash }: { match?: MatchResult; review?: JobReview; onClick: () => void; flash?: { from: number; to: number } }) {
  const target = review?.score ?? match?.score
  const [shown, setShown] = useState(target)
  // la note défile jusqu'à sa nouvelle valeur (texte collé)
  useEffect(() => {
    if (target === undefined) return
    if (!flash || matchMedia('(prefers-reduced-motion: reduce)').matches) return setShown(target)
    const t0 = performance.now()
    let raf = 0
    const step = (t: number) => {
      const k = Math.min(1, (t - t0 - 250) / 700)
      setShown(Math.round(flash.from + (flash.to - flash.from) * Math.max(0, k)))
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [target, flash])
  const counted = useCountUp(target)
  if (target === undefined) return <div className="jc-score empty" />
  const s = flash ? (shown ?? target) : (counted ?? target)
  const tone = s >= 70 ? 'high' : s >= 50 ? 'mid' : 'low'
  const title = review ? `Avis de Claude : ${review.score}/100 ${review.verdict ?? ''}` : match?.provisional ? `Note provisoire : texte complet de l'annonce non lu, expérience et diplôme demandés inconnus (cliquez pour le détail)` : `Indice de correspondance avec votre profil${match?.track ? ` « ${match.track.name} »` : ''} (cliquez pour le détail)`
  return (
    <button className={`jc-score ${tone}${match?.provisional && !review ? ' capped' : ''}`} onClick={onClick} title={title}>
      <span className="jc-score-n">
        <GradeBadge score={s} provisional={!!match?.provisional && !review} claude={!!review} size={24} title={title} />
      </span>
      <span className="jc-gauge" aria-hidden="true">
        <span style={{ width: `${Math.max(3, s)}%` }} />
      </span>
      <span className="jc-score-t">{match?.out ? 'hors critères' : match?.track?.name ?? ''}</span>
      {flash && flash.to !== flash.from && <span className={`jc-delta ${flash.to > flash.from ? 'up' : 'down'}`}>{flash.to > flash.from ? '+' : ''}{flash.to - flash.from}</span>}
    </button>
  )
}

function MatchDetails({ m, review, tracks, onTrack }: { m: MatchResult; review?: JobReview; tracks?: { id: string; name: string }[]; onTrack?: (id: string) => void }) {
  return (
    <div className="match-details">
      {!!m.provisional && (
        <p className="match-capped">
          <AlertTriangle size={13} /> Note provisoire : le texte complet de l'annonce n'a pas été lu, l'expérience et le diplôme demandés sont inconnus. Collez le texte ci-dessous pour une note définitive.
        </p>
      )}
      {m.out && (
        <p className="match-out">
          <AlertTriangle size={13} /> Hors critères : {m.out}. Note ramenée à 0.
        </p>
      )}
      <div className="match-chips">
        {m.track && (
          <span
            className="track"
            title={`${m.track.forced ? 'Profil choisi par vous' : "Profil déduit de l'intitulé et des missions décrites"}${m.track.nature?.length ? ` (missions repérées : ${m.track.nature.map((n) => `${n.hits} ${n.label}`).join(', ')})` : ''}`}
          >
            <Briefcase size={12} /> Profil{' '}
            {tracks && onTrack ? (
              <select className="track-select" value={m.track.forced ? m.track.id : ''} onChange={(e) => onTrack(e.target.value)} onClick={(e) => e.stopPropagation()}>
                <option value="">{m.track.forced ? 'automatique' : `${m.track.name} (auto)`}</option>
                {tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            ) : (
              m.track.name
            )}
          </span>
        )}
      </div>
      {m.rome && (
        <p className="small muted">
          Métier ROME probable : {m.rome.label} ({m.rome.code}){m.rome.near ? `, ${m.rome.near}` : m.rome.far ? ', sans rapport avec vos profils' : ''}
        </p>
      )}
      {m.skills && m.skills.matched.length > 0 && <p className="small muted">Compétences retrouvées : {m.skills.matched.join(', ')}</p>}
      {review && (
        <div className="review-box">
          <strong>
            <Sparkles size={13} /> Avis de Claude : {review.score}/100
          </strong>
          {review.verdict && <p>{review.verdict}</p>}
          <div className="review-cols">
            {!!review.pros?.length && (
              <ul className="pros">
                {review.pros.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            {!!review.cons?.length && (
              <ul className="cons">
                {review.cons.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </div>
          {review.tip && <p className="small"><strong>Conseil :</strong> {review.tip}</p>}
        </div>
      )}
    </div>
  )
}

/** CV conseillé comme base pour cette annonce (texte complet seulement). */
function CvAdvice({ item }: { item: FeedItem }) {
  const text = item.fullText ?? ''
  const job = useMemo(() => (text.length > 200 ? { title: item.title, text, company: item.company, location: item.location } : null), [item.title, text, item.company, item.location])
  const best = useCvRanking(job)[0]
  if (!best) return null
  return (
    <p className="small muted jc-cv-advice" title={best.missing.length ? `Manque : ${best.missing.join(', ')}` : undefined}>
      <Wand2 size={12} /> CV conseillé : <strong>{best.doc.name}</strong> ({best.score} %, {best.matched}/{best.total} mots-clés)
    </p>
  )
}

function JobCard({ item, compact, tiles, open, onOpen, flash, onExternal, tracks, onTrack, linked, offers, onLink, degraded, salary, flags, others, mark, onMark, alertNames, onApply, onTailor, isNew, selected, onSelect, match, review }: { item: FeedItem; compact: boolean; tiles?: boolean; open: boolean; onOpen: (v: boolean) => void; flash?: { from: number; to: number }; onExternal: () => void; tracks?: { id: string; name: string }[]; onTrack?: (id: string) => void; linked?: { offer: Offer; sure: boolean }; offers: Offer[]; onLink: (o: Offer) => void; degraded?: boolean; salary?: SalaryInfo; flags: RedFlag[]; others: FeedItem[]; mark: MarkState; onMark: (s: MarkState) => void; alertNames: string[]; onApply: () => void; onTailor: () => void; isNew: boolean; selected: boolean; onSelect: (v: boolean) => void; match?: MatchResult; review?: JobReview }) {
  const openRome = useRomeDrawer((s) => s.open)
  const setOpen = (v: boolean | ((o: boolean) => boolean)) => onOpen(typeof v === 'function' ? v(open) : v)
  // passage surligné dans le texte de l'annonce (clic sur un critère)
  const [hl, setHl] = useState<{ key: string; terms: string[]; n: number } | null>(null)
  const cardRef = useRef<HTMLElement>(null)
  const onFocus = (key: string, terms: string[]) => {
    if (hl?.key === key) return setHl(null)
    setOpen(true)
    setHl({ key, terms, n: Date.now() })
  }
  useEffect(() => {
    if (!hl) return
    const t = setTimeout(() => {
      const mark = cardRef.current?.querySelector('mark.jc-hl') ?? document.querySelector('.jc-modal mark.jc-hl')
      if (mark) mark.scrollIntoView({ behavior: 'smooth', block: 'center' })
      else toast.info("Passage introuvable dans le texte affiché de l'annonce")
    }, 60)
    return () => clearTimeout(t)
  }, [hl])
  const textLoc = (() => {
    const w = locationOf(item)
    return w.fromText ? w.loc : undefined
  })()

  const sources = (
    <div className="jc-tags">
      <span className="jc-source">{item.source.replace(' (alerte email)', '')}</span>
      {others.map((o) => (
        <a key={o.id} className="jc-source also" href={o.url} target="_blank" rel="noreferrer" title="Même offre publiée sur un autre site">
          + {o.source.replace(' (alerte email)', '')}
        </a>
      ))}
      {alertNames.filter((n) => n !== 'Alerte email').map((n) => (
        <span key={n} className="jc-alert">
          {n}
        </span>
      ))}
    </div>
  )
  const details = (
    <>
      {match && <MatchDetails m={match} review={review} tracks={tracks} onTrack={onTrack} />}
      <Insights salary={salary} flags={flags} />
      {item.fullText ? (
        <details className="jc-full" open>
          <summary>Texte complet de l'annonce</summary>
          <div className="jc-desc">
            <Highlighted text={item.fullText} terms={hl?.terms ?? []} />
          </div>
        </details>
      ) : (
        item.description && (
          <p className="jc-desc">
            <Highlighted text={item.description} terms={hl?.terms ?? []} />
          </p>
        )
      )}
      <PasteText item={item} />
    </>
  )

  if (tiles) {
    const w = locationOf(item)
    const salNode =
      salary?.s || item.salary ? (
        <span className={match?.pay ? `pay ${match.pay.tone}` : salary?.cmp ? `sal-cmp ${salary.cmp.tone}` : undefined} title={[match?.pay?.label, salary?.cmp?.label ?? (salary?.bench ? benchLabel(salary.bench) : undefined)].filter(Boolean).join('\n')}>
          {salary?.s ? fmtSalary(salary.s) : item.salary}
          {salary?.cmp?.tone === 'low' ? ' ↓' : salary?.cmp?.tone === 'high' ? ' ↑' : ''}
        </span>
      ) : salary?.bench ? (
        <span className="muted" title={`Salaire non indiqué. ${benchLabel(salary.bench)}`}>
          ≈ {fmtK(salary.bench.median)} (médiane)
        </span>
      ) : (
        <span className="muted">Salaire non communiqué</span>
      )
    const chips: React.ReactNode[] = []
    if (item.contract) chips.push(<span key="ct" className="jt-chip">{CONTRACT_LABEL[item.contract] ?? item.contract}</span>)
    chips.push(<span key="d" className="jt-chip">{ago(item.date)}</span>)
    if (others.length) chips.push(<span key="o" className="jt-chip warn">Aussi sur {others.length} autre{others.length > 1 ? 's' : ''} site{others.length > 1 ? 's' : ''}</span>)
    if (flags.length)
      chips.push(
        <span key="fl" className={`jt-chip jc-flags lvl${Math.max(...flags.map((f) => f.level))}`} title={flags.map((f) => f.label).join(', ')}>
          <Flag size={11} /> {flags.length}
        </span>,
      )
    if (item.until && new Date(item.until).getTime() - Date.now() < 7 * 86400000)
      chips.push(
        <span key="u" className="jt-chip jc-until">
          jusqu'au {new Date(item.until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
        </span>,
      )
    const applyBtn = linked?.sure ? (
      <span className="applied-badge" title={linked.offer.title}>
        {JOB_STATUS[linked.offer.status ?? 'todo']}
      </span>
    ) : linked ? (
      <button className="btn sm" onClick={() => onLink(linked.offer)} title={`Rattacher à votre candidature « ${linked.offer.title} »`}>
        <Link2 size={13} /> Rattacher
      </button>
    ) : mark === 'applied' ? (
      <span className="applied-badge">Candidature créée</span>
    ) : (
      <button className="btn sm primary jc-apply" onClick={onApply}>
        Candidater
      </button>
    )
    const favBtn = (
      <button className={`icon-btn${mark === 'fav' ? ' fav' : ''}`} title={mark === 'fav' ? 'Retirer des favoris' : 'Mettre en favori'} aria-label="Favori" onClick={() => onMark(mark === 'fav' ? 'none' : 'fav')}>
        <Star size={16} fill={mark === 'fav' ? 'currentColor' : 'none'} />
      </button>
    )
    const hideBtn =
      mark === 'hidden' ? (
        <button className="icon-btn" title="Restaurer" aria-label="Restaurer" onClick={() => onMark('none')}>
          <Eye size={16} />
        </button>
      ) : mark !== 'applied' ? (
        <button className="icon-btn" title="Masquer" aria-label="Masquer" onClick={() => onMark('hidden')}>
          <EyeOff size={16} />
        </button>
      ) : null
    const out = match?.out
    return (
      <article
        ref={cardRef}
        data-id={item.id}
        className={`job-card tile${open ? ' open' : ''}${flash ? ' flash' : ''}${mark === 'hidden' ? ' hidden' : ''}${selected ? ' selected' : ''}${out ? ' out' : ''}`}
        onClick={(e) => {
          // clic sur la carte (hors boutons et liens) : l'annonce s'ouvre en fenêtre ; les clics dans la fenêtre ne remontent pas jusqu'ici
          if (!e.currentTarget.contains(e.target as Node)) return
          if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label, .menu-wrap')) return
          setOpen(true)
        }}
      >
        <input type="checkbox" className="jc-check" checked={selected} onChange={(e) => onSelect(e.target.checked)} title="Sélectionner" aria-label="Sélectionner l'annonce" />
        <div className="jt-head">
          <div className="jt-title">
            <strong>
              {isNew && <span className="new-dot" title="Nouvelle depuis votre dernière visite" />}
              {item.closed && <span className="jc-closed">Expirée</span>}
              {item.title}
            </strong>
            <span>
              {item.company ?? 'Entreprise non communiquée'}
              {w.loc ? ` · ${w.loc}` : ''}
            </span>
          </div>
          {out ? <span className="jt-out">hors critères</span> : <ScoreBlock match={match} review={review} flash={flash} onClick={() => setOpen(true)} />}
        </div>
        <div className="jt-pay">{salNode}</div>
        <div className="jt-more">
          <div>
            <div className="jt-more-in">
              <div className="jt-chips">{chips}</div>
              <div className="jt-actions">
                {favBtn}
                {hideBtn}
                <span className="jt-gap" />
                {applyBtn}
              </div>
            </div>
          </div>
        </div>
        <Modal
          open={open}
          wide
          onClose={() => setOpen(false)}
          title={
            <span className="jc-modal-title">
              {item.title}
              <small>
                {item.company ?? 'Entreprise non communiquée'}
                {w.loc ? ` · ${w.loc}` : ''}
                {item.contract ? ` · ${CONTRACT_LABEL[item.contract] ?? item.contract}` : ''} · {ago(item.date)}
              </small>
            </span>
          }
        >
          <div className="jc-modal">
            <div className="jc-modal-top">
              <ScoreBlock match={match} review={review} flash={flash} onClick={() => {}} />
              <div className="jc-modal-pay">{salNode}</div>
              {match && <MatchChips m={match} active={hl?.key} onFocus={onFocus} textLoc={textLoc} limit={8} />}
            </div>
            <div className="jc-modal-actions">
              {applyBtn}
              <button className="btn sm claude" onClick={onTailor} title="CV adapté : crée la candidature et une copie de votre CV de référence, puis ouvre l'adaptation avec Claude">
                <Wand2 size={14} /> CV adapté
              </button>
              <a className="btn sm" href={item.url} target="_blank" rel="noreferrer" title={degraded ? "Le site est en mode dégradé : le lien peut afficher « offre indisponible »" : undefined}>
                <ExternalLink size={14} /> Voir l'annonce
              </a>
              {favBtn}
              {hideBtn}
              {!linked?.sure && mark !== 'applied' && (
                <button className="btn sm ghost" onClick={onExternal} title="Vous avez postulé sans passer par Resume : enregistrer la candidature et son statut">
                  <Send size={13} /> Postulé ailleurs
                </button>
              )}
              <button className="btn sm ghost" onClick={() => window.open(findUrl(item), '_blank', 'noopener')}>
                <Search size={13} /> Retrouver ailleurs
              </button>
              {item.rome && (
                <button className="btn sm ghost" onClick={() => openRome({ code: item.rome, query: item.title, label: 'Fiche métier du poste', track: match?.track?.id })}>
                  <BookOpen size={13} /> Fiche métier
                </button>
              )}
              {mark !== 'applied' && (
                <button className="btn sm ghost danger" onClick={() => onMark('deleted')}>
                  <Trash2 size={13} /> Supprimer
                </button>
              )}
            </div>
            <div className="jc-open-bar">
              {sources}
              {!linked?.sure && mark !== 'applied' && offers.length > 0 && <LinkPicker offers={offers} item={item} onPick={onLink} />}
            </div>
            {degraded && <p className="jc-degraded">Le site {item.source.replace(' (alerte email)', '')} est en mode dégradé en ce moment : ses liens peuvent afficher « offre indisponible ». Réessayez plus tard ou utilisez « Retrouver ailleurs ».</p>}
            {details}
          </div>
        </Modal>
      </article>
    )
  }

  if (compact) {
    const w = locationOf(item)
    const meta: React.ReactNode[] = []
    if (w.loc) meta.push(<span key="loc">{w.loc}{w.fromText ? ' *' : ''}</span>)
    if (item.contract) meta.push(<span key="ct">{CONTRACT_LABEL[item.contract] ?? item.contract}</span>)
    if (salary?.s || item.salary)
      meta.push(
        <span key="sal" className={match?.pay ? `pay ${match.pay.tone}` : salary?.cmp ? `sal-cmp ${salary.cmp.tone}` : undefined} title={[match?.pay?.label, salary?.cmp?.label ?? (salary?.bench ? benchLabel(salary.bench) : undefined)].filter(Boolean).join('\n')}>
          {salary?.s ? fmtSalary(salary.s) : item.salary}
          {salary?.cmp?.tone === 'low' ? ' ↓' : salary?.cmp?.tone === 'high' ? ' ↑' : ''}
        </span>,
      )
    else if (salary?.bench) meta.push(<span key="sal" className="muted" title={`Salaire non indiqué. ${benchLabel(salary.bench)}`}>≈ {fmtK(salary.bench.median)} (médiane)</span>)
    if (flags.length)
      meta.push(
        <span key="fl" className={`jc-flags lvl${Math.max(...flags.map((f) => f.level))}`} title={flags.map((f) => f.label).join(', ')}>
          <Flag size={11} /> {flags.length}
        </span>,
      )
    meta.push(<span key="d">{ago(item.date)}</span>)
    if (item.until && new Date(item.until).getTime() - Date.now() < 7 * 86400000)
      meta.push(
        <span key="u" className="jc-until">
          jusqu'au {new Date(item.until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
        </span>,
      )
    const stop = (e: React.MouseEvent) => e.stopPropagation()
    return (
      <article
        ref={cardRef}
        data-id={item.id}
        className={`job-card compact${open ? ' open' : ''}${flash ? ' flash' : ''}${mark === 'hidden' ? ' hidden' : ''}${selected ? ' selected' : ''}`}
        onClick={(e) => {
          // un clic sur la carte (hors boutons, liens et contenu déplié) l'ouvre ou la referme
          if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label, summary, [role=button], .jc-open, .menu-wrap')) return
          setOpen((o) => !o)
        }}
      >
        <div className="jc-row">
          <input type="checkbox" className="jc-check" checked={selected} onChange={(e) => onSelect(e.target.checked)} title="Sélectionner" aria-label="Sélectionner l'annonce" />
          <ScoreBlock match={match} review={review} flash={flash} onClick={() => setOpen((o) => !o)} />
          <div className="jc-main">
            <div className="jc-line1">
              {isNew && <span className="new-dot" title="Nouvelle depuis votre dernière visite" />}
              {item.closed && <span className="jc-closed">Expirée</span>}
              <strong className="jc-t">{item.title}</strong>
              <span className="jc-co">{item.company ?? 'Entreprise non communiquée'}</span>
            </div>
            <div className="jc-line2">{meta.flatMap((x, k) => (k ? [<span key={`s${k}`} className="sep">·</span>, x] : [x]))}</div>
          </div>
          {match && <MatchChips m={match} active={hl?.key} onFocus={onFocus} textLoc={textLoc} limit={3} />}
          <div className="jc-quick" onClick={stop}>
            {linked?.sure ? (
              <span className="applied-badge" title={linked.offer.title}>
                {JOB_STATUS[linked.offer.status ?? 'todo']}
              </span>
            ) : linked ? (
              <button className="btn sm" onClick={() => onLink(linked.offer)} title={`Rattacher à votre candidature « ${linked.offer.title} »`}>
                <Link2 size={13} /> Rattacher
              </button>
            ) : mark === 'applied' ? (
              <span className="applied-badge">Candidature créée</span>
            ) : (
              <button className="btn sm primary jc-apply" onClick={onApply}>
                Candidater
              </button>
            )}
            <button className="btn sm claude icon-only" onClick={onTailor} title="CV adapté : crée la candidature et une copie de votre CV de référence, puis ouvre l'adaptation avec Claude" aria-label="CV adapté">
              <Wand2 size={14} />
            </button>
            <a className="btn sm icon-only" href={item.url} target="_blank" rel="noreferrer" title={degraded ? "Voir l'annonce (site en mode dégradé : le lien peut afficher « offre indisponible »)" : "Voir l'annonce"} aria-label="Voir l'annonce">
              <ExternalLink size={14} />
            </a>
            <button className={`icon-btn${mark === 'fav' ? ' fav' : ''}`} title={mark === 'fav' ? 'Retirer des favoris' : 'Mettre en favori'} aria-label="Favori" onClick={() => onMark(mark === 'fav' ? 'none' : 'fav')}>
              <Star size={16} fill={mark === 'fav' ? 'currentColor' : 'none'} />
            </button>
            <Menu
              align="right"
              trigger={(t) => (
                <button className="icon-btn" onClick={t} title="Plus d'actions" aria-label="Plus d'actions">
                  <MoreVertical size={16} />
                </button>
              )}
            >
              {(close) => (
                <>
                  {!linked?.sure && mark !== 'applied' && offers.length > 0 && (
                    <MenuItem
                      icon={<Link2 size={14} />}
                      onClick={() => {
                        close()
                        setOpen(true)
                      }}
                    >
                      Rattacher à une candidature…
                    </MenuItem>
                  )}
                  {!linked?.sure && mark !== 'applied' && (
                    <MenuItem
                      icon={<Send size={14} />}
                      onClick={() => {
                        close()
                        onExternal()
                      }}
                    >
                      Déjà postulé ailleurs…
                    </MenuItem>
                  )}
                  <MenuItem
                    icon={<Search size={14} />}
                    onClick={() => {
                      close()
                      window.open(findUrl(item), '_blank', 'noopener')
                    }}
                  >
                    Retrouver l'annonce ailleurs
                  </MenuItem>
                  {item.rome && (
                    <MenuItem
                      icon={<BookOpen size={14} />}
                      onClick={() => {
                        close()
                        openRome({ code: item.rome, query: item.title, label: 'Fiche métier du poste', track: match?.track?.id })
                      }}
                    >
                      Fiche métier
                    </MenuItem>
                  )}
                  {mark === 'hidden' ? (
                    <MenuItem
                      icon={<Eye size={14} />}
                      onClick={() => {
                        close()
                        onMark('none')
                      }}
                    >
                      Restaurer
                    </MenuItem>
                  ) : (
                    mark !== 'applied' && (
                      <MenuItem
                        icon={<EyeOff size={14} />}
                        onClick={() => {
                          close()
                          onMark('hidden')
                        }}
                      >
                        Masquer
                      </MenuItem>
                    )
                  )}
                  {mark !== 'applied' && (
                    <MenuItem
                      danger
                      icon={<Trash2 size={14} />}
                      onClick={() => {
                        close()
                        onMark('deleted')
                      }}
                    >
                      Supprimer définitivement
                    </MenuItem>
                  )}
                </>
              )}
            </Menu>
          </div>
        </div>
        {open && (
          <div className="jc-open">
            <div className="jc-open-bar">
              {sources}
              {!linked?.sure && mark !== 'applied' && offers.length > 0 && <LinkPicker offers={offers} item={item} onPick={onLink} />}
              {!linked?.sure && mark !== 'applied' && (
                <button className="btn sm ghost" onClick={onExternal} title="Vous avez postulé sans passer par Resume : enregistrer la candidature et son statut">
                  <Send size={13} /> Postulé ailleurs
                </button>
              )}
              {linked && !linked.sure && (
                <span className="link-suggest">
                  Déjà une candidature « {linked.offer.title} » ?{' '}
                  <button className="btn sm" onClick={() => onLink(linked.offer)}>
                    <Link2 size={13} /> Rattacher
                  </button>
                </span>
              )}
              <button className="btn sm ghost" onClick={() => setOpen(false)}>
                <ChevronUp size={14} /> Réduire
              </button>
            </div>
            {degraded && <p className="jc-degraded">Le site {item.source.replace(' (alerte email)', '')} est en mode dégradé en ce moment : ses liens peuvent afficher « offre indisponible ». Réessayez plus tard ou utilisez « Retrouver l'annonce ailleurs ».</p>}
            {details}
          </div>
        )}
      </article>
    )
  }

  return (
    <article ref={cardRef} data-id={item.id} className={`job-card${open ? ' open' : ''}${flash ? ' flash' : ''}${mark === 'hidden' ? ' hidden' : ''}${selected ? ' selected' : ''}`}>
      <div className="jc-head">
        <input type="checkbox" className="jc-check" checked={selected} onChange={(e) => onSelect(e.target.checked)} title="Sélectionner" />
        {item.logo ? <img className="offer-logo" src={item.logo} alt="" width={36} height={36} /> : <span className="offer-logo fallback" style={{ width: 36, height: 36, fontSize: 16 }}>{(item.company ?? item.title).charAt(0).toUpperCase()}</span>}
        <div className="jc-title">
          <strong>
            {isNew && <span className="new-dot" title="Nouvelle depuis votre dernière visite" />}
            {item.closed && <span className="jc-closed">Expirée</span>}
            {item.title}
          </strong>
          <span>{item.company ?? 'Entreprise non communiquée'}</span>
        </div>
        {review && (
          <span className={`match-badge claude ${scoreClass(review.score)}`} title={`Avis de Claude : ${review.verdict ?? ''}`}>
            <GradeBadge score={review.score} claude size={20} />
          </span>
        )}
        {match && (
          <button className={`match-badge ${scoreClass(match.score)}${match.provisional ? ' capped' : ''}`} title={match.provisional ? `Note provisoire : texte complet de l'annonce non lu (détails)` : `Indice de correspondance avec votre profil${match.track ? ` « ${match.track.name} »` : ''} (détails)`} onClick={() => setOpen((o) => !o)}>
            <GradeBadge score={match.score} provisional={match.provisional} size={20} />
            {match.track && !match.out && <small className="badge-track">{match.track.name}</small>}
          </button>
        )}
        <button className={`icon-btn${mark === 'fav' ? ' fav' : ''}`} title={mark === 'fav' ? 'Retirer des favoris' : 'Mettre en favori'} onClick={() => onMark(mark === 'fav' ? 'none' : 'fav')}>
          <Star size={17} fill={mark === 'fav' ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div className="jc-body">
        <div className="jc-left">
      <div className="jc-meta">
        {(() => {
          const w = locationOf(item)
          return w.loc ? (
            <span title={w.fromText ? `Le site indique « ${item.location ?? 'aucun lieu'} » ; lieu lu dans le texte de l'annonce` : undefined}>
              <MapPin size={12} /> {w.loc}
              {w.fromText ? ' *' : ''}
            </span>
          ) : null
        })()}
        {item.contract && (
          <span>
            <Briefcase size={12} /> {CONTRACT_LABEL[item.contract] ?? item.contract}
            {item.worktime ? `, ${item.worktime.toLowerCase()}` : ''}
          </span>
        )}
        {salary?.s || item.salary ? (
          <span className={match?.pay ? `pay ${match.pay.tone}` : salary?.cmp ? `sal-cmp ${salary.cmp.tone}` : undefined} title={[match?.pay?.label, salary?.cmp?.label].filter(Boolean).join('\n')}>
            <Euro size={12} /> {salary?.s ? fmtSalary(salary.s) : item.salary}
            {salary?.cmp?.tone === 'low' ? ' ↓' : salary?.cmp?.tone === 'high' ? ' ↑' : ''}
            {salary?.bench && <span className="muted"> · médiane {fmtK(salary.bench.median)}</span>}
          </span>
        ) : (
          salary?.bench && (
            <span className="muted" title={`Salaire non indiqué. ${benchLabel(salary.bench)}`}>
              <Euro size={12} /> ≈ {fmtK(salary.bench.median)} (médiane)
            </span>
          )
        )}
        {flags.length > 0 && (
          <span className={`jc-flags lvl${Math.max(...flags.map((f) => f.level))}`} title={flags.map((f) => f.label).join(', ')}>
            <Flag size={12} /> {flags.length} point{flags.length > 1 ? 's' : ''} à surveiller
          </span>
        )}
        <span>
          <Clock size={12} /> {ago(item.date)}
        </span>
        {item.until && (
          <span className={new Date(item.until).getTime() - Date.now() < 7 * 86400000 ? 'jc-until' : undefined}>
            <CalendarClock size={12} /> jusqu'au {new Date(item.until).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}
          </span>
        )}
      </div>
      {sources}
        </div>
        {match && <MatchChips m={match} active={hl?.key} onFocus={onFocus} textLoc={textLoc} />}
      </div>
      {degraded && <p className="jc-degraded">Le site {item.source.replace(' (alerte email)', '')} est en mode dégradé en ce moment : ses liens peuvent afficher « offre indisponible ». Réessayez plus tard ou utilisez « Retrouver ».</p>}
      {open && <div className="jc-open">{details}</div>}
      {!linked?.sure && mark !== 'applied' && <CvAdvice item={item} />}
      <div className="jc-actions">
        {linked?.sure ? (
          <span className="applied-badge" title={linked.offer.title}>
            Candidature : {JOB_STATUS[linked.offer.status ?? 'todo'].toLowerCase()}
          </span>
        ) : linked ? (
          <span className="link-suggest">
            Déjà une candidature « {linked.offer.title} » ?{' '}
            <button className="btn sm" onClick={() => onLink(linked.offer)}>
              <Link2 size={13} /> Rattacher
            </button>
          </span>
        ) : mark === 'applied' ? (
          <span className="applied-badge">Candidature créée</span>
        ) : (
          <button className="btn sm primary" onClick={onApply}>
            Créer la candidature
          </button>
        )}
        {!linked?.sure && mark !== 'applied' && offers.length > 0 && <LinkPicker offers={offers} item={item} onPick={onLink} />}
        {!linked?.sure && mark !== 'applied' && (
          <button className="btn sm ghost" onClick={onExternal} title="Vous avez postulé sans passer par Resume (site de l'employeur, autre outil) : enregistrer la candidature et son statut">
            <Send size={13} /> Postulé ailleurs
          </button>
        )}
        <button className="btn sm claude" onClick={onTailor} title="Crée la candidature et une copie de votre CV de référence, puis ouvre l'adaptation avec Claude">
          <Wand2 size={13} /> CV adapté
        </button>
        <a className="btn sm" href={item.url} target="_blank" rel="noreferrer" title={degraded ? 'Le site est en mode dégradé : le lien peut afficher « offre indisponible » sans que l\'offre soit supprimée' : undefined}>
          <ExternalLink size={13} /> Annonce{degraded ? ' ⚠' : ''}
        </a>
        <a className="btn sm ghost" href={findUrl(item)} target="_blank" rel="noreferrer" title="Lien cassé ou annonce introuvable : retrouver l'offre ailleurs (site de l'employeur, autres sites d'emploi)">
          <Search size={13} /> Retrouver
        </a>
        {(
          <button className="btn sm ghost" onClick={() => setOpen((o) => !o)}>
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />} {open ? 'Réduire' : 'Détails'}
          </button>
        )}
        {item.rome && (
          <button className="btn sm ghost" title={item.romeLabel} onClick={() => openRome({ code: item.rome, query: item.title, label: 'Fiche métier du poste', track: match?.track?.id })}>
            <BookOpen size={13} /> Fiche métier
          </button>
        )}
        <span className="spacer" />
        {mark === 'hidden' ? (
          <>
            <button className="btn sm ghost" onClick={() => onMark('none')}>
              <Eye size={13} /> Restaurer
            </button>
            <button className="btn sm ghost danger" onClick={() => onMark('deleted')} title="Supprimer définitivement cette annonce">
              <Trash2 size={13} /> Supprimer
            </button>
          </>
        ) : (
          mark !== 'applied' && (
            <>
              <button className="btn sm ghost" onClick={() => onMark('hidden')} title="Ne plus afficher cette annonce (récupérable dans « Masquées »)">
                <EyeOff size={13} /> Masquer
              </button>
              <button className="btn sm ghost danger icon-only" onClick={() => onMark('deleted')} title="Supprimer définitivement cette annonce">
                <Trash2 size={14} />
              </button>
            </>
          )
        )}
      </div>
    </article>
  )
}

export function JobsView({ onShowOffers }: { onShowOffers: () => void }) {
  const feed = useFeed((s) => s.feed)
  const seenAt = useFeed((s) => s.seenAt)
  const markSeen = useFeed((s) => s.markSeen)
  const watch = useDocs((s) => s.watch)
  const saveOffer = useDocs((s) => s.saveOffer)
  const setTrackFor = useDocs((s) => s.setTrackFor)
  const offers = useDocs((s) => s.offers)
  const addDoc = useDocs((s) => s.add)
  const navigate = useNavigate()
  const markMany = useDocs((s) => s.markMany)
  const setExcludes = useDocs((s) => s.setExcludes)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const syncStatus = useSync((s) => s.status)
  const runSync = useSync((s) => s.run)
  const syncMessage = useSync((s) => s.message)
  // lancement manuel de la veille : synchronise, lance la tâche GitHub, attend sa fin, puis récupère les annonces
  const [veille, setVeille] = useState<{ text: string; tone?: 'error' | 'ok' } | null>(null)
  const veilleBusy = !!veille && !veille.tone
  const launchVeille = async () => {
    const cfg = loadConfig()
    if (!cfg) return
    setVeille({ text: 'Synchronisation…' })
    await runSync()
    try {
      const run = await runWatchAndWait(cfg, (st) =>
        setVeille({ text: st.phase === 'start' ? 'Lancement de la veille…' : st.phase === 'queued' ? 'Veille en attente chez GitHub…' : `Veille en cours depuis ${Math.max(1, Math.round((Date.now() - new Date(st.since ?? Date.now()).getTime()) / 60000))} min (3 à 6 min en général)…` }),
      )
      if (!run) return setVeille({ text: "La veille n'a pas démarré : GitHub est peut-être encombré, réessayez dans quelques minutes.", tone: 'error' })
      if (run.status !== 'completed') return setVeille({ text: 'La veille est toujours en cours : les annonces arriveront à la prochaine synchronisation.', tone: 'ok' })
      if (run.conclusion !== 'success') return setVeille({ text: `La veille a échoué (${run.conclusion}). Détails dans l'onglet Actions du dépôt.`, tone: 'error' })
      setVeille({ text: 'Récupération des annonces…' })
      await runSync()
      setVeille({ text: 'Veille terminée, annonces à jour.', tone: 'ok' })
    } catch (e) {
      const st = e instanceof GitHubError ? e.status : 0
      setVeille({
        text: st === 403 || st === 404 ? "Le token GitHub n'a pas la permission « Actions » (lecture et écriture) : la veille n'a pas pu être lancée, seules les données ont été synchronisées." : `Veille non lancée : ${e instanceof Error ? e.message : 'erreur inconnue'}`,
        tone: 'error',
      })
    }
  }
  // messages de fin (réussite ou erreur) : en toast en bas au milieu ; ceux en cours s'affichent à côté du bouton de veille
  useEffect(() => {
    if (!veille?.tone) return
    ;(veille.tone === 'error' ? toast.error : toast.ok)(veille.text)
    setVeille(null)
  }, [veille])
  useEffect(() => {
    if (syncStatus === 'error' && syncMessage) toast.error(`Synchronisation impossible : ${syncMessage}. Le bouton de synchronisation de l'en-tête permet de réessayer.`)
  }, [syncStatus, syncMessage])
  useEffect(() => {
    if (feed?.status !== 'error') return
    // une seule fois par veille échouée
    const key = `resume-veille-error-${feed.updatedAt}`
    try {
      if (sessionStorage.getItem(key)) return
      sessionStorage.setItem(key, '1')
    } catch {
      /* ignore */
    }
    toast.error(`La dernière veille a échoué : ${feed.errors?.join(' ') ?? ''} Vérifiez la configuration dans Alertes et veille.`)
  }, [feed?.status, feed?.updatedAt]) // eslint-disable-line react-hooks/exhaustive-deps
  const busyText = veille ? veille.text : syncStatus === 'syncing' ? 'Synchronisation…' : null
  const [filter, setFilter] = useState<Filter>('new')
  const [alert] = useState<string>('all')
  // métier choisi depuis la page Métiers (loupe) : annonces de la veille rattachées à ce métier
  const [metier, setMetier] = useState<{ code: string; label: string } | null>(() => {
    try {
      const v = sessionStorage.getItem('resume-jobs-metier')
      sessionStorage.removeItem('resume-jobs-metier')
      return v ? JSON.parse(v) : null
    } catch {
      return null
    }
  })
  useEffect(() => {
    const on = (e: Event) => {
      sessionStorage.removeItem('resume-jobs-metier')
      setMetier((e as CustomEvent<{ code: string; label: string }>).detail)
    }
    window.addEventListener('resume-jobs-metier', on)
    return () => window.removeEventListener('resume-jobs-metier', on)
  }, [])
  const [q, setQ] = useState('')
  const [sort, setSort] = useState<'date' | 'score'>(() => {
    try {
      return localStorage.getItem('resume-jobs-sort') === 'score' ? 'score' : 'date'
    } catch {
      return 'date'
    }
  })
  const [density, setDensity] = useState<'folders' | 'cards' | 'compact' | 'detailed'>(() => {
    try {
      // passage aux dossiers, proposé une fois
      if (!localStorage.getItem('resume-density-v3')) {
        localStorage.setItem('resume-density-v3', '1')
        localStorage.setItem('resume-density-v2', '1')
        localStorage.removeItem('resume-jobs-density')
      }
      // passage aux cartes : proposé une fois à tout le monde
      if (!localStorage.getItem('resume-density-v2')) {
        localStorage.setItem('resume-density-v2', '1')
        localStorage.removeItem('resume-jobs-density')
      }
      const v = localStorage.getItem('resume-jobs-density')
      // l'affichage en cartes n'existe plus : les dossiers le remplacent
      return v === 'detailed' || v === 'compact' ? v : 'folders'
    } catch {
      return 'folders'
    }
  })
  // réglage changé depuis la fenêtre Réglages
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<'folders' | 'cards' | 'compact' | 'detailed'>).detail
      setDensity(d === 'cards' ? 'folders' : d)
    }
    window.addEventListener('resume-density', on)
    return () => window.removeEventListener('resume-density', on)
  }, [])
  // carte ouverte (une seule à la fois) : les autres s'atténuent
  const [openId, setOpenId] = useState<string | null>(null)
  const [lowOpen, setLowOpen] = useState(false)
  // candidature envoyée hors de Resume : enregistrée avec sa date et son statut
  const [extFor, setExtFor] = useState<FeedItem | null>(null)
  const [claudeOpen, setClaudeOpen] = useState(false)
  const [geoTick, setGeoTick] = useState(0)
  const docsMap = useDocs((s) => s.docs)
  const [settings, setSettings] = useState(false)
  // date de la visite précédente, lue une fois le stockage local chargé (pour signaler les nouveautés)
  const [lastSeen, setLastSeen] = useState(0)
  // nouveautés : une annonce arrivée depuis le début du suivi reste « NEW » jusqu'à ce qu'on l'ouvre (14 jours au plus)
  const [opened, setOpened] = useState<Record<string, number>>(() => {
    try {
      return JSON.parse(localStorage.getItem('resume-jobs-opened') ?? '{}')
    } catch {
      return {}
    }
  })
  const markOpened = (id: string) =>
    setOpened((o) => {
      if (o[id]) return o
      const cut = Date.now() - 30 * 86400000
      const n = Object.fromEntries(Object.entries({ ...o, [id]: Date.now() }).filter(([, t]) => t > cut))
      try {
        localStorage.setItem('resume-jobs-opened', JSON.stringify(n))
      } catch {
        /* ignore */
      }
      return n
    })
  const newSince = (() => {
    try {
      const v = Number(localStorage.getItem('resume-new-since'))
      if (v) return v
      if (lastSeen > 0) localStorage.setItem('resume-new-since', String(lastSeen))
    } catch {
      /* ignore */
    }
    return lastSeen
  })()
  const isNewItem = (i: FeedItem) => {
    const t = i.firstSeen ? new Date(i.firstSeen).getTime() : 0
    return newSince > 0 && t > newSince && Date.now() - t < 14 * 86400000 && !opened[i.id]
  }
  // la liste n'apparaît qu'une fois les annonces ET leurs marques (masquées, postulées, exclusions) chargées : sinon des annonces déjà écartées s'affichent un instant
  const docsReady = useDocs((s) => s.hydrated)
  const [feedReady, setFeedReady] = useState(() => useFeed.persist.hasHydrated())
  useEffect(() => {
    if (feedReady) return
    if (useFeed.persist.hasHydrated()) return setFeedReady(true)
    return useFeed.persist.onFinishHydration(() => setFeedReady(true))
  }, [feedReady])
  const ready = docsReady && feedReady
  useEffect(() => {
    const go = () => {
      setLastSeen(useFeed.getState().seenAt)
      markSeen()
    }
    const unsub = useFeed.persist.hasHydrated() ? (go(), undefined) : useFeed.persist.onFinishHydration(go)
    return () => {
      unsub?.()
      markSeen()
    }
  }, [markSeen])
  void seenAt

  // mots exclus définitivement (titre, synchronisés) et filtre rapide (le temps de la visite)
  const terms = useMemo(() => watch.excludes ?? [], [watch.excludes])
  const [quick, setQuick] = useState<string[]>([])
  const [bannedOpen, setBannedOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  // annonces de la veille + annonces ajoutées à la main pas encore traitées par la veille
  const all = useMemo(() => {
    const fromFeed = feed?.items ?? []
    const ids = new Set(fromFeed.map((i) => i.id))
    const texts = watch.texts ?? {}
    const edits = watch.edits ?? {}
    // corrections faites à la main (intitulé, entreprise, lieu, lien), puis texte collé
    const fix = (i: FeedItem): FeedItem => {
      const e = edits[i.id]
      return e ? { ...i, title: e.title || i.title, company: e.company ?? i.company, location: e.location ?? i.location, url: e.url || i.url, salary: e.salary ?? i.salary } : i
    }
    return [...(watch.manual ?? []).filter((m) => !ids.has(m.id)), ...fromFeed]
      .filter((i) => watch.marks[i.id]?.s !== 'deleted')
      .map(fix)
      .map((i) => (texts[i.id] ? { ...i, fullText: texts[i.id], facts: { ...i.facts, summaryOnly: false }, pasted: true } : i))
  }, [feed, watch.marks, watch.manual, watch.texts, watch.edits])
  // les termes exclus ne cachent pas les favoris ni les candidatures
  const kept = (i: FeedItem) => ['fav', 'applied'].includes(watch.marks[i.id]?.s ?? '')
  const unbanned = useMemo(() => all.filter((i) => kept(i) || !excluded(i, terms, true)), [all, terms, watch.marks]) // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => unbanned.filter((i) => kept(i) || !excluded(i, quick)), [unbanned, quick, watch.marks]) // eslint-disable-line react-hooks/exhaustive-deps
  const excludedCount = unbanned.length - items.length
  // une même offre reçue par plusieurs sites : une seule carte
  const groups = useMemo(() => groupJobs(items), [items])
  const groupOf = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])
  const RANK: MarkState[] = ['applied', 'expired', 'fav', 'alive', 'none', 'hidden']
  const groupMark = (id: string): MarkState => {
    const ms = (groupOf.get(id)?.members ?? [{ id }]).map((m) => watch.marks[m.id]?.s ?? 'none')
    return RANK.find((r) => ms.includes(r)) ?? 'none'
  }
  const expand = (ids: string[]) => ids.flatMap((id) => groupOf.get(id)?.members.map((m) => m.id) ?? [id])
  const titlesOf = (ids: string[]) => Object.fromEntries(expand(ids).map((id) => [id, items.find((i) => i.id === id)?.title ?? '']))
  const markGroup = (ids: string[], st: MarkState) => markMany(expand(ids), st, titlesOf(ids))
  const gitems = useMemo(() => groups.map((g) => g.item), [groups])
  const names = useMemo<Record<string, string>>(() => ({ email: 'Alerte email', manual: 'Ajout manuel', ...Object.fromEntries(watch.alerts.map((a) => [a.id, a.keywords])) }), [watch.alerts])
  const markOf = groupMark
  const nq = q.trim().toLowerCase()
  const cvs = useMemo(() => Object.values(docsMap).filter((d): d is ResumeDoc => d.kind === 'resume'), [docsMap])
  // métiers proches selon le ROME (index chargé à la demande)
  const [romeNear, setRomeNear] = useState<RomeNear>()
  useEffect(() => {
    let live = true
    loadRomeIndex()
      .then((ix) => buildRomeNear(ix, watch.profile))
      .then((r) => live && setRomeNear(r))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [watch.profile])
  const profile = useMemo(() => ({ ...resolveProfile(watch.profile, cvs, watch.alerts), rome: romeNear }), [watch.profile, cvs, watch.alerts, geoTick, romeNear]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => geocode([...items.map((i) => locationOf(i).loc), ...items.map((i) => (deptOf(i.title) ? `(${deptOf(i.title)})` : undefined)), ...(feed?.salaryLog ?? []).map((e) => e.location), watch.alerts[0]?.commune], () => setGeoTick((t) => t + 1), profile.home), [items, watch.alerts, feed, geoTick, profile.home])
  const learned = useMemo(() => {
    const titles = new Map((feed?.items ?? []).map((i) => [i.id, i.title]))
    return learnFromMarks(Object.fromEntries(Object.entries(watch.marks).map(([id, m]) => [id, m.t ? m : { ...m, t: titles.get(id) }])))
  }, [watch.marks, feed])
  const matches = useMemo(() => Object.fromEntries(gitems.map((i) => [i.id, applyLearning(matchBest(i, profile, prefFor(i, watch.alerts), watch.trackFor?.[i.id]?.v || undefined), i, learned)])), [gitems, profile, geoTick, learned, watch.alerts, watch.trackFor]) // eslint-disable-line react-hooks/exhaustive-deps
  const reviews = watch.reviews ?? {}
  // repère de salaire : médiane des annonces reçues pour le même métier visé
  const familyOf = (i: FeedItem) => (matches[i.id] && matches[i.id].title.v >= 0.6 ? matches[i.id].title.target : undefined)
  const benches = useMemo(() => {
    // annonces en cours + historique de l'année (annonces supprimées comprises)
    const seen = new Set(gitems.map((i) => i.id))
    const past: FeedItem[] = (feed?.salaryLog ?? []).filter((e) => !seen.has(e.id)).map((e) => ({ id: e.id, title: e.title, location: e.location, salary: e.salary, alerts: [], url: '', source: '' }))
    const fam = (i: FeedItem) => matches[i.id] ? familyOf(i) : (() => { const t = profile.targets.map((x) => [x, titleSimilarity(i.title, x)] as const).sort((a, b) => b[1] - a[1])[0]; return t && t[1] >= 0.6 ? t[0] : undefined })()
    return salaryBenchmarks([...gitems, ...past], fam, regionOf)
  }, [gitems, matches, geoTick, feed, profile]) // eslint-disable-line react-hooks/exhaustive-deps
  const salaries = useMemo(
    () =>
      Object.fromEntries(
        gitems.map((i) => {
          const s = salaryOf(i)
          const bench = benchFor(benches, familyOf(i), regionOf(i))
          return [i.id, s ? { s, bench, cmp: compareSalary(s, bench, (c) => REGIONS[c] ?? 'région') } : bench ? { bench } : undefined]
        }),
      ),
    [gitems, benches], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const flagsOf = useMemo(() => Object.fromEntries(gitems.map((i) => [i.id, redFlags(i)])), [gitems])
  // note recalculée après collage d'un texte : la note défile, puis la carte rejoint sa nouvelle place
  const [flash, setFlash] = useState<{ id: string; from: number; to: number } | null>(null)
  const [frozen, setFrozen] = useState<string[] | null>(null)
  const lastScores = useRef<Record<string, number>>({})
  const lastOrder = useRef<string[]>([])
  const lastTexts = useRef(watch.texts ?? {})
  const pendingText = useRef<{ id: string; from: number } | null>(null)
  if (watch.texts !== lastTexts.current) {
    const prev = lastTexts.current
    const changed = Object.keys({ ...prev, ...(watch.texts ?? {}) }).find((id) => (prev[id] ?? '') !== (watch.texts?.[id] ?? ''))
    lastTexts.current = watch.texts ?? {}
    if (changed && lastScores.current[changed] !== undefined) pendingText.current = { id: changed, from: lastScores.current[changed] }
  }
  useEffect(() => {
    const p = pendingText.current
    if (p) {
      pendingText.current = null
      const to = matches[p.id]?.score
      if (to !== undefined && to !== p.from) {
        setFlash({ ...p, to })
        setFrozen(lastOrder.current)
        setTimeout(() => setFrozen(null), 1000)
        setTimeout(() => setFlash((f) => (f?.id === p.id ? null : f)), 3200)
      }
    }
    lastScores.current = Object.fromEntries(Object.entries(matches).map(([k, v]) => [k, v.score]))
  }, [matches])
  const rank = (i: FeedItem) => (frozen && flash?.id === i.id ? flash.from : reviews[i.id]?.score ?? matches[i.id]?.score ?? 0)
  // onglet de chaque annonce : son marquage, ou « hors critères » (note 0) si elle n'est pas encore triée
  // candidature déjà créée pour cette annonce : liée (veille, rattachement manuel) ou même poste chez la même entreprise
  const offersList = useMemo(() => Object.values(offers), [offers])
  const linkedOffer = useMemo(() => {
    const map: Record<string, { offer: Offer; sure: boolean }> = {}
    for (const g of groups) {
      const ids = g.members.map((m) => m.id)
      const sure = offersList.find((o) => (o.sourceId && ids.includes(o.sourceId)) || o.jobIds?.some((x) => ids.includes(x)))
      if (sure) {
        map[g.id] = { offer: sure, sure: true }
        continue
      }
      const ck = companyKey(g.item.company)
      const tk = titleKey(g.item.title)
      const same = (o: Offer) => { const oc = companyKey(o.company); return !!oc && (oc === ck || oc.startsWith(`${ck} `) || ck.startsWith(`${oc} `)) }
      const exact = ck ? offersList.find((o) => same(o) && titleKey(o.title ?? '') === tk) : undefined
      if (exact) {
        map[g.id] = { offer: exact, sure: true }
        continue
      }
      const guess = ck ? offersList.find((o) => same(o) && titleSimilarity(g.item.title, o.title ?? '') >= 0.6 && titleSimilarity(o.title ?? '', g.item.title) >= 0.6) : undefined
      if (guess) map[g.id] = { offer: guess, sure: false }
    }
    return map
  }, [groups, offersList])
  // expirée : retirée du site (veille), signalée à la main, ou présumée (plus de 30 jours sans contrôle récent du lien)
  const itemOf = useMemo(() => new Map(gitems.map((i) => [i.id, i])), [gitems])
  const expiry = (id: string): 'closed' | 'marked' | 'old' | undefined => {
    const i = itemOf.get(id)
    const m = markOf(id)
    if (m === 'expired') return 'marked'
    if (i?.closed) return 'closed'
    if (!i || m === 'alive' || m === 'fav' || m === 'hidden') return undefined
    const born = new Date(i.date ?? i.firstSeen ?? 0).getTime()
    const checked = new Date(i.checkedAt ?? 0).getTime()
    return born && Date.now() - born > EXPIRE_DAYS * 86400000 && Date.now() - checked > 3 * 86400000 ? 'old' : undefined
  }
  const tabOf = (id: string): Filter => {
    if (linkedOffer[id]?.sure) return 'applied'
    const m = markOf(id)
    if (m === 'hidden') return 'hidden'
    if (expiry(id)) return 'expired'
    if (m === 'none' || m === 'alive') return matches[id]?.out ? 'out' : 'new'
    return m as Filter
  }
  const counts = useMemo(() => {
    const c = { new: 0, fav: 0, applied: 0, hidden: 0, out: 0, expired: 0 }
    for (const i of gitems) {
      const t = tabOf(i.id)
      if (t in c) c[t as keyof typeof c]++
    }
    return c
  }, [gitems, watch.marks, matches]) // eslint-disable-line react-hooks/exhaustive-deps
  // métiers visés et suggérés (page Métiers) : les annonces rattachées à l'un d'eux (ROME de l'annonce, ou ROMEO)
  const myRomes = new Set((watch.profile?.lbbRomes ?? []).map((r) => r.code))
  const metierWords = metier ? norm(metier.label).split(/\s+/).filter((w) => w.length > 3) : []
  const ofMetier = (i: FeedItem) => !!metier && (i.rome === metier.code || (metierWords.length > 0 && metierWords.every((w) => norm(i.title).includes(w))))
  const filtered = gitems.filter((i) => {
    if (metier) {
      // toutes les annonces de ce métier, sauf celles masquées ou hors périmètre
      if (!ofMetier(i) || tabOf(i.id) === 'hidden' || tabOf(i.id) === 'out' || tabOf(i.id) === 'expired') return false
      if (nq && !`${i.title} ${i.company ?? ''} ${i.location ?? ''}`.toLowerCase().includes(nq)) return false
      return true
    }
    if (tabOf(i.id) !== filter) return false
    if (alert === 'metiers' ? !(i.rome && myRomes.has(i.rome)) : alert !== 'all' && !i.alerts.includes(alert)) return false
    if (nq && !`${i.title} ${i.company ?? ''} ${i.location ?? ''}`.toLowerCase().includes(nq)) return false
    return true
  })
  const sorted = sort === 'score' ? [...filtered].sort((a, b) => rank(b) - rank(a)) : filtered
  // pendant l'animation de la note, l'ordre précédent est conservé ; la carte se déplace ensuite
  const shown = frozen ? [...sorted].sort((a, b) => (frozen.indexOf(a.id) + 1 || 1e6) - (frozen.indexOf(b.id) + 1 || 1e6)) : sorted
  lastOrder.current = shown.map((i) => i.id)
  // zones de note (tri par correspondance) : très bonnes, à examiner, faibles (repliées)
  const zoneOf = (i: FeedItem) => (rank(i) >= 70 ? 'high' : rank(i) >= 50 ? 'mid' : 'low')
  const zoned = sort === 'score' && filter !== 'out' && shown.length > 4
  const listRef = useRef<HTMLDivElement>(null)
  const rects = useRef<Map<string, number>>(new Map())
  // déplacement en douceur des cartes quand l'ordre change (technique FLIP), puis la page suit la carte recalculée
  useLayoutEffect(() => {
    const el = listRef.current
    if (!el) return
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    const cards = [...el.querySelectorAll<HTMLElement>('.job-card[data-id]')]
    const next = new Map(cards.map((c) => [c.dataset.id!, c.getBoundingClientRect().top]))
    if (!reduce && flash && !frozen)
      for (const c of cards) {
        const before = rects.current.get(c.dataset.id!)
        const dy = before === undefined ? 0 : before - next.get(c.dataset.id!)!
        if (Math.abs(dy) > 2) c.animate([{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }], { duration: 550, easing: 'cubic-bezier(.2,.8,.2,1)' })
      }
    rects.current = next
  })
  useEffect(() => {
    if (!flash || frozen) return
    const t = setTimeout(() => listRef.current?.querySelector(`.job-card[data-id="${CSS.escape(flash.id)}"]`)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }), 120)
    return () => clearTimeout(t)
  }, [flash, frozen])

  // mode sélection : une case sur chaque annonce, les actions groupées en bas à gauche
  const [picking, setPicking] = useState(false)
  useEffect(() => {
    setSelected(new Set())
    setPicking(false)
  }, [filter, alert, q, terms, quick])
  const shownIds = shown.map((i) => i.id)
  const sel = shownIds.filter((id) => selected.has(id))
  const allSel = shownIds.length > 0 && sel.length === shownIds.length
  const selMode = picking || sel.length > 0
  const endPick = () => {
    setSelected(new Set())
    setPicking(false)
  }
  const toggle = (id: string, v: boolean) =>
    setSelected((p) => {
      const n = new Set(p)
      if (v) n.add(id)
      else n.delete(id)
      return n
    })
  const bulk = (st: MarkState, msg: string) => {
    markGroup(sel, st)
    toast.ok(`${sel.length} annonce${sel.length > 1 ? 's' : ''} ${msg}`)
    endPick()
  }
  const removeAll = async (ids: string[]) => {
    if (!ids.length || !(await confirmAction(`Supprimer définitivement ${ids.length} annonce${ids.length > 1 ? 's' : ''} ? Elles ne reviendront pas, même si une alerte les renvoie.`))) return
    markGroup(ids, 'deleted')
    toast.ok(`${ids.length} annonce${ids.length > 1 ? 's' : ''} supprimée${ids.length > 1 ? 's' : ''}`)
    endPick()
  }

  /** Candidature de l'annonce (créée une seule fois, même si l'annonce existe sur plusieurs sites). */
  const offerFor = (i: FeedItem) => {
    const ids = expand([i.id])
    const existing = Object.values(useDocs.getState().offers).find((o) => (o.sourceId && ids.includes(o.sourceId)) || o.jobIds?.some((x) => ids.includes(x)))
    if (existing) return existing
    const o = offerFromItem(i)
    saveOffer(o)
    markGroup([i.id], 'applied')
    return o
  }
  /** Rattache l'annonce (et ses doublons) à une candidature existante. */
  const linkTo = (i: FeedItem, o: Offer) => {
    const ids = expand([i.id])
    saveOffer({ ...o, jobIds: [...new Set([...(o.jobIds ?? []), ...ids])], description: o.description || i.fullText || i.description, url: o.url || i.url })
    markGroup([i.id], 'applied')
    toast.ok(`Annonce rattachée à votre candidature « ${o.title ?? o.company ?? ''} »`)
  }
  const applyElsewhere = (i: FeedItem, at: number, status: JobStatus) => {
    const ids = expand([i.id])
    const existing = Object.values(useDocs.getState().offers).find((o) => (o.sourceId && ids.includes(o.sourceId)) || o.jobIds?.some((x) => ids.includes(x)))
    const base = existing ?? offerFromItem(i)
    const now = Date.now()
    saveOffer({ ...base, jobIds: [...new Set([...(base.jobIds ?? []), ...ids])], status, statusAt: { ...base.statusAt, applied: at, ...(status !== 'applied' ? { [status]: now } : {}) }, ...(status === 'rejected' ? { noFollowUp: true } : {}) })
    markGroup([i.id], 'applied')
    toast.ok(`Candidature enregistrée (${JOB_STATUS[status].toLowerCase()}) : elle apparaît dans l'onglet Candidatures`)
  }
  /* ---- annonces en dossiers ---- */
  // coller le texte d'une annonce depuis son dossier
  const [pasteFor, setPasteFor] = useState<string | null>(null)
  const openRomeFor = useRomeDrawer((s) => s.open)
  const [pasteText, setPasteText] = useState('')
  const setItemText = useDocs((s) => s.setText)
  const [jobFolder, setJobFolder] = useState<{ id: string; el: HTMLElement } | null>(null)
  const [jobDetail, setJobDetail] = useState<string | null>(null)
  const [editFor, setEditFor] = useState<string | null>(null)
  const [mergeIds, setMergeIds] = useState<string[] | null>(null)
  const setEdit = useDocs((s) => s.setEdit)
  const asOffer = (i: FeedItem): Offer =>
    ({ id: i.id, title: i.title, company: i.company, location: locationOf(i).loc, salary: i.salary, description: i.fullText ?? i.description, url: i.url, contract: i.contract ? CONTRACT_LABEL[i.contract] ?? i.contract : undefined, createdAt: 0, updatedAt: 0 }) as unknown as Offer
  // ville et distance depuis chez vous (calculée par la note)
  // lieu de la chemise : un lieu reconnu (pas une adresse web ni un nom d'entreprise rangés par erreur dans le champ lieu), avec la distance
  const placeOf = (i: FeedItem) => {
    const w = locationOf(i)
    const loc = (/https?:|www\.|\.(fr|com)\b/i.test(w.loc ?? '') ? undefined : w.fromText || placeName(w.loc) || /^\s*(occitanie|[iî]le-de-france|r[ée]gion|france|t[ée]l[ée]travail|remote|full remote)/i.test(w.loc ?? '') ? w.loc : undefined)?.replace(/\s+/g, ' ').trim()
    const km = matches[i.id]?.place.label.match(/^([1-9]\d*) km/)?.[0]
    return [loc ?? 'Lieu non précisé', km].filter(Boolean).join(' · ')
  }
  const jobLook = (i: FeedItem): FolderLook => {
    const z = zoneOf(i)
    const m = markOf(i.id)
    const out = matches[i.id]?.out
    const tint = out ? { tab: '#7c7c85', ink: '#f6f6f7' } : m === 'fav' ? { tab: '#c8871b', ink: '#3b2503' } : z === 'high' ? { tab: '#2f9a5a', ink: '#effcf3' } : z === 'mid' ? { tab: '#4b72b8', ink: '#f4f7ff' } : { tab: '#7c7c85', ink: '#f6f6f7' }
    const exp = expiry(i.id)
    if (exp && !linkedOffer[i.id]?.sure)
      return { label: exp === 'old' ? 'Sans doute expirée' : 'Expirée', tint: { tab: '#8b5e5e', ink: '#fbf1f1' }, scoreKind: 'match', score: reviews[i.id]?.score ?? matches[i.id]?.score, pieces: [{ key: 'offer', kind: 'offer', label: 'Annonce', color: '#b45309' }] }
    const label = out ? 'Hors critères' : m === 'fav' ? 'Favori' : m === 'applied' || linkedOffer[i.id]?.sure ? 'Candidature créée' : i.contract ? (CONTRACT_LABEL[i.contract] ?? i.contract) : 'Annonce'
    // l'avis de Claude, quand il existe, prime sur la note calculée (comme sur les cartes)
    const sc = reviews[i.id]?.score ?? matches[i.id]?.score
    return { label, tint, scoreKind: 'match', provisional: !reviews[i.id] && !!matches[i.id]?.provisional, place: placeOf(i), why: out ? matches[i.id]?.out : undefined, score: out ? undefined : sc, isNew: isNewItem(i), pieces: [{ key: 'offer', kind: 'offer', label: 'Annonce', color: '#b45309' }] }
  }
  // CV du profil de recherche de l'annonce, sinon le CV de référence le plus proche de l'intitulé
  const refCvOf = (i: FeedItem) => {
    const track = profile.tracks?.find((t) => t.id === matches[i.id]?.track?.id)
    return (track?.cv?.reference ? track.cv : undefined) ?? bestReference(i.title, cvs.filter((d) => d.reference)) ?? track?.cv ?? profile.cv
  }
  // sur la chemise : l'ancienneté seule (le lieu a sa propre ligne, sous l'entreprise)
  const jobNext = (i: FeedItem) => ago(i.date)

  const apply = (i: FeedItem) => {
    offerFor(i)
    toast.ok('Candidature créée : rattachez-y un CV et une lettre depuis l\'onglet Candidatures')
    onShowOffers()
  }
  // CV adapté : choix du CV de départ parmi tous les CV, classés selon l'annonce
  const [pickFor, setPickFor] = useState<FeedItem | null>(null)
  const tailor = (i: FeedItem) => {
    const o0 = Object.values(useDocs.getState().offers).find((o) => o.sourceId === i.id || o.jobIds?.includes(i.id))
    // un CV existe déjà pour cette candidature : on le rouvre plutôt que d'en créer un autre
    const mine0 = o0 && Object.values(useDocs.getState().docs).filter((d): d is ResumeDoc => d.kind === 'resume' && d.offerId === o0.id && !d.reference).sort((a, b) => b.updatedAt - a.updatedAt)[0]
    if (mine0) {
      navigate(`/cv/${mine0.id}?claude=tailor`)
      toast.ok(`CV « ${mine0.name} » rouvert : l'adaptation le mettra à jour`)
      return
    }
    if ((i.fullText ?? i.description ?? '').trim().length > 200 && cvs.length > 1) return setPickFor(i)
    // texte trop court pour comparer : CV du profil de recherche qui correspond le mieux, sinon le CV de référence le plus proche
    const cv = refCvOf(i)
    if (!cv) return toast.error('Aucun CV : créez-en un ou choisissez un CV de référence dans « Profil »')
    tailorFrom(i, cv)
  }
  const tailorFrom = (i: FeedItem, cv: ResumeDoc) => {
    const o = offerFor(i)
    const mine = Object.values(useDocs.getState().docs).filter((d): d is ResumeDoc => d.kind === 'resume' && d.offerId === o.id && !d.reference).sort((a, b) => b.updatedAt - a.updatedAt)[0]
    if (mine) {
      navigate(`/cv/${mine.id}?claude=tailor`)
      toast.ok(`CV « ${mine.name} » rouvert : l'adaptation le mettra à jour`)
      return
    }
    const now = Date.now()
    const title = i.title.replace(/\s*[(-]?\s*\b[hfHF]\s*\/\s*[hfHF](\s*\/\s*\w+)?\s*\)?/g, '').replace(/\s*\((cdi|cdd)\)\s*$/i, '').trim()
    const copy: ResumeDoc = { ...structuredClone(cv), reference: undefined, id: uid(), name: docNameFor(title, o.location), offerId: o.id, createdAt: now, updatedAt: now, header: { ...cv.header, title } }
    addDoc(copy)
    navigate(`/cv/${copy.id}?claude=tailor`)
    toast.ok(`CV créé à partir de « ${cv.name} » : copiez le prompt d'adaptation pour Claude`)
  }

  const noAlerts = !watch.alerts.length
  // barre de la page : en mode dossiers, elle flotte sur le plan (comme sur Candidatures), en icônes seules
  const boardMode = !noAlerts && !!feed && ready && density === 'folders'
  const setSortKeep = (v: 'date' | 'score') => {
    setSort(v)
    try {
      localStorage.setItem('resume-jobs-sort', v)
    } catch {
      /* ignore */
    }
  }
  const bar = (
    <div className={`dash-filter jobs-bar${boardMode ? ' board-overlay' : ''}`}>
      <div className="row-gap">
        <IconPicker
          what="Statut"
          value={filter}
          onChange={setFilter}
          badge={counts[filter]}
          options={[
            { value: 'new', icon: Inbox, label: 'À trier', title: `À trier (${counts.new})` },
            { value: 'fav', icon: Star, label: 'Favoris', title: `Favoris (${counts.fav})` },
            { value: 'applied', icon: Send, label: 'Postulées', title: `Postulées (${counts.applied})` },
            { value: 'hidden', icon: EyeOff, label: 'Masquées', title: `Masquées (${counts.hidden})` },
            { value: 'expired', icon: CalendarX2, label: 'Expirées', title: `Expirées (${counts.expired}) : retirées du site, signalées par vous, ou publiées il y a plus de ${EXPIRE_DAYS} jours sans vérification récente du lien` },
            { value: 'out', icon: Ban, label: 'Hors critères', title: `Hors critères (${counts.out}) : offres en présentiel au-delà de votre périmètre, dont le type de contrat n'est pas recherché, d'un secteur écarté, ou dont le métier est sans rapport avec vos profils` },
          ]}
        />
        <div className="bar-group">
          <button className="icon-btn" onClick={() => setSettings(true)} title="Alertes et veille" aria-label="Alertes et veille">
            <BellRing size={16} />
          </button>
          <button className="icon-btn" onClick={launchVeille} disabled={veilleBusy || syncStatus === 'off' || syncStatus === 'syncing'} title={veilleBusy ? 'Veille en cours' : "Lancer la veille maintenant (emails d'alerte, pages carrières, offres publiques), puis récupérer les nouvelles annonces"} aria-label="Lancer la veille">
            <RefreshCw size={16} className={veilleBusy || syncStatus === 'syncing' ? 'spin' : ''} />
          </button>
        </div>
        {busyText ? (
          <span className="bar-note busy" key="busy">
            <span className="bar-spin" />
            {busyText}
          </span>
        ) : (
          feed && (
            <span className="bar-note" key="date">
              Veille du {new Date(feed.updatedAt).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </span>
          )
        )}
      </div>
      <div className="row-gap">
        <ExpandSearch value={q} onChange={setQ} placeholder="Poste, entreprise, ville…" label="Rechercher une annonce" />
        <Morph className="bar-group">
          <ExpandFilter
            terms={quick}
            onChange={setQuick}
            count={excludedCount}
            banned={terms.length}
            onManage={() => setBannedOpen(true)}
            onPin={(t) => {
              setQuick(quick.filter((x) => x !== t))
              if (!terms.some((x) => norm(x) === norm(t))) setExcludes([...terms, t])
              toast.ok(`« ${t} » exclu définitivement : gérez la liste avec le bouclier du filtre`)
            }}
          />
          <button className="icon-btn" onClick={() => setSortKeep(sort === 'score' ? 'date' : 'score')} title={sort === 'score' ? 'Trié par correspondance, avis de Claude en priorité (cliquer : les plus récentes d\'abord)' : 'Trié par date, les plus récentes d\'abord (cliquer : par correspondance)'} aria-label="Changer le tri">
            {sort === 'score' ? <ArrowDownWideNarrow size={16} /> : <Clock size={16} />}
          </button>
        </Morph>
        <IconPicker
          what="Affichage"
          options={VIEWS}
          value={density}
          onChange={(v) => {
            setDensity(v)
            try {
              localStorage.setItem('resume-jobs-density', v)
            } catch {
              /* ignore */
            }
          }}
        />
        <button className="btn primary icon-only" onClick={() => setAddOpen(true)} title="Ajouter une annonce trouvée ailleurs, depuis son lien" aria-label="Ajouter une annonce">
          <Plus size={17} />
        </button>
      </div>
    </div>
  )

  // en bas à gauche : sélection et actions groupées, « Affiner avec Claude »
  const bottom = feed && shown.length > 0 && (
    <div className={`jobs-bottom${boardMode ? '' : ' floating'}`}>
      <Morph className={`bar-group${selMode ? ' picking' : ''}`}>
        {selMode ? (
          <>
            <button
              className="icon-btn on"
              onClick={() => setSelected(allSel ? new Set() : new Set(shownIds))}
              title={allSel ? 'Tout désélectionner' : `Tout sélectionner (${shownIds.length})`}
              aria-label={allSel ? 'Tout désélectionner' : 'Tout sélectionner'}
            >
              {allSel ? <SquareCheck size={16} /> : sel.length ? <SquareMinus size={16} /> : <Square size={16} />}
            </button>
            <span className="bar-count" title={`${sel.length} annonce${sel.length > 1 ? 's' : ''} sélectionnée${sel.length > 1 ? 's' : ''}`}>{sel.length}</span>
            {filter !== 'fav' && (
              <button className="icon-btn" disabled={!sel.length} onClick={() => bulk('fav', 'en favori')} title="Mettre en favori" aria-label="Mettre en favori">
                <Star size={16} />
              </button>
            )}
            {filter === 'hidden' || filter === 'fav' ? (
              <button className="icon-btn" disabled={!sel.length} onClick={() => bulk('none', 'remises à trier')} title="Restaurer (remettre à trier)" aria-label="Restaurer">
                <Eye size={16} />
              </button>
            ) : (
              <button className="icon-btn" disabled={!sel.length} onClick={() => bulk('hidden', 'masquée(s)')} title="Masquer" aria-label="Masquer">
                <EyeOff size={16} />
              </button>
            )}
            {filter === 'expired' ? (
              <button className="icon-btn" disabled={!sel.length} onClick={() => bulk('alive', 'remises à trier')} title="Toujours en ligne : remettre à trier" aria-label="Toujours en ligne">
                <CalendarCheck2 size={16} />
              </button>
            ) : (
              <button className="icon-btn" disabled={!sel.length} onClick={() => bulk('expired', 'rangée(s) dans les expirées')} title="Signaler comme expirées" aria-label="Signaler comme expirées">
                <CalendarX2 size={16} />
              </button>
            )}
            <button className="icon-btn" disabled={sel.length < 2} onClick={() => setMergeIds(sel)} title={sel.length < 2 ? 'Fusionner : sélectionnez au moins deux annonces en double' : `Fusionner ces ${sel.length} annonces en une seule (vous choisissez les informations à garder)`} aria-label="Fusionner">
              <Merge size={16} />
            </button>
            <button className="icon-btn danger" disabled={!sel.length} onClick={() => removeAll(sel)} title="Supprimer définitivement" aria-label="Supprimer">
              <Trash2 size={16} />
            </button>
            <button className="icon-btn" onClick={endPick} title="Annuler la sélection" aria-label="Annuler la sélection">
              <X size={16} />
            </button>
          </>
        ) : (
          <>
            <button className="icon-btn" onClick={() => setPicking(true)} title="Sélectionner des annonces : une case apparaît sur chacune" aria-label="Sélectionner des annonces">
              <SquareCheck size={16} />
            </button>
            {(filter === 'hidden' || filter === 'out' || filter === 'expired') && (
              <button className="icon-btn danger" onClick={() => removeAll(shownIds)} title={`Tout supprimer (${shownIds.length})`} aria-label="Tout supprimer">
                <Trash2 size={16} />
              </button>
            )}
            <button className="icon-btn claude" onClick={() => setClaudeOpen(true)} title="Affiner avec Claude : faire évaluer les meilleures annonces" aria-label="Affiner avec Claude">
              <Sparkles size={16} />
            </button>
          </>
        )}
      </Morph>
    </div>
  )

  return (
    <>
      {!boardMode && bar}

      {noAlerts ? (
        <div className="empty-state">
          <BellRing size={28} className="muted" />
          <h2>Créez votre première alerte</h2>
          <p>Indiquez le métier recherché et la ville. Resume lit vos alertes email (LinkedIn, France Travail, Glassdoor, Jobijoba...) et les offres de la fonction publique, puis vous donne des liens de recherche vers les autres sites.</p>
          <button className="btn primary" onClick={() => setSettings(true)}>
            <BellRing size={16} /> Créer une alerte
          </button>
        </div>
      ) : (
        <>
          {metier && (
            <div className="jobs-filters">
            {(
              <div className="jobs-metier">
                <span>
                  Annonces pour <strong>{metier.label}</strong> : {filtered.length}
                </span>
                <a className="btn sm ghost" href={ftJobsUrl(metier.label, watch.profile?.maxKm)} target="_blank" rel="noreferrer" title="Recherche France Travail autour de Montpellier, dans ton rayon de recherche">
                  <ExternalLink size={13} /> Chercher aussi sur France Travail (Montpellier et alentours)
                </a>
                <button className="icon-btn xs" title="Retirer ce filtre" aria-label="Retirer ce filtre" onClick={() => setMetier(null)}>
                  <X size={14} />
                </button>
              </div>
            )}
            </div>
          )}


          {!feed ? (
            <div className="empty-state">
              <p>Les annonces apparaîtront ici une fois la veille automatique activée.</p>
              <button className="btn" onClick={() => setSettings(true)}>
                <Settings2 size={16} /> Activer la veille
              </button>
            </div>
          ) : !ready ? (
            <div className="job-list-wait" />
          ) : boardMode ? (
            <FolderBoard<FeedItem>
              storeKey="resume-jobs-board"
              defaultFolded={['low']}
              groups={(zoned ? (['high', 'mid', 'low'] as const) : (['all'] as const)).map((z) => ({
                id: z,
                title: z === 'high' ? 'Très bonnes correspondances' : z === 'mid' ? 'À examiner' : z === 'low' ? 'Faibles' : 'Annonces',
                sub: z === 'high' ? 'rangs S et A' : z === 'mid' ? 'rang B' : z === 'low' ? 'rangs C et D' : `${shown.length} annonces`,
                items: z === 'all' ? shown : shown.filter((i) => zoneOf(i) === z),
              })).filter((g) => g.items.length)}
              tabOf={(i) => jobLook(i).tint!.tab}
              overlay={bar}
              overlayBottom={bottom}
              emptyText={metier ? 'Aucune annonce de la veille pour ce métier pour l’instant.' : q || quick.length ? 'Aucune annonce pour cette recherche.' : filter === 'new' ? 'Toutes les annonces ont été triées.' : filter === 'out' ? 'Aucune offre hors de votre périmètre.' : filter === 'expired' ? 'Aucune annonce expirée.' : 'Rien ici pour le moment.'}
              card={(i) => <FolderCard offer={asOffer(i)} docs={[]} next={jobNext(i)} look={jobLook(i)} onOpen={(el) => { setJobFolder({ id: i.id, el }); markOpened(i.id) }} selected={selected.has(i.id)} onSelect={(v) => toggle(i.id, v)} selecting={selMode} />}
            />
          ) : shown.length ? (
            <div ref={listRef} className={`job-list${density === 'compact' ? ' dense' : ''}${density === 'cards' ? ' tiles' : ''}${openId && shown.some((x) => x.id === openId) ? ' has-open' : ''}${selMode ? ' selecting' : ''}`}>
              {(zoned ? (['high', 'mid', 'low'] as const) : ([null] as const)).map((z) => {
                const items = z ? shown.filter((i) => zoneOf(i) === z) : shown
                if (!items.length) return null
                const collapsed = z === 'low' && !lowOpen && !items.some((i) => i.id === openId || i.id === flash?.id)
                return (
                  <section key={z ?? 'all'} className={`job-zone${z ? ` z-${z}` : ''}`}>
                    {z && (
                      <div className="zone-head">
                        <span className="zone-dot" />
                        <h3>{z === 'high' ? 'Très bonnes correspondances' : z === 'mid' ? 'À examiner' : 'Faibles'}</h3>
                        <span className="muted small">{z === 'high' ? 'note de 70 et plus' : z === 'mid' ? 'note de 50 à 69' : 'note sous 50'}</span>
                        <span className="zone-line" />
                        <span className="muted small">
                          {items.length} annonce{items.length > 1 ? 's' : ''}
                        </span>
                        {z === 'low' && lowOpen && (
                          <button className="btn xs ghost" onClick={() => setLowOpen(false)}>
                            Replier
                          </button>
                        )}
                      </div>
                    )}
                    {collapsed ? (
                      <button className="zone-more" onClick={() => setLowOpen(true)}>
                        Afficher les {items.length} annonce{items.length > 1 ? 's' : ''} faible{items.length > 1 ? 's' : ''}
                      </button>
                    ) : (
                      items.map((i) => (
                        <JobCard key={i.id} item={i} onExternal={() => setExtFor(i)} compact={density === 'compact'} tiles={density === 'cards'} open={openId === i.id} onOpen={(v) => { setOpenId(v ? i.id : null); if (v) markOpened(i.id) }} flash={flash?.id === i.id ? flash : undefined} tracks={profile.tracks} onTrack={(t) => setTrackFor(expand([i.id]), t)} linked={linkedOffer[i.id]} offers={offersList} onLink={(o) => linkTo(i, o)} degraded={Object.keys(feed?.sources?.degraded ?? {}).some((h) => i.url.includes(h))} salary={salaries[i.id]} flags={flagsOf[i.id] ?? []} others={(groupOf.get(i.id)?.members ?? []).filter((m) => m.id !== i.id && m.url !== i.url)} mark={markOf(i.id)} onMark={(st) => markGroup([i.id], st)} onTailor={() => tailor(i)} selected={selected.has(i.id)} onSelect={(v) => toggle(i.id, v)} alertNames={i.alerts.map((a) => names[a]).filter(Boolean)} match={matches[i.id]} review={reviews[i.id]} onApply={() => apply(i)} isNew={isNewItem(i)} />
                      ))
                    )}
                  </section>
                )
              })}
            </div>
          ) : (
            <div className="empty-state">
              <p>{metier ? 'Aucune annonce de la veille pour ce métier pour l’instant : utilise le lien France Travail ci-dessus.' : filter === 'new' ? 'Toutes les annonces ont été triées.' : filter === 'out' ? 'Aucune offre hors de votre périmètre.' : 'Rien ici pour le moment.'}</p>
            </div>
          )}

          {!boardMode && bottom}
        </>
      )}
      {jobFolder && (() => {
        // annonces de la veille et annonces ajoutées à la main
        const it = all.find((x) => x.id === jobFolder.id)
        if (!it) return null
        const m = markOf(it.id)
        return (
          <FolderOpen
            offer={asOffer(it)}
            docs={[]}
            next={jobNext(it)}
            origin={jobFolder.el}
            look={jobLook(it)}
            markWith={refCvOf(it)}
            scoreNote={matches[it.id] && <MatchChips m={matches[it.id]!} onFocus={() => {}} limit={8} />}
            markSkills={watch.profile?.tracks?.find((t) => t.id === matches[it.id]?.track?.id)?.skills}
            onClose={() => setJobFolder(null)}
            // un clic sur l'aperçu de l'annonce : sa fiche détaillée
            onEditOffer={() => setJobDetail(it.id)}
            titleExtra={
              <button
                className="fo-ic sm"
                title="Fiche métier (référentiel ROME) : compétences du métier, à ajouter à vos compétences"
                aria-label="Fiche métier"
                onClick={() => openRomeFor({ code: it.rome ?? (it.fullText ?? '').match(/Intitul[ée] m[ée]tier[^\n(]*\(([A-N]\d{4})\)/)?.[1], query: it.title, label: 'Fiche métier du poste', track: matches[it.id]?.track?.id })}
              >
                <BookOpen size={15} />
              </button>
            }
            onDetails={() => setJobDetail(it.id)}
            actions={
              <span className="fo-icons">
                {m !== 'applied' && !linkedOffer[it.id]?.sure && (
                  <button className="fo-ic" onClick={() => apply(it)} title="Candidater : créer la candidature" aria-label="Candidater">
                    <Send size={17} />
                  </button>
                )}
                {!linkedOffer[it.id]?.sure && offersList.length > 0 && <LinkPicker icon offers={offersList} item={it} onPick={(o) => linkTo(it, o)} />}
                <button className="fo-ic" onClick={() => tailor(it)} title="CV adapté à cette annonce" aria-label="CV adapté">
                  <Wand2 size={17} />
                </button>
                <MarkPicker
                  mark={m}
                  expired={!!expiry(it.id)}
                  onFav={() => markGroup([it.id], m === 'fav' ? 'none' : 'fav')}
                  onHide={() => markGroup([it.id], m === 'hidden' ? 'none' : 'hidden')}
                  onExpire={() => {
                    if (expiry(it.id)) markGroup([it.id], 'alive')
                    else {
                      markGroup([it.id], 'expired')
                      setJobFolder(null)
                      toast.ok('Annonce rangée dans les expirées')
                    }
                  }}
                />
              </span>
            }
            actionsEnd={
              <>
                <button className="fo-ic" onClick={() => setEditFor(it.id)} title="Modifier l'annonce (intitulé, entreprise, lieu, lien, texte)" aria-label="Modifier l'annonce">
                  <Pencil size={17} />
                </button>
                <button className="fo-ic" onClick={() => setPasteFor(it.id)} title="Coller le texte de l'annonce (quand le site ne le fournit pas en entier) : la note est recalculée" aria-label="Coller le texte de l'annonce">
                  <FileInput size={17} />
                </button>
                <button
                  className="fo-ic danger"
                  title="Supprimer définitivement cette annonce"
                  aria-label="Supprimer"
                  onClick={() => {
                    markGroup([it.id], 'deleted')
                    setJobFolder(null)
                    toast.ok('Annonce supprimée')
                  }}
                >
                  <Trash2 size={17} />
                </button>
              </>
            }
          />
        )
      })()}
      {pasteFor && (
        <Modal
          open
          onClose={() => setPasteFor(null)}
          title="Coller le texte de l'annonce"
          footer={
            <>
              <button className="btn ghost" onClick={() => setPasteFor(null)}>
                Annuler
              </button>
              <button
                className="btn primary"
                disabled={pasteText.trim().length < 200}
                onClick={() => {
                  setItemText(pasteFor, pasteText)
                  setPasteFor(null)
                  setPasteText('')
                  toast.ok('Texte enregistré : document Annonce et note mis à jour')
                }}
              >
                Enregistrer le texte
              </button>
            </>
          }
        >
          <p className="muted small">Ouvrez l'annonce, copiez tout son texte (Ctrl+A, Ctrl+C) et collez-le ici. Il remplace le résumé fourni par le site.</p>
          <textarea className="input" rows={12} style={{ minHeight: 280, width: "100%", resize: "vertical" }} value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder="Texte complet de l'annonce" autoFocus />
        </Modal>
      )}
      {mergeIds && (() => {
        const list = [...new Set(mergeIds.flatMap((id) => (groupOf.get(id)?.members ?? []).map((m) => m.id).concat(id)))]
          .map((id) => all.find((x) => x.id === id))
          .filter((x): x is FeedItem => !!x)
        return list.length > 1 ? (
          <MergeJobsModal
            items={list}
            onClose={() => setMergeIds(null)}
            onMerge={(base, e, text) => {
              setEdit(base.id, e)
              if (text.trim() && text.trim() !== (base.fullText ?? '').trim()) setItemText(base.id, text)
              const others = list.filter((x) => x.id !== base.id)
              if (watch.marks[base.id]?.s !== 'fav' && others.some((x) => watch.marks[x.id]?.s === 'fav')) markMany([base.id], 'fav', { [base.id]: base.title })
              // marquage annonce par annonce (pas par groupe de doublons, qui contient aussi l'annonce gardée)
              markMany(others.map((x) => x.id), 'deleted', Object.fromEntries(others.map((x) => [x.id, x.title])))
              setMergeIds(null)
              endPick()
              toast.ok(`${list.length} annonces fusionnées en une seule`)
            }}
          />
        ) : null
      })()}
      {editFor && (() => {
        const i = all.find((x) => x.id === editFor)
        return i ? (
          <EditJobModal
            item={i}
            onClose={() => setEditFor(null)}
            onSave={(e, text) => {
              setEdit(i.id, e)
              if (text.trim() !== (i.fullText ?? '').trim()) setItemText(i.id, text)
              setEditFor(null)
              toast.ok('Annonce modifiée : document Annonce et note mis à jour')
            }}
          />
        ) : null
      })()}
      {jobDetail && (() => {
        const i = all.find((x) => x.id === jobDetail)
        if (!i) return null
        return (
          <div className="job-detail-host">
            <JobCard item={i} onExternal={() => setExtFor(i)} compact={false} tiles open onOpen={(v) => !v && setJobDetail(null)} tracks={profile.tracks} onTrack={(t) => setTrackFor(expand([i.id]), t)} linked={linkedOffer[i.id]} offers={offersList} onLink={(o) => linkTo(i, o)} degraded={Object.keys(feed?.sources?.degraded ?? {}).some((h) => i.url.includes(h))} salary={salaries[i.id]} flags={flagsOf[i.id] ?? []} others={(groupOf.get(i.id)?.members ?? []).filter((m) => m.id !== i.id && m.url !== i.url)} mark={markOf(i.id)} onMark={(st) => markGroup([i.id], st)} onTailor={() => tailor(i)} selected={false} onSelect={() => {}} alertNames={i.alerts.map((a) => names[a]).filter(Boolean)} match={matches[i.id]} review={reviews[i.id]} onApply={() => apply(i)} isNew={false} />
          </div>
        )
      })()}
      <AlertsModal open={settings} onClose={() => setSettings(false)} />
      {pickFor && (
        <CvPickModal
          job={{ title: pickFor.title, text: pickFor.fullText ?? pickFor.description ?? '', company: pickFor.company, location: pickFor.location }}
          title="CV adapté : CV de départ"
          onClose={() => setPickFor(null)}
          onPick={(cv) => {
            const it = pickFor
            setPickFor(null)
            tailorFrom(it, cv)
          }}
        />
      )}
      {extFor && <ExternalApplyModal item={extFor} onClose={() => setExtFor(null)} onSave={(at, st) => applyElsewhere(extFor, at, st)} />}
      <AddJobModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={() => {
          setFilter('new')
          setQ('')
        }}
      />
      <BannedModal open={bannedOpen} onClose={() => setBannedOpen(false)} terms={terms} onChange={setExcludes} all={all} />
      <ClaudeRankModal open={claudeOpen} onClose={() => setClaudeOpen(false)} items={[...filtered].sort((a, b) => (matches[b.id]?.score ?? 0) - (matches[a.id]?.score ?? 0)).map((i) => ({ ...i, score: matches[i.id]?.score }))} />
    </>
  )
}

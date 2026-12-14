import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Check, MapPin, Target, ChevronDown, FileDown, ExternalLink, ChevronLeft, ChevronRight, Layers, PanelTopOpen, Trash2, X } from 'lucide-react'
import type { AnyDoc, Offer } from '../../types'
import { useDocs } from '../../store/documents'
import { JOB_STATUS } from '../../lib/offers'
import { payOf } from '../../lib/pay'
import { commuteOf } from '../../lib/commute'
import { reduced, SPRING } from '../../lib/motion'
import { DocThumb } from '../DocThumb'
import { AnyDocView } from '../../render/DocumentView'
import { PAGE_SIZES } from '../../render/Paginator'
import { canon, matchKeywords, stem, strip } from '../../lib/ats'
import { printDocument, resumeToText } from '../../lib/export'
import type { ResumeDoc } from '../../types'
import { confirmAction, toast } from '../ui'
import { OfferLogo } from '../editor/AtsPanel'
import { Timeline } from './MetroTimeline'
import { PayInline, useFuel } from './PayTools'
import { openPath } from './DocCard'
import { useCountUp } from '../../lib/useCountUp'
import { editorPageRect, usePrintMany } from '../editor/Preview'

/* Candidatures en dossiers : chaque candidature est une chemise cartonnée qui contient
   ses pièces (annonce, CV, lettres, échanges). Les mouvements imitent du vrai papier :
   la pièce sort du dossier, pivote et vient en aperçu, puis y retourne à sa place. */

type PieceKind = 'offer' | 'resume' | 'letter' | 'mail'
export interface Piece {
  key: string
  kind: PieceKind
  label: string
  color: string
  doc?: AnyDoc
}

const COLORS: Record<PieceKind, string> = { offer: '#b45309', resume: '#155e75', letter: '#4338ca', mail: '#047857' }
const A4 = 1.4142

/** Pièces d'une candidature, dans l'ordre de lecture : annonce, CV, lettres, échanges. */
export function piecesOf(o: Offer, docs: AnyDoc[]): Piece[] {
  const cvs = docs.filter((d) => d.kind === 'resume').sort((a, b) => b.updatedAt - a.updatedAt)
  const letters = docs.filter((d) => d.kind === 'letter').sort((a, b) => b.updatedAt - a.updatedAt)
  return [
    { key: 'offer', kind: 'offer', label: o.spontaneous ? 'Entreprise' : 'Annonce', color: COLORS.offer },
    ...cvs.map((d, i): Piece => ({ key: d.id, kind: 'resume', label: cvs.length > 1 ? `CV ${i + 1}` : 'CV', color: COLORS.resume, doc: d })),
    ...letters.map((d, i): Piece => ({ key: d.id, kind: 'letter', label: letters.length > 1 ? `Lettre ${i + 1}` : 'Lettre', color: COLORS.letter, doc: d })),
    { key: 'mail', kind: 'mail', label: 'Échanges', color: COLORS.mail },
  ]
}

/** Couleur de l'onglet selon le statut ; le reste de la chemise reste sobre. */
const TINT: Record<string, { tab: string; ink: string }> = {
  todo: { tab: '#c8871b', ink: '#3b2503' },
  applied: { tab: '#4b72b8', ink: '#f4f7ff' },
  interview: { tab: '#6f9a1e', ink: '#f5fbe7' },
  offer: { tab: '#14857a', ink: '#effcf9' },
  rejected: { tab: '#7c7c85', ink: '#f6f6f7' },
  silent: { tab: '#8a8170', ink: '#f8f6f1' },
}
export const tintOf = (o: Offer) => TINT[o.status ?? 'todo'] ?? TINT.todo

function useBestScore(o: Offer, docs: AnyDoc[]) {
  const s = Object.entries(o.scores ?? {}).filter(([id]) => docs.some((d) => d.id === id))
  return s.length ? Math.max(...s.map(([, v]) => v)) : undefined
}

function Pay({ offer }: { offer: Offer }) {
  const minPay = useDocs((s) => s.watch.profile?.salary?.min)
  const profile = useDocs((s) => s.watch.profile)
  const prices = useFuel((s) => s.prices?.prices)
  const pay = payOf(offer)
  if (!pay) return <span className="fd-nopay">Salaire non communiqué</span>
  return <PayInline pay={pay} minBrut={minPay} commute={commuteOf(offer, profile, prices)} />
}

/** Note dans un anneau qui se remplit. */
/**
 * Note sur la chemise. Deux natures, deux formes, pour ne pas les confondre :
 * - candidature : anneau « ATS » (lecture du CV envoyé par un logiciel de recrutement) ;
 * - annonce : pastille cible « Profil » (correspondance de l'offre avec votre profil de recherche).
 */
function ScoreRing({ value, size = 40, kind = 'ats', provisional }: { value: number; size?: number; kind?: 'ats' | 'match'; provisional?: boolean }) {
  const v = useCountUp(value, 900) ?? value
  const tone = value >= 75 ? 'good' : value >= 50 ? 'mid' : 'low'
  if (kind === 'match')
    return (
      <span className={`fd-match ${tone}${provisional ? ' prov' : ''}`} style={{ height: size * 0.72, fontSize: size * 0.44 }} title={provisional ? `Note provisoire : ${value} / 100. Le texte complet de l'annonce n'a pas été lu (expérience et diplôme demandés inconnus)` : `Correspondance avec votre profil : ${value} / 100`}>
        <Target size={size * 0.3} strokeWidth={2.6} aria-hidden="true" />
        <b>
          {provisional && <i className="fd-prov">~</i>}
          {v}
        </b>
      </span>
    )
  const r = size / 2 - 3.5
  const c = 2 * Math.PI * r
  return (
    <span className={`fd-ring ${tone}`} style={{ width: size, height: size }} title={`Note ATS du CV : ${value} / 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="trk" />
        <circle cx={size / 2} cy={size / 2} r={r} className="val" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <b style={{ fontSize: size * 0.34 }}>{v}</b>
      <i className="fd-ring-tag" style={{ fontSize: Math.max(7, size * 0.17) }}>ATS</i>
    </span>
  )
}

/* ---------- La chemise dans la grille ---------- */

export interface FolderLook {
  /** texte de l'onglet (statut par défaut) */
  label?: string
  tint?: { tab: string; ink: string }
  score?: number
  pieces?: Piece[]
  /** point des nouveautés */
  isNew?: boolean
  /** lieu affiché sous l'entreprise (ville, distance) */
  place?: string
  /** raison affichée en clair (hors critères) */
  why?: string
  /** nature de la note : ATS du CV (candidatures, par défaut) ou correspondance avec le profil (annonces) */
  scoreKind?: 'ats' | 'match'
  /** note provisoire (texte de l'annonce incomplet) */
  provisional?: boolean
}

export function FolderCard({ offer, docs, next, onOpen, hidden, look, selected, onSelect, selecting }: { offer: Offer; docs: AnyDoc[]; next: string; onOpen: (el: HTMLElement) => void; hidden?: boolean; look?: FolderLook; selected?: boolean; onSelect?: (v: boolean) => void; selecting?: boolean }) {
  const t = look?.tint ?? tintOf(offer)
  const best0 = useBestScore(offer, docs)
  const best = look && 'score' in look ? look.score : best0
  const pieces = look?.pieces ?? piecesOf(offer, docs)
  return (
    <button
      className={`fd${hidden ? ' fd-away' : ''}${selected ? ' fd-selected' : ''}${selecting ? ' fd-selecting' : ''}${look?.isNew ? ' fd-new' : ''}`}
      data-offer={offer.id}
      // en cours de sélection, un clic coche ou décoche le dossier au lieu de l'ouvrir
      onClick={(e) => (selecting && onSelect ? onSelect(!selected) : onOpen(e.currentTarget))}
      aria-label={`Ouvrir le dossier ${offer.title ?? offer.company ?? ''}`}
      style={{ '--fd-tab': t.tab, '--fd-tab-ink': t.ink } as React.CSSProperties}
    >
      <span className="fd-tab">{look?.label ?? JOB_STATUS[offer.status ?? 'todo']}</span>
      {look?.isNew && (
        // bandeau accroché en travers du coin de la chemise
        <span className="fd-ribbon" aria-label="Nouvelle annonce" title="Nouvelle depuis votre dernière visite">
          <span>NEW</span>
        </span>
      )}
      {onSelect && (
        <span
          className="fd-check"
          role="checkbox"
          aria-checked={!!selected}
          aria-label="Sélectionner"
          title={selected ? 'Retirer de la sélection' : 'Sélectionner'}
          onClick={(e) => {
            e.stopPropagation()
            onSelect(!selected)
          }}
        >
          {selected && <Check size={13} strokeWidth={3} />}
        </span>
      )}
      <span className="fd-back" />
      {pieces.slice(0, 3).map((p, i) => (
        <span key={p.key} className={`fd-sheet s${i}`}>
          <b style={{ color: p.color }}>{p.label}</b>
          <i />
          <i />
        </span>
      ))}
      <span className="fd-front">
        <span className="fd-top">
          <span className="fd-title">
            {offer.title || 'Sans titre'}
          </span>
          {best !== undefined && <ScoreRing value={best} kind={look?.scoreKind} provisional={look?.provisional} />}
        </span>
        <span className="fd-company">{offer.company ?? 'Entreprise non renseignée'}</span>
        {(look?.place ?? offer.location) && (
          <span className="fd-place">
            <MapPin size={11} aria-hidden="true" />
            {look?.place ?? offer.location}
          </span>
        )}
        {look?.why && <span className="fd-why">{look.why}</span>}
        <span className="fd-next">{next}</span>
        <span className="fd-foot">
          <Pay offer={offer} />
          <span className="fd-logo">
            <OfferLogo offer={offer} size={30} />
          </span>
        </span>
      </span>
    </button>
  )
}

/* ---------- Papier : annonce et échanges, au format A4 ---------- */

type Marks = { ok: Set<string>; ko: Set<string> } | null
const keyOf = (w: string) => canon(stem(strip(w.replace(/[’']/g, ''))))

/** Mots-clés de l'annonce croisés avec le CV de la candidature : trouvés (vert) ou manquants (orange). */
function useMarks(offer: Offer, docs: AnyDoc[], markWith?: ResumeDoc, extra?: string[]): Marks {
  return useMemo(() => {
    if (!offer.description?.trim()) return null
    const cv = docs.find((d): d is ResumeDoc => d.kind === 'resume') ?? markWith
    if (!cv) return null
    // le CV et les compétences ajoutées à la main au profil de recherche (Pack Office, savoir-faire d'une fiche métier)
    const m = matchKeywords(`${cv ? resumeToText(cv) : ''}\n${(extra ?? []).join('\n')}`, offer.description, offer.ignored ?? [], offer.extra ?? [], { company: offer.company, location: offer.location })
    const ok = new Set<string>()
    const ko = new Set<string>()
    for (const k of m.keywords) for (const st of k.stems) (cv && k.match !== 'none' ? ok : ko).add(st)
    return { ok, ko }
  }, [offer.description, offer.ignored, offer.extra, offer.company, offer.location, docs, markWith, extra?.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
}

function Marked({ text, marks }: { text: string; marks: Marks }) {
  if (!marks) return <>{text}</>
  const out: ReactNode[] = []
  const re = /[\p{L}\p{N}][\p{L}\p{N}+#'’-]*/gu
  let last = 0
  for (const m of text.matchAll(re)) {
    const k = keyOf(m[0])
    const cls = marks.ok.has(k) ? 'hl-ok' : marks.ko.has(k) ? 'hl-ko' : ''
    if (!cls) continue
    out.push(text.slice(last, m.index), <mark key={m.index} className={cls}>{m[0]}</mark>)
    last = m.index! + m[0].length
  }
  out.push(text.slice(last))
  return <>{out}</>
}

/** Découpe le texte de l'annonce en pages A4 (estimation par lignes). */
function pagesOf(text: string): string[] {
  const paras = text.trim().split(/\n/)
  const pages: string[][] = [[]]
  let budget = 30
  for (const p of paras) {
    const lines = Math.max(1, Math.ceil(p.length / 86))
    if (lines > budget && pages[pages.length - 1].length) {
      pages.push([])
      budget = 40
    }
    pages[pages.length - 1].push(p)
    budget -= lines
  }
  return pages.map((p) => p.join('\n'))
}

function Paper({ offer, kind, width, marks, all }: { offer: Offer; kind: 'offer' | 'mail'; width: number; marks?: Marks; all?: boolean }) {
  const k = width / 794
  const text = offer.description?.trim() || "Le texte de l'annonce n'a pas été enregistré. Cliquez pour le compléter."
  const pages = kind === 'offer' ? pagesOf(text) : ['']
  const shown = all ? pages : pages.slice(0, 1)
  return (
    <div className="paper-stack" style={{ width }}>
      {shown.map((pg, i) => (
        <div key={i} className="paper-box" style={{ width, height: width * A4 }}>
          <div className="paper" style={{ transform: `scale(${k})` }}>
            {kind === 'offer' ? (
              <>
                {i === 0 && (
                  <>
                    <div className="paper-kicker">{offer.spontaneous ? 'Candidature spontanée' : 'Annonce'}</div>
                    <h1>{offer.title || 'Sans titre'}</h1>
                    <p className="paper-sub">{[offer.company, offer.location, offer.contract].filter(Boolean).join(' · ')}</p>
                    <p className="paper-pay">
                      <Pay offer={offer} />
                      {offer.salary ? <span className="paper-raw"> ({offer.salary})</span> : null}
                    </p>
                    {offer.url && <p className="paper-url">{offer.url}</p>}
                    {marks && all && (
                      <p className="paper-legend">
                        <mark className="hl-ok">dans ton CV ou tes compétences</mark> <mark className="hl-ko">absent</mark>
                      </p>
                    )}
                  </>
                )}
                <div className={`paper-text${i ? ' cont' : ''}`}>
                  <Marked text={pg} marks={all ? marks ?? null : null} />
                </div>
                {pages.length > 1 && <span className="paper-folio">{i + 1} / {pages.length}</span>}
              </>
            ) : (
              <>
                <div className="paper-kicker">Échanges</div>
                <h1>{offer.company ?? offer.title}</h1>
                <p className="paper-sub">Envoi, accusés de réception, réponses et relances</p>
                <Timeline offer={offer} />
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Document complet, toutes ses pages, pour l'aperçu. */
function FullDoc({ doc, width }: { doc: AnyDoc; width: number }) {
  const size = PAGE_SIZES[doc.style.pageFormat] ?? PAGE_SIZES.A4
  return (
    <div className="fo-fulldoc" style={{ zoom: width / size.w }}>
      <AnyDocView doc={doc} />
    </div>
  )
}

function PieceContent({ piece, offer, width, full, marks }: { piece: Piece; offer: Offer; width: number; full?: boolean; marks?: Marks }) {
  if (piece.doc) return full ? <FullDoc doc={piece.doc} width={width} /> : <DocThumb doc={piece.doc} width={width} />
  return <Paper offer={offer} kind={piece.kind === 'mail' ? 'mail' : 'offer'} width={width} marks={marks} all={full} />
}

/* ---------- Le dossier ouvert ---------- */

const STEP = 46 // décalage des gradins
const VIS = 150 // part visible de la pièce de devant
const FRONT = 220 // hauteur du rabat

export function FolderOpen({
  offer,
  docs,
  next,
  origin: origin0,
  onClose,
  onEditOffer,
  onDetails,
  initialPiece,
  look,
  actions,
  actionsEnd,
  titleExtra,
  scoreNote,
  markWith,
  markSkills,
}: {
  offer: Offer
  docs: AnyDoc[]
  next: string
  origin: HTMLElement | null
  onClose: () => void
  onEditOffer: () => void
  onDetails: () => void
  /** retour de l'éditeur : rouvrir directement l'aperçu de cette pièce */
  initialPiece?: string
  look?: FolderLook
  /** boutons de la face du dossier (à la place de « Fiche détaillée ») */
  actions?: ReactNode
  /** boutons posés à droite, à côté du logo */
  actionsEnd?: ReactNode
  /** à côté de l'intitulé (fiche métier) */
  titleExtra?: ReactNode
  /** sous la note : ce qui l'explique (critères de la vue Liste) */
  scoreNote?: ReactNode
  /** compétences ajoutées au profil de recherche de l'annonce (surlignées comme acquises) */
  markSkills?: string[]
  /** CV auquel comparer l'annonce quand le dossier n'en contient pas (page Annonces : CV de référence le plus proche) */
  markWith?: ResumeDoc
}) {
  const navigate = useNavigate()
  const pieces = useMemo(() => look?.pieces ?? piecesOf(offer, docs), [offer, docs, look?.pieces])
  const profile = useDocs((s) => s.watch.profile)
  // compétences ajoutées : celles du profil de l'annonce si on le connaît, sinon celles de tous les profils
  const extra = useMemo(() => (markSkills ?? (profile?.tracks ?? []).flatMap((t) => t.skills ?? [])), [markSkills, profile])
  const marks = useMarks(offer, docs, markWith, extra)
  const frontRef = useRef<HTMLDivElement>(null)
  const binRef = useRef<HTMLDivElement>(null)
  // enregistrer la pièce affichée en PDF : CV et lettre comme dans l'éditeur, annonce et échanges tels qu'ils sont sur la feuille
  const docPrint = usePrintMany()
  const [paperPrint, setPaperPrint] = useState<'offer' | 'mail' | null>(null)
  useEffect(() => {
    if (!paperPrint) return
    let cancelled = false
    const done = () => {
      setPaperPrint(null)
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    ;(async () => {
      await document.fonts?.ready
      await new Promise((r) => setTimeout(r, 300))
      if (!cancelled) printDocument([paperPrint === 'mail' ? 'Échanges' : 'Annonce', offer.title, offer.company].filter(Boolean).join(' - '), 'A4')
    })()
    return () => {
      cancelled = true
      window.removeEventListener('afterprint', done)
    }
  }, [paperPrint]) // eslint-disable-line react-hooks/exhaustive-deps
  const savePdf = (p: Piece) => (p.doc ? docPrint.print([p.doc]) : setPaperPrint(p.kind === 'mail' ? 'mail' : 'offer'))
  const n = pieces.length
  const t = look?.tint ?? tintOf(offer)
  const best0 = useBestScore(offer, docs)
  const best = look && 'score' in look ? look.score : best0
  const vw = typeof window === 'undefined' ? 1400 : window.innerWidth
  const vh = typeof window === 'undefined' ? 900 : window.innerHeight
  const FW = Math.min(900, vw - 64)
  const LW = FW - 48 // pièce couchée : presque la largeur du dossier
  const LH = Math.round(LW / A4)
  const FH = 40 + (n - 1) * STEP + VIS + FRONT
  const PH = Math.round(Math.min(vh * 0.86, 1123))
  const PW = Math.round(PH / A4)

  const folderRef = useRef<HTMLDivElement>(null)
  const backdropRef = useRef<HTMLDivElement>(null)
  const pieceRefs = useRef<(HTMLDivElement | null)[]>([])
  const pvRef = useRef<HTMLDivElement>(null)
  const [exploded, setExploded] = useState(false)
  const [fan, setFan] = useState<{ x: number; y: number; r: number; s: number }[]>([])
  const start = initialPiece ? pieces.findIndex((p) => p.key === initialPiece) : -1
  const [pv, setPv] = useState<number | null>(start >= 0 ? start : null)
  const [away, setAway] = useState<number | null>(start >= 0 ? start : null) // pièce sortie du dossier
  const [trashing, setTrashing] = useState(false)
  // pages de la pièce en aperçu : elles se posent l'une sur l'autre à la molette
  const [pg, setPg] = useState(0)
  const [pgCount, setPgCount] = useState(1)
  const wheelAcc = useRef(0)
  const wheelLock = useRef(0)
  useEffect(() => setPg(0), [pv])
  useLayoutEffect(() => {
    const el = pvRef.current?.querySelector<HTMLElement>('.fo-pv-scroll')
    if (!el) return
    const pages = [...el.querySelectorAll<HTMLElement>('.cv-page, .paper-box')]
    if (pages.length !== pgCount) setPgCount(pages.length || 1)
    el.classList.toggle('deck', pages.length > 1)
    pages.forEach((p, i) => {
      p.style.zIndex = String(i + 1)
      // les pages déjà lues restent dessous, leur bord dépasse en haut comme une pile
      p.style.transform = i < pg ? `translateY(${i * 9}px) scale(${1 - (pg - i) * 0.025})` : i === pg ? `translateY(${i * 9}px)` : 'translateY(104%) rotate(1.6deg)'
      p.style.filter = i < pg ? 'brightness(0.86)' : ''
    })
  })
  const turn = (dir: number) => {
    setPg((v) => Math.max(0, Math.min(pgCount - 1, v + dir)))
  }
  const onDeckWheel = (e: React.WheelEvent) => {
    if (pgCount < 2) return
    const now = Date.now()
    if (now < wheelLock.current) return
    wheelAcc.current += e.deltaY
    if (Math.abs(wheelAcc.current) > 50) {
      turn(wheelAcc.current > 0 ? 1 : -1)
      wheelAcc.current = 0
      wheelLock.current = now + 520
    }
  }
  const [leaving, setLeaving] = useState<{ i: number; dir: number; k: number } | null>(null)
  const closing = useRef(false)
  const busy = useRef(false)

  // ouverture : la chemise vient de la grille, les pièces remontent l'une après l'autre
  const origin = origin0
  useLayoutEffect(() => {
    document.body.style.overflow = 'hidden'
    const f = folderRef.current
    if (f && !reduced() && start >= 0) {
      // retour de l'éditeur : on part du fond de l'éditeur, le dossier et les autres dossiers réapparaissent
      const bg = document.documentElement.dataset.theme === 'dark' ? '#16181d' : '#dfe3e8'
      backdropRef.current?.animate([{ background: bg, opacity: 1 }, { background: bg, opacity: 1, offset: 0.35 }, {}], { duration: 900, easing: 'ease-in-out' })
      f.animate([{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 0, offset: 0.35, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 820, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
      document.querySelectorAll<HTMLElement>('.fo-bar, .fo-arrow, .fo-count, .fo-trash').forEach((x) =>
        x.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: 800, easing: 'ease-out' }),
      )
    } else if (f && origin && !reduced()) {
      const a = origin.getBoundingClientRect()
      const b = f.getBoundingClientRect()
      origin.style.visibility = 'hidden'
      // le carton se soulève (léger basculement en profondeur) et vient au centre
      f.animate(
        [
          { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`, transformOrigin: '0 0' },
          { offset: 0.45, transform: `translate(${(a.left - b.left) * 0.35}px, ${(a.top - b.top) * 0.35 - 30}px) scale(${0.65 + (a.width / b.width) * 0.35}) perspective(1600px) rotateX(9deg)`, transformOrigin: '0 0' },
          { transform: 'none', transformOrigin: '0 0' },
        ],
        { duration: 760, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      )
      // le rabat s'ouvre comme une charnière, avec un léger rebond du carton
      frontRef.current?.animate(
        [
          { transform: 'perspective(1200px) rotateX(0deg)' },
          { offset: 0.55, transform: 'perspective(1200px) rotateX(-16deg)' },
          { offset: 0.8, transform: 'perspective(1200px) rotateX(-4deg)' },
          { transform: 'perspective(1200px) rotateX(-7deg)' },
        ],
        { duration: 900, delay: 120, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)', fill: 'backwards' },
      )
      backdropRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
      pieceRefs.current.forEach((el, i) =>
        el?.animate(
          [
            { transform: `translateY(${LH * 0.75}px) perspective(1000px) rotateX(-14deg)` },
            { offset: 0.7, transform: 'translateY(-10px) perspective(1000px) rotateX(3deg)' },
            { transform: 'none' },
          ],
          { duration: 820, easing: 'cubic-bezier(0.25, 1, 0.4, 1)', delay: 220 + i * 70, fill: 'backwards' },
        ),
      )
    }
    return () => {
      document.body.style.overflow = ''
      if (origin) origin.style.visibility = ''
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const close = useCallback(() => {
    if (closing.current) return
    closing.current = true
    const f = folderRef.current
    const origin = origin0 ?? document.querySelector<HTMLElement>(`.fd[data-offer="${CSS.escape(offer.id)}"]`)
    const done = () => {
      if (origin) {
        origin.style.visibility = ''
        if (!reduced()) origin.animate([{ transform: 'scale(1.03)' }, { transform: 'none' }], { duration: 420, easing: SPRING.ease })
      }
      onClose()
    }
    if (!f || reduced()) return done()
    pieceRefs.current.forEach((el) => el?.animate([{ transform: 'none' }, { transform: `translateY(${LH * 0.6}px)` }], { duration: 220, easing: 'ease-in', fill: 'forwards' }))
    backdropRef.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: 80, easing: 'ease-in', fill: 'forwards' })
    const r = origin?.isConnected ? origin.getBoundingClientRect() : null
    const b = f.getBoundingClientRect()
    const to = r && r.width ? `translate(${r.left - b.left}px, ${r.top - b.top}px) scale(${r.width / b.width}, ${r.height / b.height})` : 'translateY(40px) scale(0.92)'
    f.animate([{ transform: 'none', transformOrigin: '0 0', opacity: 1 }, { transform: to, transformOrigin: '0 0', opacity: r ? 1 : 0 }], { duration: 360, delay: 120, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }).finished.then(done, done)
  }, [origin0, onClose, LH, offer.id])

  /* ---- vue éclatée : toutes les pièces debout, en éventail au-dessus du dossier ---- */
  const explode = (on: boolean) => {
    if (on) {
      const box = pieceRefs.current[0]?.parentElement?.getBoundingClientRect()
      if (!box) return
      const room = box.top - 24 // place au-dessus du dossier
      const s = Math.max(0.28, Math.min(0.62, (room + 60) / LW, (vw - 80) / n / LH))
      const gap = Math.min(LH * s + 22, (vw - 80) / n)
      setFan(
        pieces.map((_, j) => {
          const c = j - (n - 1) / 2
          const top = (n - 1 - j) * STEP
          return { x: c * gap, y: -room / 2 + 20 - (top + LH / 2) + Math.abs(c) * 14, r: c * 3.5, s }
        }),
      )
    }
    setExploded(on)
  }

  /* ---- aperçu : la pièce sort, pivote et zoome ; retour à sa place à la fermeture ---- */
  const flight = (i: number) => {
    const src = pieceRefs.current[i]?.querySelector<HTMLElement>('.fo-page')
    const el = pvRef.current
    if (!src || !el) return null
    const a = src.getBoundingClientRect()
    const b = el.getBoundingClientRect()
    const dx = a.left + a.width / 2 - (b.left + b.width / 2)
    const dy = a.top + a.height / 2 - (b.top + b.height / 2)
    if (exploded && fan[i]) {
      const s = a.height / b.height
      return [
        { transform: `translate(${dx}px, ${dy}px) rotate(${fan[i].r}deg) scale(${s})`, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' },
        { offset: 0.72, transform: 'translate(0, -8px) rotate(0.8deg) scale(1.012)', easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
        { transform: 'none' },
      ]
    }
    const s = a.width / b.height // couchée : sa largeur à l'écran est la hauteur de la page
    const lift = a.height * 0.62
    // la feuille est tirée par le haut : elle fléchit (bascule en profondeur) en sortant, puis se détend à plat
    return [
      { transform: `translate(${dx}px, ${dy}px) perspective(1400px) rotate(-90deg) scale(${s}) rotateY(0deg)`, easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
      { offset: 0.28, transform: `translate(${dx}px, ${dy - lift}px) perspective(1400px) rotate(-90deg) scale(${s * 1.03}) rotateY(-16deg)`, easing: 'cubic-bezier(0.3, 0.5, 0.3, 1)' },
      { offset: 0.6, transform: `translate(${dx * 0.25}px, ${dy * 0.2 - 40}px) perspective(1400px) rotate(-22deg) scale(0.86) rotateY(-8deg) rotateX(6deg)`, easing: 'cubic-bezier(0.3, 0.6, 0.3, 1)' },
      { offset: 0.84, transform: 'translate(0, -8px) perspective(1400px) rotate(1.2deg) scale(1.012) rotateX(-2deg)', easing: 'cubic-bezier(0.35, 0, 0.3, 1)' },
      { transform: 'none' },
    ]
  }
  const openPiece = (i: number) => {
    if (busy.current || pv !== null) return
    setPv(i)
    setAway(i)
  }
  useLayoutEffect(() => {
    if (pv === null || leaving || !pvRef.current || reduced()) return
    if (start >= 0 && pv === start && !pvRef.current.dataset.flown) {
      // retour de l'éditeur : l'aperçu réapparaît sans quitter le dossier
      pvRef.current.dataset.flown = String(pv)
      // retour de l'éditeur : la feuille dézoome de sa place dans l'éditeur jusqu'à l'aperçu
      const b = pvRef.current.getBoundingClientRect()
      const t = editorPageRect()
      const k = t.width / b.width
      const dx = t.left + t.width / 2 - (b.left + b.width / 2)
      const dy = t.top + (b.height * k) / 2 - (b.top + b.height / 2)
      pvRef.current.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})`, borderRadius: '0px' }, { transform: 'none', borderRadius: '8px' }], { duration: 640, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' })
      return
    }
    if (pvRef.current.dataset.flown === String(pv)) return
    pvRef.current.dataset.flown = String(pv)
    const kf = flight(pv)
    if (!kf) return
    busy.current = true
    const dur = exploded ? 680 : 1050
    foldWith(pvRef.current, dur, exploded, false)
    pvRef.current.animate(kf as Keyframe[], { duration: dur }).finished.finally(() => (busy.current = false))
  }, [pv]) // eslint-disable-line react-hooks/exhaustive-deps

  const unpreview = () => {
    if (pv === null || busy.current) return
    const i = pv
    const el = pvRef.current
    const done = () => {
      setPv(null)
      setAway(null)
      const p = pieceRefs.current[i]
      if (p && !reduced()) p.animate([{ translate: '0 -18px' }, { translate: '0 0' }], { duration: BOUNCE_MS, easing: SPRING.ease })
    }
    const kf = el && !reduced() ? flight(i) : null
    if (!el || !kf) return done()
    busy.current = true
    foldWith(el, exploded ? 560 : 820, exploded, true)
    const anim = el.animate(kf as Keyframe[], { duration: exploded ? 560 : 820, fill: 'both' })
    anim.reverse()
    anim.finished.then(done, done).finally(() => (busy.current = false))
  }

  const go = (dir: 1 | -1) => {
    if (pv === null || busy.current) return
    const nextI = (pv + dir + n) % n
    setLeaving({ i: pv, dir, k: Date.now() })
    setPv(nextI)
    setAway(nextI)
  }
  // feuilleter : la pièce courante glisse sur le côté, la suivante arrive de l'autre côté
  useLayoutEffect(() => {
    if (!leaving || !pvRef.current) return
    pvRef.current.dataset.flown = String(pv)
    if (reduced()) return
    pvRef.current.animate(
      [
        { transform: `translateX(${leaving.dir * 62}vw) rotate(${leaving.dir * 7}deg)`, opacity: 0.4 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: SPRING.ms + 120, easing: SPRING.ease },
    )
  }, [leaving?.k]) // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- jeter un document : il se froisse, se met en boule et part à la corbeille ---- */
  const trash = async (p: Piece) => {
    if (!p.doc || busy.current || trashing) return
    if (!(await confirmAction(`Jeter « ${p.doc.name} » ? Le document est supprimé définitivement.`, 'Jeter'))) return
    const el = pvRef.current
    const bin = binRef.current
    const finish = () => {
      useDocs.getState().remove(p.doc!.id)
      toast.ok(`« ${p.doc!.name} » est à la corbeille`)
      setTrashing(false)
      setPv(null)
      setAway(null)
    }
    setTrashing(true)
    if (!el || !bin || reduced()) return finish()
    busy.current = true
    const a = el.getBoundingClientRect()
    const b = bin.getBoundingClientRect()
    const bx = b.left + b.width / 2 - (a.left + a.width / 2)
    const by = b.top + b.height / 2 - (a.top + a.height / 2)
    const sheet = 'polygon(0% 0%, 25% 0%, 50% 0%, 75% 0%, 100% 0%, 100% 25%, 100% 50%, 100% 75%, 100% 100%, 75% 100%, 50% 100%, 25% 100%, 0% 100%, 0% 75%, 0% 50%, 0% 25%)'
    const crumpled = 'polygon(8% 14%, 30% 4%, 52% 12%, 72% 2%, 94% 16%, 86% 34%, 98% 54%, 88% 72%, 92% 92%, 70% 86%, 50% 98%, 28% 88%, 6% 94%, 14% 72%, 2% 50%, 12% 30%)'
    const ball = 'polygon(30% 6%, 46% 2%, 62% 6%, 78% 12%, 92% 28%, 96% 46%, 94% 62%, 86% 80%, 70% 92%, 52% 98%, 34% 94%, 18% 86%, 6% 70%, 2% 52%, 6% 34%, 16% 18%)'
    el.querySelector('.fo-crinkle')?.animate([{ opacity: 0 }, { opacity: 0.9, offset: 0.45 }, { opacity: 1 }], { duration: 1500, fill: 'forwards' })
    bin.animate([{ opacity: 0, transform: 'translateY(30px) scale(0.8)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: SPRING.ease, fill: 'forwards' })
    bin.querySelector('.fo-bin-lid')?.animate(
      [{ transform: 'rotate(0)' }, { transform: 'rotate(-38deg)', offset: 0.25 }, { transform: 'rotate(-38deg)', offset: 0.82 }, { transform: 'rotate(0)' }],
      { duration: 1700, easing: 'ease-in-out' },
    )
    el.animate(
      [
        { transform: 'none', clipPath: sheet, filter: 'brightness(1)' },
        { offset: 0.16, transform: 'scale(0.94) rotate(-2deg) skew(3deg, -2deg)', clipPath: sheet },
        { offset: 0.32, transform: 'scale(0.7) rotate(6deg) skew(-7deg, 4deg)', clipPath: crumpled, filter: 'brightness(0.92)' },
        { offset: 0.46, transform: 'scale(0.36) rotate(-24deg) skew(5deg, -3deg)', clipPath: ball, filter: 'brightness(0.85)' },
        { offset: 0.56, transform: 'scale(0.22) rotate(40deg)', clipPath: ball },
        { offset: 0.78, transform: `translate(${bx * 0.55}px, ${by * 0.55 - 220}px) scale(0.16) rotate(260deg)`, clipPath: ball, easing: 'cubic-bezier(0.5, 0, 0.8, 0.6)' },
        { transform: `translate(${bx}px, ${by}px) scale(0.07) rotate(420deg)`, clipPath: ball, filter: 'brightness(0.8)', opacity: 0.9 },
      ],
      { duration: 1550, easing: 'cubic-bezier(0.4, 0, 0.3, 1)', fill: 'forwards' },
    ).finished.then(() => {
      bin.animate([{ transform: 'none' }, { transform: 'translateY(4px) scale(1.06, 0.94)' }, { transform: 'none' }, { opacity: 0 }], { duration: 650, easing: 'ease-out', fill: 'forwards' })
      busy.current = false
      setTimeout(finish, 250)
    })
  }

  const edit = (p: Piece) => {
    if (p.doc) {
      // au retour de l'éditeur, on retrouve le dossier ouvert sur cet aperçu
      try {
        sessionStorage.setItem('resume-folder-return', JSON.stringify({ offer: offer.id, piece: p.key }))
      } catch {
        /* ignore */
      }
      const go2 = () => navigate(openPath(p.doc!))
      const el = pvRef.current
      if (!el || reduced()) return go2()
      busy.current = true
      setPg(0)
      // la feuille glisse et grandit jusqu'à sa place dans l'éditeur ; le dossier et le fond s'effacent
      const a = el.getBoundingClientRect()
      const t = editorPageRect()
      const k = t.width / a.width
      const dx = t.left + t.width / 2 - (a.left + a.width / 2)
      const dy = t.top + (a.height * k) / 2 - (a.top + a.height / 2)
      el.querySelector('.fo-pv-scroll')?.classList.add('to-editor')
      el.animate([{ transform: 'none', borderRadius: '8px' }, { transform: `translate(${dx}px, ${dy}px) scale(${k})`, borderRadius: '0px', boxShadow: '0 2px 12px rgba(0,0,0,0.16)' }], {
        duration: 620,
        easing: 'cubic-bezier(0.65, 0, 0.25, 1)',
        fill: 'forwards',
      })
      const root = el.closest('.fo-root') as HTMLElement | null
      root?.classList.add('to-editor')
      try {
        sessionStorage.setItem('resume-editor-enter', '1')
      } catch {
        /* ignore */
      }
      setTimeout(go2, 600)
    }
    else if (p.kind === 'offer') onEditOffer()
    else onDetails()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.modal-backdrop')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (pv !== null) unpreview()
        else close()
      } else if (pv !== null && (e.key === 'ArrowDown' || e.key === 'PageDown')) {
        e.preventDefault()
        turn(1)
      } else if (pv !== null && (e.key === 'ArrowUp' || e.key === 'PageUp')) {
        e.preventDefault()
        turn(-1)
      } else if (pv !== null && e.key === 'ArrowRight') go(1)
      else if (pv !== null && e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const cur = pv !== null ? pieces[pv] : null
  return createPortal(
    <div className="fo-root">
      <div className="fo-backdrop" ref={backdropRef} onClick={() => (pv !== null ? unpreview() : close())} />
      <div className="fo-bar">
        <button className={`btn${exploded ? ' primary' : ''}`} onClick={() => explode(!exploded)} aria-pressed={exploded}>
          {exploded ? <PanelTopOpen size={15} /> : <Layers size={15} />} {exploded ? 'Ranger les pièces' : 'Vue éclatée'}
        </button>
        <button className="fo-x" onClick={close} aria-label="Fermer le dossier" title="Fermer (Échap)">
          <X size={18} />
        </button>
      </div>
      <div className="fo-folder" ref={folderRef} style={{ width: FW, height: FH, '--fd-tab': t.tab, '--fd-tab-ink': t.ink } as React.CSSProperties}>
        <span className="fo-tab">{look?.label ?? JOB_STATUS[offer.status ?? 'todo']}</span>
        <span className="fo-back" />
        <div className={`fo-pieces${exploded ? ' exploded' : ''}`} style={{ width: LW, height: FH - 40 }}>
          {pieces.map((p, j) => {
            const f = exploded ? fan[j] : undefined
            return (
              <div
                key={p.key}
                ref={(el) => {
                  pieceRefs.current[j] = el
                }}
                className={`fo-piece${away === j ? ' away' : ''}`}
                style={{
                  width: LW,
                  height: LH,
                  top: (n - 1 - j) * STEP,
                  zIndex: n - j,
                  transform: f ? `translate(${f.x}px, ${f.y}px) rotate(${f.r}deg) scale(${f.s})` : undefined,
                  transitionDelay: `${(exploded ? j : n - 1 - j) * 45}ms`,
                }}
              >
                <button className="fo-hit" onClick={() => openPiece(j)} aria-label={`Voir : ${p.label}`}>
                  <span className="fo-page" style={{ width: LH, height: LW, left: (LW - LH) / 2, top: (LH - LW) / 2, transform: f ? 'none' : 'rotate(-90deg)', transitionDelay: `${(exploded ? j : n - 1 - j) * 45}ms` }}>
                    <PieceContent piece={p} offer={offer} width={LH} />
                  </span>
                  <span className="fo-label" style={{ background: p.color }}>
                    {p.label}
                  </span>
                </button>
              </div>
            )
          })}
        </div>
        <div className="fo-front" ref={frontRef} style={{ minHeight: FRONT }}>
          <div className="fd-top">
            <div className="fo-head-l">
              <div className="fo-title">
                {offer.title || 'Sans titre'}
                {titleExtra}
              </div>
              <div className="fo-sub">
                {offer.url ? (
                  <a className="fo-company-link" href={offer.url} target="_blank" rel="noreferrer" title="Ouvrir l'annonce sur le site (pour copier son texte)">
                    {offer.company ?? 'Entreprise non renseignée'}
                    <ExternalLink size={12} />
                  </a>
                ) : (
                  offer.company ?? 'Entreprise non renseignée'
                )}
                {offer.location ? ` · ${offer.location}` : ''} · <Pay offer={offer} />
              </div>
            </div>
            {best !== undefined && (
              <div className="fo-score">
                <ScoreRing value={best} size={58} kind={look?.scoreKind} provisional={look?.provisional} />
                {scoreNote && <div className="fo-why">{scoreNote}</div>}
              </div>
            )}
          </div>
          <div className="fo-foot">
            <span className="fd-logo big">
              <OfferLogo offer={offer} size={36} />
            </span>
            <span className="fo-next">{next}</span>
            {actions ?? (
              <button className="fo-chip" onClick={onDetails}>
                Fiche détaillée
              </button>
            )}
            {actionsEnd && <span className="fo-icons end">{actionsEnd}</span>}
          </div>
        </div>
      </div>
      {cur && pv !== null && (
        <div className="fo-pv-layer">
          <div className="fo-pv-catch" onClick={unpreview} />
          <button className="fo-arrow left" style={{ left: `calc(50% - ${PW / 2 + 84}px)` }} onClick={() => go(-1)} aria-label="Pièce précédente" title="Pièce précédente (←)">
            <ChevronLeft size={24} />
          </button>
          {leaving && pieces[leaving.i] && <Leaving key={leaving.k} dir={leaving.dir} onDone={() => setLeaving(null)} w={PW} h={PH}>
            <PieceContent piece={pieces[leaving.i]} offer={offer} width={PW} full marks={marks} />
          </Leaving>}
          <div ref={pvRef} key="pv" className="fo-pv" style={{ width: PW, height: PH }} onWheel={onDeckWheel} onClick={() => !trashing && edit(cur)} role="button" tabIndex={0} aria-label={`Modifier : ${cur.label}`}>
            <div className="fo-pv-scroll">
              <PieceContent piece={cur} offer={offer} width={PW} full marks={marks} />
            </div>
            {pgCount > 1 && (
              <span className="fo-dots" onClick={(e) => e.stopPropagation()}>
                {Array.from({ length: pgCount }, (_, i) => (
                  <button key={i} className={i === pg ? 'on' : ''} onClick={() => setPg(i)} aria-label={`Page ${i + 1}`} />
                ))}
              </span>
            )}
            <span className="fo-fold" />
            <span className="fo-crinkle" />
            {!trashing && <span className="fo-edit">{cur.doc ? 'Ouvrir dans l’éditeur' : cur.kind === 'offer' ? "Modifier l'annonce" : 'Voir la fiche détaillée'}</span>}
          </div>
          {docPrint.portal}
          {paperPrint &&
            createPortal(
              <div className="print-portal print-paper">
                <Paper offer={offer} kind={paperPrint} width={794} all />
              </div>,
              document.body,
            )}
          {/* outils de la pièce : à droite du document, alignés sur son haut (loin de la flèche suivante) */}
          <div className="fo-pv-tools" style={{ left: `calc(50% + ${PW / 2 + 18}px)`, top: `calc(50% - ${PH / 2}px)` }}>
            {!trashing && (cur.doc || cur.kind === 'offer' || cur.kind === 'mail') && (
              <button className={`fo-pdf${cur.doc ? '' : ' alone'}`} onClick={() => savePdf(cur)} title="Enregistrer en PDF" aria-label="Enregistrer en PDF">
                <FileDown size={17} />
              </button>
            )}
            {cur.doc && !trashing && (
              <button className="fo-trash" onClick={() => trash(cur)} title="Jeter ce document" aria-label="Jeter ce document">
                <Trash2 size={17} />
              </button>
            )}
          </div>
          <div className="fo-bin" ref={binRef} aria-hidden="true" style={{ left: `calc(50% + ${PW / 2 + 6}px)`, top: `calc(50% - ${PH / 2 - 120}px)` }}>
            <span className="fo-bin-lid" />
            <span className="fo-bin-body" />
          </div>
          <button className="fo-arrow right" style={{ right: `calc(50% - ${PW / 2 + 84}px)` }} onClick={() => go(1)} aria-label="Pièce suivante" title="Pièce suivante (→)">
            <ChevronRight size={24} />
          </button>
          <span className="fo-count">
            <b style={{ color: cur.color }}>{cur.label}</b> · {pv + 1} / {n}
            {pgCount > 1 ? ` · page ${pg + 1} / ${pgCount}` : ''}
          </span>
        </div>
      )}
    </div>,
    document.body,
  )
}

const BOUNCE_MS = 520

/** Ombre qui suit le pli : une bande sombre puis claire glisse sur la feuille pendant qu'elle fléchit. */
function foldWith(el: HTMLElement, duration: number, flat: boolean, back: boolean) {
  const f = el.querySelector<HTMLElement>('.fo-fold')
  if (!f) return
  const kf: Keyframe[] = flat
    ? [
        { opacity: 0, backgroundPosition: '50% 0%' },
        { offset: 0.35, opacity: 0.55, backgroundPosition: '50% 35%' },
        { opacity: 0, backgroundPosition: '50% 100%' },
      ]
    : [
        { opacity: 0, backgroundPosition: '50% 0%' },
        { offset: 0.2, opacity: 0.95, backgroundPosition: '50% 18%' },
        { offset: 0.45, opacity: 0.8, backgroundPosition: '50% 46%' },
        { offset: 0.72, opacity: 0.45, backgroundPosition: '50% 78%' },
        { opacity: 0, backgroundPosition: '50% 100%' },
      ]
  const a = f.animate(kf, { duration, easing: 'linear', fill: 'both' })
  if (back) a.reverse()
}

/** Pièce qui s'en va de côté quand on feuillette. */
function Leaving({ dir, onDone, children, w, h }: { dir: number; onDone: () => void; children: ReactNode; w: number; h: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || reduced()) return onDone()
    el.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translateX(${-dir * 62}vw) rotate(${-dir * 7}deg)`, opacity: 0.3 },
      ],
      { duration: 420, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' },
    ).finished.then(onDone, onDone)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className="fo-pv leaving" style={{ width: w, height: h }}>
      <div className="fo-pv-scroll">{children}</div>
    </div>
  )
}

/* ---------- Plan de travail : les dossiers regroupés par statut ---------- */

export interface BoardGroup<T extends { id: string } = Offer> {
  id: string
  title: string
  sub: string
  items: T[]
  /** zones qui partagent une colonne : posées l'une sous l'autre (identifiant de la première) */
  column?: string
}

const ZMIN = 0.3
const ZMAX = 1.6

/** Plan libre façon Figma : molette pour zoomer autour du pointeur, clic molette ou glisser sur le fond pour se déplacer. */
export function FolderBoard<T extends { id: string }>({
  groups,
  card,
  tabOf,
  overlay,
  overlayBottom,
  emptyText,
  defaultFolded = ['done'],
  storeKey = 'resume-board',
}: {
  groups: BoardGroup<T>[]
  /** la chemise d'un élément */
  card: (item: T) => ReactNode
  /** couleur d'onglet d'un élément (pile des zones repliées) */
  tabOf: (item: T) => string
  /** barre d'outils posée en surimpression en haut du plan */
  overlay?: ReactNode
  /** outils posés en bas à gauche du plan (sélection, actions groupées) */
  overlayBottom?: ReactNode
  /** message du plan vide */
  emptyText?: string
  defaultFolded?: string[]
  storeKey?: string
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  // le plan occupe toute la hauteur jusqu'au bas de la fenêtre
  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    const size = () => {
      const top = el.getBoundingClientRect().top + window.scrollY
      let h = Math.max(420, window.innerHeight - top - 14)
      el.style.height = `${h}px`
      // marges de la page sous le plan : on les retire pour qu'il touche le bas sans faire défiler
      const over = document.documentElement.scrollHeight - window.innerHeight
      if (over > 0) {
        h = Math.max(420, h - over)
        el.style.height = `${h}px`
      }
    }
    size()
    window.addEventListener('resize', size)
    return () => window.removeEventListener('resize', size)
  }, [])
  const innerRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<{ z: number; x: number; y: number } | null>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`${storeKey}-view2`) ?? 'null')
    } catch {
      return null
    }
  })
  const [drag, setDrag] = useState<{ sx: number; sy: number; x: number; y: number; moved: boolean } | null>(null)
  // zones repliées (Refusées l'est par défaut)
  const [folded, setFolded] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(`${storeKey}-folded`) ?? JSON.stringify(defaultFolded)))
    } catch {
      return new Set(defaultFolded)
    }
  })
  const toggleFold = (id: string) =>
    setFolded((f) => {
      const n = new Set(f)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      try {
        localStorage.setItem(`${storeKey}-folded`, JSON.stringify([...n]))
      } catch {
        /* ignore */
      }
      return n
    })
  // transition douce quand la vue change d'elle-même (cadrer une zone, tout afficher)
  const [glide, setGlide] = useState(false)
  const glideTo = (v: { z: number; x: number; y: number }) => {
    setGlide(true)
    setView(v)
    setTimeout(() => setGlide(false), 650)
  }
  /* ---- zone mise en avant : elle prend toute la largeur, ses dossiers se réorganisent, on fait défiler ---- */
  const [focus, setFocus] = useState<string | null>(null)
  const focusRef = useRef<string | null>(null)
  focusRef.current = focus
  const fromRect = useRef<DOMRect | null>(null)
  const focusBox = useRef<HTMLDivElement>(null)
  const [cols, setCols] = useState(4)
  const moved = useRef(false)
  const focusZone = (el: HTMLElement, id: string) => {
    fromRect.current = el.getBoundingClientRect()
    setFocus(id)
  }
  // retour à toutes les candidatures : la zone rapetisse jusqu'à sa place dans le plan, les autres zones réapparaissent autour
  const [exiting, setExiting] = useState<string | null>(null)
  const unfocus = () => {
    const id = focusRef.current
    if (!id || exiting) return
    const box = boxRef.current
    const inner = innerRef.current
    const big = focusBox.current?.querySelector<HTMLElement>('.board-zone')
    const v = fitView()
    const done = () => {
      setFocus(null)
      setExiting(null)
    }
    if (!box || !inner || !big || !v || reduced()) {
      if (v) setView(v)
      return done()
    }
    setView(v)
    setExiting(id)
    requestAnimationFrame(() => {
      const sec = inner.querySelector<HTMLElement>(`.board-zone[data-zone="${id}"]`)
      const a = big.getBoundingClientRect()
      const r = box.getBoundingClientRect()
      if (!sec) return done()
      const t = { left: r.left + v.x + sec.offsetLeft * v.z, top: r.top + v.y + sec.offsetTop * v.z, width: sec.offsetWidth * v.z }
      const k = t.width / a.width
      big.animate(
        [
          { transform: 'none', transformOrigin: '0 0', opacity: 1 },
          { offset: 0.75, opacity: 1 },
          { transform: `translate(${t.left - a.left}px, ${t.top - a.top}px) scale(${k})`, transformOrigin: '0 0', opacity: 0 },
        ],
        { duration: 620, easing: 'cubic-bezier(0.5, 0, 0.2, 1)', fill: 'forwards' },
      )
      inner.querySelectorAll<HTMLElement>(`.board-zone:not([data-zone="${id}"])`).forEach((z, i) =>
        z.animate([{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 160 + i * 50, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }),
      )
      sec.animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], { duration: 620 })
      setTimeout(done, 620)
    })
  }
  useLayoutEffect(() => {
    const box = focusBox.current
    if (!focus || !box) return
    const measure = () => setCols(Math.max(1, Math.floor((box.clientWidth - 128 - 56 + 30) / 280)))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(box)
    const sec = box.querySelector<HTMLElement>('.board-zone')
    const a = fromRect.current
    if (sec && a && !reduced()) {
      const b = sec.getBoundingClientRect()
      sec.animate(
        [
          { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})`, transformOrigin: '0 0', opacity: 0.6 },
          { transform: 'none', transformOrigin: '0 0', opacity: 1 },
        ],
        { duration: 560, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      )
    }
    return () => ro.disconnect()
  }, [focus])
  useEffect(() => {
    if (!focus) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.fo-root, .modal-backdrop') && unfocus()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  /* ---- disposition : le nombre de lignes commun aux zones qui donne les chemises les plus grandes à l'écran ---- */
  const [rows, setRows] = useState(4)
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const ro = new ResizeObserver(() => setBoxSize({ w: box.clientWidth, h: box.clientHeight }))
    ro.observe(box)
    return () => ro.disconnect()
  }, [])
  const sizesKey = groups.map((g) => `${g.id}:${g.items.length}:${g.column ?? ''}`).join('|') + `/${[...folded].join(',')}`
  useLayoutEffect(() => {
    const box = boxRef.current
    const inner = innerRef.current
    if (!box || !inner || !boxSize.w) return
    // mesures réelles : chemise, écarts de la grille, cadre d'une zone, pile d'une zone repliée
    const card = inner.querySelector<HTMLElement>('.board-grid > *')
    const grid = inner.querySelector<HTMLElement>('.board-grid')
    const openZone = grid?.closest<HTMLElement>('.board-zone')
    const cs = grid ? getComputedStyle(grid) : null
    const cw = card?.offsetWidth || 250
    const ch = card?.offsetHeight || 200
    const gx = cs ? parseFloat(cs.columnGap) || 30 : 30
    const gy = cs ? parseFloat(cs.rowGap) || 46 : 46
    const padTop = cs ? parseFloat(cs.paddingTop) || 0 : 40
    const chromeW = openZone && grid ? openZone.offsetWidth - grid.offsetWidth : 58
    const chromeH = openZone && grid ? openZone.offsetHeight - grid.offsetHeight : 80
    const zoneGap = parseFloat(getComputedStyle(inner).columnGap) || 56
    const top = (barRef.current?.offsetHeight ?? 0) + 30
    const availW = boxSize.w - 48
    const availH = boxSize.h - top - 24
    const foldedSize = (id: string) => {
      const el = inner.querySelector<HTMLElement>(`.board-zone[data-zone="${id}"]`)
      return { w: el?.offsetWidth ?? 300, h: el?.offsetHeight ?? 260 }
    }
    const zoneSize = (g: BoardGroup<T>, r: number) => {
      if (folded.has(g.id)) return foldedSize(g.id)
      const n = Math.max(1, g.items.length)
      const c = Math.ceil(n / r)
      const rr = Math.ceil(n / c)
      return { w: chromeW + c * cw + (c - 1) * gx, h: chromeH + padTop + rr * ch + (rr - 1) * gy }
    }
    const maxN = Math.max(1, ...groups.filter((g) => !folded.has(g.id)).map((g) => g.items.length))
    let best = { r: rows, z: -1 }
    for (let r = 1; r <= Math.min(maxN, 12); r++) {
      // zones posées l'une sous l'autre dans une même colonne : largeur la plus grande, hauteurs additionnées
      const cols = new Map<string, { w: number; h: number }>()
      for (const g of groups) {
        const k = g.column && groups.some((x) => x.id === g.column) ? g.column : g.id
        const z = zoneSize(g, r)
        const c = cols.get(k)
        cols.set(k, c ? { w: Math.max(c.w, z.w), h: c.h + 28 + z.h } : z)
      }
      const list = [...cols.values()]
      const W = list.reduce((a, c) => a + c.w, 0) + zoneGap * Math.max(0, list.length - 1)
      const H = Math.max(...list.map((c) => c.h))
      const z = Math.min(1, availW / W, availH / H)
      // à lisibilité égale, la disposition la plus large (moins de lignes)
      if (z > best.z + 0.004) best = { r, z }
    }
    if (best.z > 0 && best.r !== rows) setRows(best.r)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sizesKey, boxSize.w, boxSize.h])
  const fitView = () => {
    const box = boxRef.current
    const inner = innerRef.current
    if (!box || !inner) return null
    const w = inner.offsetWidth
    const h = inner.offsetHeight
    const top = (barRef.current?.offsetHeight ?? 0) + 30
    const z = Math.max(ZMIN, Math.min(1, (box.clientWidth - 48) / w, (box.clientHeight - top - 24) / h))
    return { z, x: Math.max(24, (box.clientWidth - w * z) / 2), y: top }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fit = useCallback((animate?: boolean) => {
    const v = fitView()
    if (!v) return
    manual.current = false
    if (animate) glideTo(v)
    else setView(v)
  }, [])
  useLayoutEffect(() => {
    if (!view) fit()
  }, [view, fit])
  useEffect(() => {
    if (view)
      try {
        sessionStorage.setItem(`${storeKey}-view2`, JSON.stringify(view))
      } catch {
        /* ignore */
      }
  }, [view])

  // le plan suit la taille de la fenêtre tant qu'on ne l'a pas zoomé ou déplacé soi-même
  const manual = useRef(false)
  // le contenu change de taille (annonces notées, zones qui se remplissent) : recadrage tant qu'on n'a pas bougé le plan
  useEffect(() => {
    const inner = innerRef.current
    if (!inner) return
    let t = 0
    const ro = new ResizeObserver(() => {
      clearTimeout(t)
      t = window.setTimeout(() => !manual.current && !focusRef.current && fit(true), 120)
    })
    ro.observe(inner)
    return () => {
      ro.disconnect()
      clearTimeout(t)
    }
  }, [fit])
  // de nouvelles chemises arrivent (veille, ajout) : le plan se recadre pour toutes les montrer
  const total = groups.reduce((n, g) => n + g.items.length, 0)
  const prevTotal = useRef(total)
  useEffect(() => {
    const before = prevTotal.current
    prevTotal.current = total
    if (total <= before || focusRef.current) return
    const t = window.setTimeout(() => fit(true), 120)
    return () => clearTimeout(t)
  }, [total, fit])
  useEffect(() => {
    let t = 0
    const on = () => {
      clearTimeout(t)
      t = window.setTimeout(() => !manual.current && !focusRef.current && fit(), 80)
    }
    window.addEventListener('resize', on)
    return () => {
      window.removeEventListener('resize', on)
      clearTimeout(t)
    }
  }, [fit])
  const zoomAt = useCallback((f: number, mx: number, my: number) => {
    manual.current = true
    setView((v) => {
      if (!v) return v
      const z = Math.max(ZMIN, Math.min(ZMAX, v.z * f))
      const k = z / v.z
      return { z, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k }
    })
  }, [])
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (focusRef.current || (e.target as HTMLElement).closest('.board-tools, .board-bar')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      if (e.shiftKey) {
        manual.current = true
        return setView((v) => (v ? { ...v, x: v.x - (e.deltaY || e.deltaX) } : v))
      }
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      zoomAt(Math.exp(-d * 0.0015), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])
  useEffect(() => {
    if (!drag) return
    const move = (e: MouseEvent) => {
      const dx = e.clientX - drag.sx
      const dy = e.clientY - drag.sy
      if (!drag.moved && Math.hypot(dx, dy) > 3) {
        drag.moved = true
        manual.current = true
      }
      setView((v) => (v ? { ...v, x: drag.x + dx, y: drag.y + dy } : v))
    }
    const up = () => {
      moved.current = drag.moved
      setDrag(null)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
  }, [drag])

  const step = (f: number) => {
    const el = boxRef.current
    if (el) zoomAt(f, el.clientWidth / 2, el.clientHeight / 2)
  }

  const zone = (g: BoardGroup<T>, big: boolean) => {
    const isFolded = !big && folded.has(g.id)
    return (
      <section
        key={g.id}
        data-zone={big ? undefined : g.id}
        className={`board-zone oz-${g.id}${isFolded ? ' folded' : ''}${big ? ' big' : ''}`}
        onClick={(e) => {
          if (big || moved.current) return
          if ((e.target as HTMLElement).closest('.fd, .board-fold, .board-pile, .menu')) return
          focusZone(e.currentTarget, g.id)
        }}
        title={big ? undefined : 'Afficher cette zone'}
      >
        <header>
          <span className="board-zone-title">
            <span className="zone-dot" />
            <h3>{g.title}</h3>
            <span className="board-count">{g.items.length}</span>
          </span>
          {big ? (
            <button className="btn xs ghost" onClick={unfocus} title="Revoir toutes les candidatures (Échap)">
              Toutes les candidatures
            </button>
          ) : (
            <button className="icon-btn board-fold" onClick={() => toggleFold(g.id)} title={isFolded ? 'Déplier la zone' : 'Replier la zone'} aria-expanded={!isFolded}>
              <ChevronDown size={16} />
            </button>
          )}
        </header>
        <p className="board-sub">{g.sub}</p>
        {isFolded ? (
          <button className="board-pile" onClick={() => toggleFold(g.id)} title="Déplier la zone">
            {g.items.slice(0, 3).map((o, i) => (
              <span key={o.id} className="pile-folder" style={{ '--i': i, '--fd-tab': tabOf(o) } as React.CSSProperties} />
            ))}
            <span className="pile-label">
              {g.items.length} dossier{g.items.length > 1 ? 's' : ''}
            </span>
          </button>
        ) : (
          <div className="board-grid" style={{ '--cols': big ? cols : Math.max(1, Math.ceil(Math.max(1, g.items.length) / rows)) } as React.CSSProperties}>
            {g.items.map((o) => (
              <Fragment key={o.id}>{card(o)}</Fragment>
            ))}
          </div>
        )}
      </section>
    )
  }
  const focused = focus ? groups.find((g) => g.id === focus) : undefined

  return (
    <div
      ref={boxRef}
      className={`folder-board${drag?.moved ? ' dragging' : ''}${focused ? ' focused' : ''}`}
      onMouseDown={(e) => {
        moved.current = false
        if (!view || focus) return
        if ((e.target as HTMLElement).closest('.board-bar, .board-tools, .menu')) return
        const onFolder = (e.target as HTMLElement).closest('.fd, button, a, input')
        if (e.button === 1 || (e.button === 0 && !onFolder)) {
          e.preventDefault()
          setDrag({ sx: e.clientX, sy: e.clientY, x: view.x, y: view.y, moved: false })
        }
      }}
      onAuxClick={(e) => e.button === 1 && e.preventDefault()}
      onClick={(e) => {
        // clic à côté des zones (sans avoir déplacé le plan) : on revoit toutes les candidatures
        if (moved.current || focus) return
        const t = e.target as HTMLElement
        if (t.closest('.board-zone, .board-bar, .board-tools, .menu, .fd')) return
        fit(true)
      }}
    >
      <div ref={innerRef} className={`board-inner${glide ? ' glide-view' : ''}`} style={focused && !exiting ? { visibility: 'hidden' } : view ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` } : { visibility: 'hidden' }}>
        {groups
          .filter((g) => !g.column || !groups.some((x) => x.id === g.column))
          .map((g) => {
            const under = groups.filter((x) => x.column === g.id)
            return under.length ? (
              <div key={g.id} className="board-col">
                {zone(g, false)}
                {under.map((x) => zone(x, false))}
              </div>
            ) : (
              zone(g, false)
            )
          })}
      </div>
      {focused && (
        <div
          className="board-focus"
          ref={focusBox}
          style={{ paddingTop: (barRef.current?.offsetHeight ?? 0) + 30 }}
          onClick={(e) => {
            // clic dans la marge autour de la zone : retour à toutes les candidatures
            if (!(e.target as HTMLElement).closest('.board-zone')) unfocus()
          }}
        >
          {zone(focused, true)}
        </div>
      )}
      {!groups.length && <p className="board-empty">{emptyText ?? 'Aucune candidature pour cette recherche.'}</p>}
      {overlay && (
        <div className="board-bar" ref={barRef}>
          {overlay}
        </div>
      )}
      {overlayBottom && <div className="board-bar-bottom">{overlayBottom}</div>}
      <div className={`board-tools${focused ? ' hide-zoom' : ''}`}>
        <button className="icon-btn" onClick={() => step(1 / 1.2)} title="Dézoomer (molette)" aria-label="Dézoomer">
          −
        </button>
        <span>{Math.round((view?.z ?? 1) * 100)} %</span>
        <button className="icon-btn" onClick={() => step(1.2)} title="Zoomer (molette)" aria-label="Zoomer">
          +
        </button>
        <button className="btn xs ghost" onClick={() => (focused ? unfocus() : fit(true))} title="Tout afficher. Molette : zoom ; glisser sur le fond ou clic molette : se déplacer">
          Tout afficher
        </button>
      </div>
    </div>
  )
}

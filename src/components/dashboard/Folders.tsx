import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Layers, PanelTopOpen, X } from 'lucide-react'
import type { AnyDoc, Offer } from '../../types'
import { useDocs } from '../../store/documents'
import { JOB_STATUS } from '../../lib/offers'
import { payOf } from '../../lib/pay'
import { commuteOf } from '../../lib/commute'
import { reduced, SPRING, SOFT } from '../../lib/motion'
import { DocThumb } from '../DocThumb'
import { OfferLogo } from '../editor/AtsPanel'
import { Timeline } from './MetroTimeline'
import { PayInline, useFuel } from './PayTools'
import { openPath } from './DocCard'

/* Candidatures en dossiers : chaque candidature est une chemise cartonnée qui contient
   ses pièces (annonce, CV, lettres, échanges). Les mouvements imitent du vrai papier :
   la pièce sort du dossier, pivote et vient en aperçu, puis y retourne à sa place. */

type PieceKind = 'offer' | 'resume' | 'letter' | 'mail'
interface Piece {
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

/** Teinte de la chemise selon le statut. */
const TINT: Record<string, { back: string; front: string; ink: string }> = {
  todo: { back: '#7a5414', front: '#946819', ink: '#ffe3a3' },
  applied: { back: '#25344d', front: '#33486b', ink: '#c3d7ff' },
  interview: { back: '#3d5214', front: '#4f6b1a', ink: '#e1f8a8' },
  offer: { back: '#0f5a52', front: '#13756a', ink: '#b8f5e8' },
  rejected: { back: '#2c2c31', front: '#3b3b41', ink: '#c9c9d1' },
}
const tintOf = (o: Offer) => TINT[o.status ?? 'todo'] ?? TINT.todo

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

/* ---------- La chemise dans la grille ---------- */

export function FolderCard({ offer, docs, next, onOpen, hidden }: { offer: Offer; docs: AnyDoc[]; next: string; onOpen: (el: HTMLElement) => void; hidden?: boolean }) {
  const t = tintOf(offer)
  const best = useBestScore(offer, docs)
  const pieces = piecesOf(offer, docs)
  return (
    <button
      className={`fd${hidden ? ' fd-away' : ''}`}
      data-offer={offer.id}
      onClick={(e) => onOpen(e.currentTarget)}
      aria-label={`Ouvrir le dossier ${offer.title ?? offer.company ?? ''}`}
      style={{ '--fd-back': t.back, '--fd-front': t.front, '--fd-ink': t.ink } as React.CSSProperties}
    >
      <span className="fd-tab" />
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
          <span className="fd-status">{JOB_STATUS[offer.status ?? 'todo']}</span>
          {best !== undefined && <span className="fd-score">{best}</span>}
        </span>
        <span className="fd-title">{offer.title || 'Sans titre'}</span>
        <span className="fd-company">{offer.company ?? 'Entreprise non renseignée'}</span>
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

function Paper({ offer, kind, width }: { offer: Offer; kind: 'offer' | 'mail'; width: number }) {
  const k = width / 794
  return (
    <div className="paper-box" style={{ width, height: width * A4 }}>
      <div className="paper" style={{ transform: `scale(${k})` }}>
        {kind === 'offer' ? (
          <>
            <div className="paper-kicker">{offer.spontaneous ? 'Candidature spontanée' : 'Annonce'}</div>
            <h1>{offer.title || 'Sans titre'}</h1>
            <p className="paper-sub">
              {[offer.company, offer.location, offer.contract].filter(Boolean).join(' · ')}
            </p>
            <p className="paper-pay">
              <Pay offer={offer} />
              {offer.salary ? <span className="paper-raw"> ({offer.salary})</span> : null}
            </p>
            {offer.url && <p className="paper-url">{offer.url}</p>}
            <div className="paper-text">{offer.description?.trim() || "Le texte de l'annonce n'a pas été enregistré. Cliquez pour le compléter."}</div>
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
  )
}

function PieceContent({ piece, offer, width }: { piece: Piece; offer: Offer; width: number }) {
  if (piece.doc) return <DocThumb doc={piece.doc} width={width} />
  return <Paper offer={offer} kind={piece.kind === 'mail' ? 'mail' : 'offer'} width={width} />
}

/* ---------- Le dossier ouvert ---------- */

const STEP = 46 // décalage des gradins
const VIS = 150 // part visible de la pièce de devant
const FRONT = 220 // hauteur du rabat

export function FolderOpen({
  offer,
  docs,
  next,
  origin,
  onClose,
  onEditOffer,
  onDetails,
}: {
  offer: Offer
  docs: AnyDoc[]
  next: string
  origin: HTMLElement | null
  onClose: () => void
  onEditOffer: () => void
  onDetails: () => void
}) {
  const navigate = useNavigate()
  const pieces = useMemo(() => piecesOf(offer, docs), [offer, docs])
  const n = pieces.length
  const t = tintOf(offer)
  const best = useBestScore(offer, docs)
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
  const [pv, setPv] = useState<number | null>(null)
  const [away, setAway] = useState<number | null>(null) // pièce sortie du dossier
  const [leaving, setLeaving] = useState<{ i: number; dir: number; k: number } | null>(null)
  const closing = useRef(false)
  const busy = useRef(false)

  // ouverture : la chemise vient de la grille, les pièces remontent l'une après l'autre
  useLayoutEffect(() => {
    document.body.style.overflow = 'hidden'
    const f = folderRef.current
    if (f && origin && !reduced()) {
      const a = origin.getBoundingClientRect()
      const b = f.getBoundingClientRect()
      origin.style.visibility = 'hidden'
      f.animate(
        [
          { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`, transformOrigin: '0 0' },
          { transform: 'none', transformOrigin: '0 0' },
        ],
        { duration: SPRING.ms + 80, easing: SPRING.ease },
      )
      backdropRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' })
      pieceRefs.current.forEach((el, i) =>
        el?.animate([{ transform: `translateY(${LH * 0.75}px)` }, { transform: 'none' }], { duration: SOFT.ms, easing: SOFT.ease, delay: 140 + (n - 1 - i) * 60, fill: 'backwards' }),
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
  }, [origin, onClose, LH])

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
    return [
      { transform: `translate(${dx}px, ${dy}px) rotate(-90deg) scale(${s})`, easing: 'cubic-bezier(0.35, 0, 0.25, 1)' },
      { offset: 0.3, transform: `translate(${dx}px, ${dy - lift}px) rotate(-90deg) scale(${s * 1.03})`, easing: 'cubic-bezier(0.3, 0.6, 0.2, 1)' },
      { offset: 0.78, transform: 'translate(0, -10px) rotate(1.4deg) scale(1.015)', easing: 'cubic-bezier(0.4, 0, 0.3, 1)' },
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
    if (pvRef.current.dataset.flown === String(pv)) return
    pvRef.current.dataset.flown = String(pv)
    const kf = flight(pv)
    if (!kf) return
    busy.current = true
    pvRef.current.animate(kf as Keyframe[], { duration: exploded ? 620 : 860 }).finished.finally(() => (busy.current = false))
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
    const anim = el.animate(kf as Keyframe[], { duration: exploded ? 520 : 680, fill: 'both' })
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

  const edit = (p: Piece) => {
    if (p.doc) navigate(openPath(p.doc))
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
      <div className="fo-folder" ref={folderRef} style={{ width: FW, height: FH, '--fd-back': t.back, '--fd-front': t.front, '--fd-ink': t.ink } as React.CSSProperties}>
        <span className="fo-tab" />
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
        <div className="fo-front" style={{ height: FRONT }}>
          <div className="fd-top">
            <span className="fd-status">{JOB_STATUS[offer.status ?? 'todo']}</span>
            {best !== undefined && <span className="fd-score big">{best}</span>}
          </div>
          <div className="fo-title">{offer.title || 'Sans titre'}</div>
          <div className="fo-sub">
            {offer.company ?? 'Entreprise non renseignée'}
            {offer.location ? ` · ${offer.location}` : ''} · <Pay offer={offer} />
          </div>
          <div className="fo-foot">
            <span className="fo-next">{next}</span>
            <button className="fo-chip" onClick={onDetails}>
              Fiche détaillée
            </button>
            <span className="fd-logo big">
              <OfferLogo offer={offer} size={44} />
            </span>
          </div>
        </div>
      </div>
      {cur && pv !== null && (
        <div className="fo-pv-layer">
          <div className="fo-pv-catch" onClick={unpreview} />
          <button className="fo-arrow left" onClick={() => go(-1)} aria-label="Pièce précédente" title="Pièce précédente (←)">
            <ChevronLeft size={24} />
          </button>
          {leaving && <Leaving key={leaving.k} dir={leaving.dir} onDone={() => setLeaving(null)}>
            <PieceContent piece={pieces[leaving.i]} offer={offer} width={PW} />
          </Leaving>}
          <div ref={pvRef} key="pv" className="fo-pv" style={{ width: PW, height: PH }} onClick={() => edit(cur)} role="button" tabIndex={0} aria-label={`Modifier : ${cur.label}`}>
            <PieceContent piece={cur} offer={offer} width={PW} />
            <span className="fo-edit">{cur.doc ? 'Ouvrir dans l’éditeur' : cur.kind === 'offer' ? "Modifier l'annonce" : 'Voir la fiche détaillée'}</span>
          </div>
          <button className="fo-arrow right" onClick={() => go(1)} aria-label="Pièce suivante" title="Pièce suivante (→)">
            <ChevronRight size={24} />
          </button>
          <span className="fo-count">
            <b style={{ color: cur.color }}>{cur.label}</b> · {pv + 1} / {n}
          </span>
        </div>
      )}
    </div>,
    document.body,
  )
}

const BOUNCE_MS = 520

/** Pièce qui s'en va de côté quand on feuillette. */
function Leaving({ dir, onDone, children }: { dir: number; onDone: () => void; children: ReactNode }) {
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
    <div ref={ref} className="fo-pv leaving">
      {children}
    </div>
  )
}

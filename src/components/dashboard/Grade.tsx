import { useEffect, useId, useRef } from 'react'
import { gradeOf, GRADE_INFO } from '../../lib/match'
import { Sparkles } from 'lucide-react'

/** Rang de correspondance d'une annonce (S à D), aux couleurs de rareté des jeux de rôle. La note ATS reste chiffrée. */
export function GradeBadge({ score, provisional, size = 22, claude, title }: { score: number; provisional?: boolean; size?: number; claude?: boolean; title?: string }) {
  const g = gradeOf(score)
  const info = GRADE_INFO[g]
  const tip = title ?? `Rang ${g} (${info.name}) : ${info.text}.\nCorrespondance ${score} / 100${claude ? ", d'après l'avis de Claude" : ''}${provisional ? "\nRang provisoire : le texte complet de l'annonce n'a pas été lu (expérience et diplôme demandés inconnus)" : ''}`
  return (
    <span key={g} className={`grade g-${g}${provisional ? ' prov' : ''}`} style={{ height: size, minWidth: size, fontSize: size * 0.62 }} title={tip} aria-label={`Rang ${g}${provisional ? ' provisoire' : ''}`}>
      {claude && <Sparkles size={size * 0.42} strokeWidth={2.6} aria-hidden="true" />}
      {provisional && <i className="grade-prov">~</i>}
      <b>{g}</b>
    </span>
  )
}

/* ---------- Sceau de rang en blason (S soleil doublé, A écu arrondi, B écu français, C hexagone, D rond) ---------- */

const sun = (n: number, ri: number, ro = 49, off = 0) => {
  let d = ''
  for (let k = 0; k < n * 2; k++) {
    const r = k % 2 ? ri : ro
    const a = ((-90 + off + (k * 180) / n) * Math.PI) / 180
    d += `${k ? 'L' : 'M'}${(50 + r * Math.cos(a)).toFixed(1)} ${(50 + r * Math.sin(a)).toFixed(1)}`
  }
  return `${d}Z`
}
const SHAPES: Record<string, string> = {
  S: sun(16, 40),
  A: 'M3 12Q50 -8 97 12V50Q97 80 50 99Q3 80 3 50Z',
  B: 'M3 3H97V62C97 80 80 86 63 88C56 89 52 93 50 99C48 93 44 89 37 88C20 86 3 80 3 62Z',
  C: 'M50 1L96 26V74L50 99L4 74V26Z',
  D: 'M50 1A49 49 0 1 1 49.9 1Z',
}
// second soleil, décalé d'une demi-branche, derrière le S
const SUN2 = sun(16, 38, 49, 180 / 32)
/** largeur relative au sceau B, et taille de la lettre relative à la largeur : plus le rang est haut, plus tout grandit */
const DIM: Record<string, [number, number]> = { S: [1.12, 1.07], A: [1.06, 0.72], B: [1, 0.56], C: [0.96, 0.5], D: [0.92, 0.46] }

/** Sceau de rang apposé dans le rabat d'une annonce : blason, motif en filigrane, effet (polychrome, holographique, foil), parallaxe au survol du dossier. */
export function GradeSeal({ score, provisional, size = 50, claude, className = '' }: { score: number; provisional?: boolean; size?: number; claude?: boolean; className?: string }) {
  const g = gradeOf(score)
  const info = GRADE_INFO[g]
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const ref = useRef<HTMLSpanElement>(null)
  const [w, fs] = DIM[g]
  const tip = `Rang ${g} (${info.name}) : ${info.text}.\nCorrespondance ${score} / 100${claude ? ", d'après l'avis de Claude" : ''}${provisional ? "\nRang provisoire : le texte complet de l'annonce n'a pas été lu (expérience et diplôme demandés inconnus)" : ''}`
  // parallaxe : le sceau s'incline vers la souris quand elle survole le dossier, le motif glisse en sens inverse
  useEffect(() => {
    const el = ref.current
    const host = el?.closest('.fd, .fo-front, .jc-score, .job-card') as HTMLElement | null
    if (!el || !host || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect()
      const x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
      const y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
      el.style.setProperty('--rx', `${(-y * 20).toFixed(1)}deg`)
      el.style.setProperty('--ry', `${(x * 20).toFixed(1)}deg`)
      el.style.setProperty('--px', `${(-x * 6).toFixed(1)}px`)
      el.style.setProperty('--py', `${(-y * 6).toFixed(1)}px`)
      el.style.setProperty('--lx', `${(x * 3).toFixed(1)}px`)
      el.style.setProperty('--ly', `${(y * 3).toFixed(1)}px`)
      el.style.setProperty('--gx', `${(50 + x * 40).toFixed(0)}%`)
      el.style.setProperty('--gy', `${(50 + y * 40).toFixed(0)}%`)
      el.classList.add('tilt')
    }
    const leave = () => {
      el.classList.remove('tilt')
      for (const k of ['--rx', '--ry', '--px', '--py', '--lx', '--ly']) el.style.removeProperty(k)
    }
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerleave', leave)
    return () => {
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerleave', leave)
    }
  }, [])
  const W = Math.round(size * w)
  return (
    <span ref={ref} key={g} className={`gseal g-${g}${provisional ? ' prov' : ''} ${className}`} style={{ width: W, height: Math.round(W * 1.1), ['--fs' as string]: `${Math.round(W * fs)}px`, ['--cp' as string]: `url(#gs${id})`, ['--cp2' as string]: `url(#gt${id})` }} title={tip} aria-label={`Rang ${g}${provisional ? ' provisoire' : ''}`}>
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        <defs>
          <clipPath id={`gs${id}`} clipPathUnits="objectBoundingBox">
            <path transform="scale(0.01)" d={SHAPES[g]} />
          </clipPath>
          {g === 'S' && (
            <clipPath id={`gt${id}`} clipPathUnits="objectBoundingBox">
              <path transform="scale(0.01)" d={SUN2} />
            </clipPath>
          )}
        </defs>
      </svg>
      <span className="gs-halo" />
      {g === 'S' && <span className="gs-sun2" />}
      <span className="gs-in">
        <span className="gs-ed" />
        <span className="gs-bs" />
        <span className="gs-pt" />
        <span className="gs-fx" />
        <span className="gs-gl" />
        <b className="gs-l">
          <s>{g}</s>
          <i>{g}</i>
        </b>
      </span>
      {provisional && <em className="gs-tag">~</em>}
      {claude && <em className="gs-tag claude">✦</em>}
    </span>
  )
}

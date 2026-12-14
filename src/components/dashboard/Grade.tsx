import { useEffect, useRef, useState } from 'react'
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

/* ---------- Sceau de rang en pastille (charte Resume) : liseré rempli à hauteur de la note, lettre en Inter ---------- */

// liseré : carré arrondi parcouru dans le sens des aiguilles d'une montre depuis le milieu du haut (comme l'anneau ATS)
const T = 9.5
const H = T / 2
const R = 24
const EDGE = `M50 ${H}H${100 - H - R}A${R} ${R} 0 0 1 ${100 - H} ${H + R}V${100 - H - R}A${R} ${R} 0 0 1 ${100 - H - R} ${100 - H}H${H + R}A${R} ${R} 0 0 1 ${H} ${100 - H - R}V${H + R}A${R} ${R} 0 0 1 ${H + R} ${H}Z`
/** taille de la lettre selon le rang, relative à la pastille : plus le rang est haut, plus elle est grande */
const LETTER: Record<string, number> = { S: 0.64, A: 0.56, B: 0.5, C: 0.45, D: 0.41 }

/** Sceau de rang apposé dans le rabat d'une annonce : pastille teintée, liseré rempli à hauteur de la note, effet selon le rang (S doré, A holographique, B foil), parallaxe au survol du dossier. */
export function GradeSeal({ score, provisional, size = 42, claude, className = '' }: { score: number; provisional?: boolean; size?: number; claude?: boolean; className?: string }) {
  const g = gradeOf(score)
  const info = GRADE_INFO[g]
  const ref = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const t = requestAnimationFrame(() => setShown(Math.max(0, Math.min(100, score))))
    return () => cancelAnimationFrame(t)
  }, [score])
  const tip = `Rang ${g} (${info.name}) : ${info.text}.\nCorrespondance ${score} / 100${claude ? ", d'après l'avis de Claude" : ''}${provisional ? "\nRang provisoire : le texte complet de l'annonce n'a pas été lu (expérience et diplôme demandés inconnus)" : ''}`
  // parallaxe : la pastille s'incline vers la souris quand elle survole le dossier
  useEffect(() => {
    const el = ref.current
    const host = el?.closest('.fd, .fo-front, .jc-score, .job-card') as HTMLElement | null
    if (!el || !host || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect()
      const x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
      const y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
      el.style.setProperty('--rx', `${(-y * 18).toFixed(1)}deg`)
      el.style.setProperty('--ry', `${(x * 18).toFixed(1)}deg`)
      el.style.setProperty('--gx', `${(50 + x * 40).toFixed(0)}%`)
      el.style.setProperty('--gy', `${(50 + y * 40).toFixed(0)}%`)
      el.classList.add('tilt')
    }
    const leave = () => {
      el.classList.remove('tilt')
      el.style.removeProperty('--rx')
      el.style.removeProperty('--ry')
    }
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerleave', leave)
    return () => {
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerleave', leave)
    }
  }, [])
  return (
    <span ref={ref} key={g} className={`gseal g-${g}${provisional ? ' prov' : ''} ${className}`} style={{ width: size, height: size, ['--fs' as string]: `${Math.round(size * LETTER[g])}px` }} title={tip} aria-label={`Rang ${g}${provisional ? ' provisoire' : ''}, ${score} sur 100`}>
      <span className="gs-in">
        <span className="gs-fx" />
        <span className="gs-gl" />
      </span>
      <svg className="gs-ring" viewBox="0 0 100 100" aria-hidden="true">
        <path d={EDGE} className="gs-track" pathLength={100} />
        <path d={EDGE} className="gs-bar" pathLength={100} strokeDasharray={`${shown} 100`} />
      </svg>
      <b className="gs-l">{g}</b>
      {provisional && <em className="gs-tag">~</em>}
      {claude && <em className="gs-tag claude">✦</em>}
    </span>
  )
}

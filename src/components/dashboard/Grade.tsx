import { useEffect, useId, useRef, useState } from 'react'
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
/* ---------- S : motif « tirets » (anneaux de tirets autour d'un cœur rouge) et rayons qui pulsent autour de la pastille ---------- */
const arcPath = (r: number, a0: number, a1: number) => {
  const p = (a: number) => [50 + r * Math.cos((a * Math.PI) / 180), 50 + r * Math.sin((a * Math.PI) / 180)]
  const [x0, y0] = p(a0)
  const [x1, y1] = p(a1)
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`
}
type Stroke = { d: string; c: string; w: number }
const S_DASHES: Stroke[] = (() => {
  let seed = 3
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280
  const col = ['#ff5a1f', '#ffd21f', '#ff8c1a', '#fff27a']
  const out: Stroke[] = []
  for (const r of [10, 14, 21, 26, 31, 36, 41, 46, 51]) {
    let a = rnd() * 360
    const e = a + 360
    while (a < e) {
      const l = 15 + rnd() * 55
      out.push({ d: arcPath(r, a, Math.min(a + l, e - 4)), c: col[Math.floor(rnd() * 4)], w: 1.2 + rnd() * 2.6 })
      a += l + 6 + rnd() * 30
    }
  }
  return out
})()
// rayons posés juste au-delà du bord de la pastille (carré arrondi approché par une superellipse), longs et courts en alternance
const S_RAYS = Array.from({ length: 36 }, (_, k) => {
  const a = (k / 36) * Math.PI * 2
  const c = Math.abs(Math.cos(a))
  const sn = Math.abs(Math.sin(a))
  const d = 50 / Math.pow(Math.pow(c, 4.2) + Math.pow(sn, 4.2), 1 / 4.2) + 3
  const L = k % 2 ? 6 : 10
  return { x1: 50 + d * Math.cos(a), y1: 50 + d * Math.sin(a), x2: 50 + (d + L) * Math.cos(a), y2: 50 + (d + L) * Math.sin(a), w: k % 2 ? 1.6 : 2.4 }
})

/** taille de la lettre selon le rang, relative à la pastille : plus le rang est haut, plus elle est grande */
const LETTER: Record<string, number> = { S: 0.64, A: 0.56, B: 0.5, C: 0.45, D: 0.41 }

/** Sceau de rang apposé dans le rabat d'une annonce : pastille teintée, liseré rempli à hauteur de la note, effet selon le rang (S doré, A holographique, B foil), parallaxe au survol du dossier. */
export function GradeSeal({ score, provisional, size = 42, claude, className = '' }: { score: number; provisional?: boolean; size?: number; claude?: boolean; className?: string }) {
  const g = gradeOf(score)
  const info = GRADE_INFO[g]
  const ref = useRef<HTMLSpanElement>(null)
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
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
      el.style.setProperty('--mx', `${(-x * 7).toFixed(1)}px`)
      el.style.setProperty('--my', `${(-y * 7).toFixed(1)}px`)
      el.style.setProperty('--lx', `${(x * 3).toFixed(1)}px`)
      el.style.setProperty('--ly', `${(y * 3).toFixed(1)}px`)
      el.classList.add('tilt')
    }
    const leave = () => {
      el.classList.remove('tilt')
      for (const k of ['--rx', '--ry', '--mx', '--my', '--lx', '--ly']) el.style.removeProperty(k)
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
        {g === 'S' && (
          <>
            <defs>
              <clipPath id={`gc${id}`}>
                <path d={EDGE} />
              </clipPath>
              <linearGradient id={`gr${id}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#ff3b6b" />
                <stop offset="0.25" stopColor="#ffd23f" />
                <stop offset="0.5" stopColor="#3dff8a" />
                <stop offset="0.75" stopColor="#3ad7ff" />
                <stop offset="1" stopColor="#a66bff" />
                <animateTransform attributeName="gradientTransform" type="translate" values="-1 0;1 0" dur="2.4s" repeatCount="indefinite" />
              </linearGradient>
            </defs>
            <g className="gs-rays">
              {S_RAYS.map((r, k) => (
                <line key={k} x1={r.x1.toFixed(2)} y1={r.y1.toFixed(2)} x2={r.x2.toFixed(2)} y2={r.y2.toFixed(2)} strokeWidth={r.w} />
              ))}
            </g>
            <g clipPath={`url(#gc${id})`}>
              <g className="gs-mv">
                <g className="gs-mot">
                  <g className="gs-pg">
                    <circle cx="50" cy="50" r="60" fill="#ffe55c" opacity="0.45" />
                    <circle cx="50" cy="50" r="17" fill="#e01b00" />
                    {S_DASHES.map((t, k) => (
                      <path key={k} d={t.d} fill="none" stroke={t.c} strokeWidth={t.w} strokeLinecap="round" />
                    ))}
                  </g>
                </g>
                <g className="gs-sheen">
                  <circle cx="50" cy="50" r="17" fill={`url(#gr${id})`} />
                  {S_DASHES.map((t, k) => (
                    <path key={k} d={t.d} fill="none" stroke={`url(#gr${id})`} strokeWidth={t.w} strokeLinecap="round" />
                  ))}
                </g>
              </g>
            </g>
          </>
        )}
        <path d={EDGE} className="gs-track" pathLength={100} />
        <path d={EDGE} className="gs-bar" pathLength={100} strokeDasharray={`${shown} 100`} />
      </svg>
      <b className="gs-l">{g}</b>
      {provisional && <em className="gs-tag">~</em>}
      {claude && <em className="gs-tag claude">✦</em>}
    </span>
  )
}

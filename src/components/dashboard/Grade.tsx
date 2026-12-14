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

/* ---------- A : motif « ruche » (hexagones imbriqués, motif SVG fourni), effet holographique sur ses tracés ---------- */
const A_HIVE = 'M14.5 6.628 8.886 3.372v-6.515L14.502-6.4l5.612 3.257-.001 6.514zm0 50.06-5.613-3.256v-6.515l5.614-3.258 5.612 3.257-.001 6.515zm14.497-25.117-5.612-3.257v-6.515L29 18.541l5.612 3.257-.001 6.515zm-29 0-5.612-3.257v-6.515L0 18.541l5.612 3.257v6.515zM14.5 11.82 4.36 5.967l.002-11.706 10.14-5.855L24.638-5.74l-.001 11.707zm0 50.06L4.36 56.028l.002-11.706 10.14-5.855 10.137 5.852-.001 11.707zm14.498-25.118-10.14-5.852.002-11.707L29 13.349l10.137 5.853-.001 11.706zm-29 0-10.139-5.852.002-11.707L0 13.349l10.138 5.853-.002 11.706zm14.501-19.905L0 8.488.002-8.257l14.5-8.374L29-8.26l-.002 16.745zm0 50.06L0 58.548l.002-16.745 14.5-8.373L29 41.8l-.002 16.744zM28.996 41.8l-14.498-8.37.002-16.744L29 8.312l14.498 8.37-.002 16.745zm-29 0-14.498-8.37.002-16.744L0 8.312l14.498 8.37-.002 16.745z'

/* ---------- B, C, D : motifs (écailles de dragon, ellipses, pentagones), en dégradé de la couleur du rang ----------
   chaque motif existe en couleur (filigrane) et en blanc (masque qui limite l'effet à ses tracés) */
const lerp = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const A = p(a)
  const B = p(b)
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}
const PENT = 'M0.74-509.63l485.39 352.65l-185.4 570.61h-599.97l-185.4-570.61L0.74-509.63 M0.74-510.87l-486.56 353.51l185.85 571.99h601.42L487.3-157.36L0.74-510.87L0.74-510.87z'
const MOTIF: Record<'B' | 'C' | 'D', (white: boolean) => string> = {
  // écailles de dragon : rangées de cercles qui se chevauchent, du bleu nuit au bleu clair
  B: (w) => {
    let s = ''
    for (let k = 0; k <= 14; k++) {
      const y = -8 + k * 9
      const col = lerp('#00224d', '#5fb0ff', k / 14)
      for (const x of k % 2 ? [-4, 14, 32, 50, 68, 86, 104] : [5, 23, 41, 59, 77, 95]) s += `<circle cx="${x}" cy="${y}" r="9" fill="${w ? '#000' : col}" stroke="${w ? '#fff' : lerp(col, '#cfe6ff', 0.45)}" stroke-width="${w ? 1.6 : 0.9}"/>`
    }
    return s
  },
  // ellipses imbriquées qui pivotent en s'agrandissant, en dégradé de vert
  C: (w) => {
    let s = '<g transform="translate(50 50) rotate(20)">'
    for (let k = 0; k < 23; k++) {
      const sc = 0.4 + k * 0.1
      s += `<ellipse rx="${(30 * sc).toFixed(2)}" ry="${(22.5 * sc).toFixed(2)}" fill="none" stroke="${w ? '#fff' : lerp('#063300', '#3be01f', k / 22)}" stroke-width="${w ? 2.2 : 1.5}" transform="rotate(${-60 + k * 10})"/>`
    }
    return `${s}</g>`
  },
  // pentagones imbriqués et pivotés, en dégradé de gris
  D: (w) => {
    let s = '<g transform="translate(50 50) rotate(-88)">'
    for (let k = 0; k < 16; k++) s += `<path d="${PENT}" fill="none" stroke="${w ? '#fff' : lerp('#2c2c2c', '#cfcfcf', k / 15)}" stroke-opacity="${w ? 1 : 0.55}" stroke-width="${w ? 60 : 200}" transform="rotate(${10 + k * 10}) scale(${((1.1 + k * 0.1) * 0.05).toFixed(3)})"/>`
    return `${s}</g>`
  },
}
const MOTIF_SVG = { B: [MOTIF.B(false), MOTIF.B(true)], C: [MOTIF.C(false), MOTIF.C(true)], D: [MOTIF.D(false), MOTIF.D(true)] }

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
        {g === 'A' && (
          <>
            <defs>
              <clipPath id={`gc${id}`}>
                <path d={EDGE} />
              </clipPath>
              <pattern id={`gp${id}`} width="29" height="50.115" patternUnits="userSpaceOnUse" patternTransform="scale(0.55)">
                <path d={A_HIVE} fill="none" className="gs-hive" strokeWidth="1.2" strokeLinecap="square" />
              </pattern>
              <pattern id={`gw${id}`} width="29" height="50.115" patternUnits="userSpaceOnUse" patternTransform="scale(0.55)">
                <path d={A_HIVE} fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="square" />
              </pattern>
              <mask id={`gm${id}`} maskUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140">
                <rect x="-20" y="-20" width="140" height="140" fill={`url(#gw${id})`} />
              </mask>
              {/* holographique façon Balatro : bandes irisées rose, rouge, violet et cyan qui défilent en diagonale, sur une trame fine */}
              <linearGradient id={`gh${id}`} x1="0" y1="0" x2="0.38" y2="0.22" spreadMethod="repeat">
                <stop offset="0" stopColor="#ff4fa3" />
                <stop offset="0.22" stopColor="#ff2d55" />
                <stop offset="0.45" stopColor="#c77dff" />
                <stop offset="0.7" stopColor="#7af7ff" />
                <stop offset="0.85" stopColor="#ffffff" />
                <stop offset="1" stopColor="#ff4fa3" />
                <animateTransform attributeName="gradientTransform" type="translate" values="0 0;1 0" dur="2.2s" repeatCount="indefinite" />
              </linearGradient>
              <pattern id={`gl${id}`} width="3" height="3" patternUnits="userSpaceOnUse">
                <path d="M0 0.5H3M0.5 0V3" stroke="#fff" strokeWidth="0.6" opacity="0.4" />
              </pattern>
            </defs>
            <g clipPath={`url(#gc${id})`}>
              <g className="gs-mv">
                <g className="gs-mot">
                  <g className="gs-pg a">
                    <rect x="-20" y="-20" width="140" height="140" fill={`url(#gp${id})`} />
                  </g>
                </g>
                <g className="gs-sheen a" mask={`url(#gm${id})`}>
                  <rect x="-20" y="-20" width="140" height="140" fill={`url(#gh${id})`} />
                  <rect x="-20" y="-20" width="140" height="140" fill={`url(#gl${id})`} />
                </g>
              </g>
            </g>
          </>
        )}
        {(g === 'B' || g === 'C' || g === 'D') && (
          <>
            <defs>
              <clipPath id={`gc${id}`}>
                <path d={EDGE} />
              </clipPath>
              <mask id={`gm${id}`} maskUnits="userSpaceOnUse" x="-20" y="-20" width="140" height="140">
                <rect x="-20" y="-20" width="140" height="140" fill="#000" />
                <g dangerouslySetInnerHTML={{ __html: MOTIF_SVG[g][1] }} />
              </mask>
              {/* foil façon Balatro : éclat bleu argenté qui balaie les tracés en diagonale */}
              <linearGradient id={`gf${id}`} x1="0" y1="0" x2="0.55" y2="0.55" spreadMethod="repeat">
                <stop offset="0" stopColor="#1c5fb0" stopOpacity="0" />
                <stop offset="0.32" stopColor="#9fd0ff" />
                <stop offset="0.42" stopColor="#ffffff" />
                <stop offset="0.5" stopColor="#d8ecff" />
                <stop offset="0.62" stopColor="#4d9bff" stopOpacity="0.6" />
                <stop offset="1" stopColor="#1c5fb0" stopOpacity="0" />
                <animateTransform attributeName="gradientTransform" type="translate" values="0 0;1 1" dur="2.6s" repeatCount="indefinite" />
              </linearGradient>
            </defs>
            <g clipPath={`url(#gc${id})`}>
              <g className="gs-mv">
                <g className="gs-mot">
                  <g className={`gs-pg ${g.toLowerCase()}`} dangerouslySetInnerHTML={{ __html: MOTIF_SVG[g][0] }} />
                </g>
                {g === 'B' && (
                  <g className="gs-sheen b" mask={`url(#gm${id})`}>
                    <rect x="-20" y="-20" width="140" height="140" fill={`url(#gf${id})`} />
                  </g>
                )}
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

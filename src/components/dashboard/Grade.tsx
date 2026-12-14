import { useId } from 'react'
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

/** Teintes du sceau : clair, couleur de rareté, sombre, encre de la lettre. */
const SEAL: Record<string, [string, string, string, string]> = {
  S: ['#fff6b8', '#ffd700', '#b98600', '#4a3300'],
  A: ['#d39bff', '#a335ee', '#5d1596', '#ffffff'],
  B: ['#6fb6ff', '#0070dd', '#003f80', '#ffffff'],
  C: ['#b8ff9e', '#1eff00', '#0e8a00', '#073000'],
  D: ['#d6d6d6', '#9d9d9d', '#5e5e5e', '#1c1c1c'],
}

// bord festonné, comme un sceau de cire ou le cachet de rareté d'une carte à collectionner
const EDGE = (() => {
  const pts: string[] = []
  for (let k = 0; k < 144; k++) {
    const a = (k / 144) * Math.PI * 2
    const r = 46 + 3.2 * Math.cos(a * 16)
    pts.push(`${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`)
  }
  return `M${pts.join('L')}Z`
})()

/** Sceau de rang apposé sur la chemise d'une annonce (S doré et scintillant, A violet, B bleu, C vert, D gris). */
export function GradeSeal({ score, provisional, size = 44, claude, className = '' }: { score: number; provisional?: boolean; size?: number; claude?: boolean; className?: string }) {
  const g = gradeOf(score)
  const info = GRADE_INFO[g]
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const [hi, mid, lo, ink] = SEAL[g]
  const tip = `Rang ${g} (${info.name}) : ${info.text}.\nCorrespondance ${score} / 100${claude ? ", d'après l'avis de Claude" : ''}${provisional ? "\nRang provisoire : le texte complet de l'annonce n'a pas été lu (expérience et diplôme demandés inconnus)" : ''}`
  return (
    <span key={g} className={`seal g-${g}${provisional ? ' prov' : ''} ${className}`} style={{ width: size, height: size }} title={tip} aria-label={`Rang ${g}${provisional ? ' provisoire' : ''}`}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        <defs>
          <radialGradient id={`f${id}`} cx="35%" cy="30%" r="75%">
            <stop offset="0" stopColor={hi} />
            <stop offset="0.5" stopColor={mid} />
            <stop offset="1" stopColor={lo} />
          </radialGradient>
          {g === 'S' && !provisional && (
            <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="0.35">
              <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
              <stop offset="0.5" stopColor="#fff" stopOpacity="0.9" />
              <stop offset="0.65" stopColor="#fff" stopOpacity="0" />
              <animateTransform attributeName="gradientTransform" type="translate" values="-1.2 0; -1.2 0; 1.2 0; 1.2 0" keyTimes="0; 0.5; 0.85; 1" dur="3.4s" repeatCount="indefinite" />
            </linearGradient>
          )}
        </defs>
        <path d={EDGE} className="seal-edge" fill={provisional ? 'none' : `url(#f${id})`} stroke={provisional ? mid : lo} strokeWidth={provisional ? 3 : 1.5} strokeDasharray={provisional ? '6 5' : undefined} />
        <circle cx="50" cy="50" r="34" fill={provisional ? mid : 'none'} fillOpacity={provisional ? 0.16 : 0} stroke={provisional ? mid : hi} strokeOpacity={provisional ? 0.7 : 0.75} strokeWidth="2" />
        <circle cx="50" cy="50" r="29.5" fill="none" stroke={provisional ? mid : lo} strokeOpacity="0.45" strokeWidth="1" strokeDasharray={provisional ? undefined : '1.5 2.6'} />
        {g === 'S' && !provisional && <path d={EDGE} fill={`url(#s${id})`} />}
        <text x="50" y="52" textAnchor="middle" dominantBaseline="central" className="seal-letter" fill={provisional ? mid : ink}>
          {g}
        </text>
        {provisional && (
          <text x="50" y="80" textAnchor="middle" dominantBaseline="central" className="seal-tilde" fill={mid}>
            ~
          </text>
        )}
        {claude && (
          <text x="50" y="21" textAnchor="middle" dominantBaseline="central" className="seal-tilde" fill={ink}>
            ✦
          </text>
        )}
      </svg>
    </span>
  )
}

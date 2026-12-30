import { useMemo } from 'react'
import { strip } from '../lib/ats'

/** Texte de l'annonce avec les passages surlignés (comparaison sans accents, sans casse, espaces regroupés). */
export function Highlighted({ text, terms }: { text: string; terms: string[] }) {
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

// Salaire d'une annonce (annuel brut, en euros) et comparaison avec les annonces comparables déjà reçues.
import type { FeedItem } from '../types'

export interface Salary {
  min: number
  max: number
}

const num = (s: string, k?: string) => {
  const x = s.replace(/[\s  ]/g, '')
  // « 118,500 EUR » (annonces en anglais) : la virgule sépare les milliers
  const n = Number(!k && /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(x) ? x.replace(/,/g, '') : x.replace(',', '.'))
  return k ? n * 1000 : n
}

/** Lit un salaire dans un texte : « 40 k € - 48 k € », « 45K€ », « Annuel de 40000 à 45000 », « 3 200 € brut mensuel »... */
export function parseSalary(text?: string): Salary | undefined {
  if (!text) return undefined
  const t = text.replace(/ | /g, ' ')
  const re = /(\d+(?:[ .,]\d{3})*(?:[.,]\d+)?)\s*(k)?\s*(?:€|euros?|eur)?\s*(?:-|à|a|et|–|to)\s*(\d+(?:[ .,]\d{3})*(?:[.,]\d+)?)\s*(k)?\s*(?:€|euros?|eur)|(\d{1,3}(?:[ .]\d{3})*(?:[.,]\d+)?)\s*(k)\s*€?|(\d{1,3}(?:[ .,]\d{3})+|\d{4,6})\s*(?:€|euros?|eur\b)/gi
  const ctxOk = (i: number) => /salaire|r[ée]mun[ée]ration|brut|€|euro|\beur\b|k€|package|annuel|mensuel|estimation|fixe|salary|compensation/i.test(t.slice(Math.max(0, i - 60), i + 80))
  // tous les montants plausibles, puis le plus probable : une fourchette annoncée comme salaire plutôt qu'une prime
  let best: { r: Salary; score: number } | undefined
  for (const m of t.matchAll(re)) {
    const at = m.index ?? 0
    if (!ctxOk(at)) continue
    const before = t.slice(Math.max(0, at - 45), at).split(/[\n;•]/).pop() ?? ''
    // « prime de cooptation de 1000 € », « titres restaurant de 9 € », « chiffre d'affaires de 2 M€ » : pas un salaire
    if (/prime|bonus|cooptation|indemnit|ticket|titres?|tickets? resto|budget|chiffre|capital|forfait|rembours|participation|int[ée]ressement|lev[ée]e|cagnotte|ch[eè]que/i.test(before)) continue
    let a: number
    let b: number
    if (m[1] && m[3]) {
      b = num(m[3], m[4])
      a = num(m[1], m[2] ?? m[4])
    } else if (m[5]) a = b = num(m[5], m[6])
    else a = b = num(m[7].replace(/[ .,]/g, ''))
    a = Math.round(a)
    b = Math.round(b)
    if (!a || !b || b < a) continue
    const after = t.slice(at, at + 80)
    const said = /mensuel|par mois|\/\s*mois/i.test(after)
    const monthly = said || b < 12000
    if (b < 1000) continue // gratification horaire ou de stage
    const f = monthly ? 12 : 1
    const r = { min: a * f, max: b * f }
    if (r.max < 12000 || r.min > 300000) continue
    const near = t.slice(Math.max(0, at - 60), at + 80)
    const score = (/salaire|r[ée]mun[ée]ration|package|r[ée]tribution|salary|compensation/i.test(near) ? 3 : 0) + (/annuel|mensuel|brut|par an|\/\s*an/i.test(near) ? 1 : 0) + (a !== b ? 2 : 0) + (monthly && !said ? -2 : 0)
    if (!best || score > best.score) best = { r, score }
  }
  return best?.r
}

/** Salaire de l'annonce ; une estimation du site (Glassdoor) cède la place au salaire écrit dans le texte de l'annonce. */
export const salaryOf = (i: FeedItem) => {
  const said = parseSalary(i.salary)
  if (said && !/estimation/i.test(i.salary ?? '')) return said
  return parseSalary(i.fullText) ?? said ?? parseSalary(i.description)
}

export const fmtK = (n: number) => `${Math.round(n / 1000)} k€`
export const fmtSalary = (s: Salary) => (s.min === s.max ? fmtK(s.min) : `${fmtK(s.min)} à ${fmtK(s.max)}`)

export interface SalaryBench {
  median: number
  n: number
  family: string
  /** région de la médiane (absente : toutes régions confondues) */
  region?: string
}

const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

/** Médianes des salaires (milieu de fourchette) par métier visé, par région et toutes régions confondues. */
export function salaryBenchmarks(items: FeedItem[], familyOf: (i: FeedItem) => string | undefined, regionOf: (i: FeedItem) => string | undefined = () => undefined): Map<string, SalaryBench> {
  const by = new Map<string, number[]>()
  const push = (k: string, v: number) => by.set(k, [...(by.get(k) ?? []), v])
  for (const i of items) {
    const f = familyOf(i)
    const s = salaryOf(i)
    if (!f || !s) continue
    const mid = (s.min + s.max) / 2
    if (mid < 20000) continue // stages et alternances faussent la médiane
    push(`${f}|*`, mid)
    const r = regionOf(i)
    if (r) push(`${f}|${r}`, mid)
  }
  const out = new Map<string, SalaryBench>()
  for (const [k, v] of by) {
    if (v.length < 3) continue
    const [family, region] = k.split('|')
    out.set(k, { median: median(v), n: v.length, family, region: region === '*' ? undefined : region })
  }
  return out
}

/** Médiane la plus précise disponible : même métier et même région, sinon même métier. */
export const benchFor = (b: Map<string, SalaryBench>, family?: string, region?: string) => (family ? (region && b.get(`${family}|${region}`)) || b.get(`${family}|*`) : undefined)

export function compareSalary(s: Salary, b?: SalaryBench, regionName?: (code: string) => string): { tone: 'low' | 'ok' | 'high'; label: string } | undefined {
  if (!b) return undefined
  const mid = (s.min + s.max) / 2
  const r = mid / b.median
  const tone = r < 0.88 ? 'low' : r > 1.12 ? 'high' : 'ok'
  const where = b.region && regionName ? `, ${regionName(b.region)}` : ''
  return { tone, label: `${tone === 'low' ? 'Sous' : tone === 'high' ? 'Au-dessus de' : 'Dans'} la médiane « ${b.family} »${where} : ${fmtK(b.median)} (${b.n} annonces)` }
}

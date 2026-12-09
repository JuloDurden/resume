import { useEffect, useState } from 'react'

/**
 * Site officiel d'une entreprise d'après son nom, pour afficher son logo (favicon) sans saisie.
 * Source : l'autocomplétion publique de Clearbit. Seule une correspondance exacte du nom est retenue
 * (aux formes juridiques et « France » près), pour ne pas afficher le logo d'une autre société.
 * Résultat mis en cache dans le navigateur, y compris « rien trouvé ».
 */
const KEY = 'resume-company-domains'
let cache: Record<string, string> = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}')
  } catch {
    return {}
  }
})()
const save = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    /* ignore */
  }
}

export const companyKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(sas|sasu|sa|sarl|eurl|scop|snc|groupe|group|france|holding|recrutement|careers?)\b/g, ' ')
    .replace(/[^a-z0-9]/g, '')

const listeners = new Set<() => void>()
let queue: Promise<unknown> = Promise.resolve()
const pending = new Set<string>()

async function lookup(name: string, key: string) {
  try {
    const r = await fetch(`https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(name)}`)
    if (!r.ok) return
    const list = (await r.json()) as { name: string; domain: string }[]
    // le nom de domaine doit lui-même porter le nom (« bauschrewards.com » n'est pas le site de Bausch + Lomb)
    const base = (d: string) => d.split('.')[0].replace(/[^a-z0-9]/g, '')
    const exact = list.filter((c) => c.domain && companyKey(c.name) === key && (base(c.domain).includes(key) || key.includes(base(c.domain))) && base(c.domain).length >= 3)
    // .fr d'abord, puis .com, les sites étrangers en dernier
    const tld = (d: string) => (d.endsWith('.fr') ? 3 : d.endsWith('.com') ? 2 : /\.(eu|net|org|io|co)$/.test(d) ? 1 : 0)
    const best = exact.sort((a, b) => tld(b.domain) - tld(a.domain))[0]
    cache = { ...cache, [key]: best?.domain ?? '' }
    save()
    listeners.forEach((f) => f())
  } catch {
    /* hors ligne : on réessaiera plus tard */
  }
}

/** Domaine du site officiel, ou undefined (inconnu, ou recherche en cours). */
export function useCompanyDomain(name?: string): string | undefined {
  const key = name ? companyKey(name) : ''
  const [, tick] = useState(0)
  useEffect(() => {
    if (!name || key.length < 2) return
    const on = () => tick((n) => n + 1)
    listeners.add(on)
    if (!(key in cache) && !pending.has(key)) {
      pending.add(key)
      // une recherche à la fois, pour rester discret avec le service
      queue = queue.then(() => lookup(name, key)).then(() => new Promise((r) => setTimeout(r, 120)))
    }
    return () => {
      listeners.delete(on)
    }
  }, [name, key])
  return key && cache[key] ? cache[key] : undefined
}

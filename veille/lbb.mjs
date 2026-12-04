// La Bonne Boîte (France Travail) : entreprises à fort potentiel d'embauche pour les métiers visés et suggérés,
// autour de chez soi. Données lentes : une mise à jour par jour, ou quand la liste des métiers change.
// Secrets : FT_CLIENT_ID et FT_CLIENT_SECRET (application francetravail.io abonnée à « La Bonne Boîte »).

const TOKEN_URL = 'https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire'
const API = 'https://api.francetravail.io/partenaire/labonneboite/v2/recherche'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function token() {
  let last = ''
  // la documentation hésite sur les autorisations demandées : la plus simple d'abord
  for (const scope of ['api_labonneboitev2', 'api_labonneboitev2 search office']) {
    const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.FT_CLIENT_ID, client_secret: process.env.FT_CLIENT_SECRET, scope })
    const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body })
    if (r.ok) return (await r.json()).access_token
    last = `${r.status} ${(await r.text()).slice(0, 160)}`
  }
  throw new Error(`La Bonne Boîte : authentification refusée (${last}). Vérifiez que l'application francetravail.io est abonnée à « La Bonne Boîte ».`)
}

const sizeOf = (it) => (it.headcount_min || it.headcount_max ? `${it.headcount_min ?? '?'} à ${it.headcount_max ?? '?'} salariés` : undefined)

/**
 * @param {{ romes: { code: string, label: string }[], home: { lat: number, lon: number }, km: number, prev?: any }} o
 * @returns {Promise<any>} { at, romes, km, items, error? } ; prev inchangé si rien à faire
 */
export async function readLbb({ romes, home, km, prev }) {
  if (!process.env.FT_CLIENT_ID || !process.env.FT_CLIENT_SECRET || !romes?.length || !home?.lat) return prev
  const key = romes.map((r) => r.code).sort().join(',')
  const fresh = prev?.at && Date.now() - new Date(prev.at).getTime() < 20 * 3600e3
  if (fresh && (prev.romes ?? []).slice().sort().join(',') === key && prev.km === km && !prev.error) return prev
  const out = { at: new Date().toISOString(), romes: romes.map((r) => r.code), km, items: [] }
  try {
    const tk = await token()
    const by = new Map()
    for (const r of romes.slice(0, 15)) {
      const q = new URLSearchParams({ rome: r.code, latitude: String(home.lat), longitude: String(home.lon), distance: String(Math.min(200, Math.max(5, Math.round(km)))), page_size: '100', sort_by: 'hiring_potential', sort_direction: 'desc' })
      let res = await fetch(`${API}?${q}`, { headers: { Authorization: `Bearer ${tk}`, Accept: 'application/json' } })
      if (res.status === 429) {
        await sleep(1000 * (Number(res.headers.get('retry-after')) || 2))
        res = await fetch(`${API}?${q}`, { headers: { Authorization: `Bearer ${tk}`, Accept: 'application/json' } })
      }
      if (!res.ok) throw new Error(`La Bonne Boîte (${r.code}) : ${res.status} ${(await res.text()).slice(0, 160)}`)
      const data = await res.json()
      for (const it of data.items ?? []) {
        const lat = it.location?.lat
        const lon = it.location?.lon
        if (!it.siret || lat === undefined || lon === undefined) continue
        const cur = by.get(it.siret)
        if (cur) {
          if (!cur.romes.includes(r.code)) cur.romes.push(r.code)
          cur.potential = Math.max(cur.potential, it.hiring_potential ?? 0)
          cur.high = cur.high || !!it.is_high_potential
        } else
          by.set(it.siret, {
            siret: it.siret,
            name: it.company_name || it.office_name,
            naf: it.naf,
            nafLabel: it.naf_label,
            romes: [r.code],
            lat,
            lon,
            city: it.city,
            potential: it.hiring_potential ?? 0,
            high: !!it.is_high_potential,
            size: sizeOf(it),
          })
      }
      await sleep(600)
    }
    out.items = [...by.values()].sort((a, b) => b.potential - a.potential).slice(0, 600)
  } catch (e) {
    // en cas d'erreur, on garde les entreprises de la fois précédente
    return { ...(prev ?? {}), at: out.at, romes: out.romes, km, items: prev?.items ?? [], error: e.message }
  }
  return out
}

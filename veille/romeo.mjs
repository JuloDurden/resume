// ROMEO (France Travail) : rapproche un intitulé libre (métier visé, titre d'annonce) d'un métier du ROME, avec un score de confiance.
// Les réponses sont gardées d'un passage à l'autre : seuls les intitulés nouveaux sont envoyés.
// Secrets : FT_CLIENT_ID et FT_CLIENT_SECRET (application francetravail.io abonnée à « ROMEO »).

const TOKEN_URL = 'https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire'
const API = 'https://api.francetravail.io/partenaire/romeo/v2/predictionMetiers'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Clé d'un intitulé : minuscules, sans accents ni ponctuation (la même côté application). */
export const titleKey = (t) =>
  String(t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 120)

async function token() {
  let last = ''
  for (const scope of ['api_romeov2', `api_romeov2 application_${process.env.FT_CLIENT_ID}`]) {
    const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: process.env.FT_CLIENT_ID, client_secret: process.env.FT_CLIENT_SECRET, scope })
    const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body })
    if (r.ok) return (await r.json()).access_token
    last = `${r.status} ${(await r.text()).slice(0, 160)}`
  }
  throw new Error(`accès refusé (${last}). Vérifiez que l'application francetravail.io est abonnée à « ROMEO ».`)
}

/** Résultats par intitulé, quelle que soit la forme de la réponse (liste, ou objet contenant la liste). */
function results(data) {
  if (Array.isArray(data)) return data
  for (const v of Object.values(data ?? {})) if (Array.isArray(v)) return v
  return []
}

/**
 * @param {{ titles: string[], prev?: { at?: string, map?: Record<string, { c: string, l: string, s: number }[]> } }} o
 * @returns {Promise<{ at: string, map: Record<string, { c: string, l: string, s: number }[]>, error?: string }>}
 */
export async function readRomeo({ titles, prev }) {
  const map = { ...(prev?.map ?? {}) }
  if (!process.env.FT_CLIENT_ID || !process.env.FT_CLIENT_SECRET) return prev
  const todo = [...new Map(titles.filter((t) => t && t.trim().length > 2).map((t) => [titleKey(t), t.trim()])).entries()].filter(([k]) => !(k in map)).slice(0, 300)
  if (!todo.length) return prev ?? { at: new Date().toISOString(), map }
  try {
    const tk = await token()
    for (let i = 0; i < todo.length; i += 20) {
      const batch = todo.slice(i, i + 20)
      const body = { appellations: batch.map(([k, t]) => ({ intitule: t.slice(0, 200), identifiant: k })), options: { nomAppelant: 'resume', nbResultats: 3, seuilScorePrediction: 0.5 } }
      let res = await fetch(API, { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
      if (res.status === 429) {
        await sleep(1000 * (Number(res.headers.get('retry-after')) || 2))
        res = await fetch(API, { method: 'POST', headers: { Authorization: `Bearer ${tk}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body) })
      }
      if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`)
      const got = results(await res.json())
      for (const [k] of batch) map[k] = []
      for (const r of got) {
        const k = r.identifiant ?? titleKey(r.intitule)
        map[k] = (r.metiersRome ?? []).map((m) => ({ c: m.codeRome, l: m.libelleRome ?? m.libelleAppellation, s: Math.round((m.scorePrediction ?? 0) * 100) / 100 })).filter((m) => m.c)
      }
      await sleep(400)
    }
  } catch (e) {
    return { at: new Date().toISOString(), map, error: `ROMEO : ${e.message}` }
  }
  return { at: new Date().toISOString(), map }
}

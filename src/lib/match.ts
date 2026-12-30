import { territoryKm, territoryOf } from './territory'
import { LEVEL_WEIGHT, NORMS, toolsIn, type FoundTool, type ToolEntry, type ToolLevel } from './tools'
// Indice de correspondance entre une annonce et le profil (CV de référence + métiers visés).
// Calcul local, sans service externe : intitulé, compétences, niveau du poste, distance, diplôme demandé.
import type { Alert, FeedItem, MatchProfile, ResumeDoc } from '../types'
import { experiencePool, experienceTexts, trackRomeSkills, trackYears } from './tracks'
import { romeGuess, type RomeNear } from './romeNear'
import { isRomeCode } from './rome'
import { stem, strip } from './ats'
import { salaryOf } from './salary'
import { STOPWORDS } from './stopwords'

/** Mots équivalents ramenés à une même forme (français / anglais, synonymes de fonction). */
const SYN: Record<string, string> = {
  product: 'produit', produit: 'produit', produits: 'produit',
  project: 'projet', projet: 'projet', projets: 'projet', projects: 'projet',
  manager: 'chef', responsable: 'chef', head: 'chef', lead: 'chef', leader: 'chef', chef: 'chef', cheffe: 'chef', pilote: 'chef', coordinateur: 'chef', coordinatrice: 'chef',
  analyst: 'analyst', analyste: 'analyst', analystes: 'analyst',
  owner: 'owner', proprietaire: 'owner',
  delivery: 'delivery', livraison: 'delivery',
  support: 'support', assistance: 'support', helpdesk: 'support',
  digital: 'numerique', numerique: 'numerique', digitale: 'numerique',
  it: 'informatique', informatique: 'informatique', si: 'informatique', dsi: 'informatique', information: 'informatique', informations: 'informatique', systemes: 'informatique', systeme: 'informatique',
  fonctionnel: 'fonctionnel', fonctionnelle: 'fonctionnel', functional: 'fonctionnel',
  operationnel: 'operation', operationnelle: 'operation', operations: 'operation', ops: 'operation',
  transformation: 'transformation', amoa: 'moa', moa: 'moa',
  // vente et commerce : un même domaine (« Responsable des ventes », « Employé commercial »)
  commercial: 'commercial', commerciale: 'commercial', commerciaux: 'commercial', vente: 'commercial', ventes: 'commercial', vendeur: 'commercial', vendeuse: 'commercial', sales: 'commercial',
}
/** Mots de métier : présents dans l'intitulé mais absents de vos métiers visés, ils signalent un autre métier. */
const DOMAIN = new Set(
  ['marketing', 'commercial', 'commerciale', 'sales', 'vente', 'vendeur', 'business developer', 'data', 'developpeur', 'developer', 'developpement', 'ingenieur', 'engineer', 'technicien', 'comptable', 'comptabilite', 'finance', 'financier', 'juridique', 'juriste', 'achat', 'achats', 'logistique', 'communication', 'design', 'designer', 'artist', 'artiste', 'graphiste', 'qa', 'test', 'devops', 'reseau', 'reseaux', 'securite', 'cybersecurite', 'infrastructure', 'rh', 'recrutement', 'paie', 'community', 'social', 'immobilier', 'chantier', 'travaux', 'production', 'industriel', 'maintenance', 'animation', 'audio', 'level', 'game'].map((w) => SYN[w] ?? stem(w)),
)

const IGNORE = /^(h|f|x|nb|ng|hf|fh|cdi|cdd|de|la|le|les|des|du|en|et|a|au|aux|un|une|pour|chez)$/

const words = (s: string) =>
  strip((s ?? '').replace(/&#x27;|&#39;|&apos;|&rsquo;/gi, "'").replace(/&amp;/gi, '&'))
    // sigles de rayon : « F&L » (fruits et légumes), « BOF » (beurre, œufs, fromages)
    .replace(/\bf\s*&\s*l\b/g, ' fruits legumes ')
    .replace(/['’]/g, ' ')
    .split(/[^a-z0-9+#]+/)
    .filter((w) => w && !IGNORE.test(w) && !STOPWORDS.has(w))

function canon(w: string): string[] {
  if (w === 'po' || w === 'ppo') return ['produit', 'owner']
  if (w === 'ba') return ['analyst']
  if (w === 'pm') return ['produit', 'chef']
  return [SYN[w] ?? stem(w)]
}
export const canonSet = (s: string) => new Set(words(s).flatMap(canon))
/** forme courte d'un mot (« encadrez », « encadrer », « encadrement ») pour les savoir-faire ROME */
const short = (w: string) => w.slice(0, 5)
/** mots d'un savoir-faire (sans la liste des mots vides des annonces, qui écarte « équipe ») */
const romeWords = (s: string) =>
  strip(s ?? '')
    .replace(/['’]/g, ' ')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !WEAK.has(w))
/** mots trop vagues pour signaler un savoir-faire */
const WEAK = new Set(['assurer', 'mettre', 'oeuvre', 'realiser', 'effectuer', 'participer', 'veiller', 'definir', 'suivre', 'suivi', 'gerer', 'gestion', 'ensemble', 'activite', 'activites', 'operations', 'selon', 'aupres', 'afin', 'cadre', 'dans', 'leurs', 'avec', 'pour', 'leur', 'tous', 'toutes', 'votre', 'vous', 'nous', 'notre', 'sont', 'etre', 'avoir', 'plus', 'tout', 'entre', 'sous', 'vers', 'chez', 'ainsi', 'aussi', 'cette', 'elle', 'elles'])

/* ---------- profil ---------- */

export interface ProfileData {
  targets: string[]
  skills: string[]
  /** intitulés des postes déjà occupés (tout le parcours) */
  past?: string[]
  /** savoir-faire ROME du parcours (phrases longues, retrouvées par leurs mots principaux) */
  romeSkills?: string[]
  /** années d'expérience dans ce domaine */
  years?: number
  /** compétences et domaines ajoutés à la main au profil (« fruits et légumes ») : comptent aussi dans l'intitulé */
  expertise?: string[]
  degree: number
  home?: { lat: number; lon: number; nom: string }
  maxKm?: number
  /** profils de recherche ; absent : un seul profil */
  tracks?: TrackData[]
  /** métiers proches selon le ROME (chargé à part) */
  rome?: RomeNear
  /** codes ROME proches du profil en cours de notation */
  romeClose?: Map<string, string>
  /** types de contrat recherchés (vide : tous) */
  contracts?: string[]
  /** prétentions salariales : minimum acceptable (brut annuel, euros) */
  salary?: { min?: number }
  /** exigences jamais pratiquées dans ce profil (B2B, prospection...) */
  lacks?: string[]
  /** Mes outils : niveau par outil technique */
  tools?: Record<string, ToolEntry>
  /** secteurs écartés (cuisine, logistique, BTP, soins) : une annonce de ces métiers passe en « Hors critères » */
  sectorsOut?: string[]
  /** votre parcours : texte et durée de chaque expérience, pour les années demandées dans un domaine précis */
  background?: { text: string; months: number }[]
}

export interface TrackData {
  id: string
  name: string
  targets: string[]
  skills: string[]
  romeSkills: string[]
  expertise: string[]
  level?: LevelPref
  years: number
  lacks?: string[]
  cv?: ResumeDoc
}

/** Compétences du CV, découpées en éléments courts (« Microsoft 365 - SharePoint » donne deux compétences). */
export function cvSkills(doc?: ResumeDoc): string[] {
  if (!doc) return []
  const out: string[] = []
  for (const s of doc.sections) {
    if (s.hidden) continue
    if (s.type === 'skills' || s.type === 'languages')
      for (const it of s.items) {
        if (it.hidden) continue
        for (const t of [...(it.tags ?? []), it.title ?? '']) out.push(...t.split(/\s[-–]\s|[,/;&()]|\set\s/))
      }
    if (s.type === 'certifications') for (const it of s.items) if (!it.hidden && it.title) out.push(it.title)
  }
  return [...new Set(out.map((x) => x.trim()).filter((x) => x.length >= 2 && words(x).length))]
}

export function defaultTargets(alerts: Alert[], doc?: ResumeDoc): string[] {
  const t = alerts.flatMap((a) => a.keywords.split(/,|;|\||\s+ou\s+/i)).map((x) => x.trim())
  if (doc?.header.title) t.push(...doc.header.title.split(/[|•·]/).map((x) => x.trim()))
  const seen = new Set<string>()
  return t.filter((x) => x.length > 2 && !/^junior$/i.test(x) && !seen.has(strip(x)) && seen.add(strip(x)))
}

/* ---------- salaire ---------- */

const k = (n: number) => `${Math.round(n / 1000)} k€`
/**
 * Salaire annoncé comparé à votre minimum (brut annuel) : en dessous, la note baisse (nettement à plus de 15 % sous) ;
 * au-dessus, rien ne change. Salaire non indiqué : rien.
 */
export function payOf(i: FeedItem, want?: { min?: number }): MatchResult['pay'] {
  const min = want?.min
  if (!min) return undefined
  const s = salaryOf(i)
  if (!s) return undefined
  if (s.max < min * 0.85) return { tone: 'below', factor: 0.6, label: `Salaire bien sous votre minimum (${k(min)})` }
  if (s.max < min) return { tone: 'below', factor: 0.8, label: `Salaire sous votre minimum (${k(min)})` }
  return { tone: 'ok', factor: 1, label: `Salaire au niveau de votre minimum (${k(min)}) ou au-dessus` }
}

/* ---------- type de contrat ---------- */

export const CONTRACT_TYPES = ['CDI', 'CDD', 'Intérim', 'Alternance', 'Stage', 'Freelance'] as const
const CONTRACT_RE: [string, RegExp][] = [
  ['CDI', /\bcdi\b|contrat a duree indeterminee|permanent contract/],
  ['CDD', /\bcdd\b|contrat a duree determinee/],
  ['Intérim', /\binterim|travail temporaire|mission d.interim/],
  ['Alternance', /alternan|apprenti|contrat de professionnalisation|contrat pro\b|work.?study/],
  ['Stage', /\bstages?\b|stagiaire|internship|\bintern\b/],
  ['Freelance', /freelance|free.lance|independant|portage salarial/],
]
const kinds = (s: string) => CONTRACT_RE.filter(([, re]) => re.test(s)).map(([k]) => k)

/**
 * Types de contrat proposés par l'annonce : celui du site et ceux de l'intitulé (« Poste Junior / Stage / Alternance »),
 * sinon la mention « Type de contrat : ... » du texte. Un poste junior proposé avec un stage ou une alternance est aussi un emploi.
 */
export function contractsOf(i: FeedItem): string[] {
  const title = strip(i.title)
  const inTitle = kinds(title)
  const alt = /\b(junior|poste|emploi|confirme|senior)\b/.test(title) && /\/|\bou\b/.test(title)
  // « Apprenti assistant de formation » : le CDI ou CDD indiqué par le site n'est que la forme du contrat d'apprentissage
  const trainee = (inTitle.includes('Alternance') || inTitle.includes('Stage')) && !alt
  const found = new Set(trainee ? inTitle : [...kinds(strip(i.contract ?? '')), ...inTitle])
  if (found.size && alt && !found.has('CDD')) found.add('CDI')
  if (!found.size) {
    const m = /(?:type de contrat|nature du contrat|contrat propose|contrat)\s*:\s*([^\n.;]{0,60})/.exec(strip(i.fullText ?? ''))
    if (m) for (const k of kinds(m[1])) found.add(k)
  }
  if (!found.size) {
    // texte collé : « CDD de 6 mois », « poste en CDD », ligne d'en-tête « Hybride · CDD » (LinkedIn, Indeed...)
    const t = strip(i.fullText ?? '')
    const head = t.split('\n').slice(0, 25).filter((l) => l.length < 60 && /\b(cdi|cdd|interim|stage|alternance|freelance)\b/.test(l))
    for (const l of head) for (const k of kinds(l)) found.add(k)
    const m = /\b(?:en|un|d.un) (cdi|cdd)\b|\b(cdi|cdd) (?:de|d.une duree de|d.environ) \d+ mois|contrat a duree (in)?determinee/.exec(t)
    if (!found.size && m) found.add(/indetermin|cdi/.test(m[0]) ? 'CDI' : 'CDD')
  }
  return [...found]
}

/* ---------- géolocalisation (geo.api.gouv.fr, mise en cache) ---------- */

const GEO_KEY = 'resume-geo-3' // 3 : communes abrégées relues (« Saint-Jean »)
export type GeoPoint = { lat: number; lon: number; reg?: string }
let geoCache: Record<string, GeoPoint | null> = {}
try {
  localStorage.removeItem('resume-geo-2')
  geoCache = JSON.parse(localStorage.getItem(GEO_KEY) ?? '{}')
  // les lieux restés introuvables sont recherchés à nouveau une fois (recherche des lieux nommés ajoutée)
  if (!localStorage.getItem('resume-geo-poi')) {
    for (const k of Object.keys(geoCache)) if (geoCache[k] === null) delete geoCache[k]
    localStorage.setItem('resume-geo-poi', '1')
  }
} catch {
  geoCache = {}
}
/** pour les tests : position connue d'un lieu */
export const setGeoForTest = (name: string, g: GeoPoint) => void (geoCache[strip(name)] = g)
const pending = new Map<string, Promise<void>>()
/** lieux introuvables pendant cette session (réseau) : pas de nouvel essai avant rechargement */
const failed = new Set<string>()

/** Nom de commune exploitable à partir d'un lieu d'annonce (« Montpellier (34) », « 34 - MONTPELLIER »...). */
export function placeName(loc?: string): string | undefined {
  if (!loc) return undefined
  if (/distance|t[ée]l[ée]travail|remote|^\s*france\s*$|^(occitanie|[iî]le-de-france|r[ée]gion)/i.test(loc)) return undefined
  const s = loc
    .replace(/\(.*?\)/g, ' ')
    .replace(/^\s*\d{2,3}\s*-\s*/, '')
    .replace(/,.*$/, '')
    .replace(/\s+-\s+(france|belgique|suisse|luxembourg)\b.*$/i, '')
    .replace(/\bville de\s+/i, '')
    .replace(/\bcedex\b.*$/i, '')
    .replace(/\d{5}/g, ' ')
    .trim()
  return s.length > 1 ? s : undefined
}

/** Département indiqué dans un lieu : « (92) », « 34 - Montpellier », « 33185 ». */
export function deptOf(loc?: string): string | undefined {
  if (!loc) return undefined
  const m = /\((\d{2}|2[AB]|97\d)\)|^\s*(\d{2}|2[AB])\s*-|\b(\d{2})\d{3}\b/i.exec(loc)
  return (m?.[1] ?? m?.[2] ?? m?.[3])?.toUpperCase()
}

/**
 * Lieu indiqué dans le texte de l'annonce : « basé à La Défense (92) », « Localisation : Le Haillan (33) »,
 * « Lieu de travail : Toulouse ». Utile quand le site n'affiche que « France » ou une région.
 */
export function textLocation(i: FeedItem): string | undefined {
  const t = `${i.fullText ?? ''}\n${i.description ?? ''}`
  // fiche France Travail : « Lieu de travail 34 - Montpellier »
  const ft = t.match(/[Ll]ieu de travail\s*:?\s*(\d{2,3}|2[AB])\s*-\s*([A-ZÉÈÎÂ][\wÀ-ÿ'’ -]*?)\s*(?:\n|$)/)
  if (ft) return `${ft[2].trim()} (${ft[1]})`
  const re =
    /(?:[Bb]as[ée]e?s?\s+(?:à|a|au|sur|en|dans)|[Ll]ocalisation\s*:|[Ll]ieu\s+de\s+travail\s*:|[Ll]ieu\s*:|[Ll]ocalis[ée]e?\s+(?:à|a|au)|[Ss]itu[ée]e?\s+(?:à|a|au)|[Pp]oste\s+(?:situ[ée]\s+|bas[ée]\s+)?(?:à|a|sur))\s*(?:la ville de\s+)?((?:[A-ZÉÈÎÂ][\wÀ-ÿ'’-]*|de|du|des|la|le|les|sur|en|l['’])(?:[ \t-]+(?:[A-ZÉÈÎÂ][\wÀ-ÿ'’-]*|de|du|des|la|le|les|sur|en|l['’]))*(?:\s*\(\s*(?:\d{2,3}|2[AB])\s*\))?)/g
  for (const m of t.matchAll(re)) {
    const v = m[1].replace(/\s+(de|du|des|la|le|les|sur|en|l['’])$/i, '').trim()
    if (v.length < 3 || /^(France|Remote|Télétravail|Paris et|Notre|Nos|Votre|Vous|Le|La|Les)$/i.test(v)) continue
    return v
  }
  return undefined
}

/** Lieu à retenir : celui du site, sauf s'il est générique (« France », une région) et que le texte précise mieux. */
export function locationOf(i: FeedItem): { loc?: string; fromText: boolean } {
  // une adresse web rangée par erreur dans le lieu (annonce ajoutée depuis un lien) : on cherche le lieu dans le texte
  if (/https?:|www\./i.test(i.location ?? '')) {
    const t = textLocation(i)
    return { loc: t, fromText: !!t }
  }
  if (placeName(i.location)) return { loc: i.location, fromText: false }
  const t = textLocation(i)
  return t ? { loc: t, fromText: true } : { loc: i.location, fromText: false }
}

/** clé de cache : le département, quand il est donné, distingue les homonymes (« Saint-Jean (31) ») */
const geoKey = (name: string, dept?: string) => strip(name) + (dept ? ` (${dept.toLowerCase()})` : '')

export function geoOf(loc?: string): GeoPoint | null | undefined {
  const k = placeName(loc)
  const byName = k ? (geoCache[geoKey(k, deptOf(loc))] ?? geoCache[strip(k)]) : null
  if (byName) return byName
  // commune inconnue (« La Défense ») : centre de la principale commune du département
  const d = deptOf(loc)
  if (d) return geoCache[`dep:${d}`] ?? (byName === null ? undefined : byName)
  return k ? byName : null
}

type Commune = { nom?: string; centre?: { coordinates: [number, number] }; codeRegion?: string; codeDepartement?: string; population?: number; _score?: number }

/**
 * Commune désignée par un nom d'annonce : le nom exact d'abord, sauf s'il s'agit d'une petite commune lointaine alors qu'une
 * commune proche commence par ce nom (« Saint-Jean » : Saint-Jean-de-Védas, pas Saint-Jean en Haute-Garonne) ; sinon un nom abrégé (« Castelnau » pour Castelnau-le-Lez,
 * « Saint-Jean » pour Saint-Jean-de-Védas) désigne en général la commune la plus proche de chez vous, les alertes étant locales.
 */
export function pickCommune(name: string, list: Commune[], near?: { lat: number; lon: number }, dept?: string): Commune | undefined {
  // département donné par l'annonce : il tranche
  const inDept = dept ? list.filter((c) => c.codeDepartement?.toUpperCase() === dept) : []
  if (inDept.length) list = inDept
  const key = (s?: string) => strip(s ?? '').replace(/[^a-z0-9]+/g, ' ').trim()
  const q = key(name)
  const exact = list.filter((c) => key(c.nom) === q && c.centre)
  exact.sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
  const prefixed = list.filter((c) => key(c.nom).startsWith(`${q} `) && c.centre)
  if (exact.length && (!near || inDept.length || (exact[0].population ?? 0) >= 20000)) return exact[0]
  if (near) {
    const d = (c: Commune) => km(near, { lat: c.centre!.coordinates[1], lon: c.centre!.coordinates[0] })
    const here = exact.find((c) => d(c) <= 60)
    if (here) return here
    const close = prefixed.filter((c) => d(c) <= 60).sort((a, b) => d(a) - d(b))[0]
    if (close) return close
  }
  if (exact.length) return exact[0]
  return prefixed.sort((a, b) => (b.population ?? 0) - (a.population ?? 0))[0] ?? list[0]
}

/** Géolocalise les lieux inconnus ; appelle onDone quand de nouvelles positions sont connues. */
export function geocode(locs: (string | undefined)[], onDone: () => void, near?: { lat: number; lon: number }) {
  const places = new Map<string, { name: string; dept?: string }>()
  for (const l of locs) {
    const name = placeName(l)
    if (name) places.set(geoKey(name, deptOf(l)), { name, dept: deptOf(l) })
  }
  const names = [...places].filter(([k]) => !(k in geoCache) && !pending.has(k) && !failed.has(k))
  const depts = [...new Set(locs.map(deptOf).filter((x): x is string => !!x))].filter((d) => !(`dep:${d}` in geoCache) && !pending.has(`dep:${d}`) && !failed.has(`dep:${d}`))
  const todo: [string, () => Promise<void>][] = [
    ...names.slice(0, 40).map(([key, { name, dept }]): [string, () => Promise<void>] => [
      key,
      async () => {
        const r = await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(name)}&fields=nom,centre,codeRegion,codeDepartement,population&boost=population&limit=300`)
        const c = pickCommune(name, (await r.json()) as Commune[], near, dept)
        if (c?.centre) {
          geoCache[key] = { lon: c.centre.coordinates[0], lat: c.centre.coordinates[1], reg: c.codeRegion }
          return
        }
        // pas une commune (« Saint-Quentin-en-Yvelines », « Sophia Antipolis », « Marne-la-Vallée ») : lieux nommés de l'IGN
        const g = await fetch(`https://data.geopf.fr/geocodage/search?index=poi&limit=1&q=${encodeURIComponent(name)}`)
        const f = ((await g.json()) as { features?: { geometry: { coordinates: [number, number] } }[] }).features?.[0]
        geoCache[key] = f ? { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] } : null
      },
    ]),
    ...depts.slice(0, 20).map((d): [string, () => Promise<void>] => [
      `dep:${d}`,
      async () => {
        const r = await fetch(`https://geo.api.gouv.fr/departements/${d}/communes?fields=centre,population,codeRegion`)
        const list = ((await r.json()) as { centre?: { coordinates: [number, number] }; population?: number; codeRegion?: string }[]).sort((a, b) => (b.population ?? 0) - (a.population ?? 0))
        const c = list[0]
        geoCache[`dep:${d}`] = c?.centre ? { lon: c.centre.coordinates[0], lat: c.centre.coordinates[1], reg: c.codeRegion } : null
      },
    ]),
  ]
  if (!todo.length) return
  Promise.all(
    todo.map(([k, run]) => {
      const p = run()
        .catch(() => {
          failed.add(k) // réessai à la prochaine ouverture
        })
        .finally(() => pending.delete(k))
      pending.set(k, p)
      return p
    }),
  ).then(() => {
    try {
      localStorage.setItem(GEO_KEY, JSON.stringify(geoCache))
    } catch {
      /* stockage plein ou indisponible */
    }
    onDone()
  })
}

export const REGIONS: Record<string, string> = {
  '11': 'Île-de-France', '24': 'Centre-Val de Loire', '27': 'Bourgogne-Franche-Comté', '28': 'Normandie', '32': 'Hauts-de-France', '44': 'Grand Est', '52': 'Pays de la Loire', '53': 'Bretagne', '75': 'Nouvelle-Aquitaine', '76': 'Occitanie', '84': 'Auvergne-Rhône-Alpes', '93': "Provence-Alpes-Côte d'Azur", '94': 'Corse',
}

/** Région d'une annonce (code INSEE), si son lieu est géolocalisé. */
export const regionOf = (i: FeedItem) => geoOf(locationOf(i).loc)?.reg

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180
  const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(x))
}

/* ---------- calcul ---------- */

export interface MatchResult {
  score: number
  title: { v: number; target?: string; other?: string; /** ajout manuel : l'intitulé ne compte pas (vous avez choisi l'annonce) */ ignored?: boolean }
  skills: { v: number; matched: string[]; total: number; /** phrase de l'annonce où chaque savoir-faire ROME a été retrouvé */ quotes?: Record<string, string> } | null
  level: { v: number; label: string; kind: 'junior' | 'neutral' | 'mid' | 'senior'; quote?: string; pref: LevelPref; domain?: string; min?: number; gap?: string }
  place: { v: number; label: string }
  degree?: { required: number; strict: boolean; factor: number; quote?: string }
  /** hors critères (note 0) : raison */
  out?: string
  /** texte complet non lu : note plafonnée */
  /** note provisoire : texte complet de l'annonce non lu (expérience et diplôme demandés inconnus) */
  provisional?: boolean
  /** ajustement selon vos choix passés */
  learned?: number
  /** exigences de l'annonce que vous n'avez jamais pratiquées */
  lacks?: { found: string[]; strong: string[]; inLevel: string[]; factor: number }
  /** technicité : outils demandés par l'annonce et part couverte par Mes outils */
  tech?: { tools: (FoundTool & { level?: ToolLevel })[]; coverage: number; factor: number; out?: boolean; /** un ou deux outils : pas d'effet sur la note */ few?: boolean }
  /** salaire de l'annonce comparé à vos prétentions */
  pay?: { tone: 'below' | 'ok'; label: string; factor: number }
  /** métier ROME probable de l'annonce et sa proximité avec vos profils */
  rome?: { code: string; label: string; near?: string; far?: boolean }
  /** profil de recherche retenu (nature du poste, ou choix manuel) */
  track?: { id: string; name: string; forced?: boolean; nature?: Nature[] }
}

/** Niveau d'expérience recherché pour une alerte. */
export type LevelPref = 'junior' | 'any' | 'senior'

const NUMS: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, quinze: 15 }
const N = String.raw`(\d{1,2}|un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|quinze)`
const toN = (x: string) => (/^\d+$/.test(x) ? Number(x) : NUMS[x] ?? NaN)

export interface Experience {
  /** années minimum demandées (0 = débutant accepté) */
  min?: number
  max?: number
  kind: 'junior' | 'neutral' | 'mid' | 'senior'
  label: string
  /** extrait de l'annonce */
  quote?: string
  /** domaine où ces années sont demandées (« broadcast », « data et l'ia », « emballage flexible ») */
  domain?: string
}

// « 7+ years … in the broadcast industry », « 10 ans d'expérience ou plus dans la data et l'IA », « dans le secteur de l'emballage »
const DOMAIN_EN = /\b(?:in|within)\s+(?:the\s+)?([a-z][a-z &/-]{2,40}?)\s+(?:industry|industries|sector|market|space|field|domain)\b/
const DOMAIN_FR = /\b(?:dans|au sein)\s+(?:de\s+)?(?:(?:le|la|les|l')\s*)?(?:(?:secteur|domaine|industrie|filiere|univers|monde)\s+(?:de\s+la\s+|de\s+l'|du\s+|des\s+|de\s+)?)?([a-z][a-z' &/-]{2,60}?)(?=\s*(?:,|\(|\)|;|:|$|\bdont\b|\bincluant\b|\bavec\b|\bainsi\b|\bet (?:vous|une|un)\b|\bpour\b|\bsur\b|\bou (?:plus|equivalent)\b))/
function domainIn(s: string, from: number): string | undefined {
  const rest = s.slice(from, from + 220).replace(/[’`]/g, "'")
  const m = DOMAIN_EN.exec(rest) ?? DOMAIN_FR.exec(rest)
  const d = m?.[1]?.trim()
  // « dans un poste similaire », « dans une fonction » : pas un domaine
  if (!d || /^(un|une|des|ce|cette|votre|vos|nos|notre|poste|fonction|role|position|similar|similaire|equivalent|le meme|la meme)\b/.test(d)) return undefined
  return d
}

/**
 * Expérience demandée : on cherche, phrase par phrase, « expérience » ou « expérimenté » et ce qui l'accompagne
 * (« 3 à 5 ans », « au moins 2 années », « première expérience », « 5+ years »), plus junior, senior, débutant, confirmé.
 */
export function experienceOf(title: string, text: string, level?: string): Experience {
  const t = strip(title)
  if (/\b(junior|debutant|debutante|jr)\b|premier emploi|jeune diplome|\bstage\b|stagiaire|alternan|apprenti/.test(t)) return { min: 0, max: 2, kind: 'junior', label: 'Poste junior ou débutant' }
  // poste senior par l'intitulé : le texte peut encore préciser les années et le domaine (« 10 ans dans la data et l'IA »)
  const seniorTitle = /\b(senior|sr|expert|experte|experimente|experimentee|confirme|confirmee|lead|principal|staff)\b|head of|\bdirect(eur|rice|or)\b/.test(t)
  // le niveau affiché par le site (« Niveau hiérarchique : Premier emploi » sur LinkedIn) est souvent mal renseigné
  // par le recruteur : il ne sert que si le texte ne dit rien de l'expérience demandée
  const fl = strip(level ?? '')

  // texte collé sans espace (« au moins8 ans », « minimum5 ans ») : on sépare le nombre du mot qui le précède
  const sentences = strip(text).replace(/\s+/g, ' ').replace(/([a-z])(\d)/g, '$1 $2').split(/(?<=[.!?;•\n])\s+|\s[-•]\s/)
  let found: Experience | undefined
  const keep = (e: Experience) => {
    // on garde l'exigence la plus forte trouvée dans l'annonce
    if (!found || (e.min ?? 0) > (found.min ?? 0) || (found.kind === 'neutral' && e.kind !== 'neutral')) found = e
  }
  for (const sRaw of sentences) {
    if (!/experien|experiment|\bans\b|annees?|years?|junior|senior|debutant|confirme/.test(sRaw)) continue
    const s = sRaw.slice(0, 400)
    const q = sRaw.slice(0, 160)
    const hasExp = /experien|experiment|years? of|years? experience|\bxp\b|pratique|anciennete/.test(s)
    if (hasExp) {
      const range = new RegExp(String.raw`\b${N}\s*(?:a|-|ou|/)\s*${N}\s*(?:ans|annees?|years?)`).exec(s)
      const single = new RegExp(String.raw`(?:minimum|au moins|plus de|min\.?|>\s*)?\s*\b${N}\s*(\+)?\s*(?:ans|annees?|years?)(?:\s+minimum)?`).exec(s)
      if (range) {
        const a = toN(range[1])
        const b2 = toN(range[2])
        if (a < 25 && b2 < 30) keep({ min: a, max: b2, kind: a >= 5 ? 'senior' : a >= 3 ? 'mid' : 'junior', label: `${a} à ${b2} ans d'expérience`, quote: q, domain: domainIn(s, range.index) })
        continue
      }
      // « depuis 20 ans », « plus de 30 ans d'existence » : l'entreprise, pas le candidat
      if (single && !/depuis|existence|cree|fond|histoire|leader|plus de \d+ ans d.experience dans (le|la|les) (secteur|domaine)/.test(s.slice(Math.max(0, single.index - 30), single.index + 40))) {
        const n = toN(single[1])
        if (n < 25) {
          keep({ min: n, kind: n >= 5 ? 'senior' : n >= 3 ? 'mid' : 'junior', label: `${n}${single[2] ? '+' : ''} an${n > 1 ? 's' : ''} d'expérience minimum`, quote: q, domain: domainIn(s, single.index) })
          continue
        }
      }
      // « profil non expérimenté recherché », « inexpérimenté », « pas forcément expérimenté » : débutant accepté
      if (/debutant|sans experience|aucune experience|jeune diplome|experience (n.est pas|non) (exigee|requise|obligatoire)|(non|peu) experimente|inexperiment|pas (forcement |necessairement |obligatoirement )?experimente|entry.level|no (prior |previous )?experience (is )?(required|needed|necessary)/.test(s)) {
        keep({ min: 0, max: 2, kind: 'junior', label: 'Débutant accepté', quote: q })
        continue
      }
      if (/premiere experience|1ere experience|une experience (en|dans|sur|de) [^.]{0,60}(serait|est|sont|seraient) (un|de vrais|des) (plus|atouts?)/.test(s)) {
        // « une première expérience en environnement Agile est un atout » : appréciée, pas exigée
        if (/atouts?|un plus|apprecie|souhaite|bienvenue?|appreciable|valorise/.test(s) && !/exige|requis|indispensable|obligatoire|imperati/.test(s))
          keep({ min: 0, max: 2, kind: 'junior', label: 'Première expérience appréciée, pas exigée', quote: q })
        else keep({ min: 1, max: 3, kind: 'junior', label: 'Première expérience demandée', quote: q })
        continue
      }
      if (/(deuxieme|seconde|2e|2eme) experience/.test(s)) {
        keep({ min: 2, max: 3, kind: 'junior', label: 'Deuxième expérience', quote: q })
        continue
      }
      if (/(solide|significative|longue|forte|confirmee|reussie de plusieurs|importante) experience|experience (solide|significative|confirmee|importante|averee)|(?<!(non|peu|pas|in|forcement|necessairement) ?)experimente|profil (senior|confirme)|(proven|solid|strong|extensive|significant|substantial|demonstrated|several years of) (hands.on )?(experience|track record)|experienced (product|professional|in|with)/.test(s)) {
        keep({ min: 4, kind: 'mid', label: 'Expérience significative demandée', quote: q })
        continue
      }
    }
    if (/\bjunior\b|debutants? (accepte|bienvenu)/.test(s)) keep({ min: 0, max: 2, kind: 'junior', label: 'Junior ou débutant accepté', quote: q })
    else if (/\bsenior\b|profil confirme/.test(s)) keep({ min: 5, kind: 'senior', label: 'Profil senior recherché', quote: q })
  }
  if (seniorTitle) return found && (found.min ?? 0) >= 5 ? found : { min: 5, kind: 'senior', label: 'Poste senior (intitulé)', domain: found?.domain, quote: found?.domain ? found.quote : undefined }
  if (found) return found
  if (/premier emploi|debutant|stage/.test(fl)) return { min: 0, max: 2, kind: 'junior', label: `Niveau indiqué par le site : ${level}` }
  if (/directeur|cadre dirigeant/.test(fl)) return { min: 8, kind: 'senior', label: `Niveau indiqué par le site : ${level}` }
  return { kind: 'neutral', label: 'Expérience non précisée' }
}

/** Note du niveau selon ce que vous visez pour l'alerte : junior (0 à 2 ans), tous niveaux, ou confirmé / management. */
export function levelScore(e: Experience, pref: LevelPref, years?: number): number {
  const min = e.min ?? (e.kind === 'neutral' ? undefined : 0)
  // expérience demandée bien au-delà de la vôtre dans ce domaine
  if (pref !== 'junior' && years !== undefined && min !== undefined && min > years + 2) return min > years + 4 ? 0.15 : 0.35
  if (pref === 'junior') {
    if (e.kind === 'neutral') return 0.6
    if ((min ?? 0) <= 2) return 1
    if ((min ?? 0) <= 3) return 0.5
    if ((min ?? 0) <= 4) return 0.3
    return 0.1
  }
  if (pref === 'senior') {
    // ouvert aux débutants : un profil expérimenté reste recevable, surtout si un peu d'expérience est demandée
    if (e.kind === 'junior') return (min ?? 0) >= 2 ? (years !== undefined && years >= min! ? 0.85 : 0.5) : (min ?? 0) >= 1 ? 0.3 : 0.15
    if (e.kind === 'neutral') return 0.7
    if ((min ?? 0) >= 5) return 1
    return (min ?? 0) >= 3 ? 0.85 : 0.5
  }
  return e.kind === 'neutral' ? 0.7 : (min ?? 0) >= 8 ? 0.4 : 0.8
}

const DOMAIN_STOP = new Set('et and or ou la le les l de du des d the of a au aux en in secteur domaine industrie industry industries sector market filiere univers monde'.split(' '))
const TEAM_NOUN = String.raw`(?:collaborateurs?|personnes|people|salaries|employees|employes|etp|fte|agents|consultants|techniciens|ingenieurs|membres|conseillers|direct reports|reports)`

/** Plus grande équipe encadrée citée dans votre parcours (« équipes pouvant atteindre 20 personnes »). */
function teamMaxOf(bg: { text: string }[]): number | undefined {
  let max = 0
  for (const e of bg) for (const m of strip(e.text).matchAll(new RegExp(String.raw`\b(\d{1,4})\s*${TEAM_NOUN}\b`, 'g'))) max = Math.max(max, Number(m[1]))
  return max || undefined
}

/** Écart entre l'expérience demandée et votre parcours : domaine jamais pratiqué, ou équipe bien plus grande. */
function gapOf(level: MatchResult['level'], text: string, bg?: { text: string; months: number }[]): string | undefined {
  if (!bg?.length) return undefined
  const min = level.min ?? 0
  if (level.domain && min >= 3) {
    const kws = level.domain.split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !DOMAIN_STOP.has(w))
    if (kws.length) {
      const need = kws.length <= 2 ? kws.length : Math.ceil(kws.length / 2)
      const months = bg.filter((e) => { const t = ` ${strip(e.text).replace(/[^a-z0-9]+/g, ' ')} `; return kws.filter((w) => t.includes(` ${w} `) || (w.length >= 5 && t.includes(` ${w.slice(0, -1)}`))).length >= need }).reduce((a, e) => a + e.months, 0)
      if (months < min * 12 * 0.5) return `${min} ans demandés dans « ${level.domain} », ${months >= 12 ? `${Math.round(months / 12)} an${months >= 24 ? 's' : ''} dans votre parcours` : 'absent de votre parcours'}`
    }
  }
  const mine = teamMaxOf(bg)
  // une exigence adressée au candidat (« vous justifiez… de 50 collaborateurs ou plus »), pas la taille de l'entreprise
  let n = 0
  for (const sen of strip(text).split(/(?<=[.!?;\n])\s+/)) {
    if (!/manag|encadr|dirig|direction|\blead|team of/.test(sen) || !/\bvous\b|\byou\b|experien|justifi/.test(sen) || /rejoign|rejoindre|\bnotre\b|\bnos\b|\bour\b|\bwe\b|\bnous\b|groupe|comptons|regroupe|emploie/.test(sen)) continue
    const m = new RegExp(String.raw`\b(\d{2,4})\s*\+?\s*${TEAM_NOUN}`).exec(sen)
    if (m) n = Math.max(n, Number(m[1]))
  }
  if (mine && n >= Math.max(2 * mine, mine + 15)) return `équipes de ${n} personnes ou plus demandées, ${mine} au plus dans votre parcours`
  return undefined
}

function levelOf(i: FeedItem, text: string, pref: LevelPref, years?: number): MatchResult['level'] {
  const e = experienceOf(i.title, text, i.facts?.level ?? i.experience)
  return { v: levelScore(e, pref, years), label: e.label, kind: e.kind, quote: e.quote, pref, domain: e.domain, min: e.min }
}

/**
 * Diplôme demandé. On tolère un niveau au-dessus du vôtre (bac+3 pour un bac+2) ; au-delà, la note baisse,
 * fortement si l'exigence est ferme.
 */
function degreeOf(text: string, mine: number, years = 0): MatchResult['degree'] {
  // une fourchette (« Bac +2 à Bac +5 », « Bac+3/5 ») demande le plus bas des deux niveaux
  const t = strip(text)
  let req = 0
  let strict = false
  let quote = ''
  // plusieurs diplômes au choix (« selon ta situation : Bac+3/4 avec 2 ans d'expérience, Bac+5 avec ou sans ») : le plus accessible compte
  const found: { n: number; quote: string; strict: boolean; upTo?: number }[] = []
  let choice = false
  // annonces en anglais : « Master's degree », « Bachelor's degree », « PhD », « MSc »
  const LEVEL: Record<string, number> = { doctorat: 8, phd: 8, doctorate: 8, bachelor: 3, licence: 3, bsc: 3 }
  for (const m of t.matchAll(/bac\s*\+\s*(\d)(?:\s*(?:\/|a|au|ou|-)\s*(?:bac\s*)?\+?\s*(\d))?|\b(master|mba|ingenieur|grande ecole|doctorat|doctorate|phd|msc|bachelor|bsc|licence|\bm2\b|niveau 7|rncp 7)\b/g)) {
    const n = m[1] ? Number(m[1]) : (LEVEL[m[3]] ?? 5)
    if (n > 8) continue
    const ctx = t.slice(Math.max(0, m.index! - 70), m.index! + 70)
    // catalogue d'une école (« plus de 300 formations préparant à des diplômes du niveau CAP au Bac+5 ») : pas une exigence
    const lead = t.slice(Math.max(0, m.index! - 200), m.index!).split(/[.!?;\n]/).pop()!
    if (/\b(du|de) (niveau )?(cap|bep|bac)( \+ ?\d)? (au|a) $|\b(propos\w*|dispens\w*|delivr\w*)\b.*\b(formations|diplomes|cursus)\b/.test(lead) && !/\b(vous|tu|votre profil|profil recherche)\b/.test(lead)) continue
    // « ingénieur » seul est souvent un intitulé, pas un diplôme demandé
    if (m[3] === 'ingenieur' && !/diplom|ecole|formation/.test(ctx)) continue
    // « licence » : aussi une licence logicielle ; diplôme seulement dans un contexte de formation
    if (m[3] === 'licence' && !/diplom|formation|niveau|titulaire|bac|universit/.test(ctx)) continue
    if (!/exig|requis|obligatoire|minimum|imperati|indispensable|formation|diplom|titulaire|niveau|issu|cursus|vous avez|vous etes|profil|de type|souhait|il (te|vous) faudra|pour candidater|selon (ta|votre) situation|avec \d+ ans|degree|required|requirement|qualification|education|background|graduate|diploma|you hold|you have|must|preferred/.test(ctx)) continue
    // « Bac+5 souhaité ou bac+2/3 validé avec expérience » : deux voies d'accès, la plus accessible compte
    if (/selon (ta|votre) situation|au choix|avec ou sans|soit (un|une|bac)|\bou (un |une |d'un |le )?(bac|master|licence|diplome|titre)/.test(ctx)) choice = true
    // Bac+5 demandé (« De formation Bac +5 en informatique ou équivalent ») : exigé, même sans le mot « obligatoire »,
    // sauf s'il est seulement souhaité ou si une expérience peut le remplacer
    const soft = /souhait|apprecie|idealement|un plus|serait un atout|de preference|preferred|nice to have|is a plus|bonus/.test(ctx)
    const alt = /ou (une |d'une )?experience|equivalent experience|or (equivalent|meaningful|relevant|related) (experience|work)|ou equivalence|\bvae\b/.test(ctx)
    const said = /exig|requis|obligatoire|imperati|indispensable|minimum|required|mandatory|must/.test(ctx) && !/ou equivalent|ou experience|equivalence|or equivalent|or related|equivalent experience|preferred/.test(ctx)
    found.push({ n, quote: m[0], strict: said || (n >= 5 && !soft && !alt), upTo: m[2] ? Number(m[2]) : undefined })
  }
  // « Bac+3 à Bac+5 (licence, master) » : le master cité fait partie de la fourchette, le niveau demandé reste Bac+3
  const ranges = found.filter((f) => f.upTo)
  if (ranges.length) for (let k = found.length - 1; k >= 0; k--) if (!found[k].upTo && ranges.some((r) => found[k].n > r.n && found[k].n <= r.upTo!)) found.splice(k, 1)
  if (found.length) {
    const pick = found.reduce((a, b) => (choice ? (b.n < a.n ? b : a) : b.n > a.n ? b : a))
    req = pick.n
    quote = pick.quote
    // un choix entre diplômes de même niveau (« école d'ingénieur ou master ») reste une exigence
    strict = pick.strict && !(choice && found.some((f) => f.n !== pick.n))
  }
  // un niveau au-dessus est toléré ; dix ans d'expérience dans le métier en valent un de plus (Bac+2 et 18 ans de management : Bac+4 recevable)
  const ok = mine + 1 + (years >= 10 ? 1 : 0)
  if (!req || req <= ok) return undefined
  const gap = req - ok
  return { required: req, strict, quote, factor: strict ? (gap >= 2 ? 0.4 : 0.55) : gap >= 2 ? 0.6 : 0.75 }
}

/** Nombre de savoir-faire distincts : deux compétences qui partagent un mot porteur (hors mots trop généraux) n'en font qu'un. */
const GENERIC_ROOTS = new Set(['equip', 'gestion', 'travail', 'assur', 'compet', 'princip', 'outil', 'activit', 'mettr', 'oeuvr', 'realis'].map((w) => short(w)))
const SOFT = /\b(esprit|sens (du|de l|des)|travail\w* en (equipe|groupe)|en groupe|autonomi\w*|rigueur|rigoureu\w*|curiosit\w*|dynami\w*|relationnel|qualites? d.ecoute|adaptabilit\w*|initiative|polyvalen\w*|motivation|ponctualit\w*|bienveillan\w*|aisance)\b/
export function conceptCount(list: string[]): number {
  const groups: Set<string>[] = []
  const soft = new Map<Set<string>, boolean>()
  for (const s of list) {
    const roots = new Set(romeWords(s).map(short).filter((r) => !GENERIC_ROOTS.has(r)))
    if (!roots.size) roots.add(strip(s))
    const hit = groups.filter((g) => [...roots].some((r) => g.has(r)))
    const merged = new Set([...roots, ...hit.flatMap((g) => [...g])])
    for (const g of hit) groups.splice(groups.indexOf(g), 1)
    groups.push(merged)
    soft.set(merged, (hit.every((g) => soft.get(g)) || !hit.length) && SOFT.test(strip(s)))
  }
  // qualités personnelles (esprit d'équipe, sens du service, autonomie) : demandées partout, elles comptent pour moitié
  return groups.reduce((n, g) => n + (soft.get(g) ? 0.5 : 1), 0)
}

export function matchItem(i: FeedItem, p: ProfileData, pref: LevelPref = 'any'): MatchResult {
  const body = [i.fullText ?? '', i.description ?? '', i.facts?.education ?? '', i.facts?.experience ?? '', i.facts?.skills ?? ''].join('\n')
  const text = `${i.title}\n${body}`

  // intitulé : part des mots du métier visé retrouvés dans le titre
  const tw = canonSet(i.title)
  let title: MatchResult['title'] = { v: 0 }
  // mots qui changent de métier (« Product Marketing Manager » n'est pas « Product Manager »)
  // un domaine déjà exercé n'en est pas un autre (« Responsable des ventes » après « Employé commercial »)
  const targetWords = new Set([...p.targets, ...(p.past ?? [])].flatMap((t) => [...canonSet(t)]))
  // métiers de cuisine et de restauration (« Chef gérant » en restauration collective demande un chef cuisinier) :
  // un autre métier, sauf si l'un de vos métiers visés en fait partie
  const kitchen = (c?: string) => !!c && /^(G16|G18|D110[1-4])/.test(c)
  const kitchenOther = (kitchen(i.rome) || /\b(cuisin\w*|restauration collective|chef de partie|second de cuisine|commis)\b/.test(strip(i.title))) && !(p.rome && [...p.rome.groups].some((g) => /^(G16|G18|D11)/.test(g))) && !p.targets.some((t) => /cuisin|restaur/.test(strip(t)))
  const otherDomain = words(i.title).find((w) => canon(w).some((c) => DOMAIN.has(c) && !targetWords.has(c))) ?? (kitchenOther ? 'restauration' : undefined)
  for (const t of p.targets) {
    const w = [...canonSet(t)]
    if (!w.length) continue
    const hit = w.filter((x) => tw.has(x))
    let v = hit.length / w.length
    // seul « responsable / manager / chef / lead » en commun : n'importe quel encadrement, pas forcément le métier
    // idem pour « informatique » seul (« Systèmes d'information » trouvé dans « Gestionnaire de parc informatique ») : le domaine, pas le métier
    // (l'expression entière dans l'intitulé, « Responsable des systèmes d'information », reste une vraie correspondance)
    if (hit.length && hit.every((x) => x === 'chef' || x === 'informatique') && !(hit.includes('informatique') && ` ${words(i.title).join(' ')} `.includes(` ${words(t).join(' ')} `))) v = Math.min(v, 0.4)
    if (otherDomain) v *= 0.5
    if (v > title.v) title = { v, target: t, other: otherDomain }
  }
  // domaine d'expertise du profil dans l'intitulé (« Formateur Rayon F&L » pour 18 ans de fruits et légumes) : correspondance partielle
  // former ou conseiller dans ce domaine (« Formateur Expert Rayon F&L ») : transmettre le métier exercé, forte correspondance
  const teach = /\b(formateur|formatrice|expert|experte|referent|referente|consultant|consultante|animateur|animatrice|coach|tuteur|tutrice)\b/.test(strip(i.title))
  if (title.v < (teach ? 0.9 : 0.5) && p.expertise?.length) {
    const tseq = ` ${words(i.title).flatMap(canon).join(' ')} `
    const e = p.expertise.find((x) => {
      const w = words(x).flatMap(canon)
      return w.length > 0 && w.join(' ').length > 3 && tseq.includes(` ${w.join(' ')} `)
    })
    if (e) title = teach ? { v: 0.9, target: `transmission de votre domaine : ${e}` } : { v: 0.5, target: `domaine : ${e}`, other: otherDomain }
  }
  // métier ROME de l'annonce : proche d'un métier visé ou exercé (mobilités du ROME), ou sans rapport avec vos profils
  let romeRes: MatchResult['rome']
  if (p.rome) {
    const guess = romeGuess(p.rome.ix, i.title)
    const close = guess.map((g) => ({ g, why: p.romeClose?.get(g.code) })).find((x) => x.why)
    if (close) {
      romeRes = { code: close.g.code, label: close.g.label, near: close.why }
      if (title.v < 0.6 && !otherDomain) title = { v: 0.6, target: `ROME : ${close.g.label}` }
    } else if (guess.length) {
      // écarté seulement si l'intitulé désigne sans ambiguïté un métier d'un autre domaine et que rien d'autre ne rapproche l'annonce
      const far = guess[0].sure && guess.every((g) => !p.rome!.groups.has(g.code.slice(0, 3))) && title.v < 0.3
      romeRes = { code: guess[0].code, label: guess[0].label, far }
    }
  }

  // métier ROME officiel de l'annonce (France Travail : « Intitulé métier Chef / Cheffe de rayon fruits et légumes (D1502) ») :
  // plus fiable que l'intitulé. Le métier d'une de vos expériences, ou un métier d'encadrement du même domaine
  // qu'une expérience d'encadrement, compte comme une forte correspondance d'intitulé.
  const official = isRomeCode(i.rome) ? i.rome : text.match(/Intitul[ée] m[ée]tier[^\n(]*\(([A-N]\d{4})\)/)?.[1]
  if (p.rome && official) {
    const label = p.rome.ix.metiers[official] ?? official
    const done = [...(p.romeClose ?? [])].filter(([, w]) => w.startsWith('métier exercé')).map(([c]) => c)
    const lead = (l?: string) => /\b(chef|cheffe|responsable|directeur|directrice|manager|gerant|gerante|superviseur|superviseuse|encadrant)\b/.test(strip(l ?? ''))
    const peer = done.find((c) => c.slice(0, 3) === official.slice(0, 3) && lead(p.rome!.ix.metiers[c]) && lead(label))
    const why = done.includes(official) ? 'votre métier exercé' : peer ? `même domaine et même niveau d'encadrement que « ${p.rome.ix.metiers[peer]} »` : p.romeClose?.get(official)
    const v = done.includes(official) ? 0.85 : peer ? 0.8 : why ? 0.6 : 0
    if (why) romeRes = { code: official, label, near: why }
    if (v > title.v) title = { v, target: `ROME : ${label}` }
  }

  // compétences : seulement si l'annonce a un vrai texte
  let skills: MatchResult['skills'] = null
  const rome = p.romeSkills ?? []
  if (body.trim().length > 250 && (p.skills.length || rome.length)) {
    const hay = canonSet(text)
    const seq = ` ${words(text).flatMap(canon).join(' ')} `
    const matched = p.skills.filter((s) => {
      const w = words(s).flatMap(canon)
      if (!w.length) return false
      // compétence en plusieurs mots (« Google AI Professional », « gestion de projet ») : l'expression entière, mots dans l'ordre
      if (w.length >= 2) return seq.includes(` ${w.join(' ')} `)
      // « formation » d'un profil (former des équipes) n'est pas la « formation Bac +2 » demandée au candidat
      if (w[0] === stem('formation')) return hay.has(w[0]) && strip(text).replace(/formations?\s*:?\s*(de niveau |niveau |de type )?(bac|superieure|initiale|universitaire|d.ingenieur|ingenieur|master|licence|diplom|en informatique|en gestion|technique|commerciale)/g, ' ').match(/\bformations?\b/) !== null
      return hay.has(w[0])
    })
    // savoir-faire ROME (« Encadrer et coordonner une équipe ») : les deux tiers de ses mots principaux dans une même phrase
    const sentences = strip(text)
      .split(/[.!?;•\n]+|\s[-–]\s/)
      .map((x) => ({ raw: x.trim(), set: new Set(romeWords(x).map(short)) }))
      .filter((x) => x.set.size)
    const quotes: Record<string, string> = {}
    const mine = new Set(matched.map(strip))
    for (const r of rome) {
      if (mine.has(strip(r))) continue
      const k = [...new Set(romeWords(r).map(short))]
      if (k.length < 2) continue
      const need = Math.max(2, Math.ceil(k.length * 0.66))
      const hit = sentences.find((x) => k.filter((w) => x.set.has(w)).length >= need)
      if (hit) {
        matched.push(r)
        quotes[r] = hit.raw.slice(0, 200)
      }
    }
    const total = p.skills.length + rome.length
    // compétences proches comptées une fois (« Coordination d'équipe », « Coordonner l'activité d'une équipe » : un seul savoir-faire)
    const concepts = conceptCount(matched)
    skills = { v: Math.min(1, concepts / Math.min(total, 8)), matched, total, quotes }
  }

  let level = levelOf(i, text, pref, p.years)
  // années demandées dans un domaine absent de votre parcours (« 7+ years in the broadcast industry »), ou équipe bien plus grande
  const gap = gapOf(level, text, p.background)
  if (gap) level = { ...level, v: 0, gap, label: `${level.label} : ${gap}` }

  // distance au domicile ; au-delà du périmètre, une offre en présentiel est hors critères
  // lieu inconnu : valeur presque neutre, pour ne pas pénaliser une annonce mal renseignée comme une annonce lointaine
  let place: MatchResult['place'] = { v: 0.8, label: locationOf(i).loc ?? 'Lieu non précisé' }
  let out: string | undefined
  const remote = remoteOf(i, text)
  const where = locationOf(i)
  // poste itinérant (secteur, tournées, terrain) : le « télétravail » affiché désigne le domicile du commercial,
  // le lieu de l'annonce reste celui du secteur à couvrir
  const roving = ITINERANT.test(strip(`${i.title}\n${text}`))
  if (/distance|t[ée]l[ée]travail|remote/i.test(`${i.location ?? ''} ${i.worktime ?? ''}`) && remote === 'full' && !where.fromText && !roving) place = { v: 0.85, label: 'Télétravail' }
  else if (p.home) {
    // lieu introuvable : département indiqué dans l'intitulé (« Technico-commercial (92) »)
    const g = geoOf(where.loc) ?? (deptOf(i.title) ? geoOf(`(${deptOf(i.title)})`) : undefined)
    if (g) {
      const d = Math.round(km(p.home, g))
      const max = p.maxKm ?? 50
      place = { v: d <= 15 ? 1 : d <= 30 ? 0.85 : d <= max ? 0.6 : remote === 'full' ? 0.75 : remote === 'partial' ? 0.3 : 0, label: `${d} km${d > max && remote ? remote === 'full' ? ', télétravail complet' : ', télétravail partiel' : ''}` }
      if (where.fromText) place.label += ` (${where.loc}, lu dans l'annonce)`
      if (d > max && roving) out = `Poste itinérant sur un secteur à ${d} km (${where.loc}), au-delà de votre périmètre de ${max} km`
      else if (d > max && !remote) out = `À ${d} km${where.fromText ? ` (${where.loc}, lieu lu dans le texte)` : ''}, au-delà de votre périmètre de ${max} km, sans télétravail mentionné`
      // hybride très loin : quelques jours sur site par semaine restent intenables
      else if (d > max * 2 && remote === 'partial') out = `À ${d} km, en hybride : trop loin pour les jours sur site`
    }
  }

  // poste de terrain : le secteur à couvrir (« Normandie, Hauts-de-France », « départements 75, 92 ») décide, même en « télétravail »
  // il prime sur le lieu de l'annonce (souvent le siège, ou un collègue « basé à Lyon »)
  if (p.home && (roving || FIELD_JOB.test(strip(i.title)))) {
    const zone = territoryOf(i.title, text)
    const dz = zone ? territoryKm(p.home, zone.depts) : undefined
    const max = p.maxKm ?? 50
    // un département s'étend autour de son chef-lieu : 30 km de marge
    if (zone && dz !== undefined) {
      if (dz > max + 30) out = `Secteur à couvrir : ${zone.label}, à ${dz} km au plus près, au-delà de votre périmètre de ${max} km`
      else if (out?.startsWith('Poste itinérant') || out?.startsWith('À ')) out = undefined
    }
  }

  const degree = degreeOf(body, p.degree, p.years)

  // sans texte complet, les compétences comptent pour une valeur moyenne : une annonce peu détaillée n'est pas avantagée
  // une annonce ajoutée à la main a été choisie : un intitulé éloigné n'est pas une raison de la noter bas
  if (i.id.startsWith('manual-') && title.v < 0.75 && !out) title = { ...title, ignored: true }
  const wT = title.ignored ? 0 : 35
  const base = (title.v * wT + (skills ? skills.v : 0.45) * 25 + level.v * 20 + place.v * 20) / (wT + 65)
  // niveau incompatible avec celui visé (5 ans demandés pour une recherche junior, poste junior pour une recherche
  // confirmée) : la note baisse nettement, comme pour un diplôme exigé trop élevé
  const levelFactor = level.gap ? 0.5 : level.v <= 0.15 ? 0.6 : level.v <= 0.35 ? 0.8 : 1
  // type de contrat non recherché
  if (p.contracts?.length) {
    const c = contractsOf(i)
    if (c.length && !c.some((k) => p.contracts!.includes(k))) out = `${c.join(' / ')} : type de contrat non recherché`
  }
  const pay = payOf(i, p.salary)
  // exigences jamais pratiquées (B2B, prospection, poste itinérant) : demandées dans l'intitulé, l'expérience exigée
  // ou plusieurs fois dans le texte, elles pèsent davantage qu'une simple mention
  const lacks = lacksOf(i, p.lacks, level.quote)
  // l'expérience exigée porte elle-même sur ce que vous n'avez pas pratiqué (« 8 ans en commercial itinérant B2B »)
  if (lacks?.inLevel.length && level.v > 0.6) level = { ...level, v: 0.6, label: `${level.label}, hors de votre pratique (${lacks.inLevel.join(', ')})` }
  const base2 = lacks?.inLevel.length ? (title.v * wT + (skills ? skills.v : 0.45) * 25 + level.v * 20 + place.v * 20) / (wT + 65) : base
  const tech = techOf(i, text, p.tools)
  if (tech?.out && !out) out = `trop technique : ${Math.round(tech.coverage * 100)} % des outils demandés couverts (${tech.tools.filter((t) => t.required && !t.level).map((t) => t.name).slice(0, 4).join(', ')}...)`
  let score = out ? 0 : Math.round(100 * base2 * (degree?.factor ?? 1) * levelFactor * (pay?.factor ?? 1) * (lacks?.factor ?? 1) * (tech?.factor ?? 1))
  // diplôme exigé (« Bac+5 obligatoire ») au-dessus de ce que l'expérience compense : candidature impossible, rang D
  if (!out && degree?.strict) score = Math.min(score, 25)
  // sans le texte complet, ni l'expérience ni le diplôme demandés ne sont connus : la note est provisoire (affichée comme telle)
  // un texte collé ou ajouté à la main est l'annonce entière, même courte : la note est définitive
  const given = !!i.fullText?.trim() && (i.pasted || /\(ajout manuel\)$/.test(i.source ?? ''))
  const provisional = !given && ((i.fullText?.length ?? 0) <= 600 || !!i.facts?.summaryOnly)
  return { score, title, skills, level, place, degree, out, provisional: provisional || undefined, rome: romeRes, pay, lacks, tech }
}

/**
 * Technicité : part des outils demandés que couvre « Mes outils » (Expert 100 %, Intermédiaire 75 %, Débutant 40 %, Non 0),
 * un outil exigé comptant double d'un outil apprécié ; un outil pas encore classé compte à moitié.
 * Moins de 3 outils cités : aucun effet. Au moins 4 outils, dont 3 classés, et moins d'un tiers couvert : hors critères.
 */
export function techOf(i: FeedItem, text: string, tools?: Record<string, ToolEntry>): MatchResult['tech'] {
  if (!tools) return undefined
  const custom = Object.entries(tools)
    .filter(([, t]) => t.custom && t.family)
    .map(([name, t]) => ({ name, family: t.family! }))
  const found = toolsIn(i.title, text || i.description || '', custom)
  const lv = (n: string) => tools[n]?.level
  // une norme ou une méthode ne compte qu'une fois classée : ce n'est pas un outil à maîtriser
  const list = found.map((t) => ({ ...t, level: lv(t.name) })).filter((t) => t.family !== NORMS || t.level !== undefined)
  if (!list.length) return undefined
  const wt = (t: { required: boolean }) => (t.required ? 1 : 0.5)
  const total = list.reduce((a, t) => a + wt(t), 0)
  const got = list.reduce((a, t) => a + wt(t) * (t.level === undefined ? 0.5 : LEVEL_WEIGHT[t.level]), 0)
  const coverage = total ? got / total : 1
  const known = list.filter((t) => t.level !== undefined).length
  // hors critères : au moins 4 outils cités, dont 3 déjà classés, et moins d'un tiers couvert
  const out = list.length >= 4 && known >= 3 && coverage < 0.34
  // aucun outil de l'annonce classé : pas d'information, pas d'effet sur la note
  const any = list.some((t) => t.level !== undefined)
  // un ou deux outils cités : affichés, sans effet sur la note
  const few = list.length < 3
  return { tools: list, coverage, factor: any && !few ? 0.55 + 0.45 * coverage : 1, out: out || undefined, few: few || undefined }
}

/** Exigences connues et les tournures qui les désignent dans une annonce (texte sans accents, en minuscules). */
const LACK_PATTERNS: [RegExp, RegExp][] = [
  [/b2b|btob|professionnel|entreprise/, /\b(b ?2 ?b|b to b|bto ?b|business to business|clientele (de )?professionnel\w*|clients? professionnels?|grands comptes|comptes cles|clientele entreprises?)\b/g],
  [/prospect|chasse|hunt|conquete/, /\b(prospect\w*|chasse|hunter|conquete|nouveaux clients|developp\w+ (le |un |son |votre )?portefeuille|business developer|apporteur d'affaires)\b/g],
  [/itinerant|terrain|deplacement|route/, /\b(itinerant\w*|sur la route|sur le terrain|deplacements? (frequents?|reguliers?|quotidiens?|nombreux)|tournees? (clients?|commerciales?)|secteur geographique)\b/g],
]

/** Exigences de l'annonce parmi celles que vous n'avez jamais pratiquées. */
export function lacksOf(i: FeedItem, lacks?: string[], quote?: string): MatchResult['lacks'] {
  if (!lacks?.length) return undefined
  const title = strip(i.title)
  const text = strip(`${i.title}\n${i.fullText || i.description || ''}`)
  const q = strip(quote ?? '')
  const found: string[] = []
  const strong: string[] = []
  const inLevel: string[] = []
  for (const l of lacks) {
    const k = strip(l).trim()
    if (k.length < 2) continue
    const re = LACK_PATTERNS.find(([key]) => key.test(k))?.[1] ?? new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')
    const n = (text.match(re) ?? []).length
    if (!n) continue
    found.push(l)
    re.lastIndex = 0
    const inTitle = re.test(title)
    re.lastIndex = 0
    const inQ = !!q && re.test(q)
    re.lastIndex = 0
    if (inQ) inLevel.push(l)
    if (inTitle || n >= 2 || inQ) strong.push(l)
  }
  if (!found.length) return undefined
  const factor = Math.max(0.6, found.reduce((f, l) => f * (strong.includes(l) ? 0.85 : 0.95), 1))
  return { found, strong, inLevel, factor }
}

const NO_REMOTE = /(pas de|sans|aucun)\s+t[ée]l[ée]travail|t[ée]l[ée]travail\s*:\s*(non|aucun|0|pas)|100\s*%\s*(sur site|pr[ée]sentiel)|full on.?site/i
const FULL_REMOTE = /full.?remote|100\s*%\s*(t[ée]l[ée]travail|remote|[àa] distance)|t[ée]l[ée]travail (complet|total|int[ée]gral)/i
// indices d'un poste sur site, et télétravail repoussé ou réduit à une réunion
const ON_SITE_SRC = String.raw`sur site|en pr[ée]sentiel|poste (est )?(à|a) pourvoir (sur|dans|à|au sein de) (notre|l['’]|la |le )\s*(agence|site|si[èe]ge|établissement|etablissement|bureau)|t[ée]l[ée]travail (possible |envisageable )?(apr[èe]s|au bout de|à partir de) \d+ mois|(r[ée]union|team meeting|point)[^.\n]{0,40}(remote|[àa] distance|visio)|(remote|visio) (team )?(meeting|r[ée]union)`
const ON_SITE = new RegExp(ON_SITE_SRC, 'i')
const ON_SITE_RE_G = new RegExp(ON_SITE_SRC, 'gi')
const PART_REMOTE = /t[ée]l[ée]travail|remote|hybride|hybrid|[àa] distance|home.?office|jours? (de )?tt\b/i

/** Télétravail possible : complet, partiel, ou non mentionné (undefined). */
/** Poste itinérant : secteur à couvrir, tournées, déplacements quotidiens chez les clients. */
// postes de terrain dont le secteur géographique compte
const FIELD_JOB = /\b(sales|regional\w*|area manager|key account|account executive|commercial\w*|technico|secteur|terrain|itinerant\w*|vrp|attache\w* commercial\w*|delegue\w*|representant\w*|business developer|account manager|ingenieur d.affaires|charge\w* d.affaires)\b/
const ITINERANT = /\b(itinerant\w*|secteur (commercial|geographique)|gerez un secteur|plusieurs departements|tournees?|sur (la )?route|deplacements (quotidiens|frequents) (chez|aupres))\b/

export function remoteOf(i: FeedItem, text: string): 'full' | 'partial' | undefined {
  const t = `${i.location ?? ''} ${i.worktime ?? ''} ${i.title}\n${text}`
  const said = /^\s*(à distance|a distance|remote|télétravail)\s*$/i.test(i.worktime ?? '') || /\((à distance|remote)\)/i.test(i.location ?? '')
  // « À distance » d'un site d'emploi démenti par le texte complet : poste sur site (« Poste à pouvoir sur notre agence
  // de Lyon », « Télétravail après 6 mois d'ancienneté »), seule une réunion à distance, etc.
  if (said && text.length > 800 && !FULL_REMOTE.test(text) && ON_SITE.test(text)) return PART_REMOTE.test(text.replace(ON_SITE_RE_G, ' ')) ? 'partial' : undefined
  if (said || FULL_REMOTE.test(`${i.location ?? ''} ${i.title}`)) return 'full'
  if (/hybride|hybrid/i.test(i.worktime ?? '')) return 'partial'
  if (NO_REMOTE.test(t) && !/hybride|hybrid/i.test(t)) return undefined
  if (FULL_REMOTE.test(t)) return 'full'
  return PART_REMOTE.test(t) ? 'partial' : undefined
}

export const scoreClass = (s: number) => (s >= 70 ? 'high' : s >= 50 ? 'mid' : 'low')

const isPhrase = (x: string) => x.trim().split(/\s+/).length >= 4

/** Profil complet (avec valeurs par défaut) à partir des réglages enregistrés. */
export function resolveProfile(saved: MatchProfile | undefined, docs: ResumeDoc[], alerts: Alert[]): ProfileData & { cv?: ResumeDoc } {
  const cv = docs.find((d) => d.id === saved?.cvId) ?? [...docs].sort((a, b) => b.updatedAt - a.updatedAt)[0]
  // distances comptées depuis le lieu de vie (point de départ des trajets), sinon depuis le lieu de recherche
  const home = saved?.commuteFrom ?? saved?.home ?? (() => {
    const g = geoOf(alerts[0]?.commune)
    return g ? { ...g, nom: alerts[0].commune! } : undefined
  })()
  const targets = saved?.targets?.length ? saved.targets : defaultTargets(alerts, cv)
  const pool = saved?.tracks?.length ? experiencePool(docs) : []
  // « Mes compétences » (page Mes métiers) valent pour tous les profils de recherche
  const have = saved?.skillProfile?.have ?? []
  const tracks: TrackData[] | undefined = saved?.tracks?.length
    ? saved.tracks.map((t) => {
        const tcv = docs.find((d) => d.id === t.cvId) ?? cv
        return {
          id: t.id,
          name: t.name,
          targets: t.targets,
          // compétences ajoutées : les courtes (« Jira ») cherchées telles quelles, les phrases de fiche métier
          // (« Encadrer et coordonner une équipe ») retrouvées comme les savoir-faire ROME, dans une même phrase de l'annonce
          skills: [...new Set([...cvSkills(tcv), ...[...(t.skills ?? []), ...have].filter((x) => !isPhrase(x))])],
          romeSkills: [...new Set([...trackRomeSkills(t.id, saved.experiences), ...[...(t.skills ?? []), ...have].filter(isPhrase)])],
          // domaines d'expertise : compétences d'au moins deux mots (« fruits et légumes »), un mot seul (« Vente ») est trop vague
          expertise: [...new Set([...(t.skills ?? []), ...have.filter((x) => words(x).flatMap(canon).length >= 2 && !isPhrase(x))])],
          level: t.level,
          years: trackYears(t.id, pool, saved.experiences),
          lacks: t.lacks ?? [],
          cv: tcv,
        }
      })
    : undefined
  return {
    cv,
    targets: tracks ? [...new Set(tracks.flatMap((t) => t.targets))] : targets,
    skills: [...new Set([...cvSkills(cv), ...have.filter((x) => !isPhrase(x))])],
    romeSkills: have.filter(isPhrase),
    degree: saved?.degree ?? 2,
    past: (pool.length ? pool : experiencePool(docs)).map((e) => e.title),
    home,
    maxKm: saved?.maxKm ?? 50,
    contracts: saved?.contracts,
    sectorsOut: saved?.sectorsOut ?? SECTORS.map((x) => x.id),
    background: experienceTexts(docs),
    salary: saved?.salary,
    tools: saved?.tools,
    tracks,
  }
}

/* ---------- nature du poste : à quel profil de recherche l'annonce appartient ---------- */

/** Familles de missions : un profil en relève quand son nom ou ses métiers visés y correspondent. */
const NATURES = [
  {
    id: 'produit',
    label: 'produit / projet',
    when: /product|owner|produit|business analyst|amoa|\bmoa\b|projet|\bsi\b|systemes? d|numerique|digital|fonctionnel|informatique|developpeur|data|\bit\b/,
    re: /backlog|roadmap|user ?stor|sprint|scrum|agile|recette|specification|fonctionnalit|\bmvp\b|discovery|prioris|\bjira\b|logiciel|\bsaas\b|application|\bapi\b|vision produit|produit|product|parcours utilisateur|experience utilisateur|\bux\b|cahier des charges|expression (?:de|des) besoins?|besoins? (?:metiers?|fonctionnels?|utilisateurs?)|kanban|developpeurs?|equipes? techniques?|mise en production|tests? fonctionnels?/g,
  },
  {
    id: 'management',
    label: 'management / exploitation',
    when: /responsable|manager|chef d.?equipe|exploitation|secteur|agence|encadr|directeur|superviseur|back.?office|commercial|team lead|management/,
    re: /encadr|manag(?:er|ez|erez) (?:une |l.|les |des |vos |votre )?equipe|management (?:d.|des |de l.)?equipe|anim(?:er|ez|ation) (?:une |l.|les |des |vos |votre |d.)?equipe|recrut|plannings?|exploitation|agents|terrain|p&l|chiffre d.affaires|entretiens? (?:annuels?|individuels?|professionnels?)|hierarchique|effectifs?|productivite|organisation du travail|absenteisme|astreintes?|interimaires|prestataires? sur site|tournees?|chantiers?/g,
  },
]

export interface Nature {
  id: string
  label: string
  hits: number
}

/** Ce que décrit l'annonce : nombre de missions de chaque famille (l'intitulé compte triple). */
export function natureOf(i: FeedItem): Nature[] {
  const text = strip(`${i.title} ${i.title} ${i.title} ${i.fullText ?? i.description ?? ''}`)
  return NATURES.map((n) => ({ id: n.id, label: n.label, hits: (text.match(n.re) ?? []).length }))
}

const trackNatures = (t: TrackData) => NATURES.filter((n) => n.when.test(strip(`${t.name} ${t.targets.join(' ')}`))).map((n) => n.id)

/**
 * Note de l'annonce avec le profil de recherche qui lui correspond.
 * Le profil est choisi d'après la nature du poste (intitulé, missions décrites, compétences), pas d'après la meilleure note :
 * un poste de Product Owner exigeant 5 ans reste un poste IT / Produit, même s'il serait mieux noté ailleurs.
 */
/* ---------- secteurs écartés ---------- */

// mots d'un vrai poste de bureau : le secrétariat d'un chantier, l'administratif d'un entrepôt ou la DSI d'une clinique
// ne sont pas des métiers du secteur (un poste commercial ou de chef de projet du secteur, si)
const OFFICE = /\b(secretaire|assistante? (administrati|de direction|de gestion|rh|comptable)|administrati\w*|accueil|comptab\w*|informati\w*|systemes? d.information|\bsi\b|dsi|ressources humaines|\brh\b|gestionnaire|facturation|codage|achats?|acheteu\w*|juriste|controleu\w* de gestion|paie|marketing|communication|data|developpeu\w*|product owner|support)\b/

export const SECTORS: { id: string; label: string; hint: string; title: RegExp; unless?: RegExp }[] = [
  {
    id: 'restauration',
    label: 'Cuisine et restauration',
    hint: 'cuisinier, sous-chef, commis, serveur, plonge...',
    title: /\b(cuisin\w*|chef de partie|second de cuisine|sous chef(?! de (rayon|secteur|magasin|projet|service|agence|equipe|caisses?|groupe|atelier|chantier|departement|produit))|commis|plongeu\w*|serveur|serveuse|barman|barmaid|maitre d.hotel|chef de rang|pizzaiolo|patissi\w*|restauration collective|employee? (polyvalente? )?de restauration|equipiere? (polyvalente? )?(de )?restaurant|chef gerant|traiteur)\b/,
    // « Administrateur serveurs » : l'informatique, pas la salle
    unless: /\b(informati\w*|administrat\w*|systemes?|reseaux?|infra\w*|linux|windows|cloud|devops|technicien|ingenieur|web|applicati\w*)\b/,
  },
  {
    id: 'logistique',
    label: 'Logistique et transport',
    hint: 'entrepôt, préparation de commandes, cariste, chauffeur, supply chain...',
    title: /\b(logisti\w*|supply chain|entrepots?|preparat\w* de commandes?|cariste|magasinier\w*|manutention\w*|manutentionnaire|chauffeu\w*|livreu\w*|conducteu\w* (routier|poids lourds?|spl|pl|de bus|d.engins?)|transport\w*|affret\w*|agent de quai|quai)\b/,
  },
  {
    id: 'btp',
    label: 'Bâtiment et travaux publics',
    hint: 'chantier, conducteur de travaux, gros œuvre, génie civil...',
    title: /\b(btp|batiment|chantiers?|travaux|gros oeuvre|second oeuvre|genie civil|macon\w*|coffreu\w*|charpent\w*|couvreu\w*|plombi\w*|electricien\w*|carreleu\w*|peintre en batiment|plaquiste|menuisi\w*|terrassi\w*|terrassement|vrd|geometre|economiste de la construction|metreu\w*|grutier|etancheite|construction|immobilier neuf|promotion immobiliere)\b/,
  },
  {
    id: 'soins',
    label: 'Soins et médical',
    hint: 'infirmier, aide-soignant, médecin, pharmacie, auxiliaire de vie...',
    title: /\b(infirmi\w*|aides? soignan\w*|soignan\w*|medecin\w*|kinesitherap\w*|ergotherap\w*|orthophon\w*|psychomotric\w*|sages? femmes?|pharmac\w*|manipulat\w* (radio|en electroradiologie)|radiolog\w*|ambulanci\w*|auxiliaire de (vie|puericulture)|aide medico|agent de service hospitalier|\bash\b|dentaire|dentiste|opticien\w*|audioprothesiste|podolog\w*|osteopathe|dieteticien\w*|educat\w* specialise\w*|cadre de sante|chirurg\w*|anesthesi\w*|veterinaire|brancardi\w*|accompagnant educatif|aide a domicile|psychologue)\b/,
  },
]

/** Secteur écarté auquel appartient l'intitulé de l'annonce ; les vrais postes de bureau, quel que soit le secteur, n'en font pas partie. */
export function sectorOf(i: FeedItem, ids?: string[]): (typeof SECTORS)[number] | undefined {
  const t = ` ${strip(i.title).replace(/[-–'’/(),.:]/g, ' ').replace(/\s+/g, ' ')} `
  return SECTORS.find((s) => (!ids || ids.includes(s.id)) && s.title.test(t) && !OFFICE.test(t) && !s.unless?.test(t))
}

export function matchBest(i: FeedItem, p: ProfileData, alertPref: LevelPref = 'any', forced?: string): MatchResult {
  // secteur écarté (cuisine, logistique, BTP, soins), sauf si l'un de vos métiers visés en fait partie
  const sector = !forced && p.sectorsOut?.length ? sectorOf(i, p.sectorsOut) : undefined
  const sectorOut = sector && ![...p.targets, ...(p.tracks ?? []).flatMap((t) => t.targets)].some((t) => sector.title.test(` ${strip(t).replace(/[-–'’/(),.:]/g, ' ')} `))
  if (!p.tracks?.length) {
    const r = matchItem(i, p, alertPref)
    return sectorOut && !r.out ? { ...r, score: 0, out: `${sector!.label.toLowerCase()} : secteur écarté` } : r
  }
  const nat = natureOf(i)
  const results = p.tracks.map((t) => {
    const r = matchItem(i, { ...p, targets: t.targets, skills: t.skills, romeSkills: t.romeSkills, years: t.years, expertise: t.expertise, lacks: t.lacks, romeClose: p.rome?.tracks[t.id] }, t.level ?? alertPref)
    const kinds = trackNatures(t)
    const mine = nat.filter((n) => kinds.includes(n.id)).reduce((a, n) => a + n.hits, 0)
    return { t, r, kinds, mine }
  })
  const total = nat.filter((n) => results.some((x) => x.kinds.includes(n.id))).reduce((a, n) => a + n.hits, 0)
  const affinity = (x: (typeof results)[number]) => 0.45 * x.r.title.v + 0.35 * (total ? x.mine / total : 0.5) + 0.2 * (x.r.skills?.v ?? 0)
  const chosen = results.find((x) => x.t.id === forced) ?? results.reduce((a, b) => (affinity(b) > affinity(a) ? b : a))
  const track = { id: chosen.t.id, name: chosen.t.name, forced: chosen.t.id === forced, nature: nat.filter((n) => n.hits > 0) }
  // métier sans rapport (« Médecin du travail ») : aucun profil ne s'en rapproche, ni par l'intitulé, ni par le ROME,
  // ni par les missions (une ou deux mentions au plus), ni par les compétences
  // cuisine et restauration (chef, second de cuisine, commis…) quand aucun profil ne vise ce domaine : hors critères
  if (sectorOut && !chosen.r.out) return { ...chosen.r, score: 0, out: `${sector!.label.toLowerCase()} : secteur écarté`, track }
  if (!forced && !chosen.r.out && results.every((x) => x.r.title.other === 'restauration')) return { ...chosen.r, score: 0, out: 'cuisine et restauration : hors de vos métiers', track }
  if (!forced && !chosen.r.out && total <= 2 && results.every((x) => x.r.rome?.far && (x.r.skills?.matched.length ?? 0) <= 1)) {
    const r = chosen.r.rome!
    return { ...chosen.r, score: 0, out: `métier éloigné de vos profils (ROME ${r.code} : ${r.label})`, track }
  }
  return { ...chosen.r, track }
}

/* ---------- apprentissage à partir de vos choix ---------- */

export type Learned = Map<string, { pos: number; neg: number }>

/** Mots des intitulés mis en favori ou en candidature (positifs), masqués ou supprimés (négatifs). */
export function learnFromMarks(marks: Record<string, { s: string; t?: string }>): Learned {
  const m: Learned = new Map()
  for (const { s, t } of Object.values(marks)) {
    if (!t || s === 'none') continue
    const good = s === 'fav' || s === 'applied'
    for (const w of canonSet(t)) {
      const e = m.get(w) ?? { pos: 0, neg: 0 }
      if (good) e.pos++
      else e.neg++
      m.set(w, e)
    }
  }
  return m
}

/** Ajuste l'indice (au plus 12 points) selon les mots de l'intitulé que vous avez déjà retenus ou écartés. */
export function applyLearning(r: MatchResult, i: FeedItem, learned: Learned): MatchResult & { learned?: number } {
  if (!learned.size || r.out) return r
  let sum = 0
  let n = 0
  for (const w of canonSet(i.title)) {
    const e = learned.get(w)
    if (!e || e.pos + e.neg < 2) continue
    // un favori pèse plus qu'une annonce masquée (on masque beaucoup, on retient peu)
    sum += (e.pos * 3 - e.neg) / (e.pos * 3 + e.neg + 2)
    n++
  }
  if (!n) return r
  let adj = Math.round(12 * (sum / n))
  // un intitulé qui correspond déjà à votre métier n'est pas pénalisé par des mots génériques
  // (« formateur », « expert ») écartés ailleurs dans d'autres domaines
  if (adj < 0 && ((r.title?.v ?? 0) >= 0.8 || r.title?.ignored)) adj = 0
  if (!adj) return r
  return { ...r, score: Math.max(0, Math.min(100, r.score + adj)), learned: adj }
}

/** Pour les tests : position connue d'une commune. */
export const geocodeCacheForTests = (name: string, pos: GeoPoint) => {
  geoCache[strip(name)] = pos
}

/** Niveau visé pour une annonce : celui de l'alerte qui l'a trouvée, ou de l'alerte dont un intitulé est le plus proche. */
export function prefFor(i: FeedItem, alerts: Alert[]): LevelPref {
  const direct = alerts.find((a) => i.alerts.includes(a.id) && a.level)
  if (direct?.level) return direct.level
  let best: { v: number; level: LevelPref } | undefined
  for (const a of alerts)
    for (const k of a.keywords.split(/,|;|\||\s+ou\s+/i)) {
      if (!k.trim() || /^junior$/i.test(k.trim())) continue
      const v = titleSimilarity(i.title, k)
      if (v >= 0.5 && (!best || v > best.v)) best = { v, level: a.level ?? 'any' }
    }
  return best?.level ?? 'any'
}

/** Proximité de deux intitulés (0 à 1) : part des mots de b retrouvés dans a, synonymes compris. */
export function titleSimilarity(a: string, b: string): number {
  const A = canonSet(a)
  const B = [...canonSet(b)]
  return B.length ? B.filter((x) => A.has(x)).length / B.length : 0
}

/** CV de référence le plus proche d'un intitulé d'annonce. */
export function bestReference(title: string, refs: ResumeDoc[]): ResumeDoc | undefined {
  let best: { d: ResumeDoc; v: number } | undefined
  for (const d of refs) {
    const v = Math.max(titleSimilarity(title, d.header.title ?? ''), titleSimilarity(title, d.name))
    if (!best || v > best.v) best = { d, v }
  }
  return best && best.v > 0 ? best.d : refs.length === 1 ? refs[0] : undefined
}

/* ---------- rangs S, A, B, C, D (rareté des jeux de rôle), distincts de la note ATS chiffrée ---------- */

export type Grade = 'S' | 'A' | 'B' | 'C' | 'D'

/** Rang d'une note de correspondance : S ≥ 85, A ≥ 70, B ≥ 50, C ≥ 30, D en dessous. */
export const gradeOf = (s: number): Grade => (s >= 85 ? 'S' : s >= 70 ? 'A' : s >= 50 ? 'B' : s >= 30 ? 'C' : 'D')

export const GRADE_INFO: Record<Grade, { name: string; text: string }> = {
  S: { name: 'Légendaire', text: 'correspond parfaitement à votre profil : postulez absolument' },
  A: { name: 'Épique', text: 'très bonnes correspondances, il vous manque très peu : postulez' },
  B: { name: 'Rare', text: 'des compétences demandées, à examiner avant de décider' },
  C: { name: 'Peu commun', text: 'faibles correspondances : pas vraiment la peine de postuler' },
  D: { name: 'Commun', text: 'à supprimer sans remords' },
}

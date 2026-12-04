/**
 * Compétences du ROME 4.0 : libellés, rapprochement avec les puces des CV (profil de compétences)
 * et radar des métiers proches par les compétences.
 * Données : public/rome/skills.json (scripts/build_rome_skills.py), chargées à la demande.
 */
import type { AnyDoc, MatchProfile, ResumeDoc } from '../types'
import { normalize } from './rome'

export interface RomeSkills {
  labels: string[]
  groups: string[]
  /** thème France Travail de chaque libellé (index dans groups) */
  lg: number[]
  /** compétences de chaque métier (index dans labels) */
  metiers: Record<string, number[]>
  /** secteurs d'activité (fiches France Travail) et ceux de chaque métier (index dans secteurs) */
  secteurs: string[]
  ms: Record<string, number[]>
}

let skillsP: Promise<RomeSkills> | null = null
export function loadRomeSkills(): Promise<RomeSkills> {
  skillsP ??= fetch(`${import.meta.env.BASE_URL}rome/skills.json`).then((r) => {
    if (!r.ok) throw new Error('Compétences ROME indisponibles')
    return r.json()
  })
  skillsP.catch(() => (skillsP = null))
  return skillsP
}

/* ---------- Mots ---------- */

const STOP = new Set(
  ("a au aux avec ce ces cette d de des du dans en et l la le les leur leurs ou par pour sa se ses son sur un une plus tout tous toute toutes afin selon entre chez " +
    "etc via lors ainsi dont qui que quoi sous sans vers son nos notre vos votre mise place cadre ensemble niveau niveaux type types")
    .split(' '),
)

/** Racine grossière d'un mot français : suffixes courants retirés, 6 lettres au plus (« recrutement », « recruter » → « recrut »). */
export function stem(w: string): string {
  if (w.startsWith('informatiq')) return 'informatiq'
  if (w.startsWith('informat')) return 'informat'
  // mêmes idées, mots différents : « gestion » / « gérer », « management » / « encadrement »
  if (/^(gestio|gere|gerer|gerant)/.test(w)) return 'gerer'
  if (/^(manag|encadr)/.test(w)) return 'manag'
  let s = w.replace(/(ements?|ations?|atrices?|ateurs?|ances?|ences?|ites?|euses?|eurs?|ives?|ifs?|ages?|iques?|ees?|es|er|ez|e|s)$/, '')
  if (s.length < 3) s = w
  return s.slice(0, 6)
}

export function words(text: string): string[] {
  return normalize(text)
    .replace(/œ/g, 'oe')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem)
}

/* ---------- Index ---------- */

interface Index {
  sk: RomeSkills
  /** mots (racines) de chaque libellé */
  lw: string[][]
  idf: Map<string, number>
  /** racine → libellés qui la contiennent */
  inv: Map<string, number[]>
  byLabel: Map<string, number>
}

let cached: Index | null = null
export function skillIndex(sk: RomeSkills): Index {
  if (cached?.sk === sk) return cached
  const lw = sk.labels.map((l) => [...new Set(words(l))])
  const df = new Map<string, number>()
  const inv = new Map<string, number[]>()
  lw.forEach((ws, i) =>
    ws.forEach((w) => {
      df.set(w, (df.get(w) ?? 0) + 1)
      const a = inv.get(w)
      if (a) a.push(i)
      else inv.set(w, [i])
    }),
  )
  const n = sk.labels.length
  const idf = new Map([...df].map(([w, d]) => [w, Math.log(n / d)]))
  cached = { sk, lw, idf, inv, byLabel: new Map(sk.labels.map((l, i) => [l, i])) }
  return cached
}

/* ---------- Correspondances maison (outils, méthodes) ---------- */

// mots d'un CV que le ROME ne connaît pas sous ce nom
const DICT: [RegExp, string[]][] = [
  [/zendesk|glpi|servicenow|jira service|freshdesk|easyvista|\btickets?\b|ticketing/i, ['Utilisation de logiciels de gestion de tickets', 'Traiter les demandes de support technique']],
  [/\bitil\b/i, ['Gestion des incidents', 'Gérer les incidents et les problèmes techniques']],
  [/\bscrum\b|sprint/i, ['Méthodologie Scrum', "Animation d'instances agiles (mêlée, démonstration, rétrospective, ...)"]],
  [/user stor|backlog/i, ['Rédiger, prioriser et maintenir le backlog produit']],
  [/\bagile|kanban/i, ['Méthode AGILE']],
  [/\bjira\b|confluence|trello|asana|ms project|notion\b/i, ['Utilisation de logiciels de gestion de projet']],
  [/excel|word|powerpoint|pack office|office 365|microsoft 365|bureautique/i, ['Utilisation de logiciels bureautiques']],
  [/\bsql\b/i, ['Gérer et maitriser des bases de données (SQL/NoSQL)']],
  [/base de connaissances?|faq\b/i, ['Maintenir une base de connaissances technique à jour pour le support client']],
  [/\bkpi\b|tableaux? de bord|reporting/i, ['Concevoir des outils de pilotage, indicateurs, tableaux de bord', 'Assurer le suivi des indicateurs de performance (KPI)']],
  [/saisonniers?|int[ée]rimaires?/i, ['Anticiper les périodes de travail plus soutenues en recrutant des saisonniers et des intérimaires']],
  [/recette fonctionnelle|recettes? (des|d'|de l)|tests? fonctionnels?|tests? utilisateurs?/i, ['Procéder aux phases de tests et de recettes des applications développées']],
  [/merchandising|marchandisage|implantation/i, ['Merchandising / Marchandisage']],
  [/prestataires?|sous-traitants?|fournisseurs?/i, ['Gérer la relation avec les fournisseurs, sous-traitants, prestataires']],
  [/entretiens? annuels?|entretiens? professionnels?/i, ['Evaluer et développer les compétences de ses collaborateurs']],
]

/* ---------- Rapprochement d'un texte ---------- */

export interface SkillHit {
  label: string
  score: number
}

/** Libellés ROME les plus proches d'une puce de CV (le premier est la proposition, les suivants des variantes). */
export function matchText(ix: Index, text: string, max = 3): SkillHit[] {
  const ws = [...new Set(words(text))]
  const scores = new Map<number, number>()
  const sum = (ids: string[]) => ids.reduce((a, w) => a + (ix.idf.get(w) ?? 0), 0)
  const seen = new Map<number, string[]>()
  for (const w of ws) for (const i of ix.inv.get(w) ?? []) seen.set(i, [...(seen.get(i) ?? []), w])
  for (const [i, m] of seen) {
    const lw = ix.lw[i]
    if (m.length < 2 && lw.length > 2) continue
    // un libellé d'un seul mot (« Informatique ») ne vaut que pour une compétence courte (« Recrutement »)
    if (lw.length === 1 && ws.length > 2) continue
    const cov = sum(m) / sum(lw)
    // part de la puce expliquée par le libellé (un libellé trop général ne gagne pas)
    const fit = sum(m) / Math.max(1, sum(ws.filter((w) => ix.idf.has(w))))
    const s = cov * 0.75 + fit * 0.25 + Math.min(m.length, 4) * 0.03
    if (cov >= 0.5 && s >= 0.5) scores.set(i, s)
  }
  for (const [re, labels] of DICT)
    if (re.test(text))
      labels.forEach((l, k) => {
        const i = ix.byLabel.get(l)
        if (i !== undefined) scores.set(i, Math.max(scores.get(i) ?? 0, 1.2 - k * 0.1))
      })
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([i, score]) => ({ label: ix.sk.labels[i], score }))
}

/* ---------- Profil de compétences ---------- */

export interface SkillSuggestion {
  /** clé de la puce (une puce n'est proposée qu'une fois, même présente dans plusieurs CV) */
  key: string
  /** texte de la puce, ou origine (« Métier exercé : ... ») */
  quote: string
  /** CV d'où vient la puce */
  source: string
  label: string
  alts: string[]
}

export const bulletKey = (t: string) => normalize(t).replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80)

/** Puces des CV (expériences, projets, compétences...), sans doublon ; les CV de référence d'abord. */
export function cvBullets(docs: AnyDoc[]): { key: string; text: string; source: string }[] {
  const resumes = docs
    .filter((d): d is ResumeDoc => d.kind === 'resume')
    .sort((a, b) => Number(!!b.reference) - Number(!!a.reference) || b.updatedAt - a.updatedAt)
  const out = new Map<string, { key: string; text: string; source: string }>()
  for (const d of resumes)
    for (const s of d.sections) {
      if (s.hidden || ['summary', 'languages', 'interests', 'references', 'contact'].includes(s.type)) continue
      for (const it of s.items) {
        if (it.hidden) continue
        const texts = [...(it.bullets ?? []), ...(it.description ?? '').split(/\n+/), ...(s.type === 'skills' ? [it.title ?? '', ...(it.tags ?? [])] : [])]
        for (const raw of texts) {
          const text = raw.replace(/\*\*/g, '').replace(/^[-•·]\s*/, '').trim()
          if (text.length < 4) continue
          const key = bulletKey(text)
          if (key && !out.has(key)) out.set(key, { key, text, source: d.name })
        }
      }
    }
  return [...out.values()]
}

/** Suggestions à valider : la meilleure compétence de chaque puce, sauf puces déjà traitées ou compétence déjà au profil. */
export function skillSuggestions(ix: Index, docs: AnyDoc[], profile?: MatchProfile): SkillSuggestion[] {
  const have = new Set(profile?.skillProfile?.have ?? [])
  const done = new Set(profile?.skillProfile?.done ?? [])
  const out: SkillSuggestion[] = []
  const proposed = new Set<string>()
  const covers = makeCovers(ix.sk, [...have])
  const covered = (l: string) => have.has(l) || !!covers(ix.byLabel.get(l) ?? -1)
  for (const b of cvBullets(docs)) {
    if (done.has(b.key)) continue
    const all = matchText(ix, b.text)
    // puce déjà couverte par le profil (au mot près ou par un libellé équivalent)
    if (!all.length || covered(all[0].label)) continue
    const [best, ...rest] = all.filter((h) => !covered(h.label))
    if (proposed.has(best.label)) continue
    proposed.add(best.label)
    out.push({ key: b.key, quote: b.text, source: b.source, label: best.label, alts: rest.filter((h) => h.score >= best.score * 0.7).map((h) => h.label) })
  }
  // compétences retenues pour les métiers exercés (Réglages > Parcours)
  for (const l of Object.values(profile?.experiences ?? {}))
    for (const s of l.skills ?? []) {
      const key = `exp|${bulletKey(s)}`
      if (have.has(s) || done.has(key) || proposed.has(s)) continue
      proposed.add(s)
      out.push({ key, quote: `Métier exercé : ${l.romeLabel ?? l.rome ?? ''}`, source: 'Parcours', label: s, alts: [] })
    }
  return out
}

/* ---------- Thèmes du profil ---------- */

const BY_GROUP: Record<string, string> = {
  Management: 'Management, RH',
  'Gestion des Ressources Humaines': 'Management, RH',
  'Développement des compétences': 'Management, RH',
  Organisation: 'Projet, organisation',
  Conception: 'Projet, organisation',
  'Gestion administrative et comptable': 'Projet, organisation',
  'Stratégie de développement': 'Pilotage, qualité, budget',
  'Pilotage et maîtrise des coûts': 'Pilotage, qualité, budget',
  Qualité: 'Pilotage, qualité, budget',
  'Gestion et contrôle': 'Pilotage, qualité, budget',
  'Relation client': 'Relation client',
  'Développement commercial': 'Commerce, vente',
  'Droit, contentieux et négociation': 'Commerce, vente',
  'Gestion des stocks': 'Achats, stocks',
  Logistique: 'Achats, stocks',
  'Data et Nouvelles technologies': 'Numérique, SI',
  'Recherche, Innovation': 'Numérique, SI',
  Communication: 'Communication, transmission',
  'Conseil, Transmission': 'Communication, transmission',
}

// le libellé décide d'abord : une compétence de magasin reste au commerce, même rangée ailleurs par France Travail
const RULES: [string, RegExp][] = [
  ['Numérique, SI', /informatique|logiciel|système d'information|systèmes d'information|\bdonnées\b|data|agile|scrum|backlog|ticket|application|numérique|base de connaissances|incident|\btests?\b|réseau/i],
  ['Achats, stocks', /stock|inventaire|commande|approvisionn|livraison|rayon|marchandise|fournisseur|prestataire|achat/i],
  ['Commerce, vente', /vente|vendre|chiffre d'affaires|marge|commercial|merchandising|marchandisage|promotion|négoci/i],
  ['Relation client', /client|réclamation|accueil/i],
  ['Management, RH', /équipe|manag|recrut|collaborateur|planning|congés|saisonnier/i],
  ['Pilotage, qualité, budget', /indicateur|tableaux? de bord|budget|qualité|performance|coût|amélioration continue|risque|écart/i],
  ['Projet, organisation', /projet|procédure|organis|planifier|réunion|atelier|cahier des charges/i],
  ['Communication, transmission', /communiq|former|formation|accompagner|transmettre|interlocuteur/i],
]

export const THEMES = [
  'Management, RH',
  'Projet, organisation',
  'Pilotage, qualité, budget',
  'Numérique, SI',
  'Relation client',
  'Commerce, vente',
  'Achats, stocks',
  'Communication, transmission',
  'Connaissances, outils',
  'Autres',
]

export function themeOf(sk: RomeSkills | null, label: string): string {
  const r = RULES.find(([, re]) => re.test(label))
  if (r) return r[0]
  const i = sk ? skillIndex(sk).byLabel.get(label) : undefined
  const g = i !== undefined ? sk!.groups[sk!.lg[i]] : ''
  return BY_GROUP[g] ?? (g.startsWith('Savoirs') ? 'Connaissances, outils' : 'Autres')
}

/* ---------- Radar ---------- */

export interface RadarPoint {
  code: string
  /** part de compétences en commun avec le centre (0-1) */
  sim: number
  /** métier proche selon France Travail */
  off: boolean
  family: string
  /** position dans le carré 600 x 600 (centre 300, 300) */
  x: number
  y: number
  /** angle en degrés (0 en haut, sens des aiguilles) */
  angle: number
}

export interface RadarSector {
  key: string
  name: string
  a0: number
  a1: number
  color: string
  dark: string
}

export interface Radar {
  center: string
  points: RadarPoint[]
  sectors: RadarSector[]
}

// familles des métiers des systèmes d'information (M18), les autres domaines par sous-domaine ou grand domaine ROME
const SI_FAMILIES: [string, RegExp][] = [
  ['sec', /sécurité|cyber|RSSI|sûreté/i],
  ['dir', /directeur|directrice|responsable des systèmes|DSI|chief/i],
  ['data', /data|donnée|décisionnel|business intelligence|statisti|intelligence artificielle|\bIA\b/i],
  ['prod', /support|production|exploitation|maintenance|helpdesk|gestionnaire d'applications|technicien|assistance|supervision/i],
  ['infra', /réseau|télécom|cloud|infrastructure|administrateur|systèmes et réseaux|devops|système embarqué/i],
  ['proj', /projet|MOA|maîtrise d'ouvrage|maitrise d'ouvrage|product|produit|scrum|consultant|coordinat|urbaniste|méthodes|qualité|fonctionnel|PMO|business analyst|homologat/i],
  ['dev', /développeu|développement|ingénieur|intégrat|analyste|concept|test|web|logiciel|architecte|programm/i],
]

export const FAMILY_NAMES: Record<string, string> = {
  proj: 'Projet, MOA, produit',
  dev: 'Développement, études',
  data: 'Data, BI',
  infra: 'Infra, réseaux',
  sec: 'Sécurité',
  prod: 'Production, support',
  dir: 'Direction SI',
  M11: 'Achats',
  M12: 'Comptabilité, gestion',
  M13: "Direction d'entreprise",
  M14: 'Organisation, études',
  M15: 'Ressources humaines',
  M16: 'Secrétariat, assistance',
  M17: 'Marketing, commercial',
  D11: 'Commerce de bouche',
  D12: 'Commerce spécialisé',
  D13: 'Direction de magasin',
  D14: 'Force de vente',
  D15: 'Grande distribution',
  N1: 'Logistique, entrepôt',
  N2: 'Transport aérien',
  N3: 'Transport maritime, fluvial',
  N4: 'Transport routier, ferroviaire',
  A: 'Agriculture',
  B: 'Artisanat',
  C: 'Banque, assurance',
  D: 'Commerce, vente',
  E: 'Communication, médias',
  F: 'BTP',
  G: 'Tourisme, loisirs',
  H: 'Industrie',
  I: 'Maintenance',
  J: 'Santé',
  K: 'Services à la collectivité',
  L: 'Spectacle',
  N: 'Transport, logistique',
  X: 'Autres domaines',
}

const COLORS: Record<string, [string, string]> = {
  proj: ['#c7daf3', '#8fb4e6'],
  dev: ['#c8e6c1', '#93cf86'],
  data: ['#f6d5ab', '#eeb26a'],
  infra: ['#d9cbf0', '#b39ae3'],
  sec: ['#f4c2c2', '#e98f8f'],
  prod: ['#b9e3de', '#7dcac1'],
  dir: ['#efe0a0', '#e0c65a'],
  X: ['#dcdfe4', '#b7bdc7'],
}
const SPARE: [string, string][] = [
  ['#f6d5ab', '#eeb26a'],
  ['#c8e6c1', '#93cf86'],
  ['#d9cbf0', '#b39ae3'],
  ['#f4c2c2', '#e98f8f'],
  ['#b9e3de', '#7dcac1'],
  ['#efe0a0', '#e0c65a'],
  ['#e6d3e6', '#cfa7cf'],
  ['#d5e4ea', '#a3c3d1'],
]
const SI_ORDER = ['proj', 'prod', 'dir', 'sec', 'infra', 'data', 'dev']

export function familyOf(code: string, title: string): string {
  if (code === 'M1826') return 'prod'
  if (code.startsWith('M18')) return SI_FAMILIES.find(([, re]) => re.test(title))?.[0] ?? 'dev'
  // commerce et transport : sous-domaines (grande distribution, force de vente... ; transport routier, aérien...)
  if (code.startsWith('M') || code.startsWith('D')) return code.slice(0, 3)
  if (code.startsWith('N')) return code.slice(0, 2)
  return code[0]
}

const RADIUS = 220
const C = 300
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

/** Place les métiers en secteurs (familles) et en distance (1 - score relatif au meilleur). */
function layout(picked: (readonly [string, number])[], titles: Record<string, string>, off: Set<string>): { points: RadarPoint[]; sectors: RadarSector[] } {
  const max = Math.max(...picked.map(([, s]) => s)) || 1
  const groups = new Map<string, (readonly [string, number])[]>()
  for (const p of picked) {
    const f = familyOf(p[0], titles[p[0]] ?? '')
    groups.set(f, [...(groups.get(f) ?? []), p])
  }
  let keys = [...groups.keys()].sort((x, y) => {
    const ix = SI_ORDER.indexOf(x)
    const iy = SI_ORDER.indexOf(y)
    return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy) || groups.get(y)!.length - groups.get(x)!.length
  })
  // 8 secteurs au plus : les petits domaines hors informatique sont regroupés
  while (keys.length > 8) {
    const small = keys.filter((k) => !SI_ORDER.includes(k) && k !== 'X').sort((x, y) => groups.get(x)!.length - groups.get(y)!.length)[0]
    if (!small) break
    groups.set('X', [...(groups.get('X') ?? []), ...groups.get(small)!])
    groups.delete(small)
    keys = keys.filter((k) => k !== small)
    if (!keys.includes('X')) keys.push('X')
  }
  const n = picked.length
  const w = keys.map((k) => Math.max(26, (360 * groups.get(k)!.length) / n))
  const tot = w.reduce((x, y) => x + y, 0)
  let angle = 0
  let spare = 0
  const sectors: RadarSector[] = []
  const points: RadarPoint[] = []
  keys.forEach((k, ki) => {
    const a0 = angle
    const a1 = angle + (w[ki] * 360) / tot
    angle = a1
    const g = groups.get(k)!.sort((x, y) => y[1] - x[1])
    const m = g.length
    // les métiers les plus proches répartis dans le secteur, pas serrés au même endroit
    let step = 1
    if (m > 2) for (let x = Math.floor(m / 2) + 1; x <= m; x++) if (gcd(x, m) === 1) { step = x; break }
    g.forEach(([code, s], i) => {
      const slot = (i * step) % m
      const deg = a0 + ((slot + 0.5) * (a1 - a0)) / m
      const r = RADIUS * (0.36 + 0.6 * (1 - s / max))
      const rad = (deg * Math.PI) / 180
      points.push({ code, sim: s, off: off.has(code), family: k, angle: deg, x: Math.round(C + r * Math.sin(rad)), y: Math.round(C - r * Math.cos(rad)) })
    })
    const [color, dark] = COLORS[k] ?? SPARE[spare++ % SPARE.length]
    sectors.push({ key: k, name: FAMILY_NAMES[k] ?? k, a0, a1, color, dark })
  })
  return { points, sectors }
}

/** Les ~20 métiers aux compétences les plus proches du centre, plus ses métiers proches selon France Travail. */
export function buildRadar(sk: RomeSkills, titles: Record<string, string>, center: string, mobilites: string[] = [], size = 20): Radar | null {
  const mine = sk.metiers[center]
  if (!mine?.length) return null
  const a = new Set(mine)
  const jac = (code: string) => {
    const b = sk.metiers[code] ?? []
    let inter = 0
    for (const x of b) if (a.has(x)) inter++
    const uni = a.size + b.length - inter
    return uni ? inter / uni : 0
  }
  const sims = Object.keys(sk.metiers)
    .filter((c) => c !== center)
    .map((c) => [c, jac(c)] as const)
    .sort((x, y) => y[1] - x[1])
  const picked = sims.slice(0, size).filter(([, s]) => s > 0)
  const off = new Set(mobilites)
  for (const c of mobilites) if (sk.metiers[c] && !picked.some(([p]) => p === c) && picked.length < size + 3) picked.push([c, jac(c)])
  if (!picked.length) return null
  return { center, ...layout(picked, titles, off) }
}


/* ---------- Libellés équivalents ---------- */

/**
 * France Travail écrit souvent la même compétence de plusieurs façons (« Gestion des budgets »,
 * « Elaborer, suivre et piloter un budget »). Renvoie, pour un libellé, la compétence du profil qui le couvre :
 * lui-même s'il est au profil, sinon un libellé du profil dont les mots importants sont les mêmes.
 */
// mots trop généraux pour distinguer deux compétences (racines)
const LOOSE = new Set(['gerer', 'analys', 'assur', 'realis', 'mettr', 'utilis', 'logici', 'informatiq', 'techn', 'method', 'outil', 'prat', 'princi', 'demarc', 'activ', 'suivr', 'suivi', 'effect', 'partic', 'elabor', 'defini', 'propos', 'contro', 'organi'])

export function makeCovers(sk: RomeSkills, have: string[]): (i: number) => string | undefined {
  const ix = skillIndex(sk)
  const set = new Set(have)
  const w = (ws: string[]) => ws.reduce((a, x) => a + (ix.idf.get(x) ?? 0), 0)
  const prof = have.map((l) => {
    const i = ix.byLabel.get(l)
    const ws = i !== undefined ? ix.lw[i] : [...new Set(words(l))]
    return { l, ws: new Set(ws), wt: w(ws) }
  })
  const cache = new Map<number, string | undefined>()
  return (i) => {
    if (i < 0) return undefined
    if (cache.has(i)) return cache.get(i)
    const label = sk.labels[i]
    let found: string | undefined = set.has(label) ? label : undefined
    if (!found) {
      const lw = ix.lw[i]
      const lt = w(lw)
      let best = 0
      for (const p of prof) {
        const common = lw.filter((x) => p.ws.has(x))
        if (!common.length) continue
        const c = w(common)
        // les mots porteurs de sens du libellé le plus court doivent tous se retrouver dans l'autre
        const short = lt <= p.wt ? lw : [...p.ws]
        const need = short.filter((x) => !LOOSE.has(x))
        if (!need.length || need.some((x) => !common.includes(x))) continue
        const lo = c / Math.max(0.01, Math.min(lt, p.wt))
        const hi = c / Math.max(0.01, Math.max(lt, p.wt))
        if (lo >= 0.6 && lo + hi > best) {
          best = lo + hi
          found = p.l
        }
      }
    }
    cache.set(i, found)
    return found
  }
}


/**
 * Radar centré sur le profil : les métiers d'un secteur d'activité (ou de tous) où l'on a la plus grande part des compétences.
 * Si la majorité d'entre eux sont déjà des métiers visés, ceux-ci sont retirés pour laisser place à des découvertes.
 */
export function buildMeRadar(sk: RomeSkills, titles: Record<string, string>, covers: (i: number) => string | undefined, secteur: number | null, visees: Set<string>, size = 20): Radar | null {
  const pool = Object.keys(sk.metiers).filter((c) => secteur === null || (sk.ms[c] ?? []).includes(secteur))
  const scored = pool
    .map((c) => [c, coverage(sk, c, covers).pct / 100] as const)
    .filter(([, s]) => s > 0)
    .sort((x, y) => y[1] - x[1])
  let picked = scored.slice(0, size)
  if (picked.filter(([c]) => visees.has(c)).length > size / 2) picked = scored.filter(([c]) => !visees.has(c)).slice(0, size)
  if (!picked.length) return null
  return { center: 'moi', ...layout(picked, titles, new Set()) }
}

/** Part des compétences d'un métier couvertes par le profil (libellés équivalents compris). */
export function coverage(sk: RomeSkills, code: string, covers: (i: number) => string | undefined) {
  const ids = sk.metiers[code] ?? []
  const n = ids.filter((i) => covers(i)).length
  return { have: n, total: ids.length, pct: ids.length ? Math.round((n / ids.length) * 100) : 0 }
}

/* ---------- Classement des métiers où postuler ---------- */

export interface Exercised {
  code: string
  /** intitulé de l'expérience (CV) */
  label: string
  years: number
}

export interface JobRank {
  code: string
  /** 0-1 : compétences (2/3) et expérience (1/3) */
  score: number
  cov: { have: number; total: number; pct: number }
  /** métier exercé le plus proche (ou ce métier lui-même) */
  near?: Exercised
  same: boolean
}

/**
 * Tous les métiers classés selon la part de leurs compétences présentes au profil (2/3)
 * et leur proximité avec les métiers exercés, pondérée par la durée (1/3, plein poids à 10 ans).
 */
export function rankJobs(sk: RomeSkills, covers: (i: number) => string | undefined, exercised: Exercised[]): JobRank[] {
  const sets = new Map(exercised.map((e) => [e.code, new Set(sk.metiers[e.code] ?? [])]))
  const jac = (a: Set<number>, b: number[]) => {
    let inter = 0
    for (const x of b) if (a.has(x)) inter++
    const uni = a.size + b.length - inter
    return uni ? inter / uni : 0
  }
  const rows = Object.keys(sk.metiers)
    .filter((c) => sk.metiers[c].length)
    .map((code) => {
      const cov = coverage(sk, code, covers)
      let exp = 0
      let near: Exercised | undefined
      for (const e of exercised) {
        const s = (e.code === code ? 1 : Math.min(1, jac(sets.get(e.code)!, sk.metiers[code]) / 0.3)) * Math.min(1, e.years / 10)
        if (s > exp) {
          exp = s
          near = e
        }
      }
      return { code, cov, exp, near: exp >= 0.15 ? near : undefined, same: near?.code === code && exp > 0 }
    })
  const maxPct = Math.max(1, ...rows.map((r) => r.cov.pct))
  return rows
    .map(({ exp, ...r }) => ({ ...r, score: 0.65 * (r.cov.pct / maxPct) + 0.35 * exp }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
}

/** Niveau d'adéquation, relatif au meilleur métier non exercé. */
export function fitLevel(score: number, best: number): { label: 'Très bon' | 'Bon' | 'Correct'; color: string; ratio: number } {
  const ratio = best ? Math.min(1, score / best) : 0
  return ratio >= 0.7 ? { label: 'Très bon', color: '#2f8a4c', ratio } : ratio >= 0.4 ? { label: 'Bon', color: '#3a7bd5', ratio } : { label: 'Correct', color: '#c2770c', ratio }
}

/** Clé d'un intitulé pour ROMEO (identique à veille/romeo.mjs). */
export const titleKey = (t: string) =>
  String(t ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 120)

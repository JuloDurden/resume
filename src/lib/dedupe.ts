// Regroupement des annonces identiques reçues par plusieurs sites (LinkedIn, Glassdoor, Jobijoba...).
import type { FeedItem } from '../types'
import { strip } from './ats'

export interface JobGroup {
  /** identifiant de l'annonce principale */
  id: string
  /** annonce affichée, complétée avec les informations des doublons */
  item: FeedItem
  /** toutes les annonces du groupe (principale comprise) */
  members: FeedItem[]
}

const GENDER = /\(\s*(?:h|f|x|nb|ng)(?:\s*\/\s*(?:h|f|x|nb|ng))*\s*\)|\b(?:h|f)\s*\/\s*(?:h|f)(?:\s*\/\s*(?:x|nb|ng))?\b/g
const CONTRACT = /\((?:cdi|cdd|interim|alternance|stage|freelance)\)|\b-?\s*(?:cdi|cdd)\s*$/g
const COMPANY_NOISE = /\b(sas|sasu|sa|sarl|group|groupe|france|recrutement|recruitment|solutions|consulting|conseil)\b/g

/** Entités HTML restées dans un intitulé (« R&#xE9;seaux »). */
export const decodeEntities = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&apos;|&rsquo;/g, "'")
    .replace(/&amp;/g, '&')

/** Employeur d'une annonce lue sur un site d'emploi : la première ligne du texte est « Intitulé Employeur · Ville · Contrat ». */
export function realCompany(it: Pick<FeedItem, 'title' | 'company' | 'source' | 'fullText'>): string | undefined {
  const board = /^Site de (.+)$/.exec(it.source ?? '')?.[1]
  if (!board || it.company?.toLowerCase() !== board.toLowerCase()) return it.company
  const first = (it.fullText ?? '').split('\n')[0].trim()
  const t = decodeEntities(it.title).trim()
  if (!first.toLowerCase().startsWith(t.toLowerCase())) return it.company
  const rest = first.slice(t.length).trim()
  const name = rest.split(/\s+·\s+/)[0].trim()
  return name && name !== rest && name.length <= 60 ? name : it.company
}

export const titleKey = (t: string) =>
  strip(decodeEntities(t))
    .replace(GENDER, ' ')
    .replace(CONTRACT, ' ')
    // catégorie ajoutée par certains sites en fin d'intitulé : « Gestionnaire de parc (H/F) (IT) »
    .replace(/(\s*\([a-z0-9 &\/.-]{1,24}\))+\s*$/, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const companyKey = (c?: string) =>
  strip(c ?? '')
    .replace(/\d[.,]\d\s*★/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(COMPANY_NOISE, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const cityKey = (l?: string) =>
  strip(/https?:|www\./i.test(l ?? '') ? '' : l ?? '')
    .replace(/\(.*?\)|\d+/g, ' ')
    .replace(/[^a-z]+/g, ' ')
    .trim()
    .split(' ')[0] ?? ''

/** Les sigles d'entreprise s'écrivent souvent en entier ailleurs (« LEA » et « LEA Recrutement »). */
const sameCompany = (a: string, b: string) => !!a && !!b && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `) || a.replace(/ /g, '') === b.replace(/ /g, ''))

/** Annonce la plus riche en premier : site de l'entreprise, texte complet, puis description, puis date la plus ancienne. */
const richness = (i: FeedItem) => (i.source.startsWith('Site de ') ? 10 : 0) + (i.fullText ? 4 : 0) + (i.description && i.description.length > 120 ? 2 : 0) + (i.salary ? 1 : 0) + (i.contract ? 0.5 : 0)

/** Sites d'emploi et plateformes qui publient au nom d'un employeur : leur nom n'est pas celui de l'employeur. */
const BOARD = /^(free ?work|hellowork|indeed|jobijoba|meteojob|talent( com)?|jooble|welcome to the jungle|linkedin|glassdoor|monster|cadremploi|apec|regionsjob|keljob|optioncarriere|jobteaser|france travail|pole emploi|staffme|malt|crème de la crème|creme de la creme)$/
const isBoard = (c: string) => BOARD.test(c)
const textOf = (i: FeedItem) => strip(`${i.fullText ?? ''} ${i.description ?? ''}`).slice(0, 6000)

export function groupJobs(items: FeedItem[]): JobGroup[] {
  const groups: { members: FeedItem[]; title: string; companies: string[]; city: string; text: string }[] = []
  for (const it of items) {
    const title = titleKey(it.title)
    const company = companyKey(realCompany(it))
    const city = cityKey(it.location)
    // un intitulé long et précis suffit avec la ville ; un intitulé court exige la même entreprise
    const distinctive = title.split(' ').filter((w) => w.length > 2).length >= 4
    const text = textOf(it)
    // publiée par un site d'emploi (« Free-Work ») : même offre si l'employeur de l'autre annonce est cité dans le texte
    const viaBoard = (x: (typeof groups)[number]) =>
      (isBoard(company) && x.companies.some((c) => c.length >= 3 && !isBoard(c) && text.includes(c))) || (!!company && company.length >= 3 && !isBoard(company) && x.companies.length > 0 && x.companies.every(isBoard) && x.text.includes(company))
    const g = groups.find((x) => x.title === title && (x.companies.some((c) => sameCompany(c, company)) || (distinctive && !!city && x.city === city) || viaBoard(x)))
    if (g) {
      g.members.push(it)
      if (company && !g.companies.includes(company)) g.companies.push(company)
      if (!g.city && city) g.city = city
      g.text += ` ${text}`
    } else groups.push({ members: [it], title, companies: company ? [company] : [], city, text })
  }
  return groups.map(({ members }) => {
    const sorted = [...members].sort((a, b) => richness(b) - richness(a) || (a.date ?? '').localeCompare(b.date ?? ''))
    const main = sorted[0]
    const pick = <K extends keyof FeedItem>(k: K) => main[k] ?? sorted.find((m) => m[k])?.[k]
    const item: FeedItem = {
      ...main,
      // l'employeur plutôt que le site d'emploi qui a publié l'annonce
      company: isBoard(companyKey(main.company)) ? sorted.find((m) => m.company && !isBoard(companyKey(m.company)))?.company ?? main.company : pick('company'),
      location: /https?:|www\./i.test(main.location ?? '') ? sorted.find((m) => m.location && !/https?:|www\./i.test(m.location))?.location ?? main.location : pick('location'),
      contract: pick('contract'),
      salary: pick('salary'),
      worktime: pick('worktime'),
      description: pick('description'),
      fullText: pick('fullText'),
      // date de première parution
      date: members.map((m) => m.date).filter(Boolean).sort()[0] ?? main.date,
      firstSeen: members.map((m) => m.firstSeen).filter(Boolean).sort()[0] ?? main.firstSeen,
      alerts: [...new Set(members.flatMap((m) => m.alerts))],
    }
    return { id: main.id, item, members: sorted }
  })
}

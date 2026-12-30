import { describe, expect, it } from 'vitest'
import type { FeedItem } from '../types'
import { contractsOf, sectorOf, experienceOf, levelScore, matchBest, matchItem, payOf, pickCommune, placeName, applyLearning, lacksOf, resolveProfile, setGeoForTest, techOf } from '../lib/match'
import { trackYears } from '../lib/tracks'
import type { RomeIndex } from '../lib/rome'
import type { RomeNear } from '../lib/romeNear'

const p = { targets: ['Product Owner', 'Chef de projet digital', 'Business Analyst'], skills: ['Jira', 'Agile', 'Scrum', 'Recueil des besoins', 'Power BI'], degree: 2 }
const item = (o: Partial<FeedItem>): FeedItem => ({ id: 'x', alerts: [], title: '', url: '', source: '', ...o })

describe('indice de correspondance', () => {
  it('reconnaît les intitulés équivalents', () => {
    expect(matchItem(item({ title: 'PO Junior H/F' }), p).title.v).toBe(1)
    expect(matchItem(item({ title: 'Proxy Product Owner Web' }), p).title.v).toBe(1)
    expect(matchItem(item({ title: 'Technicien SAV' }), p).title.v).toBe(0)
  })
  it('favorise le junior et freine le senior', () => {
    const j = matchItem(item({ title: 'Product Owner junior' }), p, 'junior')
    const s = matchItem(item({ title: 'Senior Product Owner' }), p, 'junior')
    expect(j.level.kind).toBe('junior')
    expect(s.level.kind).toBe('senior')
    expect(j.score).toBeGreaterThan(s.score + 15)
  })
  it("signale un bac+5 exigé et retrouve les compétences", () => {
    const text = "Vous animez les rituels Agile Scrum, rédigez les user stories dans Jira et assurez le recueil des besoins métiers auprès des utilisateurs. Diplôme Bac+5 exigé (école d'ingénieur ou master). ".repeat(2)
    const m = matchItem(item({ title: 'Product Owner', fullText: text }), p)
    expect(m.degree?.required).toBe(5)
    expect(m.degree?.strict).toBe(true)
    expect(m.skills?.matched).toEqual(expect.arrayContaining(['Jira', 'Agile', 'Scrum', 'Recueil des besoins']))
  })
  it('lit les lieux des annonces', () => {
    expect(placeName('Montpellier (34)')).toBe('Montpellier')
    expect(placeName('34 - MONTPELLIER')).toBe('MONTPELLIER')
    expect(placeName('Ville de Paris')).toBe('Paris')
    expect(placeName('France (À distance)')).toBeUndefined()
  })
})

describe('périmètre de recherche', () => {
  const home = { lat: 43.53, lon: 3.86, nom: 'Villeneuve-lès-Maguelone' }
  it('met 0 à une offre en présentiel trop loin, pas à une offre en télétravail', async () => {
    const { geocodeCacheForTests } = await import('../lib/match')
    geocodeCacheForTests('Paris', { lat: 48.85, lon: 2.35 })
    const pp = { ...p, home, maxKm: 50 }
    const far = matchItem(item({ title: 'Product Owner', location: 'Paris' }), pp)
    expect(far.score).toBe(0)
    expect(far.out).toBeTruthy()
    // hybride à 600 km : intenable pour les jours sur site
    expect(matchItem(item({ title: 'Product Owner', location: 'Paris', fullText: 'Poste en hybride, 2 jours de télétravail par semaine. '.repeat(8) }), pp).score).toBe(0)
    expect(matchItem(item({ title: 'Product Owner', location: 'Paris', worktime: 'À distance' }), pp).score).toBeGreaterThan(40)
    expect(matchItem(item({ title: 'Product Owner', location: 'Paris', fullText: 'Télétravail : Non. '.repeat(20) }), pp).score).toBe(0)
  })
})

describe("expérience demandée", () => {
  it('lit les formulations courantes', async () => {
    const { experienceOf } = await import('../lib/match')
    const e = (t: string) => experienceOf('Product Owner', t)
    expect(e('Vous justifiez de 3 à 5 années d’expérience sur un poste similaire.')).toMatchObject({ min: 3, max: 5, kind: 'mid' })
    expect(e('Une première expérience en gestion de produit est appréciée.')).toMatchObject({ min: 0, kind: 'junior' })
    expect(e('Expérience de deux ans minimum en tant que PO.')).toMatchObject({ min: 2, kind: 'junior' })
    expect(e('5+ years of experience in product management.')).toMatchObject({ min: 5, kind: 'senior' })
    expect(e('Vous avez au moins 7 ans d’expérience.')).toMatchObject({ min: 7, kind: 'senior' })
    expect(e('Notre société existe depuis 20 ans et compte 300 collaborateurs.')).toMatchObject({ kind: 'neutral' })
    expect(e('Profil expérimenté, solide expérience du pilotage.')).toMatchObject({ kind: 'mid' })
  })
  it('note selon le niveau visé par l’alerte', async () => {
    const { experienceOf, levelScore } = await import('../lib/match')
    const jun = experienceOf('Business Analyst junior', '')
    const sen = experienceOf('Responsable de service', 'Vous avez 10 ans d’expérience en management.')
    expect(levelScore(jun, 'junior')).toBe(1)
    expect(levelScore(sen, 'junior')).toBeLessThan(0.2)
    expect(levelScore(sen, 'senior')).toBe(1)
    expect(levelScore(jun, 'senior')).toBeLessThan(0.2)
  })
  it('tolère bac+3 pour un bac+2, pas bac+5', () => {
    const t = (d: string) => matchItem(item({ title: 'Product Owner', fullText: `Formation ${d} exigée en informatique. `.repeat(10) }), { ...p, degree: 2 }).degree
    expect(t('Bac+3')).toBeUndefined()
    expect(t('Bac +5')?.required).toBe(5)
    expect(t('Bac+4')?.required).toBe(4)
  })
})

describe('lieu lu dans le texte', () => {
  it('trouve « basé à » et « Localisation : »', async () => {
    const { textLocation, locationOf, deptOf } = await import('../lib/match')
    expect(textLocation(item({ fullText: 'Poste à pourvoir dès que possible - CDI basé à La Défense (92). Vous rejoignez...' }))).toBe('La Défense (92)')
    expect(textLocation(item({ fullText: 'Localisation : Le Haillan (33).' }))).toBe('Le Haillan (33)')
    expect(textLocation(item({ fullText: 'Lieu de travail : Toulouse, avec 2 jours de télétravail.' }))).toBe('Toulouse')
    expect(locationOf(item({ location: 'France', fullText: 'Poste basé à Lyon.' }))).toEqual({ loc: 'Lyon', fromText: true })
    expect(locationOf(item({ location: 'Montpellier', fullText: 'Poste basé à Lyon.' })).loc).toBe('Montpellier')
    expect(deptOf('La Défense (92)')).toBe('92')
  })
  it('écarte une offre parisienne affichée « France »', async () => {
    const { geocodeCacheForTests } = await import('../lib/match')
    geocodeCacheForTests('dep:92', { lat: 48.89, lon: 2.24 })
    const m = matchItem(item({ title: 'Product Owner', location: 'France', fullText: 'Poste à pourvoir dès que possible - CDI basé à La Défense (92). '.repeat(5) }), { ...p, home: { lat: 43.53, lon: 3.86, nom: 'X' }, maxKm: 50 })
    expect(m.score).toBe(0)
  })
})

describe('cas réels', () => {
  it('Business Analyst Synanto : 5 ans demandés malgré « Premier emploi » sur LinkedIn', async () => {
    const { experienceOf } = await import('../lib/match')
    const text = 'PROFIL RECHERCHÉ\n\nVous disposez de minimum 5 ans d\'expérience sur un poste similaire.\n\nVous Maitrisez\n\n• les outils de gestion de projet (Jira, Confluence) ;\n\nNiveau hiérarchique : Premier emploi'
    expect(experienceOf('Business Analyst', text, 'Premier emploi')).toMatchObject({ min: 5, kind: 'senior' })
    const m = matchItem(item({ title: 'Business Analyst', fullText: text.repeat(3), facts: { level: 'Premier emploi' } }), p, 'junior')
    expect(m.score).toBeLessThan(60)
    expect(experienceOf('Business Analyst', 'Rejoignez-nous.', 'Premier emploi').kind).toBe('junior')
  })
})

describe('annonce sans texte', () => {
  it('marque la note comme provisoire, sans plafond', () => {
    const m = matchItem(item({ title: 'Product Owner junior', location: 'Montpellier' }), p, 'junior')
    expect(m.provisional).toBe(true)
    const full = matchItem(item({ title: 'Product Owner junior', fullText: 'Vous gérez le backlog dans Jira, animez les rituels Scrum et le recueil des besoins. Première expérience acceptée. '.repeat(8) }), p, 'junior')
    expect(full.provisional).toBeUndefined()
    // texte court mais collé à la main : l'annonce n'en dit pas plus
    const short = { title: 'Chef de secteur', fullText: 'Gérer le rayon, passer les commandes. CDI temps plein.' }
    expect(matchItem(item(short), p).provisional).toBe(true)
    expect(matchItem(item({ ...short, pasted: true }), p).provisional).toBeUndefined()
  })
})

describe('intitulé et compétences', () => {
  it("un autre métier dans l'intitulé divise la note d'intitulé", () => {
    const pp = { ...p, targets: ['Product Manager', 'Product Owner'] }
    const m = matchItem(item({ title: 'Product Marketing Manager W/M/NB' }), pp)
    expect(m.title.v).toBe(0.5)
    expect(m.title.other).toBe('marketing')
    expect(matchItem(item({ title: 'Product Manager H/F' }), pp).title.v).toBe(1)
  })
  it('une compétence en plusieurs mots doit apparaître en entier', () => {
    const pp = { ...p, skills: ['Google AI Professional', 'Jira', 'gestion de projet'] }
    const text = 'Professional services company using Google Workspace and AI tools. Jira daily. '.repeat(6)
    const m = matchItem(item({ title: 'Product Owner', fullText: text }), pp)
    expect(m.skills?.matched).toEqual(['Jira'])
    const m2 = matchItem(item({ title: 'Product Owner', fullText: 'Vous assurez la gestion de projet et la certification Google AI Professional est un plus. '.repeat(6) }), pp)
    expect(m2.skills?.matched).toEqual(['Google AI Professional', 'gestion de projet'])
  })
})

describe('profils de recherche', () => {
  const tracks = [
    { id: 'it', name: 'IT', targets: ['Product Owner'], skills: ['Jira'], romeSkills: [], level: 'junior' as const, years: 1 },
    { id: 'mg', name: 'Management', targets: ["Responsable d'exploitation"], skills: [], romeSkills: ['Encadrer et coordonner une équipe', 'Définir les plannings et congés de ses équipes'], level: 'senior' as const, years: 18 },
  ]
  const text = "Vous encadrez une équipe de 25 agents terrain et organisez les plannings des équipes. Expérience significative dans l'encadrement d'équipes opérationnelles. ".repeat(6)
  it("note l'annonce avec le profil qui lui correspond le mieux", () => {
    const m = matchBest(item({ title: "Responsable d'exploitation H/F", fullText: text }), { ...p, tracks })
    expect(m.track?.id).toBe('mg')
    expect(m.score).toBeGreaterThanOrEqual(70)
    expect(m.skills?.matched).toContain('Encadrer et coordonner une équipe')
    expect(m.skills?.matched).toContain('Définir les plannings et congés de ses équipes')
    const po = matchBest(item({ title: 'Product Owner junior', fullText: 'Gestion du backlog dans Jira, première expérience acceptée. '.repeat(15) }), { ...p, tracks })
    expect(po.track?.id).toBe('it')
  })
  it("baisse la note quand l'expérience demandée dépasse nettement la vôtre", () => {
    const e = { min: 5, kind: 'senior' as const, label: '' }
    expect(levelScore(e, 'any', 1)).toBeLessThan(0.4)
    expect(levelScore(e, 'senior', 18)).toBe(1)
  })
  it("compte les années d'un profil sans doubler les périodes communes", () => {
    const pool = [
      { key: 'a|2007', title: 'A', company: 'a', start: { year: 2007, month: 1 }, end: { year: 2025, month: 12 }, months: 0 },
      { key: 'b|2002', title: 'B', company: 'b', start: { year: 2002, month: 5 }, end: { year: 2007, month: 1 }, months: 0 },
      { key: 'c|2010', title: 'C', company: 'c', start: { year: 2010 }, end: { year: 2011 }, months: 0 },
    ]
    const links = { 'a|2007': { tracks: ['mg'] }, 'b|2002': { tracks: ['mg'] }, 'c|2010': { tracks: ['mg'] } }
    expect(trackYears('mg', pool, links)).toBeCloseTo(23.7, 0)
    expect(trackYears('it', pool, links)).toBe(0)
  })
})

describe('nature du poste', () => {
  const tracks = [
    { id: 'it', name: 'IT / Produit', targets: ['Product Owner', 'Product Manager'], skills: [], romeSkills: [], level: 'junior' as const, years: 1 },
    { id: 'mg', name: 'Management', targets: ["Responsable d'équipe", 'Responsable de secteur'], skills: [], romeSkills: [], level: 'senior' as const, years: 18 },
  ]
  it("un Product Manager reste un poste produit, même avec « manager » dans l'intitulé et 5 ans demandés", () => {
    const text = 'Vous définissez la roadmap et priorisez le backlog avec les développeurs. Rédaction des user stories, recette, animation des sprints. 5 ans d’expérience minimum. '.repeat(5)
    expect(matchBest(item({ title: 'Product Manager', fullText: text }), { ...p, tracks }).track?.id).toBe('it')
  })
  it('le profil choisi à la main est respecté', () => {
    const m = matchBest(item({ title: 'Product Manager' }), { ...p, tracks }, 'any', 'mg')
    expect(m.track?.id).toBe('mg')
    expect(m.track?.forced).toBe(true)
  })
})

describe('type de contrat', () => {
  it("lit les contrats proposés et écarte ceux qui ne sont pas recherchés", () => {
    const ab = item({ title: 'Ingénieur(e) Sécurité & Infrastructure Poste Junior / Stage / Alternance' })
    expect(contractsOf(ab)).toEqual(expect.arrayContaining(['Stage', 'Alternance', 'CDI']))
    expect(matchItem(ab, { ...p, contracts: ['CDI', 'CDD'] }).out).toBeUndefined()
    const alt = item({ title: 'Chef de projet digital en alternance' })
    expect(matchItem(alt, { ...p, contracts: ['CDI'] }).out).toMatch(/Alternance/)
    expect(matchItem(alt, p).out).toBeUndefined()
    expect(contractsOf(item({ title: 'Product Owner', fullText: 'Type de contrat : CDD de 12 mois.' }))).toEqual(['CDD'])
  })
})

describe('commune abrégée', () => {
  it('« Castelnau » près de Montpellier désigne Castelnau-le-Lez', () => {
    const list = [
      { nom: 'Castelnaudary', population: 12151, centre: { coordinates: [1.9613, 43.3201] as [number, number] } },
      { nom: "Castelnau-d'Aude", population: 497, centre: { coordinates: [2.6779, 43.2345] as [number, number] } },
      { nom: 'Castelnau-le-Lez', population: 26058, centre: { coordinates: [3.9113, 43.6372] as [number, number] } },
    ]
    expect(pickCommune('Castelnau', list, { lat: 43.53, lon: 3.86 })?.nom).toBe('Castelnau-le-Lez')
    expect(pickCommune('Castelnaudary', list)?.nom).toBe('Castelnaudary')
  })
  it('« Saint-Jean » désigne Saint-Jean-de-Védas, sauf département contraire ou grande ville du même nom', () => {
    const c = (nom: string, codeDepartement: string, population: number, lon: number, lat: number) => ({ nom, codeDepartement, population, centre: { coordinates: [lon, lat] as [number, number] } })
    const home = { lat: 43.53, lon: 3.86 }
    const list = [c('Saint-Jean', '31', 11261, 1.5, 43.66), c('Saint-Jean-de-Braye', '45', 23147, 1.97, 47.91), c('Saint-Jean-de-Védas', '34', 13000, 3.83, 43.57)]
    expect(pickCommune('Saint-Jean', list, home)?.nom).toBe('Saint-Jean-de-Védas')
    expect(pickCommune('Saint-Jean', list, home, '31')?.nom).toBe('Saint-Jean')
    expect(pickCommune('Saint-Étienne', [c('Saint-Étienne', '42', 173000, 4.39, 45.44), c('Saint-Étienne-de-Gourgas', '34', 500, 3.4, 43.78)], home)?.nom).toBe('Saint-Étienne')
  })
})

describe('expérience et domaine', () => {
  it("une première expérience « atout » n'est pas une exigence", () => {
    const m = matchItem(item({ title: 'Business Analyst', fullText: 'Une première expérience en environnement Agile (Jira) et des connaissances sur le KYC sont de vrais atouts. '.repeat(5) }), p)
    expect(m.level.label).toBe('Première expérience appréciée, pas exigée')
    const e = matchItem(item({ title: 'Business Analyst', fullText: 'Une première expérience réussie en tant que BA est exigée. '.repeat(5) }), p)
    expect(e.level.label).toBe('Première expérience demandée')
  })
  it("reconnaît un domaine d'expertise du profil dans l'intitulé (F&L)", () => {
    const m = matchItem(item({ title: 'Formateur / Formatrice Expert(e) Rayon F&L H/F' }), { ...p, targets: ["Responsable d'exploitation"], expertise: ['fruits et légumes'] })
    expect(m.title.v).toBe(0.9)
  })
})

describe('métiers proches (ROME)', () => {
  const ix = {
    version: 't',
    metiers: { J1101: 'Médecin du travail et de prévention', M1806: 'Consultant fonctionnel SI', K2111: 'Formateur / Formatrice' },
    appellations: [
      ['Médecin du travail', 'J1101'],
      ['Business analyst', 'M1806'],
      ['Formateur / Formatrice', 'K2111'],
    ],
  } as unknown as RomeIndex
  const tracks = [{ id: 'it', name: 'IT', targets: ['Product Owner'], skills: [], romeSkills: [], expertise: [], level: 'junior' as const, years: 1 }]
  const rome: RomeNear = { ix, tracks: { it: new Map([['M1806', 'métier visé « Business Analyst »'], ['K2111', 'métier proche']]) }, groups: new Set(['M18']) }
  it('écarte un métier sans rapport et rapproche un métier proche', () => {
    const far = matchBest(item({ title: 'Medecin du travail H/F' }), { ...p, tracks, rome })
    expect(far.score).toBe(0)
    expect(far.out).toMatch(/métier éloigné/)
    const near = matchBest(item({ title: 'Formateur / Formatrice H/F' }), { ...p, tracks, rome })
    expect(near.out).toBeUndefined()
    expect(near.title.v).toBe(0.6)
  })
})

describe('diplôme en fourchette', () => {
  it('« Bac +2 à Bac +5 » demande un Bac+2', () => {
    const m = matchItem(item({ title: 'Responsable informatique', fullText: "Profil : formation Bac +2 à Bac +5 en informatique, systèmes d'information ou gestion de projets numériques. ".repeat(5) }), p)
    expect(m.degree).toBeUndefined()
    const s = matchItem(item({ title: 'Responsable informatique', fullText: 'Formation Bac+5 exigée en informatique. '.repeat(5) }), p)
    expect(s.degree?.required).toBe(5)
  })
})

describe('compétence « formation »', () => {
  it("ne compte pas la formation demandée au candidat, ni « transformation »", () => {
    const p2 = { ...p, skills: ['formation', 'Jira'] }
    const a = matchItem(item({ title: 'Chef de projet', fullText: 'Vous pilotez la transformation digitale avec Jira. Formation Bac +2 à Bac +5 en informatique. '.repeat(5) }), p2)
    expect(a.skills?.matched).toEqual(['Jira'])
    const b = matchItem(item({ title: 'Chef de projet', fullText: 'Vous animez des formations pour les utilisateurs avec Jira. '.repeat(6) }), p2)
    expect(b.skills?.matched).toContain('formation')
  })
})

describe('prétentions salariales', () => {
  it('baisse la note sous le minimum, rien au-dessus', () => {
    const want = { min: 35000 }
    const low = item({ title: 'Customer Success Manager', salary: '24 k€' })
    expect(payOf(low, want)?.tone).toBe('below')
    expect(payOf(low, want)?.factor).toBe(0.6)
    expect(payOf(item({ title: 'x', salary: '32 k€ - 34 k€' }), want)?.factor).toBe(0.8)
    expect(payOf(item({ title: 'x', salary: '34 k€ - 40 k€' }), want)?.tone).toBe('ok')
    expect(payOf(item({ title: 'x' }), want)).toBeUndefined()
    expect(matchItem(low, { ...p, salary: want }).score).toBeLessThan(matchItem(low, p).score)
  })
})

it('« profil non expérimenté » : débutant accepté, pas une expérience significative', () => {
  const e = experienceOf('Testeur fonctionnel H/F', 'Profil non expérimenté en test recherché et possédant la capacité de vous adapter à nos processus internes. Vous rejoignez une équipe de 6 testeurs.')
  expect(e.kind).toBe('junior')
  expect(e.label).toBe('Débutant accepté')
  expect(experienceOf('Chef de projet', 'Profil expérimenté en gestion de projet.').label).toBe('Expérience significative demandée')
  expect(experienceOf('Chef de projet', 'Vous êtes inexpérimenté ? Nous vous formons.').kind).toBe('junior')
})

it('annonce en anglais : diplôme et expérience', () => {
  const p = { targets: ['Product Owner'], skills: [], degree: 2 }
  const item = { id: 'x', title: 'Product Owner Data (H/F)', company: 'Jobgether', url: '', source: 'LinkedIn', fullText: "About the role. You will own the data product backlog.\nRequirements: Master's degree (Bac+5) in Computer Science, Data, Digital Technologies, Engineering, Business, or a related discipline. Proven experience as a Product Owner in data projects.", description: '' } as unknown as FeedItem
  const r = matchItem(item, p)
  expect(r.degree?.required).toBe(5)
  expect(r.level.label).toBe('Expérience significative demandée')
  expect(r.title.other).toBe('data')
  expect(experienceOf('Product Owner', 'Requirements: 3+ years of experience in product management.').min).toBe(3)
  expect(experienceOf('Analyst', 'This is an entry-level position, no prior experience required.').kind).toBe('junior')
  // « licence » logicielle n'est pas un diplôme
  expect(matchItem({ ...item, fullText: 'Vous gérez les licences Microsoft 365 et le parc. Profil : vous avez une bonne connaissance des licences.' } as unknown as FeedItem, p).degree).toBeUndefined()
})

it('« systèmes d’information » : le domaine seul ne vaut pas le métier', () => {
  const p = { targets: ['systèmes d’information'], skills: [], degree: 2 }
  const it1 = (title: string) => ({ id: 'x', title, company: 'X', url: '', source: 'LinkedIn', alerts: [] }) as unknown as FeedItem
  expect(matchItem(it1('Gestionnaire de Parc Informatique (H/F)'), p).title.v).toBeLessThanOrEqual(0.4)
  expect(matchItem(it1('Responsable des Systemes d&#x27;Information H/F'), p).title.v).toBe(1)
})

it('Lidl : diplômes au choix, débutant accepté, domaine déjà exercé', () => {
  const p = { targets: ['Responsable de secteur'], skills: [], degree: 2, past: ['Employé Commercial'] }
  const it1 = { id: 'x', title: 'Responsable des Ventes Secteur - Parcours Certifiant (H/F)', company: 'Lidl', url: '', source: 'Glassdoor', alerts: [], fullText: "Que tu aies une première expérience professionnelle réussie ou que tu démarres dans la vie active.\nPour candidater à un poste de Responsable des Ventes Secteur il te faudra, selon ta situation :\nBac +3/4 avec 2 ans d’expérience en management,\nBac +5 type école de commerce avec ou sans expérience en management." } as unknown as FeedItem
  const r = matchItem(it1, p, 'senior')
  expect(r.title.v).toBe(1)
  expect(r.degree).toBeUndefined()
  expect(r.level.v).toBeGreaterThanOrEqual(0.3)
  expect(matchItem(it1, { ...p, past: [] }, 'senior').title.other).toBeDefined()
})

it('dix ans de métier valent un niveau de diplôme ; 2 ans demandés, 19 ans faits', async () => {
  const { experienceOf, levelScore } = await import('../lib/match')
  const item2 = (t: string) => ({ id: 'x', title: 'Responsable de secteur', company: 'X', url: '', source: 'LinkedIn', alerts: [], fullText: `Formation ${t} exigée. `.repeat(5) }) as unknown as FeedItem
  const p = { targets: ['Responsable de secteur'], skills: [], degree: 2, years: 19 }
  expect(matchItem(item2('Bac+4'), p).degree).toBeUndefined()
  expect(matchItem(item2('Bac+5'), p).degree?.required).toBe(5)
  expect(matchItem(item2('Bac+4'), { ...p, years: 3 }).degree?.required).toBe(4)
  const e = experienceOf('Responsable des ventes', 'Que tu démarres dans la vie active ou non. Bac +3/4 avec 2 ans d’expérience en management.')
  expect(levelScore(e, 'senior', 19)).toBeGreaterThanOrEqual(0.8)
})

it('apprenti : le CDI annoncé par le site ne compte pas', () => {
  const base = { id: 'x', company: 'Aftral', url: '', source: 'France Travail', alerts: [] }
  expect(contractsOf({ ...base, title: 'Apprenti Assistant de formation - Pérols H/F', contract: 'CDI' } as unknown as FeedItem)).toEqual(['Alternance'])
  expect(contractsOf({ ...base, title: 'Poste junior / Alternance', contract: 'CDI' } as unknown as FeedItem).sort()).toEqual(['Alternance', 'CDI'])
})

it('expérience demandée dans un texte collé sans espace (« au moins8 ans »)', () => {
  const e = experienceOf('Product Owner', "Anciennement AUSY, nous possédons 35 ans d'expérience. Diplômé.e d'informatique, vous avez au moins8 ans d'expérience dans le domaine/dans l'environnement technique évoqué.")
  expect(e.min).toBe(8)
  expect(e.kind).toBe('senior')
})

describe('note provisoire, lieu inconnu, apprentissage', () => {
  it('un intitulé proche du métier ne subit pas l’apprentissage négatif', () => {
    const L = new Map([['form', { pos: 0, neg: 30 }]])
    const r = { score: 80, title: { v: 0.8, target: 'x' } } as never
    expect(applyLearning(r, { title: 'Formateur' } as never, L).score).toBe(80)
    const low = { score: 60, title: { v: 0.5, target: 'x' } } as never
    expect(applyLearning(low, { title: 'Formateur' } as never, L).score).toBeLessThan(60)
  })
})

describe('transmission du métier exercé', () => {
  it('« Formateur Expert Rayon F&L » avec une expertise fruits et légumes est une forte correspondance', () => {
    const pp = { ...p, targets: ['Responsable de magasin'], expertise: ['fruits et légumes'] }
    const m = matchItem(item({ title: 'Formateur Expert Fruits et Légumes' }), pp)
    expect(m.title.v).toBe(0.9)
    const n = matchItem(item({ title: 'Vendeur Fruits et Légumes' }), pp)
    expect(n.title.v).toBeLessThan(0.9)
  })
})

describe('exigences jamais pratiquées', () => {
  const pp = { ...p, targets: ['Responsable commercial'], lacks: ['B2B', 'Prospection', 'Poste itinérant'] }
  const txt = 'Vous développez le portefeuille par la prospection de nouveaux clients. Expérience confirmée dans une fonction commerciale itinérante en B2B, idéalement de 8 années minimum. '.repeat(6)
  it('baisse la note et le niveau quand l’expérience exigée porte sur ce qui n’a pas été pratiqué', () => {
    const m = matchItem(item({ title: 'Responsable commercial', fullText: txt }), pp)
    const ref = matchItem(item({ title: 'Responsable commercial', fullText: txt }), { ...pp, lacks: [] })
    expect(m.lacks?.found).toEqual(['B2B', 'Prospection', 'Poste itinérant'])
    expect(m.lacks?.inLevel.length).toBeGreaterThan(0)
    expect(m.score).toBeLessThan(ref.score * 0.7)
  })
  it('reconnaît « B 2B » et « BtoB »', () => {
    expect(lacksOf(item({ title: 'Commercial BtoB' }), ['B2B'])?.strong).toEqual(['B2B'])
  })
})

describe('Crédit Agricole : deux voies d’accès et ajout manuel', () => {
  const txt = 'PROFIL RECHERCHÉ : Bac+5 souhaité ou bac+2/3 validé avec expérience commerciale réussie. Vous avez le sens du service client. '.repeat(8)
  it('« Bac+5 souhaité ou bac+2/3 » ne demande pas un Bac+5', () => {
    const m = matchItem(item({ title: 'Conseiller clientèle', fullText: txt }), { ...p, degree: 2 })
    expect(m.degree).toBeUndefined()
  })
  it('un ajout manuel ne compte pas l’intitulé éloigné', () => {
    const a = matchItem(item({ id: 'manual-x', title: 'Conseiller clientèle banque', fullText: txt }), p)
    const b = matchItem(item({ id: 'feed-x', title: 'Conseiller clientèle banque', fullText: txt }), p)
    expect(a.title.ignored).toBe(true)
    expect(a.score).toBeGreaterThan(b.score)
  })
})

describe('Mes compétences (page Mes métiers)', () => {
  it('valent pour tous les profils de recherche', () => {
    const r = resolveProfile({ tracks: [{ id: 't', name: 'T', targets: ['Manager'], skills: [] }], skillProfile: { have: ['Relation client', 'Ecouter les besoins des clients'], done: [] } } as never, [], [])
    expect(r.tracks?.[0].skills).toContain('Relation client')
    expect(r.tracks?.[0].romeSkills).toContain('Ecouter les besoins des clients')
  })
})

describe('poste itinérant lointain', () => {
  it('le « télétravail » d’un commercial itinérant n’annule pas la distance du secteur', () => {
    const it = item({ title: 'Technico-commercial itinérant H/F - Hauts-de-France', location: 'Arras', worktime: 'Télétravail', fullText: 'Rattaché au Responsable commercial France, en home office, vous suivez un portefeuille clients sur votre secteur. '.repeat(10) })
    setGeoForTest('arras', { lat: 50.29, lon: 2.78 })
    const m = matchItem(it, { ...p, home: { lat: 43.53, lon: 3.86 }, maxKm: 50 })
    expect(m.out).toMatch(/itinérant|Secteur à couvrir : Hauts-de-France/)
  })
})

describe('technicité (Mes outils)', () => {
  const txt = 'Vous maîtrisez Kubernetes, Ansible, Docker et Terraform. Scripts Python, Bash et Perl au quotidien. Linux en production. '.repeat(5)
  it('une offre très technique non couverte passe hors critères', () => {
    const tools = Object.fromEntries(['Kubernetes', 'Ansible', 'Docker', 'Perl'].map((n) => [n, { level: 0 as const, at: 1 }]))
    const m = matchItem(item({ title: 'Ingénieur DevOps', fullText: txt }), { ...p, tools })
    expect(m.tech?.out).toBe(true)
    expect(m.out).toMatch(/trop technique/)
  })
  it('sans outil classé, aucun effet ; outils maîtrisés, pas de pénalité', () => {
    const a = matchItem(item({ title: 'Ingénieur DevOps', fullText: txt }), { ...p, tools: {} })
    expect(a.tech?.factor).toBe(1)
    const all = Object.fromEntries(['Kubernetes', 'Ansible', 'Docker', 'Terraform', 'Python', 'Bash', 'Perl', 'Linux'].map((n) => [n, { level: 3 as const, at: 1 }]))
    const b = matchItem(item({ title: 'Ingénieur DevOps', fullText: txt }), { ...p, tools: all })
    expect(b.tech?.factor).toBe(1)
    expect(b.out).toBeUndefined()
  })
})

describe('type de contrat dans un texte collé', () => {
  it('« CDD de 6 mois » et l’en-tête « Hybride · CDD » sont reconnus', () => {
    expect(contractsOf(item({ title: 'Responsable support', fullText: 'Nous recrutons un responsable en CDD de 6 mois pour un remplacement.' }))).toEqual(['CDD'])
    expect(contractsOf(item({ title: 'Responsable support', fullText: 'Montpellier\nHybride · CDD\nÀ propos de l’offre' }))).toEqual(['CDD'])
    expect(contractsOf(item({ title: 'Responsable support', fullText: 'Poste en CDI, possibilité de télétravail.' }))).toEqual(['CDI'])
  })
})

describe('diplôme exigé bloquant', () => {
  it('« Bac+5 obligatoire » ramène au rang D', () => {
    const m = matchItem(item({ title: 'Chef de projet', fullText: 'Diplôme Bac+5 obligatoire (école d’ingénieur). '.repeat(15) }), { ...p, degree: 2 })
    expect(m.degree?.strict).toBe(true)
    expect(m.score).toBeLessThan(30)
  })
})

describe('Bac+5 demandé : rang D', () => {
  const txt = (s: string) => `Missions de pilotage du parc et des indicateurs. ${s} `.repeat(8)
  it('« De formation Bac +5 ou équivalent » suffit, sans « obligatoire »', () => {
    const m = matchItem(item({ title: 'Chef de projet Nexthink', fullText: txt('De formation Bac +5 en informatique ou équivalent, vous disposez de 3 à 5 ans d’expérience.') }), p)
    expect(m.degree?.strict).toBe(true)
    expect(m.score).toBeLessThanOrEqual(25)
  })
  it('souhaité, remplaçable par l’expérience ou dans une fourchette : pas bloquant', () => {
    expect(matchItem(item({ title: 'Chef de projet', fullText: txt('Bac+5 souhaité.') }), p).degree?.strict).toBeFalsy()
    expect(matchItem(item({ title: 'Chef de projet', fullText: txt('Master’s degree or equivalent experience required.') }), p).degree?.strict).toBeFalsy()
    expect(matchItem(item({ title: 'Chef de projet', fullText: txt('Formation Bac+3 à Bac+5 (licence, master) en gestion.') }), p).degree?.required).toBeUndefined()
  })
})

describe('secteurs écartés', () => {
  const s = (t: string) => sectorOf(item({ title: t }))?.id
  it('reconnaît les métiers de ces secteurs', () => {
    expect(s('Sous-Chef Junior H/F – Under The Sea Montpellier')).toBe('restauration')
    expect(s('Serveur / Serveuse H/F')).toBe('restauration')
    expect(s('Responsable logistique')).toBe('logistique')
    expect(s('Responsable Commercial Transport (H/F)')).toBe('logistique')
    expect(s('Chef de groupe travaux')).toBe('btp')
    expect(s('Responsable développement Commercial–Secteur de la Construction')).toBe('btp')
    expect(s('Conducteur de travaux TCE')).toBe('btp')
    expect(s('Infirmier de bloc opératoire')).toBe('soins')
    expect(s('Aide-soignant(e) de nuit')).toBe('soins')
  })
  it('épargne les autres métiers et les postes de bureau du médical', () => {
    for (const t of ['Administrateur systèmes et serveurs', 'Secrétaire médicale', 'Assistante administrative en clinique', 'Sous-chef de rayon fruits et légumes', 'Product Owner', 'Chef de projet transformation digitale', "Responsable d'exploitation", 'Chef de projet SI pharmacie', 'Technicien informatique - Clinique', 'Assistante administrative BTP', 'Comptable – entreprise de transport', 'Gestionnaire ADV logistique']) expect(s(t)).toBeUndefined()
  })
  it('passe l’annonce en hors critères, sauf si un métier visé en fait partie', () => {
    expect(matchBest(item({ title: 'Chef de groupe travaux' }), { ...p, sectorsOut: ['btp'] }).out).toMatch(/secteur écarté/)
    expect(matchBest(item({ title: 'Chef de groupe travaux' }), { ...p, sectorsOut: [] }).out).toBeUndefined()
    expect(matchBest(item({ title: 'Responsable logistique' }), { ...p, targets: [...p.targets, 'Responsable logistique'], sectorsOut: ['logistique'] }).out).toBeUndefined()
  })
})

describe('secteur à couvrir et faux télétravail', () => {
  const home = { lat: 43.53, lon: 3.86, nom: 'Villeneuve-lès-Maguelone' }
  const pp = { ...p, targets: [...p.targets, 'Technico-commercial'], home, maxKm: 50 }
  const long = (s: string) => `${s}\n${'Vous développez le portefeuille clients et assurez le suivi des offres. '.repeat(14)}`
  const li = (o: Partial<FeedItem>) => item({ location: 'France', worktime: 'À distance', ...o })
  it('un secteur lointain écarte un poste de terrain, même « à distance »', () => {
    expect(matchItem(li({ title: 'Technico commercial', fullText: long('Basé au cœur de votre secteur géographique (Normandie, Hauts de France, Ile de France), vous serez autonome.') }), pp).out).toMatch(/Secteur à couvrir : .*Normandie/)
    expect(matchItem(li({ title: 'Ingénieur Technico-Commercial H/F', fullText: long("Vous prenez en charge le développement d'un secteur couvrant les départements 75, 92, 93, 95 .") }), pp).out).toMatch(/départements 75, 92, 93, 95/)
    expect(matchItem(li({ title: 'Technico commercial Service Nord-Est France H/F', fullText: long('Vous avez la charge de la commercialisation de solutions de service sur la région Hauts-de-France + Champagne-Ardenne.') }), pp).out).toMatch(/Hauts-de-France/)
    expect(matchItem(li({ title: 'INGENIEUR TECHNICO-COMMERCIAL(E) H/F SECTEUR Région PACA et Corse', fullText: long('Poste basé en home office, idéalement à Marseille. Friday Afternoon : Remote Team Meeting.') }), pp).out).toMatch(/Provence/)
    expect(matchItem(li({ title: 'Technico Commercial Itinérant H/F', fullText: long('Secteurs : 62/59/80/60/02/95') }), pp).out).toMatch(/départements 62, 59/)
  })
  it('un secteur proche ou absent ne gêne pas', () => {
    expect(matchItem(li({ title: 'Technico commercial', fullText: long('Vous couvrez la région Occitanie depuis votre domicile.') }), pp).out).toBeUndefined()
    expect(matchItem(li({ title: 'Technico commercial Service', fullText: long('Identify new business opportunities across the Montpellier region. Remote work arrangement.') }), pp).out).toBeUndefined()
  })
  it('« À distance » démenti par le texte : agence à Lyon, télétravail après 6 mois', () => {
    setGeoForTest('Lyon', { lat: 45.76, lon: 4.84 })
    const m = matchItem(li({ title: 'Technico-Commercial H/F', location: 'Lyon', fullText: long("Télétravail après 6 mois d'ancienneté / Poste à pouvoir sur notre agence de Lyon centre.") }), pp)
    expect(m.out).toMatch(/au-delà de votre périmètre/)
  })
})

describe('années demandées dans un domaine ou avec une équipe hors de votre parcours', () => {
  const bg = [
    { text: "Manager d'équipes & Projets\nCasino\nManagement d'équipes pouvant atteindre 20 personnes\nCoordination IT, déploiement d'outils", months: 228 },
    { text: 'Technicien Assistance Informatique\nMicro 3000', months: 6 },
  ]
  const pp = { ...p, background: bg, targets: ['Sales Manager', 'Directeur Service Delivery', 'Manager'] }
  const fill = 'Vous développez le chiffre d’affaires et animez votre portefeuille. '.repeat(8)
  it('repère le domaine des années demandées', () => {
    expect(experienceOf('Sales Manager', 'Minimum of 10-15 years of sales experience in the flexible packaging industry.').domain).toBe('flexible packaging')
    expect(experienceOf('Directeur Solutions IA', 'Ingénieur ou équivalent, 10 ans d’expérience ou plus dans la data et l’IA, dont une part à construire des solutions.').domain).toBe("data et l'ia")
    expect(experienceOf('Responsable', 'Au moins 5 ans d’expérience dans un poste similaire.').domain).toBeUndefined()
  })
  it('un domaine absent du parcours fait chuter la note', () => {
    const m = matchItem(item({ title: 'Regional Sales Manager', fullText: `${fill} You will have a minimum of 7+ years of experience selling in the broadcast industry.` }), pp)
    expect(m.level.gap).toMatch(/broadcast/)
    expect(m.score).toBeLessThan(50)
  })
  it('un domaine présent dans le parcours ne gêne pas', () => {
    expect(matchItem(item({ title: 'Manager', fullText: `${fill} 5 ans d’expérience minimum dans le management d’équipes.` }), pp).level.gap).toBeUndefined()
  })
  it('une équipe bien plus grande que les vôtres est un écart, pas la taille de l’entreprise', () => {
    const m = matchItem(item({ title: 'Directeur Service Delivery', fullText: `${fill} Vous justifiez d'une expérience d'au moins 10 ans dans le management et la direction d'organisations opérationnelles de 50 collaborateurs ou plus.` }), pp)
    expect(m.level.gap).toMatch(/50 personnes/)
    expect(matchItem(item({ title: 'Manager', fullText: `${fill} Rejoignez notre groupe de 3000 collaborateurs. Vous avez 5 ans d’expérience en management.` }), pp).level.gap).toBeUndefined()
  })
})

describe('retours du 23 décembre', () => {
  const home = { lat: 43.51, lon: 3.86, nom: 'Villeneuve-lès-Maguelone' }
  const pp = { ...p, home, maxKm: 50 }
  const long = (s: string) => `${s}\n${'Vous développez le portefeuille clients et assurez le suivi des offres. '.repeat(14)}`
  const li = (title: string, text = '') => matchItem(item({ location: 'France', worktime: 'À distance', title, fullText: long(text) }), pp).out
  it('la ville ou la région de l’intitulé situe un poste commercial à distance', () => {
    expect(li('SALES MANAGER pour le marché français (region Parisienne).')).toMatch(/Île-de-France/)
    expect(li('Responsable Régional·e (Amiens)')).toMatch(/Amiens/)
    expect(li('Regional Sales Manager, New Accounts (Remote, Paris)')).toMatch(/Paris/)
    expect(li('Regional Sales Manager (Remote, Montpellier)', 'Vous couvrez aussi la région Bretagne.')).toBeUndefined()
    expect(li('Regional Sales Manager - France')).toBeUndefined()
  })
  it('le catalogue d’une école n’est pas un diplôme exigé', () => {
    const studi = "Studi propose plus de 300 formations préparant à des diplômes reconnus par l’État du niveau CAP au BAC+5 et forme plus de 59 000 apprenants."
    expect(matchItem(item({ title: 'Chargé de suivi', fullText: long(`${studi}\nVous êtes issu(e) d'une formation de niveau Bac+2 (BTS) en relation client.`) }), pp).degree).toBeUndefined()
    expect(matchItem(item({ title: 'Chargé de suivi', fullText: long(`${studi}\nVotre profil : de formation Bac+5 en gestion.`) }), pp).degree?.required).toBe(5)
  })
  it('un seul outil cité est affiché, sans changer la note', () => {
    const m = techOf(item({ title: 'Responsable de projets' }), "La maîtrise d'AutoCAD est appréciée.", { Jira: { level: 2, at: 0 } })
    expect(m).toMatchObject({ few: true, factor: 1 })
    expect(m?.tools[0].name).toBe('AutoCAD')
  })
})

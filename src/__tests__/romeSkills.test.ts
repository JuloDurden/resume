import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildMeRadar, buildRadar, makeCovers, matchText, skillIndex, stem, themeOf, type RomeSkills } from '../lib/romeSkills'

const sk = JSON.parse(readFileSync('public/rome/skills.json', 'utf-8')) as RomeSkills
const ix = skillIndex(sk)
const best = (t: string) => matchText(ix, t)[0]?.label

describe('compétences ROME', () => {
  it('racines', () => {
    expect(stem('recrutement')).toBe(stem('recruter'))
    expect(stem('informatique')).not.toBe(stem('information'))
  })
  it('rapproche les puces des libellés', () => {
    const cases = [
      'Pilotage du support utilisateurs N1/N2 et suivi des tickets sous Zendesk',
      "Rédaction d'une base de connaissances de 200 articles pour le support",
      'Recette fonctionnelle des évolutions avant chaque mise en production',
      "Gestion du backlog et rédaction des user stories avec l'équipe de développement",
      "Encadrement d'une équipe de 12 personnes : plannings, objectifs et entretiens annuels",
      "Suivi du chiffre d'affaires et de la marge du rayon",
      'Gestion des commandes et des stocks de produits frais',
      'Recrutement et intégration des saisonniers',
      'Traitement des réclamations clients',
      'Coordination des prestataires informatiques',
      'Animation des cérémonies Scrum : sprint planning, revue et rétrospective',
      "Formation des utilisateurs aux nouveaux outils",
      "Gestion du budget informatique",
      "Déploiement de Zendesk et d'une base de connaissances de 200 articles",
      'Jira',
      'Gestion de projet',
      'Mise en place des plannings de l’équipe',
    ]
    for (const c of cases) console.log(c, '\n   →', matchText(ix, c).map((h) => `${h.label} (${h.score.toFixed(2)})`).join(' | '))
    expect(best('Suivi des tickets sous Zendesk')).toBe('Utilisation de logiciels de gestion de tickets')
    expect(best('Recrutement et intégration des saisonniers')).toMatch(/saisonniers|Recruter/)
  })
  it('thèmes', () => {
    expect(themeOf(sk, 'Contrôler la mise en rayon des articles')).toBe('Achats, stocks')
  })
  it('radar', () => {
    const titles: Record<string, string> = JSON.parse(readFileSync('public/rome/index.json', 'utf-8')).metiers
    const r = buildRadar(sk, titles, 'M1864', ['M1814'])!
    expect(r.points.length).toBeGreaterThan(15)
    expect(r.points.some((p) => p.code === 'M1881')).toBe(true)
    console.log(r.sectors.map((s) => s.name))
  })
})

describe('libellés équivalents', () => {
  it('reconnaît une compétence écrite autrement', () => {
    const have = ['Gestion des budgets', 'Méthode AGILE', 'Gestion des incidents', 'Management d\'équipe', 'Gestion des stocks', 'Animer, coordonner une équipe']
    const covers = makeCovers(sk, have)
    const probe = ['Elaborer, suivre et piloter un budget', 'Gérer le budget IT de l\'entreprise', 'Gérer les incidents et les problèmes techniques', 'Gestion d\'équipe', 'Gérer les stocks', 'Encadrer et coordonner une équipe', 'Gestion de projet', 'Rédiger un cahier des charges, des spécifications techniques' , 'Coordonner l\'intervention d\'équipes pluridisciplinaires']
    for (const l of probe.filter((x) => ix.byLabel.has(x))) console.log(l, '→', covers(ix.byLabel.get(l)!))
    expect(covers(ix.byLabel.get('Elaborer, suivre et piloter un budget')!)).toBe('Gestion des budgets')
    expect(covers(ix.byLabel.get('Rédiger un cahier des charges, des spécifications techniques')!)).toBeUndefined()
  })
})

describe('radar centré sur le profil', () => {
  const titles: Record<string, string> = JSON.parse(readFileSync('public/rome/index.json', 'utf-8')).metiers
  const have = sk.metiers['D1513'].slice(0, 25).map((i) => sk.labels[i]).concat(['Gestion des incidents', 'Méthode AGILE'])
  it('les métiers d’un secteur où l’on a le plus de compétences', () => {
    const covers = makeCovers(sk, have)
    const commerce = sk.secteurs.indexOf('Commerce et distribution')
    const r = buildMeRadar(sk, titles, covers, commerce, new Set())!
    expect(r.points.every((p) => sk.ms[p.code].includes(commerce))).toBe(true)
    expect([...r.points].sort((a, b) => b.sim - a.sim)[0].code).toBe('D1513')
    console.log(r.sectors.map((s) => s.name))
  })
  it('retire les métiers visés quand ils sont majoritaires', () => {
    const covers = makeCovers(sk, have)
    const all = buildMeRadar(sk, titles, covers, null, new Set())!
    const most = new Set(all.points.slice(0, 15).map((p) => p.code))
    const r = buildMeRadar(sk, titles, covers, null, most)!
    expect(r.points.some((p) => most.has(p.code))).toBe(false)
    const few = new Set(all.points.slice(0, 3).map((p) => p.code))
    expect(buildMeRadar(sk, titles, covers, null, few)!.points.some((p) => few.has(p.code))).toBe(true)
  })
})

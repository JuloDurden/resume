import { describe, expect, it } from 'vitest'
import type { FeedItem } from '../types'
import { groupJobs, titleKey } from '../lib/dedupe'

const item = (p: Partial<FeedItem>) => ({ id: p.id ?? 'x', title: '', company: '', url: '', source: 'LinkedIn', alerts: [], ...p }) as FeedItem

it('catégorie ajoutée en fin d’intitulé : même annonce', () => {
  expect(titleKey('Gestionnaire de Parc Informatique (H/F) (IT)')).toBe(titleKey('Gestionnaire de Parc Informatique (H/F)'))
  const g = groupJobs([
    item({ id: 'a', title: 'Gestionnaire de Parc Informatique (H/F)', company: 'Econocom', location: 'Montpellier (34)', source: 'France Travail (alerte email)' }),
    item({ id: 'b', title: 'Gestionnaire de Parc Informatique (H/F) (IT)', company: 'ECONOCOM INFOGERANCE ET SYSTEME', location: 'Montpellier', source: 'Jobijoba (alerte email)' }),
  ])
  expect(g).toHaveLength(1)
  // un intitulé plus précis reste une autre annonce
  expect(groupJobs([item({ id: 'a', title: 'Product Owner', company: 'X' }), item({ id: 'b', title: 'Product Owner Data', company: 'X' })])).toHaveLength(2)
})

it('salaire : la prime de cooptation n’est pas le salaire', async () => {
  const { parseSalary } = await import('../lib/salary')
  const t = '- Les basiques : mutuelle, prime de cooptation de 1000 € brut\nSalaire Annuel de 26000.0 Euros à 28000.0 Euros'
  expect(parseSalary(t)).toEqual({ min: 26000, max: 28000 })
  expect(parseSalary('Rémunération : 26 à 28 k€ brut annuel, titres restaurant de 9 €')).toEqual({ min: 26000, max: 28000 })
  expect(parseSalary('Salaire : 2 200 € brut mensuel')).toEqual({ min: 26400, max: 26400 })
})

it('site d’emploi : employeur lu dans le texte, entités décodées', () => {
  const g = groupJobs([
    item({ id: 'a', title: 'Chef de Projet Réseaux - Montpellier (H/F)', company: 'Epsyl', location: 'Montpellier (34)', source: 'France Travail (alerte email)' }),
    item({ id: 'b', title: 'Chef de Projet R&#xE9;seaux - Montpellier H/F', company: 'Montpellier Emplois', source: 'Site de Montpellier Emplois', fullText: 'Chef de Projet Réseaux - Montpellier H/F Epsyl · Montpellier - 34 · CDI\n Postuler' }),
  ])
  expect(g).toHaveLength(1)
})

describe('offre publiée par un site d’emploi', () => {
  it('« Free-Work » qui cite Econocom rejoint l’annonce d’Econocom', () => {
    const a = { id: 'a', title: 'Coordinateur Service Proximité', company: 'Econocom', location: 'https://www.econocom.com/', source: 'carrieres.econocom.com (ajout manuel)', alerts: [], url: 'u1', fullText: 'Texte long '.repeat(40) } as never
    const b = { id: 'b', title: 'Coordinateur Service Proximité (H/F)', company: 'Free-Work', location: 'Montpellier', source: 'LinkedIn (alerte email)', alerts: [], url: 'u2', fullText: "Prenez part à l'aventure Econocom en Occitanie." } as never
    const g = groupJobs([a, b])
    expect(g).toHaveLength(1)
    expect(g[0].item.company).toBe('Econocom')
    expect(g[0].item.location).toBe('Montpellier')
  })
})

import { expect, it } from 'vitest'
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

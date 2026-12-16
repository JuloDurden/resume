import { describe, expect, it } from 'vitest'
import { candidatesIn, familyOf, toolsIn } from '../lib/tools'

describe('référentiel d’outils', () => {
  it('détecte les outils et distingue exigé / apprécié', () => {
    const t = toolsIn('Ingénieur DevOps', "Vous maîtrisez Kubernetes, Ansible et Docker. Scripts en Python, Bash ou Perl. La connaissance de Terraform serait un plus. Vous avez des notions de réseau et un tableau de bord.")
    const n = Object.fromEntries(t.map((x) => [x.name, x.required]))
    expect(n.Kubernetes).toBe(true)
    expect(n.Perl).toBe(true)
    expect(n.Terraform).toBe(false)
    expect(n.Notion).toBeUndefined()
    expect(n.Tableau).toBeUndefined()
  })
  it('suggère une famille pour un outil ajouté', () => {
    expect(familyOf('Blender')?.family).toBe('Création graphique & vidéo')
    expect(familyOf('ComfyUi')?.family).toBe('IA générative')
    expect(familyOf('Windows 11')).toEqual({ family: 'Systèmes & virtualisation', known: true })
    expect(familyOf('Windows 12')?.family).toBe('Systèmes & virtualisation')
    expect(familyOf("Gest'Hand")).toBeUndefined()
  })
})

describe('outils hors référentiel', () => {
  it('Nexthink est reconnu, et un nom inconnu dans une liste d’outils est proposé', () => {
    expect(toolsIn('Chef de Projet Nexthink', 'Vous déployez la solution Nexthink auprès des clients.').map((t) => t.name)).toContain('Nexthink')
    expect(candidatesIn('Chef de projet', 'Outils utilisés : Karbon, Shortcut et GENIO V16. Vous animez les ateliers.')).toEqual(['Karbon', 'Shortcut', 'GENIO V16'])
    expect(candidatesIn('Chef de projet', 'Vous avez une bonne maîtrise des outils bureautiques et des méthodes agiles.')).toEqual([])
  })
})

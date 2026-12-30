import { describe, expect, it } from 'vitest'
import { candidatesIn, excerptOf, familyOf, toolsIn } from '../lib/tools'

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

describe('faux outils, normes et extraits', () => {
  it('modules, sigles développés, normes et filiales ne sont pas des outils à classer', () => {
    expect(candidatesIn('Chef de projet', 'Stack technique : ETL, Dataiku, Qlik (View, Sense, Nprinting), MySQL, SQL Server')).toEqual(['Dataiku'])
    expect(candidatesIn('Sales', 'security tools — particularly in OT (Operational Technology) and critical infrastructure')).toEqual([])
    expect(candidatesIn('Sales', 'IoT solutions: 5G, LTE, LPWA, Smart Module, GSM/GPRS, UMTS/HSPA(+)')).toEqual(['Smart Module'])
    expect(candidatesIn('Marketing', 'des solutions avec les Caisses régionales du Crédit Agricole, LCL, Pacifica et Crédit Agricole Assurances')).toEqual([])
    expect(candidatesIn('Support', 'Poste basé à Lattes pour Septeo Solutions Notaires.')).toEqual([])
    expect(toolsIn('', 'Vos données sont traitées conformément au RGPD.')).toEqual([])
    expect(candidatesIn('Support', 'des outils de support (Crisp, Intercom ou équivalent)')).toEqual(['Crisp', 'Intercom'])
  })
  it('range normes et méthodes ensemble, sans confondre avec les qualités', () => {
    expect(familyOf('ITIL')?.family).toBe('Normes & méthodes')
    expect(familyOf('ISO 22301')?.family).toBe('Normes & méthodes')
    expect(toolsIn('', 'Vous travaillez en méthode Agile, Scrum de préférence.').map((t) => t.name)).toEqual(['Agile', 'Scrum'])
    expect(toolsIn('', 'Vous êtes agile et autonome.')).toEqual([])
  })
  it('donne la phrase complète, telle qu’elle est écrite', () => {
    expect(excerptOf('Aramis', 'Bonjour.\nVous maîtrisez les outils (Word, Aramis serait un plus). Poste basé à Sète.')).toEqual({ before: 'Vous maîtrisez les outils (Word, ', hit: 'Aramis', after: ' serait un plus).', own: undefined })
    expect(excerptOf('AutoCAD', 'Compétences requises\nAnglais\nAutoCAD\nPermis B')).toMatchObject({ hit: 'AutoCAD', before: 'Compétences requises · Anglais · ' })
    expect(excerptOf('Smart Module', 'Quectel is a supplier of LTE, Smart Module and GNSS.', 'Quectel')?.own).toBe(true)
    expect(excerptOf('Aramis', 'Vous maîtrisez Aramis.', 'Quadral')?.own).toBeUndefined()
  })
})

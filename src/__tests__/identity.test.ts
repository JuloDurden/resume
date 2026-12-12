import { describe, expect, it } from 'vitest'
import { applyIdentity } from '../lib/identity'
import type { LetterDoc, ResumeDoc } from '../types'

const cv = { id: 'a', kind: 'resume', name: 'x', header: { name: 'Old', title: 'PO', photo: 'p0', contacts: [{ id: '1', kind: 'email', value: 'old@x.fr', row: 0 }, { id: '2', kind: 'other', value: 'https://a', label: 'A', row: 2 }] } } as unknown as ResumeDoc

describe('identité', () => {
  it('remplace les valeurs sans toucher à la mise en page', () => {
    const d = applyIdentity(cv, { name: 'Julien CLAVEL', email: 'j@x.fr', phone: '06', other: 'https://b', otherLabel: 'Portfolio', photo: 'p1' })
    expect(d.header.name).toBe('Julien CLAVEL')
    expect(d.header.contacts).toHaveLength(2)
    expect(d.header.contacts[0]).toMatchObject({ value: 'j@x.fr', row: 0 })
    expect(d.header.contacts[1]).toMatchObject({ value: 'https://b', label: 'Portfolio' })
    expect(d.header.photo).toBe('p1')
    expect(d.header.title).toBe('PO')
  })
  it('ne met pas de photo là où elle a été retirée, sauf nouveau document', () => {
    const noPhoto = { ...cv, header: { ...cv.header, photo: undefined } }
    expect(applyIdentity(noPhoto, { photo: 'p1' }).header.photo).toBeUndefined()
    const n = applyIdentity(noPhoto, { photo: 'p1', phone: '06' }, true)
    expect(n.header.photo).toBe('p1')
    expect(n.header.contacts.some((c) => c.kind === 'phone' && c.value === '06')).toBe(true)
  })
  it('respecte une lettre volontairement non signée', () => {
    const l = { ...cv, kind: 'letter', signatureImage: undefined } as unknown as LetterDoc
    expect(applyIdentity(l, { signature: 's' }).signatureImage).toBeUndefined()
    expect(applyIdentity({ ...l, signatureImage: 'old' }, { signature: 's' }).signatureImage).toBe('s')
  })
  it('renvoie le même objet si rien ne change', () => {
    expect(applyIdentity(cv, { email: 'old@x.fr' })).toBe(cv)
  })
  it('coordonnées masquées : absentes des nouveaux documents, retirées puis remises sur demande', async () => {
    const { nextContactKind } = await import('../lib/identity')
    const id = { email: 'j@x.fr', linkedin: 'in/j', github: 'gh/j', website: 'https://site', hidden: ['website' as const] }
    const blank = { ...cv, header: { ...cv.header, contacts: [] } } as unknown as ResumeDoc
    expect(applyIdentity(blank, id, true).header.contacts.map((c) => c.kind).sort()).toEqual(['email', 'github', 'linkedin'])
    const withSite = applyIdentity(blank, { ...id, hidden: [] }, true)
    expect(applyIdentity(withSite, id, false, { hide: ['website'], show: [] }).header.contacts.some((c) => c.kind === 'website')).toBe(false)
    const back = applyIdentity(applyIdentity(withSite, id, false, { hide: ['website'], show: [] }), { ...id, hidden: [] }, false, { hide: [], show: ['website'] })
    expect(back.header.contacts.find((c) => c.kind === 'website')).toMatchObject({ value: 'https://site', row: 2 })
    // nouvelle ligne : jamais le site masqué
    expect(nextContactKind(id, ['email', 'linkedin', 'github'])).not.toBe('website')
  })
})

describe('GitHub et postes de management', () => {
  it('un nouveau document pour un poste de management n’affiche pas le GitHub', async () => {
    const { applyIdentity, isManagementTitle } = await import('../lib/identity')
    expect(isManagementTitle('Responsable de secteur')).toBe(true)
    expect(isManagementTitle('Responsable des systèmes d’information')).toBe(false)
    const doc = { kind: 'resume', name: 'Responsable d’exploitation', header: { name: '', title: 'Responsable d’exploitation', contacts: [{ id: 'g', kind: 'github', value: 'github.com/x' }] } } as never
    const out = applyIdentity(doc, { github: 'github.com/x', email: 'a@b.fr' }, true) as { header: { contacts: { kind: string }[] } }
    expect(out.header.contacts.map((c) => c.kind)).not.toContain('github')
    const it2 = applyIdentity({ ...(doc as object), name: 'Product Owner', header: { name: '', title: 'Product Owner', contacts: [] } } as never, { github: 'github.com/x' }, true) as { header: { contacts: { kind: string }[] } }
    expect(it2.header.contacts.map((c) => c.kind)).toContain('github')
  })
})

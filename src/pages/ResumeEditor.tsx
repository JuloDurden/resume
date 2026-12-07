import { docNameFor } from '../lib/filename'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Columns2, FileSignature, LayoutTemplate, ListChecks, Palette, PenLine, Sparkles } from 'lucide-react'
import type { ResumeDoc } from '../types'
import { useDoc, useDocs, useOffer } from '../store/documents'
import { applyTemplate } from '../data/templates'
import { newLetter } from '../data/factory'
import { OfferImportModal } from '../components/OfferImportModal'
import { EditorShell, type Tab } from '../components/editor/EditorShell'
import { ContentPanel } from '../components/editor/ContentPanel'
import { StylePanel } from '../components/editor/StylePanel'
import { LayoutPanel, setColumns } from '../components/editor/LayoutPanel'
import { TemplatesPanel } from '../components/editor/TemplatesPanel'
import { AtsPanel, useAtsScore } from '../components/editor/AtsPanel'
import { ClaudePanel, type ClaudeRequest } from '../components/editor/ClaudePanel'
import { Preview, usePrint } from '../components/editor/Preview'
import { MenuItem, toast } from '../components/ui'

const TABS: Tab[] = [
  { id: 'content', label: 'Contenu', icon: <PenLine size={18} /> },
  { id: 'templates', label: 'Modèles', icon: <LayoutTemplate size={18} /> },
  { id: 'style', label: 'Style', icon: <Palette size={18} /> },
  { id: 'layout', label: 'Sections', icon: <Columns2 size={18} /> },
  { id: 'ats', label: 'ATS', icon: <ListChecks size={18} /> },
  { id: 'claude', label: 'Claude', icon: <Sparkles size={18} /> },
]

export default function ResumeEditorRoute() {
  const { id } = useParams()
  return <ResumeEditor key={id} id={id} />
}

function ResumeEditor({ id }: { id: string | undefined }) {
  const doc = useDoc<ResumeDoc>(id)
  const hydrated = useDocs((s) => s.hydrated)
  const updateStore = useDocs((s) => s.update)
  const add = useDocs((s) => s.add)
  const navigate = useNavigate()
  const [tab, setTab] = useState('content')
  const [active, setActive] = useState<string | null>('header')
  const [pages, setPages] = useState(1)
  const [request, setRequest] = useState<ClaudeRequest | null>(null)
  const [importing, setImporting] = useState(false)
  const [solo, setSolo] = useState(false)
  const [focus, setFocus] = useState<{ sid: string; item?: string; field?: string; at: number } | null>(null)
  // clic dans l'aperçu : on amène l'éditeur sur le champ cliqué et on le met en évidence
  useEffect(() => {
    if (!focus) return
    let tries = 0
    let timer = 0
    const run = () => {
      const sec = document.querySelector(`.sec-card[data-sec="${focus.sid}"]`)
      const item = focus.item ? sec?.querySelector(`[data-item="${focus.item}"]`) : null
      const scope = item ?? sec
      const field = focus.field ? scope?.querySelector<HTMLElement>(`[data-f="${focus.field}"]`) : null
      const waiting = !sec || (focus.item && !item) || (focus.field && !field)
      if (waiting && tries++ < 12) {
        timer = window.setTimeout(run, 40)
        return
      }
      const el = (field ?? item ?? sec) as HTMLElement | null
      if (!el) return
      el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' })
      if (field?.classList.contains('chip')) field.querySelector<HTMLElement>('.chip-label')?.click()
      else field?.querySelector<HTMLElement>('textarea, input')?.focus({ preventScroll: true })
      el.classList.remove('jump-flash')
      void el.offsetWidth
      el.classList.add('jump-flash')
      timer = window.setTimeout(() => el.classList.remove('jump-flash'), 2200)
    }
    timer = window.setTimeout(run, 30)
    return () => window.clearTimeout(timer)
  }, [focus])
  const { print, portal } = usePrint(doc)
  const offer = useOffer(doc?.offerId)
  // vue du CV avec l'offre rattachée, utilisée par l'ATS et les prompts Claude
  const view = useMemo(() => (doc ? { ...doc, job: offer } : undefined), [doc, offer])

  const update = useCallback((fn: (d: ResumeDoc) => ResumeDoc) => id && updateStore<ResumeDoc>(id, fn), [id, updateStore])
  const askClaude = useCallback((action: ClaudeRequest['action'], itemId?: string, keywords?: string[]) => {
    setRequest({ action, itemId, keywords, nonce: Date.now() })
    setTab('claude')
  }, [])

  // ouverture depuis une annonce : prompt d'adaptation à l'offre prêt dans l'onglet Claude
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (!hydrated || !doc || params.get('claude') !== 'tailor') return
    askClaude('tailor')
    setParams({}, { replace: true })
  }, [hydrated, doc?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!hydrated) return <div className="loading">Chargement...</div>
  if (!doc || !view || doc.kind !== 'resume') return <Navigate to="/" replace />

  const panel = (() => {
    switch (tab) {
      case 'content':
        return <ContentPanel doc={doc} update={update} active={active} setActive={setActive} onAskClaude={(a, item) => askClaude(a, item)} focus={focus ?? undefined} solo={solo} onAll={() => setSolo(false)} />
      case 'templates':
        return (
          <TemplatesPanel
            doc={doc}
            onApply={(t, keep) => {
              update((d) => applyTemplate(d, t, keep))
              toast.ok('Modèle appliqué (annulable avec Ctrl+Z)')
            }}
          />
        )
      case 'style':
        return (
          <StylePanel
            style={doc.style}
            hasSidebar={doc.layout.columns === 2}
            onChange={(p) => update((d) => ({ ...d, style: { ...d.style, ...p } }))}
            columns={{ columns: doc.layout.columns, position: doc.layout.sidebarPosition }}
            onColumns={(c, pos) => update((d) => setColumns(d, c, pos))}
          />
        )
      case 'layout':
        return <LayoutPanel doc={doc} update={update} />
      case 'ats':
        return (
          <AtsPanel
            doc={view}
            pages={pages}
            onLink={(oid) => update((d) => ({ ...d, offerId: oid }))}
            onImportLink={() => setImporting(true)}
            onDeep={(a, missing) => askClaude(a, undefined, missing)}
          />
        )
      case 'claude':
        return <ClaudePanel doc={view} update={update} request={request} onGoAts={() => setTab('ats')} />
    }
  })()

  return (
    <>
      <EditorShell
        doc={doc}
        tabs={TABS.map((t) => (t.id === 'ats' ? { ...t, badge: <AtsBadge doc={view} pages={pages} /> } : t))}
        tab={tab}
        setTab={(t) => {
          setSolo(false)
          setTab(t)
        }}
        panel={panel}
        onPrint={print}
        preview={
          <Preview
            doc={doc}
            canvas={{ reserve: 476 }}
            active={tab === 'content' ? active : null}
            onPageCount={setPages}
            tools={{
              move: (sid, dir) =>
                update((d) => {
                  const col = d.layout.side.includes(sid) ? 'side' : 'main'
                  const list = [...d.layout[col]]
                  const i = list.indexOf(sid)
                  const j = i + dir
                  if (i < 0 || j < 0 || j >= list.length) return d
                  ;[list[i], list[j]] = [list[j], list[i]]
                  return { ...d, layout: { ...d.layout, [col]: list } }
                }),
              hide: (sid) => {
                update((d) => ({ ...d, sections: d.sections.map((x) => (x.id === sid ? { ...x, hidden: true } : x)) }))
                toast.ok('Section masquée : Ctrl+Z pour annuler, ou Sections pour la réafficher')
              },
              claude: (sid) => {
                const s = doc.sections.find((x) => x.id === sid)
                if (s?.type === 'summary') askClaude('summary')
                else if (s?.type === 'experience') askClaude('bullets', s.items[0]?.id)
                else setTab('claude')
              },
            }}
            onSectionClick={(sid, target) => {
              setSolo(true)
              setTab('content')
              setActive(sid)
              setFocus({ sid, item: target?.item, field: target?.field, at: Date.now() })
            }}
          />
        }
        extraMenu={(close) => (
          <MenuItem
            icon={<FileSignature size={15} />}
            onClick={() => {
              close()
              const l = newLetter(doc.templateId, false, doc, offer ? docNameFor(offer.title, offer.location) : doc.name)
              l.offerId = doc.offerId
              if (offer?.company) l.recipient.company = offer.company
              if (offer?.title) l.subject = `Candidature au poste de ${offer.title}`
              add(l)
              navigate(`/lettre/${l.id}`)
            }}
          >
            Créer une lettre assortie
          </MenuItem>
        )}
      />
      {portal}
      <OfferImportModal open={importing} onClose={() => setImporting(false)} onCreated={(o) => update((d) => ({ ...d, offerId: o.id }))} />
    </>
  )
}

/** Note ATS de la barre d'outils : recalculée en direct, colorée comme les jauges. */
function AtsBadge({ doc, pages }: { doc: ResumeDoc; pages: number }) {
  const { score } = useAtsScore(doc, pages)
  return <span className={`ats-badge ${score >= 75 ? 'good' : score >= 50 ? 'mid' : 'low'}`}>{score}</span>
}

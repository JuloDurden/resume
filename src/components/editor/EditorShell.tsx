import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Link } from 'react-router-dom'
import { ChevronLeft, Download, FileUser, FileJson, FileSignature, FileText, FileType2, Redo2, Undo2, X } from 'lucide-react'
import type { AnyDoc } from '../../types'
import { useDocs } from '../../store/documents'
import { docToText, download, offersOf, safeFileName, toJson } from '../../lib/export'
import { Field, Menu, MenuItem, Modal, toast } from '../ui'
import { pdfFileName } from '../../lib/filename'

export interface Tab {
  id: string
  label: string
  icon: ReactNode
  /** petite valeur affichée à côté du libellé (note ATS…) */
  badge?: ReactNode
}

function SavedBadge({ at }: { at: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30000)
    return () => clearInterval(t)
  }, [])
  const s = Math.round((Date.now() - at) / 1000)
  const label = s < 10 ? 'Enregistré' : s < 60 ? `Enregistré il y a ${s} s` : `Enregistré il y a ${Math.round(s / 60)} min`
  return <span className="saved">{label}</span>
}

interface Props {
  doc: AnyDoc
  tabs: Tab[]
  tab: string
  setTab: (t: string) => void
  panel: ReactNode
  preview: ReactNode
  onPrint: () => void
  extraMenu?: (close: () => void) => ReactNode
}

export function EditorShell({ doc, tabs, tab, setTab, panel, preview, onPrint, extraMenu }: Props) {
  const update = useDocs((s) => s.update)
  const undo = useDocs((s) => s.undo)
  const redo = useDocs((s) => s.redo)
  const hist = useDocs((s) => s.history[doc.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (!mod) return
      const t = e.target as HTMLElement
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
      const k = e.key.toLowerCase()
      if (k === 'p') {
        e.preventDefault()
        onPrint()
      } else if (!typing && k === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo(doc.id)
      } else if (!typing && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault()
        redo(doc.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [doc.id, undo, redo, onPrint])

  const base = safeFileName(doc.name)
  const offer = useDocs((s) => (doc.offerId ? s.offers[doc.offerId] : undefined))
  const pdfName = pdfFileName(doc, offer)
  const [naming, setNaming] = useState(false)
  // volet contextuel : fermé au repos, ouvert par la barre d'outils, un clic sur le document ou un changement d'onglet
  const [open, setOpen] = useState(false)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setOpen(true)
  }, [tab])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.modal-backdrop')) return
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  const current = tabs.find((t) => t.id === tab)
  // arrivée depuis l'aperçu d'un dossier : le document est déjà à sa place, les outils apparaissent en fondu
  const [enter] = useState(() => {
    try {
      const v = sessionStorage.getItem('resume-editor-enter')
      sessionStorage.removeItem('resume-editor-enter')
      return !!v
    } catch {
      return false
    }
  })
  const [leaving, setLeaving] = useState(false)
  const navigate = useNavigate()
  const back = (e: React.MouseEvent) => {
    // retour vers le dossier : les outils s'effacent avant que la feuille ne revienne à l'aperçu
    let toFolder = false
    try {
      toFolder = !!sessionStorage.getItem('resume-folder-return')
    } catch {
      /* ignore */
    }
    if (!toFolder || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    e.preventDefault()
    setOpen(false)
    setLeaving(true)
    setTimeout(() => navigate('/'), 260)
  }
  // CV ↔ lettre de la même candidature : on passe de l'un à l'autre d'un clic
  const openPath = (d: AnyDoc) => (d.kind === 'resume' ? `/cv/${d.id}` : `/lettre/${d.id}`)
  const docs = useDocs((s) => s.docs)
  const twin = (() => {
    const all = Object.values(docs).filter((d) => d.id !== doc.id && d.kind !== doc.kind)
    const linked = doc.kind === 'letter' && doc.linkedResumeId ? all.find((d) => d.id === doc.linkedResumeId) : undefined
    const byLetter = doc.kind === 'resume' ? all.find((d) => d.kind === 'letter' && d.linkedResumeId === doc.id) : undefined
    const sameOffer = doc.offerId ? all.filter((d) => d.offerId === doc.offerId).sort((a, b) => b.updatedAt - a.updatedAt)[0] : undefined
    return linked ?? byLetter ?? sameOffer
  })()
  // arrivée par la bascule : la feuille entre du côté opposé, la pastille glisse depuis l'autre choix
  const [swapIn] = useState<'from-left' | 'from-right' | null>(() => {
    try {
      const v = sessionStorage.getItem('resume-editor-swap')
      sessionStorage.removeItem('resume-editor-swap')
      return v === 'from-left' || v === 'from-right' ? v : null
    } catch {
      return null
    }
  })
  const [swapOut, setSwapOut] = useState<'to-left' | 'to-right' | null>(null)
  const swap = () => {
    if (!twin || swapOut) return
    // CV à gauche, lettre à droite : la feuille part vers le côté du document quitté
    const toLetter = doc.kind === 'resume'
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return navigate(openPath(twin))
    setOpen(false)
    setSwapOut(toLetter ? 'to-left' : 'to-right')
    try {
      sessionStorage.setItem('resume-editor-swap', toLetter ? 'from-right' : 'from-left')
    } catch {
      /* ignore */
    }
    setTimeout(() => navigate(openPath(twin)), 230)
  }
  return (
    <div className={`editor${enter ? ' enter-soft' : ''}${leaving ? ' leave-soft' : ''}${swapIn ? ` swap-in ${swapIn}` : ''}${swapOut ? ` swap-out ${swapOut}` : ''}`}>
      <header className="topbar">
        <Link to="/" className="icon-btn" title="Mes documents" onClick={back}>
          <ChevronLeft size={18} />
        </Link>
        {twin ? (
          <button
            type="button"
            className={`twin-switch on-${swapOut ? (doc.kind === 'resume' ? 'letter' : 'resume') : doc.kind}${swapIn ? ' arrived' : ''}`}
            onClick={swap}
            title={`Passer ${doc.kind === 'resume' ? 'à la lettre' : 'au CV'} de cette candidature : ${twin.name}`}
            aria-label={doc.kind === 'resume' ? 'Ouvrir la lettre de motivation assortie' : 'Ouvrir le CV assorti'}
          >
            <span className="twin-pill" aria-hidden="true" />
            <span className={`twin-opt${doc.kind === 'resume' ? ' cur' : ''}`}>
              <FileUser size={14} /> CV
            </span>
            <span className={`twin-opt${doc.kind === 'letter' ? ' cur' : ''}`}>
              <FileSignature size={14} /> Lettre
            </span>
          </button>
        ) : (
          <span className={`kind-badge ${doc.kind}`}>{doc.kind === 'resume' ? 'CV' : 'Lettre'}</span>
        )}
        <input className="doc-name" value={doc.name} onChange={(e) => update(doc.id, (d) => ({ ...d, name: e.target.value }))} aria-label="Nom du document" />
        <SavedBadge at={doc.updatedAt} />
        <div className="topbar-spacer" />
        <button className="icon-btn" onClick={() => undo(doc.id)} disabled={!hist?.past.length} title="Annuler (Ctrl+Z)">
          <Undo2 size={17} />
        </button>
        <button className="icon-btn" onClick={() => redo(doc.id)} disabled={!hist?.future.length} title="Rétablir (Ctrl+Y)">
          <Redo2 size={17} />
        </button>
        <button className="btn primary" onClick={onPrint} title={`${pdfName}.pdf (Ctrl+P)`}>
          <Download size={16} /> PDF
        </button>
        <Menu
          align="right"
          trigger={(t) => (
            <button className="btn" onClick={t}>
              Exporter
            </button>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon={<FileType2 size={15} />}
                onClick={() => {
                  close()
                  onPrint()
                }}
              >
                PDF (via l'impression)
              </MenuItem>
              <MenuItem
                icon={<FileSignature size={15} />}
                onClick={() => {
                  close()
                  setNaming(true)
                }}
              >
                Nom du fichier PDF…
              </MenuItem>
              <MenuItem
                icon={<FileJson size={15} />}
                onClick={() => {
                  download(`${base}.json`, toJson([doc], offersOf([doc], useDocs.getState().offers)))
                  toast.ok('Fichier JSON téléchargé')
                  close()
                }}
              >
                JSON (sauvegarde réimportable)
              </MenuItem>
              <MenuItem
                icon={<FileText size={15} />}
                onClick={() => {
                  download(`${base}.md`, docToText(doc, true), 'text/markdown')
                  close()
                }}
              >
                Markdown
              </MenuItem>
              <MenuItem
                icon={<FileText size={15} />}
                onClick={() => {
                  download(`${base}.txt`, docToText(doc, false), 'text/plain')
                  close()
                }}
              >
                Texte brut
              </MenuItem>
              {extraMenu?.(close)}
            </>
          )}
        </Menu>
      </header>
      {naming && <PdfNameModal doc={doc} auto={pdfFileName({ ...doc, fileName: undefined }, offer)} onClose={() => setNaming(false)} />}
      <div className={`editor-body calm${open ? ' sheet-open' : ''}`}>
        <main
          className="preview-area"
          onClick={(e) => {
            const t = e.target as HTMLElement
            if (t.closest('.preview-toolbar, .sec-tools')) return
            if (t.closest('.cv-clickable')) setOpen(true)
            else setOpen(false)
          }}
        >
          {preview}
        </main>
        {open && (
          <aside className="side-sheet" key={tab} aria-label={current?.label}>
            <div className="sheet-head">
              <span>
                {current?.icon} {current?.label}
              </span>
              <button className="icon-btn" onClick={() => setOpen(false)} title="Fermer le volet (Échap)" aria-label="Fermer le volet">
                <X size={17} />
              </button>
            </div>
            <div className="sheet-body">{panel}</div>
          </aside>
        )}
        <nav className="editor-dock" aria-label="Outils du document">
          {tabs.map((t) => (
            <button
              key={t.id}
              className={open && tab === t.id ? 'on' : ''}
              aria-pressed={open && tab === t.id}
              onClick={() => {
                if (open && tab === t.id) setOpen(false)
                else {
                  setTab(t.id)
                  setOpen(true)
                }
              }}
            >
              {t.icon}
              <span>{t.label}</span>
              {t.badge}
            </button>
          ))}
        </nav>
      </div>
    </div>
  )
}

/** Nom du PDF : calculé (Prénom NOM - CV - Poste - Entreprise) ou imposé pour ce document. */
function PdfNameModal({ doc, auto, onClose }: { doc: AnyDoc; auto: string; onClose: () => void }) {
  const update = useDocs((s) => s.update)
  const [v, setV] = useState(doc.fileName ?? '')
  const save = () => {
    update(doc.id, (d) => ({ ...d, fileName: v.trim() || undefined }))
    toast.ok(v.trim() ? 'Nom du PDF enregistré' : 'Nom du PDF automatique')
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Nom du fichier PDF"
      footer={
        <>
          {doc.fileName && (
            <button className="btn ghost" onClick={() => setV('')}>
              Revenir au nom automatique
            </button>
          )}
          <button className="btn primary" onClick={save}>
            Enregistrer
          </button>
        </>
      }
    >
      <div className="form-stack">
        <p className="muted small">
          Proposé à l'enregistrement du PDF. Le nom du document dans Resume ne change pas. Automatique : <strong>{auto}.pdf</strong>
        </p>
        <Field label="Nom du fichier (sans .pdf)" hint="Laissez vide pour le nom automatique, mis à jour avec l'offre rattachée.">
          <input className="input" value={v} placeholder={auto} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} autoFocus />
        </Field>
      </div>
    </Modal>
  )
}

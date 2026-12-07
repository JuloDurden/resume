import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, EyeOff, Maximize2, Minus, Plus, Sparkles } from 'lucide-react'
import type { AnyDoc } from '../../types'
import { AnyDocView } from '../../render/DocumentView'
import { PAGE_SIZES, type CvTarget } from '../../render/Paginator'
import { printDocument } from '../../lib/export'
import { bundleFileName, pdfFileName } from '../../lib/filename'
import { useDocs } from '../../store/documents'

export interface SectionTools {
  move: (id: string, dir: -1 | 1) => void
  hide: (id: string) => void
  claude?: (id: string) => void
}

interface Props {
  doc: AnyDoc
  active?: string | null
  onSectionClick?: (id: string, target?: CvTarget) => void
  onPageCount?: (n: number) => void
  /** mini-barre d'outils au survol d'une section du document */
  tools?: SectionTools
}

export function Preview({ doc, active, onSectionClick, onPageCount, tools }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [hot, setHot] = useState<{ id: string; x: number; y: number } | null>(null)
  const track = (e: React.MouseEvent) => {
    if (!tools) return
    const t = e.target as HTMLElement
    if (t.closest('.sec-tools')) return
    const blk = t.closest<HTMLElement>('.cv-blk[data-section]')
    const id = blk?.dataset.section
    if (!blk || !id) return setHot((h) => (h ? null : h))
    if (hot?.id === id) return
    const scope = blk.parentElement ?? blk
    const first = [...scope.querySelectorAll<HTMLElement>(`.cv-blk[data-section="${CSS.escape(id)}"]`)][0] ?? blk
    const r = first.getBoundingClientRect()
    const b = boxRef.current!.getBoundingClientRect()
    setHot({ id, x: b.right - r.right, y: Math.max(4, r.top - b.top - 40) })
  }
  const scrollRef = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(() => localStorage.getItem('resume-zoom-fit') !== '0')
  const [zoom, setZoom] = useState(() => Number(localStorage.getItem('resume-zoom')) || 0.9)
  const [pages, setPages] = useState(1)
  const size = PAGE_SIZES[doc.style.pageFormat] ?? PAGE_SIZES.A4

  useLayoutEffect(() => {
    if (!fit) return
    const el = scrollRef.current
    if (!el) return
    const calc = () => setZoom(Math.max(0.3, Math.min(1.6, (el.clientWidth - 64) / size.w)))
    calc()
    const ro = new ResizeObserver(calc)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit, size.w])

  useEffect(() => {
    localStorage.setItem('resume-zoom-fit', fit ? '1' : '0')
    if (!fit) localStorage.setItem('resume-zoom', String(zoom))
  }, [fit, zoom])

  const handleCount = useCallback(
    (n: number) => {
      setPages(n)
      onPageCount?.(n)
    },
    [onPageCount],
  )

  const step = (d: number) => {
    setFit(false)
    setZoom((z) => Math.max(0.3, Math.min(2, Math.round((z + d) * 10) / 10)))
  }

  return (
    <div className="preview" ref={boxRef} onMouseMove={track} onMouseLeave={() => setHot(null)} onClick={(e) => !(e.target as HTMLElement).closest('.sec-tools') && setHot(null)}>
      {hot && tools && (
        <>
          <style>{`.preview .cv-blk[data-section="${CSS.escape(hot.id)}"]{outline:2px dashed var(--sec-hot,#9cc63a);outline-offset:3px;border-radius:3px}`}</style>
          <div className="sec-tools" style={{ right: hot.x, top: hot.y }}>
            <button className="icon-btn" onClick={() => tools.move(hot.id, -1)} title="Monter la section" aria-label="Monter la section">
              <ArrowUp size={15} />
            </button>
            <button className="icon-btn" onClick={() => tools.move(hot.id, 1)} title="Descendre la section" aria-label="Descendre la section">
              <ArrowDown size={15} />
            </button>
            <button
              className="icon-btn"
              onClick={() => {
                tools.hide(hot.id)
                setHot(null)
              }}
              title="Masquer la section"
              aria-label="Masquer la section"
            >
              <EyeOff size={15} />
            </button>
            {tools.claude && (
              <button className="icon-btn claude" onClick={() => tools.claude!(hot.id)} title="Retravailler avec Claude" aria-label="Retravailler avec Claude">
                <Sparkles size={15} />
              </button>
            )}
          </div>
        </>
      )}
      <div className="preview-scroll" ref={scrollRef} onScroll={() => hot && setHot(null)}>
        <div className="preview-pages" style={{ zoom }}>
          <AnyDocView doc={doc} activeSection={active ?? undefined} onSectionClick={onSectionClick} onPageCount={handleCount} />
        </div>
      </div>
      <div className="preview-toolbar">
        <span className={`page-count${pages > 2 && doc.kind === 'resume' ? ' warn' : ''}`}>
          {pages} page{pages > 1 ? 's' : ''}
        </span>
        <span className="sep" />
        <button className="icon-btn" onClick={() => step(-0.1)} title="Dézoomer">
          <Minus size={15} />
        </button>
        <span className="zoom-value">{Math.round(zoom * 100)} %</span>
        <button className="icon-btn" onClick={() => step(0.1)} title="Zoomer">
          <Plus size={15} />
        </button>
        <button className={`icon-btn${fit ? ' on' : ''}`} onClick={() => setFit(true)} title="Ajuster à la largeur">
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  )
}

/** Rend le document à l'échelle 1 dans un conteneur dédié à l'impression, puis lance l'impression (PDF). */
export function usePrint(doc: AnyDoc | undefined) {
  const [printing, setPrinting] = useState(false)
  const print = useCallback(() => setPrinting(true), [])
  useEffect(() => {
    if (!printing || !doc) return
    let cancelled = false
    const done = () => {
      setPrinting(false)
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    ;(async () => {
      await document.fonts?.ready
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      await new Promise((r) => setTimeout(r, 250))
      if (!cancelled) printDocument(pdfFileName(doc, doc.offerId ? useDocs.getState().offers[doc.offerId] : undefined), doc.style.pageFormat)
    })()
    return () => {
      cancelled = true
      window.removeEventListener('afterprint', done)
    }
  }, [printing, doc])
  const portal = printing && doc ? createPortal(<div className="print-portal"><AnyDocView doc={doc} /></div>, document.body) : null
  return { print, printing, portal }
}

/** Impression de plusieurs documents à la suite : un seul PDF, chaque document sur ses propres pages. */
export function usePrintMany() {
  const [docs, setDocs] = useState<AnyDoc[] | null>(null)
  const print = useCallback((list: AnyDoc[]) => list.length && setDocs(list), [])
  useEffect(() => {
    if (!docs) return
    let cancelled = false
    const done = () => {
      setDocs(null)
      window.removeEventListener('afterprint', done)
    }
    window.addEventListener('afterprint', done)
    ;(async () => {
      await document.fonts?.ready
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      await new Promise((r) => setTimeout(r, 300 + docs.length * 60))
      if (!cancelled) printDocument(bundleFileName(docs, useDocs.getState().offers), docs[0].style.pageFormat)
    })()
    return () => {
      cancelled = true
      window.removeEventListener('afterprint', done)
    }
  }, [docs])
  const portal = docs
    ? createPortal(
        <div className="print-portal">
          {docs.map((d) => (
            <AnyDocView key={d.id} doc={d} />
          ))}
        </div>,
        document.body,
      )
    : null
  return { print, printing: !!docs, portal }
}

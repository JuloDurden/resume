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
  /** plan de travail : molette pour défiler, Ctrl + molette pour zoomer, clic molette + glisser pour se déplacer, place réservée à droite pour le volet */
  canvas?: { reserve: number }
}

/** Place qu'occupe la première page dans l'éditeur à son ouverture (même calcul que le cadrage du plan de travail). */
export function editorPageRect(pageW = 794, reserve = 476) {
  const w = window.innerWidth
  const avail = w - (w > 1100 ? reserve : 0)
  const z = Math.max(0.25, Math.min(1.6, (avail - 96) / pageW))
  const left = Math.max(24, (avail - pageW * z) / 2)
  const top = 55 + 28
  return { left, top, width: pageW * z }
}

export function Preview(props: Props) {
  return props.canvas ? <CanvasPreview {...props} canvas={props.canvas} /> : <ScrollPreview {...props} />
}

/* ---------- Plan de travail (éditeurs) ---------- */

const ZMIN = 0.25
const ZMAX = 3

function CanvasPreview({ doc, active, onSectionClick, onPageCount, tools, canvas }: Props & { canvas: { reserve: number } }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<{ z: number; x: number; y: number } | null>(null)
  const fitted = useRef(true)
  const zRef = useRef(1)
  const [pages, setPages] = useState(1)
  const [drag, setDrag] = useState<{ sx: number; sy: number; x: number; y: number } | null>(null)
  const size = PAGE_SIZES[doc.style.pageFormat] ?? PAGE_SIZES.A4
  zRef.current = view?.z ?? 1

  // ajusté à la largeur, décalé à gauche pour laisser la place du volet ; recalculé tant qu'on n'a pas zoomé
  const fit = useCallback(() => {
    const el = boxRef.current
    if (!el) return
    const wide = el.clientWidth > 1100
    const avail = el.clientWidth - (wide ? canvas.reserve : 0)
    const z = Math.max(ZMIN, Math.min(1.6, (avail - 96) / size.w))
    setView({ z, x: Math.max(24, (avail - size.w * z) / 2), y: 28 })
  }, [canvas.reserve, size.w])
  useLayoutEffect(() => {
    fitted.current = true
    fit()
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => fitted.current && fit())
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])

  const zoomAt = useCallback((factor: number, mx: number, my: number) => {
    fitted.current = false
    setView((v) => {
      if (!v) return v
      const z = Math.max(ZMIN, Math.min(ZMAX, v.z * factor))
      const k = z / v.z
      return { z, x: mx - (mx - v.x) * k, y: my - (my - v.y) * k }
    })
  }, [])

  // comme sur un plan Claude Design : molette = défiler dans le document (Maj : de côté),
  // Ctrl + molette (ou pincement du pavé tactile) = zoom autour du pointeur, clic molette maintenu = déplacer
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.preview-toolbar')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
      if (e.ctrlKey || e.metaKey) {
        zoomAt(Math.exp(-e.deltaY * px * (e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 50 ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top)
        return
      }
      fitted.current = false
      const dx = (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX) * px
      const dy = (e.shiftKey ? 0 : e.deltaY) * px
      setView((v) => {
        if (!v) return v
        // on garde le document à l'écran : pas au-delà de son haut ni de son bas
        const h = (pagesRef.current?.offsetHeight ?? 0) * v.z
        const w = (pagesRef.current?.offsetWidth ?? 0) * v.z
        const y = Math.min(28, Math.max(Math.min(28, el.clientHeight - h - 28), v.y - dy))
        const x = Math.min(Math.max(24, el.clientWidth - w - 24), Math.max(Math.min(24, el.clientWidth - w - 24), v.x - dx))
        return { ...v, x: dx ? x : v.x, y }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  useEffect(() => {
    if (!drag) return
    const move = (e: MouseEvent) => setView((v) => (v ? { ...v, x: drag.x + e.clientX - drag.sx, y: drag.y + e.clientY - drag.sy } : v))
    const up = () => setDrag(null)
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
    }
  }, [drag])

  const handleCount = useCallback(
    (n: number) => {
      setPages(n)
      onPageCount?.(n)
    },
    [onPageCount],
  )

  // section survolée : un seul cadre autour de toute la section, outils à l'intérieur
  const [hot, setHot] = useState<{ id: string; l: number; t: number; w: number; h: number } | null>(null)
  const frame = useCallback((id: string, near?: HTMLElement) => {
    const box = boxRef.current
    if (!box) return null
    const scope = near?.closest('.cv-col, .cv-page') ?? pagesRef.current
    const blks = [...(scope ?? box).querySelectorAll<HTMLElement>(`.cv-blk[data-section="${CSS.escape(id)}"]`)]
    if (!blks.length) return null
    const b = pagesRef.current!.getBoundingClientRect()
    const z = zRef.current
    const rs = blks.map((x) => x.getBoundingClientRect())
    const l = (Math.min(...rs.map((r) => r.left)) - b.left) / z
    const t = (Math.min(...rs.map((r) => r.top)) - b.top) / z
    const R = (Math.max(...rs.map((r) => r.right)) - b.left) / z
    const B = (Math.max(...rs.map((r) => r.bottom)) - b.top) / z
    return { id, l: l - 8, t: t - 6, w: R - l + 16, h: B - t + 12 }
  }, [])
  // entrée survolée (une expérience, un diplôme…) : un repère qui couvre toute l'entrée, même découpée en plusieurs blocs
  const [item, setItem] = useState<{ id: string; l: number; t: number; w: number; h: number } | null>(null)
  const itemFrame = useCallback((id: string, near?: HTMLElement) => {
    const box = boxRef.current
    if (!box) return null
    const scope = near?.closest('.cv-col, .cv-page') ?? pagesRef.current ?? box
    const blks = [...new Set([...scope.querySelectorAll<HTMLElement>(`[data-item="${CSS.escape(id)}"]`)].map((x) => x.closest<HTMLElement>('.cv-blk') ?? x))]
    if (!blks.length) return null
    const b = pagesRef.current!.getBoundingClientRect()
    const z = zRef.current
    const rs = blks.map((x) => x.getBoundingClientRect())
    const l = (Math.min(...rs.map((r) => r.left)) - b.left) / z
    const t = (Math.min(...rs.map((r) => r.top)) - b.top) / z
    const R = (Math.max(...rs.map((r) => r.right)) - b.left) / z
    const B = (Math.max(...rs.map((r) => r.bottom)) - b.top) / z
    return { id, l: l - 5, t: t - 2, w: R - l + 10, h: B - t + 4 }
  }, [])
  const trackItem = (t: HTMLElement) => {
    const el = t.closest<HTMLElement>('.cv-clickable [data-item]')
    const id = el?.dataset.item
    if (!el || !id) return setItem((h) => (h ? null : h))
    if (item?.id === id) return
    setItem(itemFrame(id, el))
  }
  const track = (e: React.MouseEvent) => {
    if (drag) return
    trackItem(e.target as HTMLElement)
    if (!tools) return
    const t = e.target as HTMLElement
    if (t.closest('.sec-tools')) return
    const blk = t.closest<HTMLElement>('.cv-blk[data-section]')
    const id = blk?.dataset.section
    if (!blk || !id) {
      // le pointeur reste dans le cadre (marges comprises) : on garde la section
      if (hot) {
        const b = pagesRef.current!.getBoundingClientRect()
        const x = (e.clientX - b.left) / zRef.current
        const y = (e.clientY - b.top) / zRef.current
        if (x >= hot.l && x <= hot.l + hot.w && y >= hot.t && y <= hot.t + hot.h) return
      }
      return setHot(null)
    }
    if (hot?.id === id) return
    setHot(frame(id, blk))
  }
  // le cadre suit le zoom et le déplacement
  useLayoutEffect(() => {
    if (hot) setHot((h) => (h ? frame(h.id) ?? null : h))
    if (item) setItem((h) => (h ? itemFrame(h.id) ?? null : h))
  }, [doc]) // eslint-disable-line react-hooks/exhaustive-deps

  const step = (f: number) => {
    const el = boxRef.current
    if (!el) return
    zoomAt(f, el.clientWidth / 2, el.clientHeight / 2)
  }

  return (
    <div
      className={`preview canvas${drag ? ' dragging' : ''}`}
      ref={boxRef}
      onMouseMove={track}
      onMouseLeave={() => {
        setHot(null)
        setItem(null)
      }}
      onMouseDown={(e) => {
        if (!view) return
        if (e.button === 1) {
          e.preventDefault()
          setHot(null)
          fitted.current = false
          setDrag({ sx: e.clientX, sy: e.clientY, x: view.x, y: view.y })
        }
      }}
      onAuxClick={(e) => e.button === 1 && e.preventDefault()}
      onClick={(e) => !(e.target as HTMLElement).closest('.sec-tools') && setHot(null)}
    >
      <div className="canvas-pages" ref={pagesRef} style={view ? ({ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`, '--iz': 1 / view.z } as React.CSSProperties) : { visibility: 'hidden' }}>
        <div className="preview-pages">
          <AnyDocView doc={doc} activeSection={active ?? undefined} onSectionClick={onSectionClick} onPageCount={handleCount} />
        </div>
      {item && <div className="item-frame" style={{ left: item.l, top: item.t, width: item.w, height: item.h }} />}
      {hot && tools && (
        <div className="sec-frame" style={{ left: hot.l, top: hot.t, width: hot.w, height: hot.h }}>
          <div className="sec-tools">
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
        </div>
      )}
      </div>
      <div className="preview-toolbar">
        <span className={`page-count${pages > 2 && doc.kind === 'resume' ? ' warn' : ''}`}>
          {pages} page{pages > 1 ? 's' : ''}
        </span>
        <span className="sep" />
        <button className="icon-btn" onClick={() => step(1 / 1.2)} title="Dézoomer (Ctrl + molette)">
          <Minus size={15} />
        </button>
        <span className="zoom-value">{Math.round((view?.z ?? 1) * 100)} %</span>
        <button className="icon-btn" onClick={() => step(1.2)} title="Zoomer (Ctrl + molette)">
          <Plus size={15} />
        </button>
        <button
          className="icon-btn"
          onClick={() => {
            fitted.current = true
            fit()
          }}
          title="Recadrer le document. Molette : défiler ; Ctrl + molette : zoom ; clic molette + glisser : déplacer ; clic sur un élément : son volet"
        >
          <Maximize2 size={15} />
        </button>
      </div>
    </div>
  )
}

/* ---------- Aperçu qui défile (vitrine) ---------- */

function ScrollPreview({ doc, active, onSectionClick, onPageCount }: Props) {  const scrollRef = useRef<HTMLDivElement>(null)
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
    <div className="preview">
      <div className="preview-scroll" ref={scrollRef}>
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

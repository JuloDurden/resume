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
  /** plan de travail : molette pour zoomer, Espace + glisser pour se déplacer, place réservée à droite pour le volet */
  canvas?: { reserve: number }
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
  const [pages, setPages] = useState(1)
  const [space, setSpace] = useState(false)
  const [drag, setDrag] = useState<{ sx: number; sy: number; x: number; y: number } | null>(null)
  const size = PAGE_SIZES[doc.style.pageFormat] ?? PAGE_SIZES.A4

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

  // molette : zoom autour du pointeur ; Maj + molette : déplacement vertical
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.preview-toolbar')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      if (e.shiftKey) {
        fitted.current = false
        setView((v) => (v ? { ...v, y: v.y - (e.deltaY || e.deltaX) } : v))
        return
      }
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      zoomAt(Math.exp(-d * 0.0015), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  // Espace maintenue : la main pour déplacer le document
  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null
      return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
    }
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || typing(e.target) || document.querySelector('.modal-backdrop')) return
      e.preventDefault()
      setSpace(true)
    }
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpace(false)
    const blur = () => setSpace(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])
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
    const b = box.getBoundingClientRect()
    const rs = blks.map((x) => x.getBoundingClientRect())
    const l = Math.min(...rs.map((r) => r.left))
    const t = Math.min(...rs.map((r) => r.top))
    const R = Math.max(...rs.map((r) => r.right))
    const B = Math.max(...rs.map((r) => r.bottom))
    return { id, l: l - b.left - 8, t: t - b.top - 6, w: R - l + 16, h: B - t + 12 }
  }, [])
  // entrée survolée (une expérience, un diplôme…) : un repère qui couvre toute l'entrée, même découpée en plusieurs blocs
  const [item, setItem] = useState<{ id: string; l: number; t: number; w: number; h: number } | null>(null)
  const itemFrame = useCallback((id: string, near?: HTMLElement) => {
    const box = boxRef.current
    if (!box) return null
    const scope = near?.closest('.cv-col, .cv-page') ?? pagesRef.current ?? box
    const blks = [...new Set([...scope.querySelectorAll<HTMLElement>(`[data-item="${CSS.escape(id)}"]`)].map((x) => x.closest<HTMLElement>('.cv-blk') ?? x))]
    if (!blks.length) return null
    const b = box.getBoundingClientRect()
    const rs = blks.map((x) => x.getBoundingClientRect())
    const l = Math.min(...rs.map((r) => r.left))
    const t = Math.min(...rs.map((r) => r.top))
    return { id, l: l - b.left - 5, t: t - b.top - 2, w: Math.max(...rs.map((r) => r.right)) - l + 10, h: Math.max(...rs.map((r) => r.bottom)) - t + 4 }
  }, [])
  const trackItem = (t: HTMLElement) => {
    const el = t.closest<HTMLElement>('.cv-clickable [data-item]')
    const id = el?.dataset.item
    if (!el || !id) return setItem((h) => (h ? null : h))
    if (item?.id === id) return
    setItem(itemFrame(id, el))
  }
  const track = (e: React.MouseEvent) => {
    if (space || drag) return
    trackItem(e.target as HTMLElement)
    if (!tools) return
    const t = e.target as HTMLElement
    if (t.closest('.sec-tools')) return
    const blk = t.closest<HTMLElement>('.cv-blk[data-section]')
    const id = blk?.dataset.section
    if (!blk || !id) {
      // le pointeur reste dans le cadre (marges comprises) : on garde la section
      if (hot) {
        const b = boxRef.current!.getBoundingClientRect()
        const x = e.clientX - b.left
        const y = e.clientY - b.top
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
  }, [view, doc]) // eslint-disable-line react-hooks/exhaustive-deps

  const step = (f: number) => {
    const el = boxRef.current
    if (!el) return
    zoomAt(f, el.clientWidth / 2, el.clientHeight / 2)
  }

  return (
    <div
      className={`preview canvas${space ? ' panning' : ''}${drag ? ' dragging' : ''}`}
      ref={boxRef}
      onMouseMove={track}
      onMouseLeave={() => {
        setHot(null)
        setItem(null)
      }}
      onMouseDown={(e) => {
        if (!view) return
        if (space || e.button === 1) {
          e.preventDefault()
          setHot(null)
          fitted.current = false
          setDrag({ sx: e.clientX, sy: e.clientY, x: view.x, y: view.y })
        }
      }}
      onClickCapture={(e) => {
        // un clic pendant le déplacement ne modifie pas le document
        if (space) {
          e.stopPropagation()
          e.preventDefault()
        }
      }}
      onClick={(e) => !(e.target as HTMLElement).closest('.sec-tools') && setHot(null)}
    >
      <div className="canvas-pages" ref={pagesRef} style={view ? { transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` } : { visibility: 'hidden' }}>
        <div className="preview-pages">
          <AnyDocView doc={doc} activeSection={active ?? undefined} onSectionClick={onSectionClick} onPageCount={handleCount} />
        </div>
      </div>
      {item && !space && <div className="item-frame" style={{ left: item.l, top: item.t, width: item.w, height: item.h }} />}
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
      <div className="preview-toolbar">
        <span className={`page-count${pages > 2 && doc.kind === 'resume' ? ' warn' : ''}`}>
          {pages} page{pages > 1 ? 's' : ''}
        </span>
        <span className="sep" />
        <button className="icon-btn" onClick={() => step(1 / 1.2)} title="Dézoomer (molette)">
          <Minus size={15} />
        </button>
        <span className="zoom-value">{Math.round((view?.z ?? 1) * 100)} %</span>
        <button className="icon-btn" onClick={() => step(1.2)} title="Zoomer (molette)">
          <Plus size={15} />
        </button>
        <button
          className="icon-btn"
          onClick={() => {
            fitted.current = true
            fit()
          }}
          title="Recadrer le document. Molette : zoom ; Espace + glisser : déplacer ; Maj + molette : défiler"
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

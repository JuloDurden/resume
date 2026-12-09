import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { create } from 'zustand'
import { takeOrigin, unhide, zoomBack, zoomFrom } from '../lib/motion'

/* ---------- Champs ---------- */

export function Field({ label, hint, children, inline }: { label?: ReactNode; hint?: ReactNode; children: ReactNode; inline?: boolean }) {
  return (
    <div className={`field${inline ? ' inline' : ''}`}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}

export function TextInput({ value, onChange, placeholder, type = 'text', autoFocus, className }: { value: string | undefined; onChange: (v: string) => void; placeholder?: string; type?: string; autoFocus?: boolean; className?: string }) {
  return <input className={`input ${className ?? ''}`} type={type} value={value ?? ''} placeholder={placeholder} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
}

export function TextArea({ value, onChange, minRows = 2, ...rest }: { value: string | undefined; onChange: (v: string) => void; minRows?: number } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }, [value])
  return <textarea ref={ref} className="input textarea" rows={minRows} value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest} />
}

export function Select<T extends string | number>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <select
      className="input select"
      value={String(value)}
      onChange={(e) => {
        const o = options.find((x) => String(x.value) === e.target.value)
        if (o) onChange(o.value)
      }}
    >
      {options.map((o) => (
        <option key={String(o.value)} value={String(o.value)}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track">
        <span className="toggle-thumb" />
      </span>
      <span className="toggle-label">{label}</span>
    </label>
  )
}

export function Slider({ value, onChange, min, max, step = 1, unit = '', label }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string; label: ReactNode }) {
  return (
    <div className="slider">
      <div className="slider-top">
        <span className="field-label">{label}</span>
        <span className="slider-value">
          {Number.isInteger(step) ? value : value.toFixed(step < 0.1 ? 2 : 1)}
          {unit}
        </span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  )
}

export function ColorInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: ReactNode }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <div className="color-input">
      <span className="field-label">{label}</span>
      <div className="color-row">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} />
        <input
          className="input mono"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value)
          }}
        />
      </div>
    </div>
  )
}

export function Segmented<T extends string | number>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string }[] }) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button type="button" key={String(o.value)} title={o.title} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/* ---------- Modale ---------- */

export function Modal({ open, onClose, title: title0, children: children0, footer: footer0, wide, bare }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean; /** sans cadre ni en-tête : le contenu porte son propre cadre (Échap ou clic à côté pour fermer) */ bare?: boolean }) {
  let title = title0
  let children = children0
  let footer = footer0
  const boxRef = useRef<HTMLDivElement>(null)
  const origin = useRef<HTMLElement | null>(null)
  // 'in' : ouverte, 'out' : animation de fermeture, 'gone' : retirée
  const [phase, setPhase] = useState<'in' | 'out' | 'gone'>(open ? 'in' : 'gone')
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const last = useRef<{ title: ReactNode; children: ReactNode; footer?: ReactNode }>({ title, children, footer })
  if (open && phase !== 'out') last.current = { title, children, footer }
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const leave = useCallback((then?: () => void) => {
    if (phaseRef.current === 'out') return
    setPhase('out')
    const box = boxRef.current
    const o = origin.current
    origin.current = null
    const done = () => {
      unhide(o)
      then?.()
      setPhase('gone')
    }
    const back = box && o ? zoomBack(box, o) : null
    if (back) back.then(done)
    else setTimeout(done, 200)
  }, [])
  const requestClose = useCallback(() => leave(() => onCloseRef.current()), [leave])

  useEffect(() => {
    if (open) setPhase('in')
    else if (phaseRef.current === 'in') leave()
  }, [open, leave])
  // zoom depuis l'élément cliqué
  useLayoutEffect(() => {
    if (!open || !boxRef.current) return
    const o = takeOrigin()
    if (o && zoomFrom(boxRef.current, o)) origin.current = o
  }, [open])
  useEffect(() => () => unhide(origin.current), [])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && requestClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, requestClose])

  if (!open && phase === 'gone') return null
  if (!open || phase === 'out') ({ title, children, footer } = last.current)
  return createPortal(
    <div className={`modal-backdrop${phase === 'out' ? ' closing' : ''}`} onMouseDown={(e) => phase !== 'out' && e.target === e.currentTarget && requestClose()}>
      <div ref={boxRef} className={`modal${wide ? ' wide' : ''}${bare ? ' bare' : ''}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined}>
        {!bare && (
          <div className="modal-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={requestClose} aria-label="Fermer">
              <X size={18} />
            </button>
          </div>
        )}
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* ---------- Menu déroulant ---------- */

export function Menu({ trigger, children, align = 'left' }: { trigger: (open: () => void) => ReactNode; children: (close: () => void) => ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const on = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', on)
    return () => document.removeEventListener('mousedown', on)
  }, [open])
  return (
    <div className="menu-wrap" ref={ref}>
      {trigger(() => setOpen((o) => !o))}
      {open && <div className={`menu align-${align}`}>{children(() => setOpen(false))}</div>}
    </div>
  )
}

export function MenuItem({ icon, children, onClick, danger }: { icon?: ReactNode; children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button className={`menu-item${danger ? ' danger' : ''}`} onClick={onClick}>
      {icon}
      <span>{children}</span>
    </button>
  )
}

/* ---------- Notifications ---------- */

interface Toast {
  id: number
  text: string
  kind: 'ok' | 'error' | 'info'
  out?: boolean
}
const useToasts = create<{ list: Toast[]; push: (t: Omit<Toast, 'id'>) => void; drop: (id: number) => void }>((set) => ({
  list: [],
  push: (t) => {
    const id = Date.now() + Math.random()
    set((s) => ({ list: [...s.list, { ...t, id }] }))
    setTimeout(() => useToasts.getState().drop(id), 3200)
  },
  drop: (id) => {
    set((s) => ({ list: s.list.map((x) => (x.id === id ? { ...x, out: true } : x)) }))
    setTimeout(() => set((s) => ({ list: s.list.filter((x) => x.id !== id) })), 220)
  },
}))

export const toast = {
  ok: (text: string) => useToasts.getState().push({ text, kind: 'ok' }),
  error: (text: string) => useToasts.getState().push({ text, kind: 'error' }),
  info: (text: string) => useToasts.getState().push({ text, kind: 'info' }),
}

export function Toasts() {
  const list = useToasts((s) => s.list)
  const drop = useToasts((s) => s.drop)
  return (
    <>
    <ConfirmPop />
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.kind}${t.out ? ' out' : ''}`} onClick={() => drop(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
    </>
  )
}

/* ---------- Confirmation posée à côté du bouton cliqué ---------- */

// le dernier bouton touché : la confirmation s'ouvre à côté de lui (pas de trajet jusqu'au haut de l'écran)
let lastHit: { rect: DOMRect; at: number } | null = null
if (typeof document !== 'undefined') {
  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('button, a, [role="menuitem"], [role="checkbox"]')
      if (el && !el.closest('.confirm-pop')) lastHit = { rect: el.getBoundingClientRect(), at: Date.now() }
    },
    true,
  )
}
type Ask = { text: string; ok: string; rect: DOMRect | null; resolve: (v: boolean) => void }
const useConfirm = create<{ ask: Ask | null }>(() => ({ ask: null }))

/** Demande de confirmation dans une bulle à côté du bouton qui l'a déclenchée. Entrée confirme, Échap ou un clic ailleurs annule. */
export function confirmAction(text: string, ok = 'Supprimer'): Promise<boolean> {
  const act = document.activeElement
  const rect = lastHit && Date.now() - lastHit.at < 1500 ? lastHit.rect : act && act !== document.body ? act.getBoundingClientRect() : null
  useConfirm.getState().ask?.resolve(false)
  return new Promise((resolve) => useConfirm.setState({ ask: { text, ok, rect, resolve } }))
}

function ConfirmPop() {
  const ask = useConfirm((s) => s.ask)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean; ox: number } | null>(null)
  const [leaving, setLeaving] = useState<Ask | null>(null)
  const shown = ask ?? leaving
  const done = (v: boolean) => {
    if (!ask) return
    ask.resolve(v)
    setLeaving(ask)
    useConfirm.setState({ ask: null })
    setTimeout(() => setLeaving(null), 160)
  }
  useLayoutEffect(() => {
    if (!ask || !ref.current) return
    const w = ref.current.offsetWidth
    const h = ref.current.offsetHeight
    const r = ask.rect ?? new DOMRect(innerWidth / 2, innerHeight / 2, 0, 0)
    const cx = r.left + r.width / 2
    const left = Math.max(12, Math.min(innerWidth - w - 12, cx - w / 2))
    const below = r.top - h - 12 < 8
    setPos({ left, top: below ? r.bottom + 10 : r.top - h - 10, below, ox: cx - left })
    ref.current.querySelector<HTMLButtonElement>('.confirm-ok')?.focus()
  }, [ask])
  useEffect(() => {
    if (!ask) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        done(false)
      }
    }
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && done(false)
    document.addEventListener('keydown', key, true)
    document.addEventListener('pointerdown', out, true)
    return () => {
      document.removeEventListener('keydown', key, true)
      document.removeEventListener('pointerdown', out, true)
    }
  })
  if (!shown) return null
  return createPortal(
    <div
      ref={ref}
      className={`confirm-pop${pos?.below ? ' below' : ''}${!ask ? ' out' : ''}`}
      role="alertdialog"
      aria-label={shown.text}
      style={pos ? { left: pos.left, top: pos.top, ['--ox' as string]: `${pos.ox}px` } : { visibility: 'hidden', left: 0, top: 0 }}
    >
      <p>{shown.text}</p>
      <div className="confirm-actions">
        <button className="btn sm ghost" onClick={() => done(false)}>
          Annuler
        </button>
        <button className="btn sm danger confirm-ok" onClick={() => done(true)}>
          {shown.ok}
        </button>
      </div>
    </div>,
    document.body,
  )
}

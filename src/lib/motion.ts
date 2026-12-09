/* Micro-animations : ressorts partagés et pastille glissante des onglets.
   Ressort principal : réponse 0,35 s, amortissement 0,86 (comme la vidéo de référence). */

export interface Spring {
  ease: string
  ms: number
}

/** Ressort amorti échantillonné en easing CSS linear(). */
export function spring(response = 0.35, damping = 0.86, steps = 48): Spring {
  const w = (2 * Math.PI) / response
  const wd = w * Math.sqrt(1 - damping * damping)
  // durée : jusqu'à ce que l'écart passe sous 0,1 %
  const ms = Math.round((Math.log(1000) / (damping * w)) * 1000)
  const pts: string[] = []
  for (let i = 0; i <= steps; i++) {
    const t = ((i / steps) * ms) / 1000
    const v = i === steps ? 1 : 1 - Math.exp(-damping * w * t) * (Math.cos(wd * t) + ((damping * w) / wd) * Math.sin(wd * t))
    pts.push(+v.toFixed(4) + '')
  }
  return { ease: `linear(${pts.join(', ')})`, ms }
}

export const SPRING = spring(0.35, 0.86)
export const SOFT = spring(0.5, 0.8)
export const BOUNCE = spring(0.4, 0.6)

/** Ressort pour la bibliothèque motion. */
export const springT = { type: 'spring', duration: 0.35, bounce: 0.14 } as const
export const softT = { type: 'spring', duration: 0.5, bounce: 0.2 } as const

export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------- Pastille glissante ---------- */

const TABS = '.segmented, .dash-tabs, .or-tabs, .tabs-rail, .settings-nav, .editor-dock'
const ACTIVE = ':scope > button.on, :scope > button[aria-pressed="true"], :scope > button[aria-selected="true"], :scope > a.on'

function place(box: HTMLElement) {
  const on = box.querySelector<HTMLElement>(ACTIVE)
  if (!on) {
    box.classList.remove('glide-has')
    return
  }
  // la boîte doit être positionnée avant la mesure : offsetLeft/offsetTop se rapportent alors à elle,
  // et non à un ancêtre (sinon la pastille, invisible, se place plus bas et fait apparaître une barre de défilement)
  const first = !box.classList.contains('glide')
  if (first) box.classList.add('glide')
  const x = on.offsetLeft
  const y = on.offsetTop
  const w = on.offsetWidth
  const h = on.offsetHeight
  const prev = box.dataset.g
  const next = `${x},${y},${w},${h}`
  if (prev === next && box.classList.contains('glide-has')) return
  box.dataset.g = next
  box.style.setProperty('--gx', x + 'px')
  box.style.setProperty('--gy', y + 'px')
  box.style.setProperty('--gw', w + 'px')
  box.style.setProperty('--gh', h + 'px')
  if (first) {
    box.classList.add('glide-has')
    // première position sans transition
    requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('glide-on')))
  } else box.classList.add('glide-has')
}

const seen = new WeakSet<Element>()
let ro: ResizeObserver | null = null

function scan(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>(TABS).forEach((box) => {
    if (!seen.has(box)) {
      seen.add(box)
      ro?.observe(box)
    }
    place(box)
  })
}

let queued = false
function schedule() {
  if (queued) return
  queued = true
  requestAnimationFrame(() => {
    queued = false
    scan()
    measure(false)
  })
}

/* ---------- Listes : entrée en cascade et glissement (FLIP) ---------- */

const ITEMS = '.offer-row, .job-card, .doc-grid > *, .doc-group, .doc-group-body > *, .cmap-item, .sk-card, .docs-table tbody > tr'
const pos = new WeakMap<HTMLElement, { x: number; y: number; t: number }>()
const busy = new WeakSet<HTMLElement>()

function enter(list: HTMLElement[]) {
  const h = innerHeight
  let i = 0
  for (const el of list) {
    const r = el.getBoundingClientRect()
    if (r.bottom < 0 || r.top > h || r.height === 0) continue
    busy.add(el)
    const a = el.animate([{ opacity: 0, transform: 'translateY(14px) scale(0.98)' }, { opacity: 1, transform: 'none' }], {
      duration: SOFT.ms,
      easing: SOFT.ease,
      delay: Math.min(i++, 12) * 35,
      fill: 'backwards',
    })
    a.onfinish = a.oncancel = () => busy.delete(el)
  }
}

/** Mesure les éléments de liste ; anime ceux qui ont bougé, fait entrer les nouveaux. */
function measure(animate: boolean) {
  const els = document.querySelectorAll<HTMLElement>(ITEMS)
  const fresh: HTMLElement[] = []
  const now = performance.now()
  els.forEach((el) => {
    if (!el.offsetParent) return
    const x = el.offsetLeft
    const y = el.offsetTop
    const old = pos.get(el)
    pos.set(el, { x, y, t: now })
    if (!animate) return
    if (!old) {
      fresh.push(el)
      return
    }
    const dx = old.x - x
    const dy = old.y - y
    if ((Math.abs(dx) < 1 && Math.abs(dy) < 1) || busy.has(el)) return
    if (Math.abs(dy) > innerHeight * 1.5 || Math.abs(dx) > innerWidth) return
    const r = el.getBoundingClientRect()
    if (r.bottom + Math.min(0, dy) < 0 || r.top + Math.max(0, dy) > innerHeight) return
    busy.add(el)
    const a = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: SPRING.ms, easing: SPRING.ease })
    a.onfinish = a.oncancel = () => busy.delete(el)
  })
  if (fresh.length) enter(fresh)
}

/* ---------- Contenu d'onglet : arrive dans le sens du déplacement ---------- */

const UNDERLINE = '.dash-tabs, .or-tabs'
const tabIdx = new WeakMap<HTMLElement, number>()

function tabsChanged() {
  document.querySelectorAll<HTMLElement>(UNDERLINE).forEach((box) => {
    const btns = [...box.children].filter((c) => c.tagName === 'BUTTON')
    const i = btns.findIndex((b) => b.classList.contains('on') || b.getAttribute('aria-selected') === 'true')
    const old = tabIdx.get(box)
    tabIdx.set(box, i)
    if (old === undefined || old === i || i < 0) return
    const dir = i > old ? 1 : -1
    let sib = box.nextElementSibling as HTMLElement | null
    let n = 0
    while (sib && n < 8) {
      if (!sib.matches('.modal-backdrop')) {
        sib.animate([{ opacity: 0, transform: `translateX(${18 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: SOFT.ms, easing: SOFT.ease })
      }
      sib = sib.nextElementSibling as HTMLElement | null
      n++
    }
  })
}

export function initMotion() {
  const root = document.documentElement
  root.style.setProperty('--spring', SPRING.ease)
  root.style.setProperty('--spring-ms', SPRING.ms + 'ms')
  root.style.setProperty('--soft', SOFT.ease)
  root.style.setProperty('--soft-ms', SOFT.ms + 'ms')
  root.style.setProperty('--bounce', BOUNCE.ease)
  root.style.setProperty('--bounce-ms', BOUNCE.ms + 'ms')
  if (typeof MutationObserver === 'undefined') return
  ro = typeof ResizeObserver === 'function' ? new ResizeObserver((es) => es.forEach((e) => place(e.target as HTMLElement))) : null
  const mo = new MutationObserver(() => {
    if (!reduced()) {
      tabsChanged()
      measure(true)
    }
    schedule()
  })
  const start = () => {
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-pressed', 'aria-selected'] })
    scan()
  }
  if (document.body) start()
  else addEventListener('DOMContentLoaded', start)
  addEventListener('resize', () => {
    queued = false
    schedule()
  })
  document.fonts?.ready.then(schedule)
}

/* ---------- Zoom : la fenêtre grandit depuis l'élément cliqué, puis y revient ---------- */

const ORIGINS = '.doc-cell, .doc-card, .docs-table tbody tr, .offer-row, .job-card, .or-doc, .co-card, .cmap-item, .sk-card, .fuel-st, .oc-counter'
let lastPick: { el: HTMLElement; t: number } | null = null

function onPick(e: PointerEvent) {
  const t = e.target as HTMLElement | null
  const card = t?.closest<HTMLElement>(ORIGINS)
  if (!card) return
  // pour un document, la vignette est la meilleure origine
  const thumb = card.querySelector<HTMLElement>('.doc-thumb')
  lastPick = { el: thumb && card.matches('.doc-cell, .doc-card') ? thumb : card, t: performance.now() }
}
if (typeof document !== 'undefined') document.addEventListener('pointerdown', onPick, true)

/** Élément cliqué juste avant l'ouverture (moins d'une seconde). */
export function takeOrigin(): HTMLElement | null {
  const p = lastPick
  lastPick = null
  if (!p || performance.now() - p.t > 1000 || !p.el.isConnected || reduced()) return null
  return p.el
}

function visible(r: DOMRect) {
  return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth
}

function delta(a: DOMRect, b: DOMRect) {
  const dx = a.left + a.width / 2 - (b.left + b.width / 2)
  const dy = a.top + a.height / 2 - (b.top + b.height / 2)
  return `translate(${dx}px, ${dy}px) scale(${a.width / b.width}, ${a.height / b.height})`
}

export function unhide(o: HTMLElement | null) {
  if (o) o.style.visibility = ''
}

export function zoomFrom(box: HTMLElement, o: HTMLElement): boolean {
  const a = o.getBoundingClientRect()
  const b = box.getBoundingClientRect()
  if (!visible(a) || !b.width) return false
  box.style.animation = 'none'
  box.animate([{ transform: delta(a, b), opacity: 0.6, borderRadius: '16px' }, { transform: 'none', opacity: 1, borderRadius: '12px' }], { duration: SPRING.ms, easing: SPRING.ease })
  for (const c of box.children) (c as HTMLElement).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 120, easing: 'ease-out', fill: 'backwards' })
  o.style.visibility = 'hidden'
  return true
}

/** Renvoie la fenêtre vers son origine ; null si l'origine n'est plus visible. */
export function zoomBack(box: HTMLElement, o: HTMLElement): Promise<void> | null {
  if (!o.isConnected || reduced()) return null
  o.style.visibility = ''
  const a = o.getBoundingClientRect()
  o.style.visibility = 'hidden'
  const b = box.getBoundingClientRect()
  if (!visible(a) || !b.width) return null
  box.style.animation = 'none'
  for (const c of box.children) (c as HTMLElement).animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-in', fill: 'forwards' })
  const anim = box.animate([{ transform: 'none', opacity: 1 }, { transform: delta(a, b), opacity: 0.4 }], { duration: Math.round(SPRING.ms * 0.75), easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' })
  return anim.finished.then(
    () => {
      o.style.visibility = ''
      o.animate([{ transform: 'scale(1.03)' }, { transform: 'none' }], { duration: BOUNCE.ms, easing: BOUNCE.ease })
    },
    () => {
      o.style.visibility = ''
    },
  )
}

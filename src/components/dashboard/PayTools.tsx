// Salaire : encadré de la candidature ouverte (net estimé, montant annoncé, écart avec le minimum),
// saisie d'un salaire appris après coup, pastille de la liste, et calculateur brut / net (menu Outils).
import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { Bike, Bus, Car, Check, ChevronDown, ChevronUp, KeyRound, Plus, SlidersHorizontal, Table2 } from 'lucide-react'
import type { Offer } from '../../types'
import { useDocs } from '../../store/documents'
import { Modal, Segmented } from '../ui'
import { useCountUp } from '../../lib/useCountUp'
import { RATES, STATUS_LABEL, afterTax, fmtEur, fmtRange, payOf, signed, vsMinimum, type Pay, type PayStatus } from '../../lib/pay'
import { cachedPrices, fetchPrices, fetchStationPrices, stationsKey, type CommuteCost, type FuelPrices } from '../../lib/commute'
import { useCommuteTool } from './CommuteTool'
import { useFeed } from '../../store/feed'

const frDay = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

/* ---------- prix du carburant (relevé du jour autour de l'adresse de départ) ---------- */

export const useFuel = create<{ prices?: FuelPrices; load: (near?: { lat: number; lon: number }, force?: boolean) => void }>((set, get) => ({
  prices: cachedPrices(),
  load: (near, force) => {
    if (!near) return
    const stations = useDocs.getState().watch.profile?.fuelStations ?? []
    const key = stationsKey(stations)
    const cur = get().prices
    const fresh = cur && Date.now() - cur.at < 12 * 3600000 && (cur.key ?? '') === key
    if (!force && fresh && (key || (Math.abs(cur.near.lat - near.lat) < 0.05 && Math.abs(cur.near.lon - near.lon) < 0.05))) return
    // relevé direct ; à défaut, celui de la veille (data/feed.json)
    fetchPrices(near).then(async (p) => {
      const fromFeed = useFeed.getState().feed?.fuel
      const area = [p, fromFeed].filter((x): x is FuelPrices => !!x).sort((a, b) => b.at - a.at)[0]
      // stations habituelles : leur prix l'emporte sur la moyenne des alentours
      const mine = key ? await fetchStationPrices(stations, area).catch(() => undefined) : undefined
      const best = mine ?? area
      if (best) {
        set({ prices: best })
        try {
          localStorage.setItem('resume-fuel-prices', JSON.stringify(best))
        } catch {
          /* cache facultatif */
        }
      }
    })
  },
}))

export const MODE_ICON = { car: Car, company: KeyRound, tc: Bus, bike: Bike }

/** Montant en k€ avec une décimale : 24 209 → « 24,2 k€ ». */
const kEur = (n: number) => `${(Math.round(n / 100) / 10).toLocaleString('fr-FR')} k€`
const kRange = (a: number, b: number) => (kEur(a) === kEur(b) ? kEur(a) : `${kEur(a).replace(' k€', '')} – ${kEur(b)}`)

/* ---------- calculateur (ouvert depuis le menu Outils ou l'encadré Salaire) ---------- */

export const usePayCalc = create<{ open: boolean; amount?: number; status?: PayStatus; show: (p?: { amount?: number; status?: PayStatus }) => void; close: () => void }>((set) => ({
  open: false,
  show: (p) => set({ open: true, amount: p?.amount, status: p?.status }),
  close: () => set({ open: false }),
}))

export function PayCalculator() {
  const st = usePayCalc()
  if (!st.open) return null
  return <CalcModal key={`${st.amount}-${st.status}`} amount={st.amount ?? 32000} status={st.status ?? 'nc'} onClose={st.close} />
}

function CalcModal({ amount: initAmount, status: initStatus, onClose }: { amount: number; status: PayStatus; onClose: () => void }) {
  const profile = useDocs((s) => s.watch.profile)
  const setProfile = useDocs((s) => s.setProfile)
  const [amount, setAmount] = useState(String(initAmount))
  const [sense, setSense] = useState<'brut' | 'net'>('brut')
  const [period, setPeriod] = useState<'h' | 'm' | 'y'>('y')
  const [status, setStatus] = useState<PayStatus>(initStatus)
  const [hours, setHours] = useState(35)
  const [months, setMonths] = useState(12)
  const [more, setMore] = useState(false)
  const [detail, setDetail] = useState(false)
  const tax = profile?.taxRate ?? 0
  const r = RATES[status]
  const v = num(amount)
  const hoursYear = hours * 52
  const year = period === 'y' ? v : period === 'm' ? v * months : v * hoursYear
  const brut = sense === 'brut' ? year : year / (1 - r)
  const net = brut * (1 - r)
  const after = afterTax(brut, status, tax)
  const vs = vsMinimum({ min: brut, max: brut, status, netMin: net / 12, netMax: net / 12, text: '' }, profile?.salary?.min)
  const two = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const netShown = (tax ? after : net) / months
  const big = useCountUp(Math.round(netShown), 450)
  const settings = `${STATUS_LABEL[status][0].toUpperCase()}${STATUS_LABEL[status].slice(1)} · ${hours} h / sem. · ${months} mois${tax ? ` · impôt ${String(tax).replace('.', ',')} %` : ''}`
  return (
    <Modal open onClose={onClose} title="Salaire brut / net" wide footer={<button className="btn" onClick={onClose}>Fermer</button>}>
      <div className="calc">
        <div className="calc-in">
          {/* un seul champ : brut ou net, le montant, la période */}
          <PayField
            sense={sense}
            period={period}
            amount={amount}
            onAmount={setAmount}
            onUnit={(ns, np) => {
              // même salaire, autre unité : le montant est converti, le net ne bouge pas
              setAmount(convertPay(amount, { sense, period }, { sense: ns, period: np }, { rate: r, hoursYear, months }))
              setSense(ns)
              setPeriod(np)
            }}
            autoFocus
          />
          {/* réglages repliés : leur résumé, puis le détail au clic */}
          <button className={`pay-more${more ? ' open' : ''}`} onClick={() => setMore((m) => !m)} aria-expanded={more}>
            <SlidersHorizontal size={14} />
            <span>{settings}</span>
            <ChevronDown size={14} className="pay-more-chev" />
          </button>
          <div className={`pay-fold${more ? ' open' : ''}`}>
            <div className="pay-fold-in">
              <div className="calc-more">
                <div className="span2">
                  <span className="calc-label">Statut</span>
                  <Segmented value={status} onChange={setStatus} options={(['nc', 'c'] as PayStatus[]).map((s) => ({ value: s, label: s === 'nc' ? 'Non-cadre' : 'Cadre' }))} />
                </div>
                <label>
                  <span className="calc-label">Heures / semaine</span>
                  <input className="input" type="number" min={1} max={48} value={hours} onChange={(e) => setHours(Math.max(1, Number(e.target.value) || 35))} />
                </label>
                <label>
                  <span className="calc-label">Nombre de mois</span>
                  <Segmented value={months} onChange={setMonths} options={[12, 13, 14].map((m) => ({ value: m, label: String(m) }))} />
                </label>
                <label className="span2">
                  <span className="calc-label">Impôt à la source (%)</span>
                  <input className="input" type="number" min={0} max={45} step={0.1} value={tax || ''} placeholder="0" onChange={(e) => profile && setProfile({ ...profile, taxRate: Number(e.target.value) || undefined })} />
                </label>
              </div>
            </div>
          </div>
        </div>
        <div className="calc-out">
          <div className="calc-big">
            <span className="muted">Net par mois{tax ? ', après impôt' : ''}</span>
            <strong>{fmtEur(big ?? netShown)} €</strong>
            <span className="muted">
              {tax ? `${fmtEur(net / months)} € avant impôt · ` : ''}
              {fmtEur(brut / months)} € brut
            </span>
          </div>
          {vs && (
            <p className={`calc-vs t-${vs.tone}`}>
              <strong>{vs.low >= 0 ? 'Au-dessus' : 'En dessous'}</strong> de ton minimum ({signed(vs.low)} par mois)
            </p>
          )}
          <button className={`pay-more ghost${detail ? ' open' : ''}`} onClick={() => setDetail((d) => !d)} aria-expanded={detail}>
            <Table2 size={14} />
            <span>Détail à l’heure, au mois, à l’année</span>
            <ChevronDown size={14} className="pay-more-chev" />
          </button>
          <div className={`pay-fold${detail ? ' open' : ''}`}>
            <div className="pay-fold-in">
              <table className="calc-table">
                <thead>
                  <tr>
                    <th />
                    <th>Brut</th>
                    <th>Net</th>
                    <th>Après impôt</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <th>Par heure</th>
                    <td>{two(brut / hoursYear)} €</td>
                    <td>{two(net / hoursYear)} €</td>
                    <td>{two(after / hoursYear)} €</td>
                  </tr>
                  <tr>
                    <th>Par mois</th>
                    <td>{fmtEur(brut / months)} €</td>
                    <td>{fmtEur(net / months)} €</td>
                    <td>{fmtEur(after / months)} €</td>
                  </tr>
                  <tr>
                    <th>Par an</th>
                    <td>{fmtEur(brut)} €</td>
                    <td>{fmtEur(net)} €</td>
                    <td>{fmtEur(after)} €</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <p className="muted small">
            Estimation : cotisations moyennes ({Math.round(r * 100)} % {STATUS_LABEL[status]}).{' '}
            {profile?.salary?.min ? `Ton minimum : ${Math.round(profile.salary.min / 1000)} k€ brut par an (profil de recherche).` : 'Indique ton minimum dans ton profil de recherche (onglet Annonces) pour situer chaque salaire.'}
          </p>
        </div>
      </div>
    </Modal>
  )
}

type Sense = 'brut' | 'net'
type Period = 'h' | 'm' | 'y'
const PERIODS: { value: Period; label: string }[] = [
  { value: 'h', label: 'de l’heure' },
  { value: 'm', label: 'par mois' },
  { value: 'y', label: 'par an' },
]
const num = (a: string) => Math.max(0, parseFloat(a.replace(/\s/g, '').replace(',', '.')) || 0)
const fmtIn = (v: number, p: Period) => (p === 'h' ? String(Math.round(v * 100) / 100) : String(Math.round(v)))

/** Le même salaire exprimé dans une autre unité (brut ou net, à l'heure, au mois, à l'année). */
function convertPay(amount: string, from: { sense: Sense; period: Period }, to: { sense: Sense; period: Period }, k: { rate: number; hoursYear: number; months: number }): string {
  const v = num(amount)
  if (!v) return amount
  const per = (p: Period) => (p === 'y' ? 1 : p === 'm' ? k.months : k.hoursYear)
  const yearFrom = v * per(from.period)
  const brut = from.sense === 'brut' ? yearFrom : yearFrom / (1 - k.rate)
  const yearTo = to.sense === 'brut' ? brut : brut * (1 - k.rate)
  return fmtIn(yearTo / per(to.period), to.period)
}

/** Chevrons du montant : un cran par clic, et défilement en gardant le bouton appuyé. */
function Stepper({ onStep }: { onStep: (dir: 1 | -1) => void }) {
  const timer = useRef<number | undefined>(undefined)
  const step = useRef(onStep)
  step.current = onStep
  const stop = () => {
    window.clearTimeout(timer.current)
    window.clearInterval(timer.current)
  }
  useEffect(() => stop, [])
  const start = (dir: 1 | -1) => {
    step.current(dir)
    stop()
    timer.current = window.setTimeout(() => {
      timer.current = window.setInterval(() => step.current(dir), 70)
    }, 380)
  }
  return (
    <span className="pay-stepper">
      {([1, -1] as const).map((d) => (
        <button
          key={d}
          type="button"
          tabIndex={-1}
          aria-label={d > 0 ? 'Augmenter' : 'Diminuer'}
          onPointerDown={(e) => {
            e.preventDefault()
            start(d)
          }}
          onPointerUp={stop}
          onPointerLeave={stop}
          onPointerCancel={stop}
        >
          {d > 0 ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      ))}
    </span>
  )
}

/** Champ de salaire : Brut ou Net · montant (et, en option, le haut de la fourchette) · période. */
function PayField({ sense, period, amount, onAmount, onUnit, max, onMax, autoFocus }: { sense: Sense; period: Period; amount: string; onAmount: (v: string) => void; onUnit: (s: Sense, p: Period) => void; max?: string; onMax?: (v: string) => void; autoFocus?: boolean }) {
  const step = period === 'h' ? 0.5 : period === 'm' ? 50 : 500
  // valeur à jour pendant le défilement (appui maintenu)
  const cur = useRef({ amount, max })
  cur.current = { amount, max }
  const bump = (which: 'amount' | 'max', set: (v: string) => void) => (dir: 1 | -1) => {
    const v = num(cur.current[which] ?? '')
    // un cran, aligné sur le pas (2 080 → 2 100 → 2 150)
    const next = fmtIn(Math.max(0, dir > 0 ? (Math.floor(v / step + 1e-9) + 1) * step : (Math.ceil(v / step - 1e-9) - 1) * step), period)
    cur.current = { ...cur.current, [which]: next }
    set(next)
  }
  const arrows = (which: 'amount' | 'max', set: (v: string) => void) => (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    e.preventDefault()
    bump(which, set)(e.key === 'ArrowUp' ? 1 : -1)
  }
  const clean = (v: string) => v.replace(/[^\d.,\s]/g, '')
  return (
    <div className={`pay-field${max !== undefined ? ' range' : ''}`}>
      <ChipSelect value={sense} onChange={(v) => onUnit(v, period)} label="Brut ou net" options={[{ value: 'brut', label: 'Brut' }, { value: 'net', label: 'Net' }]} />
      <input className="pay-amount" type="text" inputMode="decimal" value={amount} onChange={(e) => onAmount(clean(e.target.value))} onKeyDown={arrows('amount', onAmount)} aria-label={max !== undefined ? 'Montant minimum' : 'Montant'} autoFocus={autoFocus} />
      <Stepper onStep={bump('amount', onAmount)} />
      {max !== undefined && onMax && (
        <>
          <span className="pay-to">à</span>
          <input className="pay-amount" type="text" inputMode="decimal" value={max} placeholder="max." onChange={(e) => onMax(clean(e.target.value))} onKeyDown={arrows('max', onMax)} aria-label="Montant maximum" />
          <Stepper onStep={bump('max', onMax)} />
        </>
      )}
      <span className="pay-eur">€</span>
      <ChipSelect value={period} onChange={(v) => onUnit(sense, v)} label="Période" align="right" options={PERIODS} />
    </div>
  )
}

/** Salaire d'une candidature relu depuis son texte (« 30 000 à 35 000 € brut par an », « 32 k€ ») ; sinon l'estimation. */
function readPayText(t: string | undefined, pay?: Pay): { sense: Sense; period: Period; amount: string; max?: string } {
  const m = (t ?? '').replace(/ | /g, ' ').match(/(\d[\d\s]*(?:[.,]\d+)?)\s*(k)?\s*(?:€|eur\w*)?\s*(?:(?:à|-|–)\s*(\d[\d\s]*(?:[.,]\d+)?)\s*(k)?\s*(?:€|eur\w*)?)?\s*(brut|net)?[^\d]*?(heure|horaire|mois|mensuel|an\b|annuel)?/i)
  if (m && num(m[1])) {
    const k = !!(m[2] || m[4])
    const period: Period = /heure|horaire/i.test(m[6] ?? '') ? 'h' : /mois|mensuel/i.test(m[6] ?? '') ? 'm' : 'y'
    const val = (x: string, own?: string) => fmtIn(num(x) * (own || (k && num(x) < 1000) ? 1000 : 1), period)
    return { sense: /net/i.test(m[5] ?? '') ? 'net' : 'brut', period, amount: val(m[1], m[2]), max: m[3] ? val(m[3], m[4]) : undefined }
  }
  return { sense: 'brut', period: 'y', amount: pay ? String(Math.round(pay.min)) : '' }
}
const payText = (f: { sense: Sense; period: Period; amount: string; max?: string }) => {
  const f2 = (v: string) => (f.period === 'h' ? num(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Math.round(num(v)).toLocaleString('fr-FR'))
  const unit = PERIODS.find((p) => p.value === f.period)!.label
  return `${f2(f.amount)}${f.max && num(f.max) > num(f.amount) ? ` à ${f2(f.max)}` : ''} € ${f.sense} ${unit}`
}

/** Choix posé dans le champ (Brut / Net, période) : une pastille, et la liste qui se déplie en dessous. */
function ChipSelect<T extends string>({ value, onChange, options, label, align }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string; align?: 'right' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', out)
    document.addEventListener('keydown', key, true)
    return () => {
      document.removeEventListener('pointerdown', out)
      document.removeEventListener('keydown', key, true)
    }
  }, [open])
  const cur = options.find((o) => o.value === value) ?? options[0]
  const pick = (v: T) => {
    onChange(v)
    setOpen(false)
  }
  return (
    <div ref={ref} className={`chip-select${open ? ' open' : ''}${align ? ` ${align}` : ''}`}>
      <button
        type="button"
        className="chip-select-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label} : ${cur.label}`}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          // flèches haut / bas : choix suivant ou précédent sans ouvrir la liste
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
          e.preventDefault()
          const k = options.findIndex((o) => o.value === value)
          const n = (k + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
          onChange(options[n].value)
        }}
      >
        <span key={cur.value} className="chip-select-val">
          {cur.label}
        </span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="chip-select-list" role="listbox" aria-label={label}>
          {options.map((o) => (
            <button key={o.value} type="button" role="option" aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => pick(o.value)}>
              {o.label}
              {o.value === value && <Check size={13} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- liste : pastille du net estimé ---------- */

/** Salaire en une ligne (net par mois, trajet déduit), pour les sous-titres. */
export function PayInline({ pay, minBrut, commute }: { pay: Pay; minBrut?: number; commute?: CommuteCost }) {
  const vs = vsMinimum(pay, minBrut)
  const cost = commute?.month ?? 0
  const title = [
    `Salaire ${pay.text} (${STATUS_LABEL[pay.status]}) : ${fmtRange(pay.netMin, pay.netMax)} net/mois estimés`,
    `${kRange((pay.netMin - cost) * 12, (pay.netMax - cost) * 12)} net / an`,
    commute ? `trajet ${commute.note} : ${cost ? `− ${fmtEur(cost)} €/mois` : '0 €'}` : '',
    vs ? (vs.tone === 'ok' ? 'au-dessus de ton minimum' : vs.tone === 'ko' ? 'en dessous de ton minimum' : 'autour de ton minimum') : '',
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <span className={`pay-inline t-${vs?.tone ?? 'none'}`} title={title}>
      {fmtRange(pay.netMin - cost, pay.netMax - cost)} / mois
    </span>
  )
}

export function PayChip({ pay, minBrut, commute }: { pay: Pay; minBrut?: number; commute?: CommuteCost }) {
  const vs = vsMinimum(pay, minBrut)
  const cost = commute?.month ?? 0
  const Icon = commute ? MODE_ICON[commute.mode] : undefined
  const title = [
    `Salaire ${pay.text} (${STATUS_LABEL[pay.status]}) : ${fmtRange(pay.netMin, pay.netMax)} net/mois estimés`,
    commute ? `trajet ${commute.note} : ${cost ? `− ${fmtEur(cost)} €/mois` : '0 €'}` : '',
    vs ? (vs.tone === 'ok' ? 'au-dessus de ton minimum' : vs.tone === 'ko' ? 'en dessous de ton minimum' : 'autour de ton minimum') : '',
  ]
    .filter(Boolean)
    .join('\n')
  return (
    <span className={`pay-chip t-${vs?.tone ?? 'none'}`} title={title}>
      <span className="pc-month">
        {fmtRange(pay.netMin - cost, pay.netMax - cost)} <small>/ mois</small>
      </span>
      <span className="pc-year">
        {kRange((pay.netMin - cost) * 12, (pay.netMax - cost) * 12)} / an
        {commute && Icon && (
          <>
            {' · '}
            <Icon size={12} aria-label={commute.mode === 'company' ? 'véhicule fourni' : 'trajet'} /> {cost ? `− ${fmtEur(cost)} € trajet` : 'trajet 0 €'}
          </>
        )}
      </span>
    </span>
  )
}

/* ---------- candidature ouverte : encadré Salaire, ou saisie ---------- */

export function SalaryBlock({ offer, autoEdit, commute }: { offer: Offer; autoEdit?: boolean; commute?: CommuteCost }) {
  const saveOffer = useDocs((s) => s.saveOffer)
  const minBrut = useDocs((s) => s.watch.profile?.salary?.min)
  const hasFrom = useDocs((s) => !!s.watch.profile?.commuteFrom)
  const showCalc = usePayCalc((s) => s.show)
  const openCommute = useCommuteTool((s) => s.show)
  const pay = payOf(offer)
  const [editing, setEditing] = useState(!!autoEdit && !pay)
  const [f, setF] = useState(() => readPayText(offer.salary, pay))
  const [range, setRange] = useState(() => readPayText(offer.salary, pay).max !== undefined)
  const begin = () => {
    const r = readPayText(offer.salary, pay)
    setF(r)
    setRange(r.max !== undefined)
    setEditing(true)
  }
  const save = () => {
    const t = num(f.amount) ? payText({ ...f, max: range ? f.max : undefined }) : ''
    // noté après coup : l'annonce n'en donnait pas
    saveOffer({ ...offer, salary: t || undefined, salaryAt: t ? (offer.salary ? offer.salaryAt : Date.now()) : undefined })
    setEditing(false)
  }
  const k = { rate: RATES[offer.payStatus ?? pay?.status ?? 'nc'], hoursYear: 35 * 52, months: 12 }
  if (!pay || editing)
    return editing ? (
      <form
        className="pay-edit"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <PayField
          sense={f.sense}
          period={f.period}
          amount={f.amount}
          onAmount={(amount) => setF((x) => ({ ...x, amount }))}
          max={range ? f.max ?? '' : undefined}
          onMax={(max) => setF((x) => ({ ...x, max }))}
          onUnit={(sense, period) => setF((x) => ({ sense, period, amount: convertPay(x.amount, x, { sense, period }, k), max: x.max ? convertPay(x.max, x, { sense, period }, k) : x.max }))}
          autoFocus
        />
        <button type="button" className={`pay-more ghost${range ? ' open' : ''}`} onClick={() => setRange((v) => !v)} aria-pressed={range}>
          {range ? 'Montant unique' : 'Fourchette'}
        </button>
        <button className="btn primary" type="submit">
          OK
        </button>
        <button className="btn ghost" type="button" onClick={() => setEditing(false)}>
          Annuler
        </button>
      </form>
    ) : (
      <button className="pay-add" onClick={begin}>
        <Plus size={14} /> Ajouter le salaire
      </button>
    )
  const vs = vsMinimum(pay, minBrut)
  const cost = commute?.month ?? 0
  const Icon = commute ? MODE_ICON[commute.mode] : Car
  const flip = (s: PayStatus): PayStatus => (s === 'c' ? 'nc' : 'c')
  const vsText = vs ? (Math.round(vs.low) === Math.round(vs.high) ? signed(vs.low) : `${signed(vs.low)} à ${signed(vs.high)}`) : ''
  return (
    <section className={`pay-block t-${vs?.tone ?? 'none'}`} aria-label="Salaire et trajet">
      <table>
        <colgroup>
          <col className="pb-c1" />
          <col className="pb-c2" />
          <col className="pb-c3" />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="pb-head">
              <div className="pb-meta">
                <span className="pb-kicker">Salaire</span>
                <span className="pb-text" title={pay.text}>
                  {pay.later ? `noté le ${frDay(offer.salaryAt!)} : ` : ''}
                  {pay.text}
                </span>
                <button className="link" onClick={() => saveOffer({ ...offer, payStatus: flip(pay.status) })} title="Changer le statut de l'estimation">
                  {STATUS_LABEL[pay.status]}
                </button>
                <button
                  className="link"
                  onClick={begin}
                >
                  modifier
                </button>
                <button className="link" onClick={() => showCalc({ amount: Math.round((pay.min + pay.max) / 2), status: pay.status })} title="Calculateur brut / net">
                  détail
                </button>
              </div>
            </th>
            <th scope="col">Par mois</th>
            <th scope="col">Par an</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">
              Net estimé{' '}
              {vs && (
                <span className="pb-pill" title={`${vs.tone === 'ok' ? 'Au-dessus de' : vs.tone === 'ko' ? 'En dessous de' : 'Autour de'} ton minimum (${fmtEur(vs.minNet)} € net / mois)`}>
                  {vsText}
                </span>
              )}
            </th>
            <td className="pb-big">{fmtRange(pay.netMin, pay.netMax)}</td>
            <td className="pb-mid">{kRange(pay.netMin * 12, pay.netMax * 12)}</td>
          </tr>
          <tr className="pb-commute">
            <th scope="row">
              <Icon size={14} /> Trajets{' '}
              <span className="small muted">
                {commute ? `${commute.note}${commute.price ? ` · ${commute.price.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €/L` : ''}` : hasFrom ? 'lieu de travail inconnu' : 'adresse de départ à indiquer'} ·{' '}
                <button className="link" onClick={() => openCommute(offer.id)}>
                  {commute ? 'modifier' : 'renseigner'}
                </button>
              </span>
            </th>
            <td className="pb-cost">{commute ? (cost ? `− ${fmtEur(cost)} €` : '0 €') : ''}</td>
            <td className="pb-cost">{commute ? (commute.year ? `− ${fmtEur(commute.year)} €` : '0 €') : ''}</td>
          </tr>
          {commute && (
            <tr className="pb-rest">
              <th scope="row">Il te reste</th>
              <td className="pb-big">{fmtRange(pay.netMin - cost, pay.netMax - cost)}</td>
              <td className="pb-mid">{kRange((pay.netMin - cost) * 12, (pay.netMax - cost) * 12)}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  )
}

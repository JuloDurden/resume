import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Copy } from 'lucide-react'
import type { Offer } from '../../types'
import { copyText } from '../../lib/prompts'

const DAY = 86400000
const WEEK = 7 * DAY
const CHANNEL: Record<string, string> = { mail: 'Email', phone: 'Téléphone', linkedin: 'LinkedIn', other: 'Autre' }

/** Lundi de la semaine d'une date. */
export const weekStart = (t: number) => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.getTime()
}
const short = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })
const label = (w: number) => {
  const a = new Date(w)
  const b = new Date(w + 6 * DAY)
  const m = (d: Date) => d.toLocaleDateString('fr-FR', { month: 'short' })
  return a.getMonth() === b.getMonth() ? `${a.getDate()} – ${b.getDate()} ${m(b)}` : `${a.getDate()} ${m(a)} – ${b.getDate()} ${m(b)}`
}

interface Applied {
  id: string
  at: number
  title: string
  company: string
  url: string
}
interface Relance {
  key: string
  at: number
  title: string
  company: string
  via?: string
}

/** Champ copiable d'un clic, avec un « Copié » éphémère. */
function Copyable({ text, link }: { text: string; link?: boolean }) {
  const [ok, setOk] = useState(false)
  if (!text) return <span className="wr-none">non renseigné</span>
  return (
    <button
      type="button"
      className={`wr-cp${ok ? ' ok' : ''}${link ? ' link' : ''}`}
      title={`Copier : ${text}`}
      onClick={async () => {
        if (await copyText(text)) {
          setOk(true)
          setTimeout(() => setOk(false), 900)
        }
      }}
    >
      <Copy size={12} aria-hidden="true" />
      <span>{ok ? 'Copié' : text}</span>
    </button>
  )
}

/**
 * Démarches de la semaine (candidatures envoyées et relances), à reporter sur France Travail :
 * navigation de semaine en semaine, chaque champ copiable sauf les dates.
 */
export function WeeklyReport({ offers, sentAt, isSent }: { offers: Offer[]; sentAt: (o: Offer) => number; isSent: (o: Offer) => boolean }) {
  const now = weekStart(Date.now())

  const { applied, relances } = useMemo(() => {
    const applied: Applied[] = offers.filter(isSent).map((o) => ({ id: o.id, at: sentAt(o), title: o.title ?? 'Poste non renseigné', company: o.company ?? '', url: o.url ?? '' }))
    const relances: Relance[] = offers.flatMap((o) =>
      (o.followUps ?? []).map((at) => ({
        key: `${o.id}-${at}`,
        at,
        title: o.title ?? 'Poste non renseigné',
        company: o.company ?? '',
        via: CHANNEL[(o.followUpInfo ?? []).find((x) => x.at === at)?.channel ?? 'mail'],
      })),
    )
    return { applied: applied.sort((a, b) => a.at - b.at), relances: relances.sort((a, b) => a.at - b.at) }
  }, [offers, sentAt, isSent])

  // semaines depuis la première démarche (au plus un an), la semaine en cours en dernier
  const weeks = useMemo(() => {
    const first = Math.min(now, ...applied.map((a) => weekStart(a.at)), ...relances.map((r) => weekStart(r.at)))
    const n = Math.min(52, Math.round((now - first) / WEEK) + 1)
    return Array.from({ length: Math.max(n, 1) }, (_, i) => now - (n - 1 - i) * WEEK)
  }, [applied, relances, now])

  const [k, setK] = useState(weeks.length - 1)
  const [dir, setDir] = useState<'l' | 'r' | ''>('')
  const [open, setOpen] = useState({ c: true, r: false })
  const [grown, setGrown] = useState(false)
  const anim = useRef(0)
  useEffect(() => {
    const t = requestAnimationFrame(() => setGrown(true))
    return () => cancelAnimationFrame(t)
  }, [])
  const kk = Math.min(k, weeks.length - 1)
  const go = (n: number) => {
    if (n < 0 || n >= weeks.length || n === kk) return
    setDir(n < kk ? 'l' : 'r')
    anim.current++
    setK(n)
  }

  const w = weeks[kk]
  const inWeek = <T extends { at: number }>(xs: T[], s: number) => xs.filter((x) => x.at >= s && x.at < s + WEEK)
  const c = inWeek(applied, w)
  const r = inWeek(relances, w)
  // frise : 10 semaines autour de la semaine choisie
  const from = Math.max(0, Math.min(kk - 6, weeks.length - 10))
  const shown = weeks.slice(from, from + 10)
  const max = Math.max(1, ...shown.map((s) => inWeek(applied, s).length + inWeek(relances, s).length))

  const copyWeek = async () => {
    const lines = [
      `Démarches de la semaine du ${label(w)}`,
      '',
      'Candidatures',
      ...c.map((a) => [short(a.at), a.title, a.company, a.url].filter(Boolean).join(' | ')),
      '',
      'Relances',
      ...r.map((x) => [short(x.at), x.title, x.company, x.via].filter(Boolean).join(' | ')),
    ]
    await copyText(lines.join('\n'))
    setAllOk(true)
    setTimeout(() => setAllOk(false), 900)
  }
  const [allOk, setAllOk] = useState(false)

  return (
    <section className="stats-card wide wr">
      <div className="wr-head">
        <h4>Mes démarches de la semaine</h4>
        <span className="wr-hint">à reporter sur France Travail</span>
        <div className="wr-nav">
          <button type="button" onClick={() => go(kk - 1)} disabled={kk === 0} aria-label="Semaine précédente">
            <ChevronLeft size={16} />
          </button>
          <em key={`l${anim.current}`} className={dir ? `in-${dir}` : ''}>
            {label(w)}
            {w === now && <span className="wr-now">en cours</span>}
          </em>
          <button type="button" onClick={() => go(kk + 1)} disabled={kk === weeks.length - 1} aria-label="Semaine suivante">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      <div className="wr-weeks" role="list" aria-label="Démarches par semaine">
        {shown.map((s) => {
          const nc = inWeek(applied, s).length
          const nr = inWeek(relances, s).length
          const i = weeks.indexOf(s)
          return (
            <button type="button" role="listitem" key={s} className={`wr-wk${i === kk ? ' on' : ''}`} onClick={() => go(i)} title={`Semaine du ${label(s)} : ${nc} candidature${nc > 1 ? 's' : ''}, ${nr} relance${nr > 1 ? 's' : ''}`}>
              <span className="wr-st">
                <i className="rl" style={{ height: grown ? `${(nr / max) * 100}%` : 0 }} />
                <i className="c" style={{ height: grown ? `${(nc / max) * 100}%` : 0 }} />
              </span>
              <span className="wr-d">{new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
            </button>
          )
        })}
      </div>

      {(
        [
          ['c', 'Candidatures', c.length, c.map((a) => a.company || a.title).join(' · ')],
          ['r', 'Relances', r.length, r.map((x) => x.company || x.title).join(' · ')],
        ] as const
      ).map(([key, title, n, peek]) => (
        <div key={key} className={`wr-sec${open[key] ? ' open' : ''}`}>
          <button type="button" className="wr-sh" onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))} aria-expanded={open[key]}>
            <ChevronRight size={14} className="wr-chev" />
            <b>{title}</b>
            <span key={`n${anim.current}`} className={`wr-cnt${key === 'r' ? ' am' : ''}`}>
              {n}
            </span>
            <span className="wr-peek">{peek}</span>
          </button>
          <div className="wr-fold">
            <div key={`b${anim.current}`} className={`wr-list${dir === 'l' ? ' from-l' : ''}`}>
              {key === 'c'
                ? c.length
                  ? c.map((a, j) => (
                      <div key={a.id} className="wr-row" style={{ animationDelay: `${j * 45}ms` }}>
                        <span className="wr-dt">{short(a.at)}</span>
                        <Copyable text={a.title} />
                        <Copyable text={a.company} />
                        <Copyable text={a.url} link />
                      </div>
                    ))
                  : <div className="wr-empty">Aucune candidature cette semaine.</div>
                : r.length
                  ? r.map((x, j) => (
                      <div key={x.key} className="wr-row rl" style={{ animationDelay: `${j * 45}ms` }}>
                        <span className="wr-dt">{short(x.at)}</span>
                        <Copyable text={x.title} />
                        <Copyable text={x.company} />
                        <span className="wr-via">{x.via}</span>
                      </div>
                    ))
                  : <div className="wr-empty">Aucune relance cette semaine.</div>}
            </div>
          </div>
        </div>
      ))}

      <div className="wr-foot">
        <span>Clic sur un champ : copié. Les dates restent en lecture.</span>
        <button type="button" className="btn sm" onClick={copyWeek} disabled={!c.length && !r.length}>
          <Copy size={13} /> {allOk ? 'Copié' : 'Copier toute la semaine'}
        </button>
      </div>
    </section>
  )
}

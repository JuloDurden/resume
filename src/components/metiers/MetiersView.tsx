// Page Métiers : radar des métiers proches par les compétences, profil de compétences tiré des CV, métiers visés.
import { ToolsTab } from './ToolsTab'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, ChevronUp, Crosshair, Plus, Search, Star, X } from 'lucide-react'
import type { MatchProfile, ResumeDoc } from '../../types'
import { experiencePool, fmtYears } from '../../lib/tracks'
import { useDocs } from '../../store/documents'
import { useFeed } from '../../store/feed'
import { genderForm, loadFiche, loadRomeIndex, normalize, searchRome, type RomeFiche, type RomeIndex } from '../../lib/rome'
import {
  THEMES,
  buildMeRadar,
  buildRadar,
  coverage,
  loadRomeSkills,
  makeCovers,
  titleKey,
  rankJobs,
  fitLevel,
  type Exercised,
  type JobRank,
  skillIndex,
  skillSuggestions,
  themeOf,
  type Radar,
  type RomeSkills,
  type SkillSuggestion,
} from '../../lib/romeSkills'
import { openSettings } from '../SettingsModal'
import { Menu, MenuItem, toast } from '../ui'

type Tab = 'radar' | 'jobs' | 'skills' | 'tools'

/** Intitulé court pour le radar : masculin, « des systèmes d'information » → « SI ». */
export function shortTitle(t: string) {
  return genderForm(t, 'm')
    .replace(/ (des|de|du) [Ss]ystèmes? d'[Ii]nformation/g, ' SI')
    .replace(/ [Ss]ystème d'[Ii]nformation/g, ' SI')
    .replace(/Ma[iî]trise d'[Oo]uvrage/g, 'MOA')
    .replace(/ma[iî]trise d'œuvre/gi, 'MOE')
    .replace(/\s*\((SI|MOA SI|MOA|DSI|RSSI)\)/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// intitulé visé → code ROME : intitulé court exact (ceux ajoutés depuis l'app), sinon ROMEO (IA de France Travail, via la veille), sinon recherche
const exactCache = new WeakMap<RomeIndex, Map<string, string>>()
let romeoMap: Record<string, { c: string; l: string; s: number }[]> = {}
let chosenMap: Record<string, string> = {}
export function targetCode(ix: RomeIndex, t: string): string | undefined {
  let m = exactCache.get(ix)
  if (!m) {
    m = new Map(Object.entries(ix.metiers).map(([c, x]) => [normalize(shortTitle(x)), c]))
    exactCache.set(ix, m)
  }
  const best = romeoMap[titleKey(t)]?.[0]
  const chosen = chosenMap[titleKey(t)]
  if (chosen && ix.metiers[chosen]) return chosen
  return m.get(normalize(t)) ?? (best && best.s >= 0.5 && ix.metiers[best.c] ? best.c : undefined) ?? searchRome(ix, t, 1)[0]?.code
}

const pctColor = (p: number) => (p >= 30 ? '#2f8a4c' : p >= 15 ? '#c2770c' : '#a3abb5')

function useRomeData() {
  const [sk, setSk] = useState<RomeSkills | null>(null)
  const [ix, setIx] = useState<RomeIndex | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    Promise.all([loadRomeSkills(), loadRomeIndex()])
      .then(([a, b]) => {
        setSk(a)
        setIx(b)
      })
      .catch((e) => setErr(String(e?.message ?? e)))
  }, [])
  return { sk, ix, err }
}

function useProfile() {
  const profile = useDocs((s) => s.watch.profile)
  const setProfile = useDocs((s) => s.setProfile)
  const update = (fn: (p: MatchProfile) => MatchProfile) => {
    const cur = useDocs.getState().watch.profile ?? { targets: [], degree: 0 }
    setProfile(fn(cur))
  }
  return { profile, update }
}

const sp = (p: MatchProfile) => p.skillProfile ?? { have: [], done: [] }

/** Suggestions de compétences à valider (calculées une fois les données ROME chargées). */
export function useSkillSuggestions(sk: RomeSkills | null) {
  const docs = useDocs((s) => s.docs)
  const profile = useDocs((s) => s.watch.profile)
  return useMemo(() => (sk ? skillSuggestions(skillIndex(sk), Object.values(docs), profile) : []), [sk, docs, profile])
}

/** Nombre de suggestions en attente, pour la pastille de l'onglet (données chargées en arrière-plan). */
export function usePendingSkills() {
  const [sk, setSk] = useState<RomeSkills | null>(null)
  useEffect(() => {
    const t = setTimeout(() => loadRomeSkills().then(setSk).catch(() => {}), 4000)
    return () => clearTimeout(t)
  }, [])
  return useSkillSuggestions(sk).length
}

export function MetiersView() {
  // propositions de ROMEO reçues avec la veille : servent à reconnaître les métiers visés écrits librement
  const romeo = useFeed((s) => s.feed?.romeo?.map)
  romeoMap = romeo ?? {}
  // corrections faites dans Mes métiers : prioritaires sur ROMEO
  chosenMap = useDocs((s) => s.watch.profile?.targetRome) ?? {}
  const [tab, setTab] = useState<Tab>(() => {
    const v = localStorage.getItem('resume-metiers-tab')
    return v === 'jobs' || v === 'skills' || v === 'tools' ? v : v === 'targets' ? 'jobs' : 'radar'
  })
  useEffect(() => localStorage.setItem('resume-metiers-tab', tab), [tab])
  const { sk, ix, err } = useRomeData()
  const pending = useSkillSuggestions(sk)
  const [center, setCenter] = useState<string | null>(null)
  return (
    <div className="metiers">
      <div className="mt-tabs">
        <button className={tab === 'radar' ? 'on' : ''} onClick={() => setTab('radar')}>
          Radar
        </button>
        <button className={tab === 'jobs' ? 'on' : ''} onClick={() => setTab('jobs')}>
          Mes métiers
        </button>
        <button className={tab === 'skills' ? 'on' : ''} onClick={() => setTab('skills')}>
          Mes compétences {pending.length > 0 && <em className="badge-new">{pending.length}</em>}
        </button>
        <button className={tab === 'tools' ? 'on' : ''} onClick={() => setTab('tools')}>
          Mes outils
        </button>
      </div>
      {tab === 'tools' ? (
        <ToolsTab />
      ) : err ? (
        <p className="notice warn">{err}</p>
      ) : !sk || !ix ? (
        <div className="loading">Chargement du référentiel des métiers...</div>
      ) : tab === 'radar' ? (
        <RadarTab sk={sk} ix={ix} pending={pending.length} openSkills={() => setTab('skills')} start={center} onStartUsed={() => setCenter(null)} />
      ) : tab === 'skills' ? (
        <SkillsTab sk={sk} pending={pending} />
      ) : (
        <MyJobsTab
          sk={sk}
          ix={ix}
          onRadar={(code) => {
            setCenter(code)
            setTab('radar')
          }}
        />
      )}
    </div>
  )
}

/* ---------- Radar ---------- */

const turnTo = (rot: number, a: number) => {
  const d = ((((90 - (a + rot)) % 360) + 540) % 360) - 180
  return rot + d
}

function wedge(a0: number, a1: number) {
  const pts = ['50% 50%']
  const n = Math.max(2, Math.ceil((a1 - a0) / 4))
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + 0.35 + ((a1 - a0 - 0.7) * i) / n) * Math.PI) / 180
    pts.push(`${(50 + 50 * Math.sin(a)).toFixed(2)}% ${(50 - 50 * Math.cos(a)).toFixed(2)}%`)
  }
  return `polygon(${pts.join(', ')})`
}

function RadarTab({ sk, ix, pending, openSkills, start, onStartUsed }: { sk: RomeSkills; ix: RomeIndex; pending: number; openSkills: () => void; start: string | null; onStartUsed: () => void }) {
  const { profile, update } = useProfile()
  const have = useMemo(() => new Set(profile?.skillProfile?.have ?? []), [profile])
  // compétences du profil, libellés équivalents compris (France Travail écrit souvent la même chose de plusieurs façons)
  const covers = useMemo(() => makeCovers(sk, [...have]), [sk, have])
  const targets = useMemo(() => (profile?.tracks ?? []).flatMap((t) => t.targets), [profile])
  const romeoTick = useFeed((s) => s.feed?.romeo?.at)
  const targetCodes = useMemo(() => new Set(targets.map((t) => targetCode(ix, t)).filter(Boolean) as string[]), [targets, ix, romeoTick, profile?.targetRome]) // eslint-disable-line react-hooks/exhaustive-deps
  const [trail, setTrail] = useState<string[]>(() => {
    if (start && sk.metiers[start]) return [start]
    const saved = localStorage.getItem('resume-radar-center')
    if (saved && sk.metiers[saved]) return [saved]
    const first = targets[0] ? targetCode(ix, targets[0]) : undefined
    return [first ?? 'M1806']
  })
  // « voir sur le radar » depuis Mes métiers : ce métier au centre, en mode métier
  const [mode, setMode] = useState<'metier' | 'moi'>(() => (start ? 'metier' : localStorage.getItem('resume-radar-mode') === 'moi' ? 'moi' : 'metier'))
  useEffect(() => {
    if (start) {
      setMode('metier')
      setTrail([start])
      onStartUsed()
    }
  }, [start, onStartUsed])
  const center = trail[trail.length - 1]
  useEffect(() => localStorage.setItem('resume-radar-center', trail[0]), [trail])
  const [mob, setMob] = useState<{ code: string; list: string[] } | null>(null)
  useEffect(() => {
    let live = true
    loadFiche(center)
      .then((f) => live && setMob({ code: center, list: f.mobilites.map((m) => m.code) }))
      .catch(() => live && setMob({ code: center, list: [] }))
    return () => {
      live = false
    }
  }, [center])
  // au centre : un métier, ou soi-même (ses compétences) dans un secteur d'activité
  const [secteur, setSecteur] = useState<number | null>(() => {
    const v = localStorage.getItem('resume-radar-secteur')
    return v && sk.secteurs[Number(v)] ? Number(v) : null
  })
  useEffect(() => {
    localStorage.setItem('resume-radar-mode', mode)
    localStorage.setItem('resume-radar-secteur', secteur === null ? '' : String(secteur))
  }, [mode, secteur])
  const moi = mode === 'moi'
  const radar: Radar | null = useMemo(
    () => (moi ? buildMeRadar(sk, ix.metiers, covers, secteur, targetCodes) : mob?.code === center ? buildRadar(sk, ix.metiers, center, mob.list) : null),
    [moi, sk, ix, covers, secteur, targetCodes, center, mob],
  )
  const [sel, setSel] = useState<string | null>(null)
  const [selSec, setSelSec] = useState<string | null>(null)
  const [hov, setHov] = useState<string | null>(null)
  const [rot, setRot] = useState(0)
  useEffect(() => {
    setSel(null)
    setSelSec(null)
    setRot(0)
  }, [center, mode, secteur])
  const title = (c: string) => shortTitle(ix.metiers[c] ?? c)
  const cov = (c: string) => coverage(sk, c, covers)
  const secOf = (c: string) => radar?.points.find((p) => p.code === c)?.family ?? null
  const selK = selSec ?? (sel ? secOf(sel) : null)
  const pickJob = (c: string) => {
    const p = radar?.points.find((x) => x.code === c)
    setSel(c)
    setSelSec(null)
    if (p) setRot((r) => turnTo(r, p.angle))
  }
  const pickSec = (k: string) => {
    const s = radar?.sectors.find((x) => x.key === k)
    setSelSec(k)
    setSel(null)
    if (s) setRot((r) => turnTo(r, (s.a0 + s.a1) / 2))
  }
  const goCenter = (c: string) => {
    if (moi) {
      setMode('metier')
      setTrail([c])
    } else setTrail((t) => [...t, c])
  }

  // recherche du métier au centre
  const [q, setQ] = useState('')
  const hits = q.trim().length >= 3 ? searchRome(ix, q, 6) : []

  // compétences des métiers du radar, les plus demandées d'abord
  const [skq, setSkq] = useState('')
  const [onlyMine, setOnlyMine] = useState(false)
  const counts = useMemo(() => {
    const n = new Map<number, number>()
    if (radar) for (const c of [...(moi ? [] : [center]), ...radar.points.map((p) => p.code)]) for (const i of sk.metiers[c] ?? []) n.set(i, (n.get(i) ?? 0) + 1)
    return n
  }, [radar, center, sk])
  const allIds = useMemo(() => [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || sk.labels[a].localeCompare(sk.labels[b])), [counts, sk])
  const mineHere = allIds.filter((i) => covers(i)).length
  let ids = onlyMine ? allIds.filter((i) => covers(i)) : allIds
  const nq = skq.trim().toLowerCase()
  if (nq) ids = ids.filter((i) => sk.labels[i].toLowerCase().includes(nq))
  const LIM = 40
  const toggleSkill = (l: string) =>
    update((p) => {
      const cur = sp(p)
      return { ...p, skillProfile: { ...cur, have: cur.have.includes(l) ? cur.have.filter((x) => x !== l) : [...cur.have, l] } }
    })

  const top = radar ? [...radar.points].sort((a, b) => b.sim - a.sim).slice(0, 3).map((p) => p.code) : []
  const focus = hov ?? selK
  const up = { transform: `rotate(${-rot}deg)`, transition: 'transform .7s cubic-bezier(.4,0,.2,1), opacity .2s' }

  const pistes = radar
    ? radar.points
        .filter((p) => !targetCodes.has(p.code))
        .map((p) => ({ p, c: cov(p.code) }))
        .filter((x) => x.c.pct >= (moi ? 5 : 15))
        .sort((a, b) => b.c.pct - a.c.pct)
        .slice(0, moi ? 5 : 4)
    : []
  const secName = (k: string | null) => radar?.sectors.find((s) => s.key === k)?.name ?? ''

  // le radar (dessiné pour 600 px) grandit avec la place disponible, dans la largeur comme dans la hauteur de la fenêtre
  const centerRef = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const el = centerRef.current
    if (!el) return
    const fit = () => {
      const w = el.clientWidth - 24
      // hauteur visible sous les onglets (environ 180 px d'en-tête)
      const h = window.innerHeight - 180
      setScale(Math.max(0.8, Math.min(1.6, Math.min(w, Math.max(h, 600)) / 600)))
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    window.addEventListener('resize', fit)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [])

  return (
    <div className="radar-page">
      <aside className="rd-left">
        <div className="rd-mode">
          <span>Au centre</span>
          <div>
            <button className={!moi ? 'on' : ''} onClick={() => setMode('metier')}>
              Un métier
            </button>
            <button className={moi ? 'on' : ''} onClick={() => setMode('moi')}>
              Mes compétences
            </button>
          </div>
        </div>
        {moi ? (
          <div className="rd-search">
            <label htmlFor="rd-sect">Secteur d'activité</label>
            <select id="rd-sect" className="rd-select" value={secteur ?? ''} onChange={(e) => setSecteur(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">Tous les secteurs</option>
              {sk.secteurs
                .map((n, i) => [n, i] as const)
                .sort((a, b) => a[0].localeCompare(b[0]))
                .map(([n, i]) => (
                  <option key={i} value={i}>
                    {n}
                  </option>
                ))}
            </select>
            <p className="muted small">Les 20 métiers du secteur où tu as le plus de compétences. Plus un métier est près de toi, plus il t'est accessible.</p>
          </div>
        ) : (
        <div className="rd-search">
          <label htmlFor="rd-q">Métier au centre</label>
          <div className="rd-q">
            <Search size={15} />
            <input id="rd-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder={title(center)} autoComplete="off" />
          </div>
          {hits.length > 0 && (
            <div className="rd-hits">
              {hits.map((h) => (
                <button
                  key={h.code}
                  onClick={() => {
                    setTrail([h.code])
                    setQ('')
                  }}
                >
                  <strong>{shortTitle(h.intitule)}</strong>
                  {h.matches[0] && <span>{h.matches.slice(0, 2).join(' · ')}</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        )}
        <div className="rd-skills">
          <div className="rd-skills-head">
            <strong>Mes compétences</strong>
            <span>{mineHere} acquises ici</span>
          </div>
          {pending > 0 && (
            <button className="rd-pending" onClick={openSkills}>
              {pending} compétence{pending > 1 ? 's' : ''} repérée{pending > 1 ? 's' : ''} dans tes CV à valider <ChevronRight size={14} />
            </button>
          )}
          <input className="rd-filter" value={skq} onChange={(e) => setSkq(e.target.value)} placeholder="Rechercher une compétence" aria-label="Rechercher une compétence" />
          <div className="rd-chips">
            <button className={!onlyMine ? 'on' : ''} onClick={() => setOnlyMine(false)}>
              Toutes ({allIds.length})
            </button>
            <button className={onlyMine ? 'on' : ''} onClick={() => setOnlyMine(true)}>
              Les miennes ({mineHere})
            </button>
          </div>
          <div className="rd-list">
            {ids.slice(0, LIM).map((i) => {
              const by = covers(i)
              const same = by && by !== sk.labels[i]
              return same ? (
                <div key={i} className="rd-same" title={`Déjà dans ton profil sous le libellé « ${by} »`}>
                  <i>≈</i>
                  <span>
                    {sk.labels[i]}
                    <small>comme « {by} »</small>
                  </span>
                  <em>{counts.get(i)}</em>
                </div>
              ) : (
                <label key={i}>
                  <input type="checkbox" checked={!!by} onChange={() => toggleSkill(sk.labels[i])} />
                  <span>{sk.labels[i]}</span>
                  <em title={`${counts.get(i)} métiers du radar`}>{counts.get(i)}</em>
                </label>
              )
            })}
            {ids.length > LIM && <p className="muted small">+ {ids.length - LIM} autres : utilise la recherche.</p>}
          </div>
          <p className="muted small">Le chiffre : nombre de métiers du radar qui demandent cette compétence. ≈ : même compétence que l'une des tiennes, écrite autrement par France Travail.</p>
        </div>
      </aside>

      <div className="rd-center" ref={centerRef}>
        {!moi && trail.length > 1 && (
          <div className="rd-trail">
            {trail.map((c, i) => (
              <span key={`${c}${i}`}>
                {i > 0 && <ChevronRight size={13} />}
                {i === trail.length - 1 ? <strong>{title(c)}</strong> : <button onClick={() => setTrail(trail.slice(0, i + 1))}>{title(c)}</button>}
              </span>
            ))}
          </div>
        )}
        <div className="radar-box" style={{ zoom: scale }}>
          <div className="rd-disc" />
          {radar && (
            <div className="rd-rotor" style={{ transform: `rotate(${rot}deg)` }}>
              {radar.sectors.map((s) => {
                const hot = hov === s.key || selK === s.key
                const lift = selK === s.key
                const dim = (hov || selK) && !hot
                const m = (((s.a0 + s.a1) / 2) * Math.PI) / 180
                return (
                  <div
                    key={s.key}
                    className="rd-shell"
                    style={{
                      zIndex: lift ? 2 : 1,
                      filter: lift ? 'drop-shadow(0 6px 10px rgba(15,36,64,.35))' : 'none',
                      transform: lift ? `translate(${(8 * Math.sin(m)).toFixed(1)}px, ${(-8 * Math.cos(m)).toFixed(1)}px) scale(1.03)` : 'none',
                    }}
                  >
                    <div
                      className="rd-wedge"
                      title={s.name}
                      onClick={() => pickSec(s.key)}
                      onMouseEnter={() => setHov(s.key)}
                      onMouseLeave={() => setHov(null)}
                      style={{
                        clipPath: wedge(s.a0, s.a1),
                        background: lift ? `radial-gradient(circle at 50% 50%, ${s.color} 0%, ${s.dark} 100%)` : hot ? s.dark : s.color,
                        opacity: dim ? 0.4 : 1,
                      }}
                    />
                  </div>
                )
              })}
              <svg className="rd-rings" width="600" height="600" viewBox="0 0 600 600" aria-hidden="true">
                <circle cx="300" cy="300" r="110" />
                <circle cx="300" cy="300" r="165" />
              </svg>
              {radar.sectors.map((s) => {
                const hot = hov === s.key || selK === s.key
                const m = (((s.a0 + s.a1) / 2) * Math.PI) / 180
                const lx = 300 + (232 + 46 * Math.abs(Math.sin(m))) * Math.sin(m)
                const ly = 300 - (234 + 16 * Math.abs(Math.cos(m))) * Math.cos(m)
                return (
                  <button
                    key={s.key}
                    className={`rd-slabel${hot ? ' hot' : ''}`}
                    onClick={() => pickSec(s.key)}
                    onMouseEnter={() => setHov(s.key)}
                    onMouseLeave={() => setHov(null)}
                    style={{ left: lx - 46, top: ly - 16, visibility: selSec === s.key ? 'hidden' : 'visible', background: hot ? s.dark : 'transparent', ...up }}
                  >
                    {s.name}
                  </button>
                )
              })}
              {radar.points.map((p) => {
                const c = cov(p.code)
                const isSel = sel === p.code
                const size = isSel ? 24 : 18
                const r = (rot * Math.PI) / 180
                const sx = 300 + (p.x - 300) * Math.cos(r) - (p.y - 300) * Math.sin(r)
                const vis = targetCodes.has(p.code)
                const show = isSel || (focus ? p.family === focus : top.includes(p.code))
                return (
                  <div
                    key={p.code}
                    className="rd-pt"
                    style={{ left: p.x - size / 2, top: p.y - size / 2, width: size, height: size, zIndex: isSel ? 6 : 4, opacity: selK && !isSel && p.family !== selK ? 0.45 : 1, ...up }}
                  >
                    <button
                      aria-label={ix.metiers[p.code]}
                      title={`${title(p.code)} · tu as ${c.pct} % de ses compétences`}
                      onClick={() => pickJob(p.code)}
                      style={{
                        background: pctColor(c.pct),
                        boxShadow: `${p.off ? '0 0 0 2px var(--brand-ink, #1f3a5f)' : '0 1px 3px rgba(0,0,0,.35)'}${isSel ? ', 0 0 0 7px rgba(31,58,95,.25)' : ''}`,
                      }}
                    />
                    <span className={`rd-plabel${show ? ' show' : ''}${vis ? ' vis' : ''}`} style={sx >= 300 ? { left: size + 4 } : { right: size + 4 }}>
                      {vis ? '★ ' : ''}
                      {title(p.code)}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
          <span className="rd-ring-l" style={{ top: 178 }}>
            {moi ? 'très accessible' : 'très proche'}
          </span>
          <span className="rd-ring-l" style={{ top: 123 }}>
            {moi ? 'accessible' : 'proche'}
          </span>
          <span className="rd-ring-l" style={{ top: 66 }}>
            {moi ? 'à compléter' : 'éloigné'}
          </span>
          <div className="rd-core">
            {moi ? (
              <span className="rd-me">
                <strong>Moi</strong>
                <small>{have.size} compétences</small>
              </span>
            ) : (
              title(center)
            )}
          </div>
          {!radar && <div className="rd-wait">{moi && !have.size ? 'Valide d’abord tes compétences (onglet Mes compétences).' : moi ? 'Aucun métier de ce secteur ne partage tes compétences.' : 'Calcul du radar...'}</div>}
        </div>
        <div className="rd-legend">
          <span>
            <i style={{ background: '#2f8a4c' }} />
            tu as 30 % de ses compétences ou plus
          </span>
          <span>
            <i style={{ background: '#c2770c' }} />
            15 à 30 %
          </span>
          <span>
            <i style={{ background: '#a3abb5' }} />
            moins
          </span>
          <span>
            <i className="off" />
            métier proche (France Travail)
          </span>
          <span>★ métier visé</span>
        </div>
      </div>

      <aside className="rd-right">
        {sel ? (
          <JobDetail
            key={sel}
            code={sel}
            sk={sk}
            ix={ix}
            covers={covers}
            counts={counts}
            sim={moi ? undefined : radar?.points.find((p) => p.code === sel)}
            moi={moi}
            sector={secName(secOf(sel))}
            onBack={() => setSel(null)}
            onCenter={() => goCenter(sel)}
            visee={targetCodes.has(sel)}
            onAdd={(l) => {
              toggleSkill(l)
              toast.ok(`« ${l} » ajoutée à tes compétences`)
            }}
          />
        ) : selSec ? (
          <div className="rd-panel">
            <button className="link small" onClick={() => setSelSec(null)}>
              ← Pistes à creuser
            </button>
            <h3 className="rd-sec-title">
              <i style={{ background: radar?.sectors.find((s) => s.key === selSec)?.dark }} />
              {secName(selSec)}
            </h3>
            <p className="muted small">Métiers de ce secteur, ceux où tu as le plus de compétences en premier.</p>
            {radar?.points
              .filter((p) => p.family === selSec)
              .map((p) => ({ p, c: cov(p.code) }))
              .sort((a, b) => b.c.pct - a.c.pct)
              .map(({ p, c }) => (
                <JobCard key={p.code} title={title(p.code)} c={c} sub={`${c.have} sur ${c.total} compétences · ${Math.round(p.sim * 100)} % en commun avec le centre`} onClick={() => pickJob(p.code)} />
              ))}
          </div>
        ) : (
          <div className="rd-panel">
            <h3>Pistes à creuser</h3>
            <p className="muted small">Métiers de ce {moi ? 'secteur' : 'radar'} hors de tes métiers visés, où tu as déjà une bonne part des compétences.</p>
            {pistes.map(({ p, c }) => (
              <JobCard key={p.code} title={title(p.code)} c={c} sub={`${secName(p.family)} · ${c.have} sur ${c.total} compétences`} onClick={() => pickJob(p.code)} />
            ))}
            {!pistes.length && (
              <p className="muted small">
                {have.size ? 'Aucune piste ici pour l’instant. Change de métier au centre ou complète tes compétences.' : 'Valide tes compétences (onglet Mes compétences) pour voir apparaître des pistes.'}
              </p>
            )}
            <p className="muted small">Clique sur un point ou un secteur du radar pour le détail.</p>
          </div>
        )}
      </aside>
    </div>
  )
}

function JobCard({ title, c, sub, onClick }: { title: string; c: { pct: number }; sub: string; onClick: () => void }) {
  return (
    <button className="rd-card" onClick={onClick}>
      <span className="rd-badge" style={{ background: pctColor(c.pct) }}>
        {c.pct} %
      </span>
      <span className="rd-card-t">
        <strong>{title}</strong>
        <span>{sub}</span>
      </span>
    </button>
  )
}

/** Liste de compétences d'un métier, dépliable ; « no » : bouton + au survol pour cocher la compétence comme acquise. */
function SkList({ items, kind, onAdd, lim = 8 }: { items: string[]; kind: 'yes' | 'no'; onAdd?: (label: string) => void; lim?: number }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <ul className="rd-list-sk">
        {(open ? items : items.slice(0, lim)).map((l) => (
          <li key={l} className={kind === 'no' && onAdd ? 'addable' : undefined}>
            <span>{l}</span>
            {kind === 'no' && onAdd && (
              <button className="rd-add" title="Je l'ai : l'ajouter à mes compétences" aria-label={`Ajouter « ${l} » à mes compétences`} onClick={() => onAdd(l)}>
                <Plus size={13} />
              </button>
            )}
          </li>
        ))}
      </ul>
      {items.length > lim && (
        <button className="link small rd-more" onClick={() => setOpen(!open)}>
          {open ? (
            <>
              <ChevronUp size={13} /> Réduire
            </>
          ) : (
            <>
              <ChevronDown size={13} /> Afficher les {items.length - lim} autres
            </>
          )}
        </button>
      )}
    </>
  )
}

function JobDetail({
  code,
  sk,
  ix,
  covers,
  counts,
  sim,
  sector,
  onBack,
  onCenter,
  visee,
  moi,
  onAdd,
}: {
  code: string
  sk: RomeSkills
  ix: RomeIndex
  covers: (i: number) => string | undefined
  counts: Map<number, number>
  sim?: { sim: number; off: boolean }
  sector: string
  onBack: () => void
  onCenter: () => void
  visee: boolean
  moi?: boolean
  /** cocher une compétence du métier comme acquise */
  onAdd: (label: string) => void
}) {
  const [fiche, setFiche] = useState<RomeFiche | null>(null)
  useEffect(() => {
    setFiche(null)
    loadFiche(code).then(setFiche).catch(() => {})
  }, [code])
  const { profile, update } = useProfile()
  const tracks = profile?.tracks ?? []
  const c = coverage(sk, code, covers)
  const ids = [...(sk.metiers[code] ?? [])].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
  const yes = ids.filter((i) => covers(i)).map((i) => sk.labels[i])
  const no = ids.filter((i) => !covers(i)).map((i) => sk.labels[i])
  const name = shortTitle(ix.metiers[code] ?? code)
  const addTo = (trackId: string) =>
    update((p) => ({ ...p, tracks: (p.tracks ?? []).map((t) => (t.id === trackId && !t.targets.includes(name) ? { ...t, targets: [...t.targets, name] } : t)) }))
  const [more, setMore] = useState<{ def: boolean }>({ def: false })
  useEffect(() => setMore({ def: false }), [code])
  const def = fiche?.definition ?? ''
  const longDef = def.length > 420
  const star = (onClick?: () => void) => (
    <button className="icon-btn rd-ic" title="Ajouter à mes métiers visés" aria-label="Ajouter à mes métiers visés" onClick={onClick}>
      <Star size={16} />
    </button>
  )
  return (
    <div className="rd-panel rd-job">
      <button className="link small" onClick={onBack}>
        ← Pistes à creuser
      </button>
      <div className="rd-job-head">
        <div>
          <span className="muted small">
            {code} · {sector}
          </span>
          <h3>{name}</h3>
        </div>
        <div className="rd-icons">
          <button className="icon-btn rd-ic primary" onClick={onCenter} title={moi ? 'Explorer autour de ce métier' : 'Mettre au centre du radar'} aria-label={moi ? 'Explorer autour de ce métier' : 'Mettre au centre du radar'}>
            <Crosshair size={16} />
          </button>
          <button className="icon-btn rd-ic" onClick={() => searchJobs(code, name)} title="Voir les annonces de ce métier" aria-label="Voir les annonces de ce métier">
            <Search size={16} />
          </button>
          {visee ? (
            <span className="icon-btn rd-ic on" title="Dans mes métiers visés" aria-label="Dans mes métiers visés">
              <Star size={16} />
            </span>
          ) : !tracks.length ? (
            star(() => openSettings('profile'))
          ) : tracks.length === 1 ? (
            star(() => {
              addTo(tracks[0].id)
              toast.ok(`« ${name} » ajouté à tes métiers visés`)
            })
          ) : (
            <Menu align="right" trigger={(t) => star(t)}>
              {(close) =>
                tracks.map((t) => (
                  <MenuItem
                    key={t.id}
                    onClick={() => {
                      close()
                      addTo(t.id)
                      toast.ok(`« ${name} » ajouté au profil ${t.name}`)
                    }}
                  >
                    {t.name}
                  </MenuItem>
                ))
              }
            </Menu>
          )}
        </div>
      </div>
      <div className="rd-pills">
        <span className="rd-pill strong" style={{ background: pctColor(c.pct) }}>
          tu as {c.have} compétences sur {c.total} ({c.pct} %)
        </span>
        {sim && <span className="rd-pill">{Math.round(sim.sim * 100)} % en commun avec le centre</span>}
        {sim?.off && <span className="rd-pill ring">métier proche (France Travail)</span>}
      </div>

      <section className="rd-sec">
        <h4>Le métier</h4>
        {def ? (
          <p className="rd-def">
            {longDef && !more.def ? `${def.slice(0, 420).replace(/\s+\S*$/, '')}…` : def}{' '}
            {longDef && (
              <button className="link small" onClick={() => setMore((m) => ({ ...m, def: !m.def }))}>
                {more.def ? 'Réduire' : 'Lire la suite'}
              </button>
            )}
          </p>
        ) : (
          <p className="muted small">{fiche ? 'Pas de description pour ce métier.' : 'Chargement…'}</p>
        )}
        {fiche && fiche.appellations.length > 0 && (
          <p className="small muted rd-ap">
            <strong>Intitulés d'annonces :</strong> {fiche.appellations.slice(0, 6).map((a) => genderForm(a, 'm')).join(' · ')}
          </p>
        )}
      </section>

      <section className="rd-sec">
        <h4>Compétences nécessaires</h4>
        <div className="rd-cols">
          <div>
            <strong className="rd-yes">✓ Tu as ({yes.length})</strong>
            {yes.length ? <SkList key={`y${code}`} items={yes} kind="yes" /> : <em>aucune pour l'instant</em>}
          </div>
          <div>
            <strong className="rd-no">À acquérir ou à cocher ({no.length})</strong>
            {no.length ? <SkList key={`n${code}`} items={no} kind="no" onAdd={onAdd} /> : <em>aucune : tu as tout</em>}
          </div>
        </div>
      </section>
    </div>
  )
}

/* ---------- Mes compétences ---------- */

function SkillsTab({ sk, pending }: { sk: RomeSkills; pending: SkillSuggestion[] }) {
  const { profile, update } = useProfile()
  const have = profile?.skillProfile?.have ?? []
  const [src, setSrc] = useState('all')
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [last, setLast] = useState<{ s: SkillSuggestion; label: string; kind: 'ok' | 'no' } | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [q, setQ] = useState('')
  const [srcOpen, setSrcOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const sources = [...new Set(pending.map((p) => p.source))]
  const shown = pending.filter((p) => src === 'all' || p.source === src)
  useEffect(() => {
    if (src !== 'all' && !pending.some((p) => p.source === src)) setSrc('all')
  }, [pending, src])

  const decide = (s: SkillSuggestion, kind: 'ok' | 'no') => {
    const label = chosen[s.key] ?? s.label
    update((p) => {
      const cur = sp(p)
      return { ...p, skillProfile: { have: kind === 'ok' && !cur.have.includes(label) ? [...cur.have, label] : cur.have, done: [...cur.done, s.key] } }
    })
    if (kind === 'ok') setFresh(label)
    setLast({ s, label, kind })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setLast(null), 6000)
  }
  const undo = () => {
    if (!last) return
    update((p) => {
      const cur = sp(p)
      return { ...p, skillProfile: { have: last.kind === 'ok' ? cur.have.filter((x) => x !== last.label) : cur.have, done: cur.done.filter((k) => k !== last.s.key) } }
    })
    setLast(null)
  }
  // un seul lieu pour les compétences : celles ajoutées autrefois aux profils de recherche rejoignent « Mon profil »
  useEffect(() => {
    if (!profile?.tracks?.some((t) => t.skills?.length)) return
    update((p) => {
      const cur = sp(p)
      const extra = (p.tracks ?? []).flatMap((t) => t.skills ?? [])
      const seen = new Set(cur.have.map((x) => x.toLowerCase()))
      const add = extra.filter((x) => !seen.has(x.toLowerCase()) && seen.add(x.toLowerCase()))
      return { ...p, skillProfile: { ...cur, have: [...cur.have, ...add] }, tracks: (p.tracks ?? []).map((t) => ({ ...t, skills: [] })) }
    })
  }, [profile])
  const remove = (l: string) => update((p) => ({ ...p, skillProfile: { ...sp(p), have: sp(p).have.filter((x) => x !== l) } }))
  const add = (l: string) => {
    update((p) => ({ ...p, skillProfile: { ...sp(p), have: [...sp(p).have.filter((x) => x !== l), l] } }))
    setFresh(l)
    setQ('')
  }

  const by = new Map<string, string[]>()
  for (const l of have) {
    const t = themeOf(sk, l)
    by.set(t, [...(by.get(t) ?? []), l])
  }
  const freshTheme = fresh ? themeOf(sk, fresh) : null
  const isOpen = (t: string) => open[t] ?? t === freshTheme
  const hits = useMemo(() => {
    const n = q.trim().toLowerCase()
    if (n.length < 3) return []
    const hs = new Set(have)
    const out: string[] = []
    for (const l of sk.labels) {
      if (l.toLowerCase().includes(n) && !hs.has(l)) out.push(l)
      if (out.length >= 40) break
    }
    return out.sort((a, b) => a.length - b.length).slice(0, 8)
  }, [q, sk, have])

  return (
    <div className="skills-page">
      <section className="sk-profile">
        <div className="sk-head">
          <h3>Mon profil</h3>
          <span className="muted small grow">{have.length} compétences</span>
          <button className="link small" onClick={() => setOpen(Object.fromEntries(THEMES.map((t) => [t, true])))}>
            Tout déplier
          </button>
          <span className="muted">·</span>
          <button
            className="link small"
            onClick={() => {
              setOpen(Object.fromEntries(THEMES.map((t) => [t, false])))
              setFresh(null)
            }}
          >
            Tout replier
          </button>
        </div>
        <div className="sk-add">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ajouter une compétence (ex. planning, budget, stocks)" aria-label="Ajouter une compétence" />
          {hits.length > 0 && (
            <div className="rd-hits">
              {hits.map((h) => (
                <button key={h} onClick={() => add(h)}>
                  {h}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="sk-groups">
          {THEMES.filter((t) => by.has(t)).map((t) => (
            <div key={t} className="sk-group">
              <button className="sk-ghead" onClick={() => setOpen((o) => ({ ...o, [t]: !isOpen(t) }))}>
                <ChevronRight size={15} className={isOpen(t) ? 'open' : ''} />
                <span>{t}</span>
                <em>{by.get(t)!.length}</em>
              </button>
              {isOpen(t) && (
                <div className="sk-chips">
                  {by.get(t)!.map((l) => (
                    <span key={l} className={l === fresh ? 'fresh' : ''}>
                      {l}
                      <button aria-label="Retirer" title="Retirer de mon profil" onClick={() => remove(l)}>
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
          {!have.length && <p className="muted small">Valide des suggestions ou ajoute tes compétences ici.</p>}
        </div>
        <p className="muted small sk-foot">Ton profil colore le radar et fait ressortir les pistes. Il n'apparaît jamais tel quel sur un CV.</p>
      </section>
      <section className="sk-pending">
        <div className="sk-head">
          <h3>À valider</h3>
          <span className="muted small">compétences repérées dans tes CV, traduites en libellés France Travail</span>
        </div>
        {/* CV d'origine : replié sur une ligne (le choix en cours), déplié au clic */}
        {sources.length > 1 && (
          <div className={`sk-src${srcOpen ? ' open' : ''}`}>
            <button className="sk-src-cur" onClick={() => setSrcOpen((o) => !o)} aria-expanded={srcOpen} title="Filtrer par CV d'origine">
              <span className="muted">CV :</span>
              <strong>{src === 'all' ? 'tous' : src}</strong>
              <em>{src === 'all' ? pending.length : pending.filter((p) => p.source === src).length}</em>
              <ChevronRight size={14} className={srcOpen ? 'open' : ''} />
            </button>
            <div className="sk-src-fold">
              <div className="rd-chips">
                {[['all', `Tous (${pending.length})`] as const, ...sources.map((x) => [x, `${x} (${pending.filter((p) => p.source === x).length})`] as const)].map(([v, l]) => (
                  <button
                    key={v}
                    className={src === v ? 'on' : ''}
                    onClick={() => {
                      setSrc(v)
                      setSrcOpen(false)
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        <div className="sk-cards">
          {shown.slice(0, 30).map((s) => {
            const label = chosen[s.key] ?? s.label
            const alts = [s.label, ...s.alts].filter((a) => a !== label)
            return (
              <div key={s.key} className="sk-card">
                <div className="sk-body">
                  <span className="sk-quote">
                    « {s.quote} » <em>· {s.source}</em>
                  </span>
                  <strong className="sk-label">
                    <span>→</span>
                    {label}
                  </strong>
                  {alts.length > 0 && (
                    <div className="sk-alts">
                      <span>ou plutôt :</span>
                      {alts.map((a) => (
                        <button key={a} onClick={() => setChosen((c) => ({ ...c, [s.key]: a }))}>
                          {a}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="sk-acts">
                  <button className="btn ok" onClick={() => decide(s, 'ok')}>
                    ✓ Valider
                  </button>
                  <button className="btn" onClick={() => decide(s, 'no')}>
                    Écarter
                  </button>
                </div>
              </div>
            )
          })}
          {shown.length > 30 && <p className="muted small">+ {shown.length - 30} autres après celles-ci.</p>}
          {!pending.length && <p className="sk-empty">Tout est trié. Les compétences de tes prochains CV apparaîtront ici.</p>}
        </div>
        {last && (
          <div className="sk-undo">
            {last.kind === 'ok' ? 'Ajoutée à ton profil' : 'Écartée'} : {last.label.length > 50 ? `${last.label.slice(0, 48)}…` : last.label}
            <button onClick={undo}>Annuler</button>
          </div>
        )}
      </section>

    </div>
  )
}

/* ---------- Mes métiers : métiers visés et suggestions ---------- */

/** Ouvre Annonces filtré sur ce métier (annonces de la veille rattachées à ce métier). */
export function searchJobs(code: string, label: string) {
  sessionStorage.setItem('resume-jobs-metier', JSON.stringify({ code, label }))
  window.dispatchEvent(new CustomEvent('resume-jobs-metier', { detail: { code, label } }))
}

const RadarIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="5" />
    <path d="M12 12l6-6" />
  </svg>
)

function useStored<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : init
    } catch {
      return init
    }
  })
  const set = (x: T) => {
    setV(x)
    try {
      localStorage.setItem(key, JSON.stringify(x))
    } catch {
      /* stockage indisponible */
    }
  }
  return [v, set]
}

function Appellations({ code }: { code: string }) {
  const [list, setList] = useState<string[] | null>(null)
  useEffect(() => {
    loadFiche(code)
      .then((f) => setList(f.appellations.slice(0, 4).map((a) => genderForm(a, 'm'))))
      .catch(() => setList([]))
  }, [code])
  return (
    <div>
      <strong>Intitulés d'annonces</strong>
      {list === null ? <em>chargement...</em> : list.map((a) => <span key={a}>{a}</span>)}
    </div>
  )
}

function MyJobsTab({ sk, ix, onRadar }: { sk: RomeSkills; ix: RomeIndex; onRadar: (code: string) => void }) {
  const { profile, update } = useProfile()
  const docs = useDocs((s) => s.docs)
  const have = useMemo(() => profile?.skillProfile?.have ?? [], [profile])
  const covers = useMemo(() => makeCovers(sk, have), [sk, have])
  const addSkill = (l: string) => {
    update((p) => {
      const cur = sp(p)
      return cur.have.includes(l) ? p : { ...p, skillProfile: { ...cur, have: [...cur.have, l] } }
    })
    toast.ok(`« ${l} » ajoutée à tes compétences`)
  }
  // métiers exercés : expériences des CV (Réglages > Parcours, sinon intitulé rapproché du ROME), durée cumulée par métier
  const exercised = useMemo(() => {
    const pool = experiencePool(Object.values(docs).filter((d): d is ResumeDoc => d.kind === 'resume'))
    const by = new Map<string, Exercised>()
    for (const e of pool) {
      const code = profile?.experiences?.[e.key]?.rome ?? searchRome(ix, e.title, 1)[0]?.code
      if (!code || !sk.metiers[code]) continue
      const cur = by.get(code)
      by.set(code, { code, label: cur?.label ?? e.title, years: (cur?.years ?? 0) + e.months / 12 })
    }
    return [...by.values()]
  }, [docs, profile, ix, sk])
  const ranks = useMemo(() => rankJobs(sk, covers, exercised), [sk, covers, exercised])
  const byCode = useMemo(() => new Map(ranks.map((r) => [r.code, r])), [ranks])
  const best = useMemo(() => ranks.find((r) => !r.same)?.score ?? ranks[0]?.score ?? 1, [ranks])
  const tracks = profile?.tracks ?? []
  const codeOf = (t: string) => targetCode(ix, t)
  const romeoTick = useFeed((s) => s.feed?.romeo?.at)
  const visees = useMemo(() => new Set(tracks.flatMap((t) => t.targets.map(codeOf)).filter(Boolean) as string[]), [tracks, ix, romeoTick, profile?.targetRome]) // eslint-disable-line react-hooks/exhaustive-deps

  const [openVis, setOpenVis] = useStored('resume-mm-vis', true)
  const [closed, setClosed] = useStored<Record<string, boolean>>('resume-mm-tracks', {})
  const [sect, setSect] = useStored<number | null>('resume-mm-secteur', null)
  const [n, setN] = useStored('resume-mm-n', 10)
  const [hideExp, setHideExp] = useStored('resume-mm-hide-exp', false)
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [fixing, setFixing] = useState<string | null>(null)
  const [fq, setFq] = useState('')
  const fixHits = fixing && fq.trim().length >= 3 ? searchRome(ix, fq, 15) : []
  const choose = (target: string, code: string) => {
    update((p) => ({ ...p, targetRome: { ...(p.targetRome ?? {}), [titleKey(target)]: code } }))
    setFixing(null)
    setFq('')
  }
  const [q, setQ] = useState('')

  const addTarget = (trackId: string, name: string) =>
    update((p) => ({ ...p, tracks: (p.tracks ?? []).map((t) => (t.id === trackId && !t.targets.includes(name) ? { ...t, targets: [...t.targets, name] } : t)) }))
  const removeTarget = (trackId: string, name: string) =>
    update((p) => ({ ...p, tracks: (p.tracks ?? []).map((t) => (t.id === trackId ? { ...t, targets: t.targets.filter((x) => x !== name) } : t)) }))

  const why = (r?: JobRank) =>
    r ? `${r.cov.have}/${r.cov.total} compétences${r.same ? ` · exercé ${fmtYears(r.near!.years)}` : r.near ? ' · proche de ton expérience' : ''}` : 'aucune compétence en commun pour l’instant'

  const levels = tracks.flatMap((t) => t.targets.map((x) => byCode.get(codeOf(x) ?? '')).map((r) => (r ? fitLevel(r.score, best).label : 'Correct')))
  const count = (k: string) => levels.filter((x) => x === k).length
  const summary = `${levels.length} métier${levels.length > 1 ? 's' : ''}${levels.length ? ' · ' + (['Très bon', 'Bon', 'Correct'] as const).filter((k) => count(k)).map((k) => `${count(k)} ${k.toLowerCase()}`).join(', ') : ''}`

  // métiers dont la veille cherche les entreprises qui recrutent (La Bonne Boîte) : les visés, puis les meilleures suggestions
  useEffect(() => {
    if (!ranks.length) return
    const want = [...visees].filter((c) => sk.metiers[c])
    const top = want.length
    for (const r of ranks) {
      if (want.length >= top + 6) break
      if (!visees.has(r.code)) want.push(r.code)
    }
    const cur = (profile?.lbbRomes ?? []).map((x) => x.code)
    if (want.length && want.join(',') !== cur.join(','))
      update((p) => ({ ...p, lbbRomes: want.map((code) => ({ code, label: shortTitle(ix.metiers[code] ?? code) })) }))
  }, [ranks, visees]) // eslint-disable-line react-hooks/exhaustive-deps

  const suggestions = ranks.filter((r) => !visees.has(r.code) && !(hideExp && r.same) && (sect === null || (sk.ms[r.code] ?? []).includes(sect))).slice(0, n)
  const secteurs = (c: string) => (sk.ms[c] ?? []).slice(0, 2).map((i) => sk.secteurs[i]).join(' · ')
  const hits = adding && q.trim().length >= 3 ? searchRome(ix, q, 6) : []

  const Bar = ({ r }: { r?: JobRank }) => {
    const l = fitLevel(r?.score ?? 0, best)
    return (
      <span className="mm-fit">
        <span className="mm-bar">
          <span style={{ width: `${Math.max(8, Math.round(l.ratio * 100))}%`, background: l.color }} />
        </span>
        <span style={{ color: l.color }}>{l.label}</span>
      </span>
    )
  }

  const Vise = ({ code }: { code: string }) => {
    const name = shortTitle(ix.metiers[code] ?? code)
    const btn = (onClick?: () => void) => (
      <button className="mm-ic" title="Ajouter à mes métiers visés" aria-label="Ajouter à mes métiers visés" onClick={onClick}>
        <Star size={15} />
      </button>
    )
    if (!tracks.length) return btn(() => openSettings('profile'))
    if (tracks.length === 1)
      return btn(() => {
        addTarget(tracks[0].id, name)
        toast.ok(`« ${name} » ajouté à tes métiers visés`)
      })
    return (
      <Menu align="right" trigger={(t) => btn(t)}>
        {(close) =>
          tracks.map((t) => (
            <MenuItem
              key={t.id}
              onClick={() => {
                close()
                addTarget(t.id, name)
                toast.ok(`« ${name} » ajouté au profil ${t.name}`)
              }}
            >
              {t.name}
            </MenuItem>
          ))
        }
      </Menu>
    )
  }

  return (
    <div className="myjobs">
      <section className="mm-vis">
        <button className="mm-head" onClick={() => setOpenVis(!openVis)}>
          <ChevronRight size={18} className={openVis ? 'open' : ''} />
          <h3>
            <Star size={17} className="mm-star" /> Mes métiers visés
          </h3>
          <span className="muted small">{summary}</span>
        </button>
        {openVis &&
          (tracks.length ? (
            tracks.map((t) => (
              <div key={t.id} className="mm-track">
                <div className="mm-track-head">
                  <button className="mm-thead" onClick={() => setClosed({ ...closed, [t.id]: !closed[t.id] })}>
                    <ChevronRight size={14} className={closed[t.id] ? '' : 'open'} />
                    {t.name} <em>· {t.targets.length} métier{t.targets.length > 1 ? 's' : ''}</em>
                  </button>
                  <button
                    className="mm-add"
                    onClick={() => {
                      setAdding(adding === t.id ? null : t.id)
                      setQ('')
                    }}
                  >
                    + Ajouter un métier
                  </button>
                  {adding === t.id && (
                    <div className="mm-search">
                      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Intitulé du métier" aria-label="Intitulé du métier" />
                      {hits.length > 0 && (
                        <div className="rd-hits">
                          {hits.map((h) => (
                            <button
                              key={h.code}
                              onClick={() => {
                                addTarget(t.id, shortTitle(h.intitule))
                                setAdding(null)
                              }}
                            >
                              <strong>{shortTitle(h.intitule)}</strong>
                              {h.matches[0] && <span>{h.matches.slice(0, 2).join(' · ')}</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {!closed[t.id] && (
                  <div className="mm-cards">
                    {t.targets.map((x) => {
                      const code = codeOf(x)
                      const r = code ? byCode.get(code) : undefined
                      return (
                        <div key={x} className="mm-card">
                          <div className="mm-card-top">
                            <span className="mm-card-t">
                              <strong title={x}>{x}</strong>
                              <small>{code ? secteurs(code) || ix.metiers[code] : 'métier non reconnu dans le ROME'}</small>
                            </span>
                            {code && (
                              <button className="mm-ic" title="Voir sur le radar" aria-label="Voir sur le radar" onClick={() => onRadar(code)}>
                                <RadarIcon />
                              </button>
                            )}
                            {code && (
                              <button className="mm-ic" title="Voir les annonces de ce métier" aria-label="Voir les annonces de ce métier" onClick={() => searchJobs(code, x)}>
                                <Search size={15} />
                              </button>
                            )}
                            <button className="mm-ic on" title="Retirer de mes métiers visés" aria-label="Retirer de mes métiers visés" onClick={() => removeTarget(t.id, x)}>
                              <Star size={15} fill="currentColor" />
                            </button>
                          </div>
                          {(!code || normalize(shortTitle(ix.metiers[code])) !== normalize(x)) && (
                          <div className="mm-card-rome">
                            {code && <span title={`Métier France Travail retenu pour « ${x} »`}>→ {shortTitle(ix.metiers[code])}</span>}
                            <button
                              className="link small"
                              onClick={() => {
                                setFixing(fixing === `${t.id}|${x}` ? null : `${t.id}|${x}`)
                                setFq('')
                              }}
                            >
                              {code ? 'corriger' : 'choisir le métier'}
                            </button>
                          </div>
                          )}
                          {fixing === `${t.id}|${x}` && (
                            <div className="mm-search mm-fix">
                              <input autoFocus value={fq} onChange={(e) => setFq(e.target.value)} placeholder="Bon métier (ex. responsable production informatique)" aria-label="Bon métier" />
                              {fixHits.length > 0 && (
                                <div className="rd-hits">
                                  {fixHits.map((h) => (
                                    <button key={h.code} onClick={() => choose(x, h.code)}>
                                      <strong>{shortTitle(h.intitule)}</strong>
                                      {h.matches[0] && <span>{h.matches.slice(0, 2).join(' · ')}</span>}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                          <div className="mm-card-bottom">
                            <Bar r={r} />
                            <small>{why(r)}</small>
                          </div>
                        </div>
                      )
                    })}
                    {!t.targets.length && <p className="muted small">Aucun métier visé : ajoute-en ici ou depuis les suggestions (☆).</p>}
                  </div>
                )}
              </div>
            ))
          ) : (
            <div className="empty-state">
              <p>Tes métiers visés se rangent par profil de recherche (IT, management...).</p>
              <button className="btn primary" onClick={() => openSettings('profile')}>
                Créer un profil de recherche
              </button>
            </div>
          ))}
      </section>

      <section className="mm-sug">
        <div className="mm-sug-head">
          <div className="grow">
            <h3>Suggestions</h3>
            <span className="muted small">
              Métiers à découvrir selon tes compétences ({have.length}) et ton expérience. ☆ pour les viser.
            </span>
          </div>
          <select className="rd-select" value={sect ?? ''} onChange={(e) => setSect(e.target.value === '' ? null : Number(e.target.value))} aria-label="Secteur d'activité">
            <option value="">Tous les secteurs</option>
            {sk.secteurs
              .map((nm, i) => [nm, i] as const)
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([nm, i]) => (
                <option key={i} value={i}>
                  {nm}
                </option>
              ))}
          </select>
          <div className="mm-seg">
            <button className={n === 10 ? 'on' : ''} onClick={() => setN(10)}>
              Top 10
            </button>
            <button className={n === 20 ? 'on' : ''} onClick={() => setN(20)}>
              Top 20
            </button>
          </div>
          <button className={`mm-tog${hideExp ? ' on' : ''}`} onClick={() => setHideExp(!hideExp)}>
            {hideExp ? '✓ Métiers exercés masqués' : 'Masquer mes métiers exercés'}
          </button>
        </div>
        {!have.length && <p className="notice">Valide tes compétences (onglet Mes compétences) pour des suggestions fiables.</p>}
        {suggestions.map((r, i) => {
          const name = shortTitle(ix.metiers[r.code] ?? r.code)
          const isOpen = open === r.code
          const ids = sk.metiers[r.code] ?? []
          const yes = ids.filter((x) => covers(x)).map((x) => sk.labels[x])
          const no = ids.filter((x) => !covers(x)).map((x) => sk.labels[x])
          return (
            <div key={r.code} className={`mm-row${isOpen ? ' open' : ''}`}>
              <div className="mm-row-main" onClick={() => setOpen(isOpen ? null : r.code)}>
                <span className="mm-rank">{i + 1}</span>
                <span className="mm-card-t">
                  <strong>{name}</strong>
                  <small>{secteurs(r.code)}</small>
                </span>
                <Bar r={r} />
                <span className="mm-why">
                  <span className="mm-chip ok">
                    {r.cov.have} compétences sur {r.cov.total}
                  </span>
                  {r.same ? (
                    <span className="mm-chip exp">déjà exercé ({fmtYears(r.near!.years)})</span>
                  ) : r.near ? (
                    <span className="mm-chip exp">proche de : {r.near.label}</span>
                  ) : null}
                </span>
                <span className="mm-acts" onClick={(e) => e.stopPropagation()}>
                  <button className="mm-ic box" title="Voir sur le radar" aria-label="Voir sur le radar" onClick={() => onRadar(r.code)}>
                    <RadarIcon />
                  </button>
                  <button className="mm-ic box" title="Voir les annonces de ce métier" aria-label="Voir les annonces de ce métier" onClick={() => searchJobs(r.code, name)}>
                    <Search size={15} />
                  </button>
                  <Vise code={r.code} />
                </span>
              </div>
              {isOpen && (
                <div className="mm-detail">
                  <Appellations code={r.code} />
                  <div>
                    <strong className="rd-yes">✓ Tu as ({yes.length})</strong>
                    <SkList items={yes} kind="yes" lim={6} />
                  </div>
                  <div>
                    <strong className="rd-no">À acquérir ou à cocher ({no.length})</strong>
                    <SkList items={no} kind="no" lim={6} onAdd={addSkill} />
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </section>
    </div>
  )
}

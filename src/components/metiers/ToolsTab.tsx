import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Plus } from 'lucide-react'
import { useDocs } from '../../store/documents'
import { useFeed } from '../../store/feed'
import { FAMILIES, LEVELS, candidatesIn, familyOf, toolOf, toolsIn, type ToolEntry, type ToolLevel } from '../../lib/tools'
import { toast } from '../ui'

const ORDER: ToolLevel[] = [3, 2, 1, 0]
const COLOR = ['var(--mo-l0)', 'var(--mo-l1)', 'var(--mo-l2)', 'var(--mo-l3)']
const DIVERS = 'Divers'

/**
 * Mes outils : niveau de maîtrise par outil technique (Expert, Intermédiaire, Débutant, Non).
 * Il alimente le critère « Technicité » de la note des annonces.
 */
export function ToolsTab() {
  const profile = useDocs((s) => s.watch.profile)
  const setProfile = useDocs((s) => s.setProfile)
  const watch = useDocs((s) => s.watch)
  const feed = useFeed((s) => s.feed)
  const tools = useMemo(() => profile?.tools ?? {}, [profile?.tools])

  const save = (next: Record<string, ToolEntry>) => profile && setProfile({ ...profile, tools: next })
  const setLevel = (names: string[], level: ToolLevel) => {
    const next = { ...tools }
    for (const n of names) next[n] = { ...next[n], level, at: Date.now() }
    save(next)
  }

  // première visite : les outils déjà présents dans Mon profil sont pré-classés « Intermédiaire »
  useEffect(() => {
    if (!profile || profile.tools) return
    const seed: Record<string, ToolEntry> = {}
    for (const h of profile.skillProfile?.have ?? []) {
      const t = toolOf(h)
      if (t && !seed[t[0]]) seed[t[0]] = { level: 2, at: Date.now() }
    }
    setProfile({ ...profile, tools: seed })
  }, [profile, setProfile])

  // outils cités dans les annonces de la veille (hors annonces supprimées), avec le nombre d'annonces
  const seen = useMemo(() => {
    const custom = Object.entries(tools)
      .filter(([, t]) => t.custom && t.family)
      .map(([name, t]) => ({ name, family: t.family! }))
    const items = [...(feed?.items ?? []), ...(watch.manual ?? [])].filter((i) => watch.marks[i.id]?.s !== 'deleted')
    const n: Record<string, number> = {}
    const texts = watch.texts ?? {}
    for (const i of items) for (const t of toolsIn(i.title, texts[i.id] ?? i.fullText ?? i.description ?? '', custom)) n[t.name] = (n[t.name] ?? 0) + 1
    return n
  }, [feed, watch.manual, watch.marks, watch.texts, tools])

  // noms d'outils hors référentiel repérés dans les annonces (à confirmer : « ce n'est pas un outil » les écarte)
  const ignored = useMemo(() => new Set((profile?.toolsIgnored ?? []).map((x) => x.toLowerCase())), [profile?.toolsIgnored])
  const found = useMemo(() => {
    const items = [...(feed?.items ?? []), ...(watch.manual ?? [])].filter((i) => watch.marks[i.id]?.s !== 'deleted')
    const texts = watch.texts ?? {}
    const n: Record<string, number> = {}
    for (const i of items) for (const c of candidatesIn(i.title, texts[i.id] ?? i.fullText ?? '', i.company)) n[c] = (n[c] ?? 0) + 1
    return Object.entries(n)
      .filter(([c]) => !tools[c] && !ignored.has(c.toLowerCase()))
      .sort((a, b) => b[1] - a[1])
  }, [feed, watch.manual, watch.marks, watch.texts, tools, ignored])
  const adopt = (name: string, level: ToolLevel | null) => {
    if (!profile) return
    if (level === null) setProfile({ ...profile, toolsIgnored: [...(profile.toolsIgnored ?? []), name] })
    else setProfile({ ...profile, tools: { ...tools, [name]: { level, family: familyOf(name)?.family ?? DIVERS, custom: true, at: Date.now() } } })
  }

  // familles : référentiel, puis familles perso, puis Divers
  const families = useMemo(() => {
    const base = FAMILIES.map(([f, ts]) => [f, ts.map(([name]) => name)] as [string, string[]])
    const known = new Set(base.flatMap(([, ns]) => ns))
    const extra = new Map<string, string[]>()
    for (const [name, t] of Object.entries(tools)) {
      if (known.has(name)) continue
      const f = t.family || DIVERS
      const hit = base.find(([b]) => b === f)
      if (hit) hit[1].push(name)
      else extra.set(f, [...(extra.get(f) ?? []), name])
    }
    const perso = [...extra.entries()].sort(([a], [b]) => (a === DIVERS ? 1 : b === DIVERS ? -1 : a.localeCompare(b)))
    return [...base, ...perso]
  }, [tools])
  const persoFams = new Set(families.filter(([, ns]) => ns.some((n) => tools[n]?.custom)).map(([f]) => f))

  const [onlySeen, setOnlySeen] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [picking, setPicking] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [gone, setGone] = useState<string | null>(null)
  const all = families.flatMap(([, ns]) => ns)
  const classed = all.filter((n) => tools[n]?.level !== undefined).length
  const todo = Object.keys(seen)
    .filter((n) => tools[n]?.level === undefined)
    .sort((a, b) => seen[b] - seen[a])

  // ajout manuel, famille suggérée d'après le nom
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [fam, setFam] = useState<string>('')
  const [newFam, setNewFam] = useState('')
  const [suggested, setSuggested] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const g = name.trim() ? familyOf(name) : undefined
    setFam(g?.family ?? DIVERS)
    setSuggested(!!g)
  }, [name])
  const add = () => {
    const raw = name.trim()
    if (!raw) return
    const ref = toolOf(raw)
    const n = ref?.[0] ?? raw
    const f = fam === '__new' ? newFam.trim() || DIVERS : fam
    if (tools[n]) {
      toast.info(`« ${n} » est déjà dans tes outils (${f})`)
    } else save({ ...tools, [n]: { family: f, custom: !ref, at: Date.now() } })
    setOpen((o) => new Set(o).add(ref?.[1] ?? f))
    setPicking(n)
    setName('')
    setNewFam('')
    setAdding(false)
  }

  const famList = [...FAMILIES.map(([f]) => f), ...[...persoFams].filter((f) => !FAMILIES.some(([b]) => b === f) && f !== DIVERS)]

  return (
    <div className="mo">
      <section className="mo-main">
        <div className="mo-head">
          <h3>Mes outils</h3>
          <span className="muted small">
            {classed} classés sur {all.length}
          </span>
          <div className="mo-acts">
            <button type="button" className={`mo-pill${onlySeen ? ' on' : ''}`} onClick={() => setOnlySeen((v) => !v)} title="Masquer les outils jamais cités dans tes annonces">
              Rencontrés seulement
            </button>
            <button
              type="button"
              className={`mo-pill${adding ? ' on' : ''}`}
              onClick={() => {
                setAdding((v) => !v)
                setTimeout(() => nameRef.current?.focus(), 50)
              }}
            >
              <Plus size={13} /> Ajouter un outil
            </button>
          </div>
        </div>
        <div className={`mo-fold${adding ? ' open' : ''}`}>
          <div>
            <form
              className="mo-add"
              onSubmit={(e) => {
                e.preventDefault()
                add()
              }}
            >
              <input ref={nameRef} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de l'outil (ex. Gest'Hand, Windows 11)" />
              <label className="mo-fam">
                <select className="input" value={fam} onChange={(e) => setFam(e.target.value)}>
                  {famList.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                  <option value="__new">＋ Nouvelle famille…</option>
                  <option value={DIVERS}>Divers (hors familles)</option>
                </select>
                
              </label>
              {suggested && fam !== '__new' && name.trim() && <em className="mo-sug">famille suggérée</em>}
              {fam === '__new' && <input className="input mo-newfam" value={newFam} onChange={(e) => setNewFam(e.target.value)} placeholder="Nom de la famille (ex. Logiciels associatifs)" />}
              <button type="submit" className="btn primary sm" disabled={!name.trim()}>
                Ajouter
              </button>
            </form>
          </div>
        </div>

        <div className="mo-fams">
          {families.map(([f, names]) => {
            const list = names.filter((n) => !onlySeen || seen[n] || tools[n]?.custom)
            if (!list.length) return null
            const L = list.length
            const c = (k: ToolLevel) => list.filter((n) => tools[n]?.level === k).length
            const isOpen = open.has(f)
            return (
              <div key={f} className={`mo-famrow${isOpen ? ' open' : ''}`}>
                <div
                  className="mo-fh"
                  role="button"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  onClick={() => {
                    setOpen((o) => {
                      const n = new Set(o)
                      if (n.has(f)) n.delete(f)
                      else n.add(f)
                      return n
                    })
                    setPicking(null)
                  }}
                  onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLElement).click()}
                >
                  <ChevronRight size={14} className="mo-chev" />
                  <b>{f}</b>
                  <span className="muted small">{L}</span>
                  {persoFams.has(f) && <span className="mo-mine">ajout perso</span>}
                  <span className="mo-dist" aria-hidden="true">
                    {ORDER.map((k) => (
                      <i key={k} style={{ width: `${(c(k) / L) * 100}%`, background: COLOR[k] }} />
                    ))}
                  </span>
                  <span className="mo-bulk" onClick={(e) => e.stopPropagation()}>
                    <span>{list.some((n) => tools[n]?.level !== undefined) && list.some((n) => tools[n]?.level === undefined) ? 'les autres :' : 'tout :'}</span>
                    {ORDER.map((k) => (
                      <button
                        key={k}
                        type="button"
                        style={{ background: COLOR[k] }}
                        title={list.some((n) => tools[n]?.level !== undefined) && list.some((n) => tools[n]?.level === undefined) ? `Les outils non notés : ${LEVELS[k]}` : `Toute la famille : ${LEVELS[k]}`}
                        aria-label={`Toute la famille ${f} : ${LEVELS[k]}`}
                        onClick={() => {
                          // déjà des outils notés dans la famille : seuls les autres prennent ce niveau
                          const rest = list.filter((n) => tools[n]?.level === undefined)
                          const target = rest.length && rest.length < L ? rest : list
                          setLevel(target, k)
                          toast.ok(target.length < L ? `${f} : les ${target.length} outil${target.length > 1 ? 's' : ''} non notés passent en « ${LEVELS[k]} »` : `${f} : ${L} outil${L > 1 ? 's' : ''} en « ${LEVELS[k]} »`)
                        }}
                      />
                    ))}
                  </span>
                </div>
                <div className="mo-fold">
                  <div>
                    <div className="mo-chips">
                      {list.map((n, j) =>
                        picking === n ? (
                          <span key={n} className="mo-t picking" data-l={tools[n]?.level ?? ''}>
                            <span className="mo-tn">{n}</span>
                            {ORDER.map((k, x) => (
                              <button
                                key={k}
                                type="button"
                                className={`mo-lv${tools[n]?.level === k ? ' cur' : ''}`}
                                data-v={k}
                                style={{ animationDelay: `${x * 35}ms` }}
                                onClick={() => {
                                  setLevel([n], k)
                                  setPicking(null)
                                }}
                              >
                                {LEVELS[k]}
                              </button>
                            ))}
                          </span>
                        ) : (
                          <button key={n} type="button" className="mo-t" data-l={tools[n]?.level ?? ''} style={{ animationDelay: `${Math.min(j, 20) * 15}ms` }} onClick={() => setPicking(n)} title={`${tools[n]?.level === undefined ? 'Non classé' : LEVELS[tools[n]!.level!]}${seen[n] ? ` · cité dans ${seen[n]} annonce${seen[n] > 1 ? 's' : ''}` : ''}`}>
                            <i />
                            {n}
                            {seen[n] ? <sup>{seen[n]}</sup> : null}
                          </button>
                        ),
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <aside className="mo-side">
        <div className="mo-head">
          <h3>À classer</h3>
          <span key={todo.length} className="mo-cnt">
            {todo.length}
          </span>
        </div>
        <p className="muted small">Outils cités dans tes annonces, les plus fréquents d'abord.</p>
        {todo.length === 0 && <p className="muted small">Tout est classé.</p>}
        {todo.slice(0, more ? 12 : 3).map((n, j) => (
          <div key={n} className={`mo-q${gone === n ? ' gone' : ''}`} style={{ animationDelay: `${j * 50}ms` }}>
            <b>{n}</b>
            <em>
              {seen[n]} annonce{seen[n] > 1 ? 's' : ''} · {toolOf(n)?.[1] ?? tools[n]?.family ?? DIVERS}
            </em>
            <div className="mo-qlv">
              {ORDER.map((k) => (
                <button
                  key={k}
                  type="button"
                  data-v={k}
                  onClick={() => {
                    setGone(n)
                    setTimeout(() => {
                      setLevel([n], k)
                      setGone(null)
                    }, 300)
                  }}
                >
                  {LEVELS[k]}
                </button>
              ))}
            </div>
          </div>
        ))}
        {todo.length > 3 && (
          <button type="button" className="mo-pill mo-more" onClick={() => setMore((v) => !v)}>
            {more ? 'Moins' : `Voir les ${Math.min(todo.length, 12) - 3} suivants`}
          </button>
        )}
        {found.length > 0 && (
          <div className="mo-new">
            <div className="mo-head">
              <h3>Nouveaux outils repérés</h3>
              <span className="mo-cnt">{found.length}</span>
            </div>
            <p className="muted small">Noms absents du référentiel, cités dans tes annonces près de « outils », « logiciels », « maîtrise de »... À confirmer.</p>
            {found.slice(0, 4).map(([c, k], j) => (
              <div key={c} className={`mo-q${gone === c ? ' gone' : ''}`} style={{ animationDelay: `${j * 50}ms` }}>
                <b>{c}</b>
                <em>
                  {k} annonce{k > 1 ? 's' : ''} · {familyOf(c)?.family ?? DIVERS}
                </em>
                <div className="mo-qlv">
                  {ORDER.map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      data-v={lv}
                      onClick={() => {
                        setGone(c)
                        setTimeout(() => {
                          adopt(c, lv)
                          setGone(null)
                        }, 300)
                      }}
                    >
                      {LEVELS[lv]}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="mo-not"
                  onClick={() => {
                    setGone(c)
                    setTimeout(() => {
                      adopt(c, null)
                      setGone(null)
                    }, 300)
                  }}
                >
                  Ce n'est pas un outil
                </button>
              </div>
            ))}
          </div>
        )}
        <p className="muted small mo-note">Chaque niveau recalcule la « Technicité » des annonces : Expert compte 100 %, Intermédiaire 75 %, Débutant 40 %, Non 0. Une annonce qui exige surtout des outils que tu ne pratiques pas passe en Hors critères.</p>
      </aside>
    </div>
  )
}

import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, ArrowLeftRight, Check, CheckCircle2, ChevronDown, FileText, Info, Link2, PenLine, Plus, RotateCcw, ScanSearch, ScanText, WandSparkles, XCircle } from 'lucide-react'
import type { JobTarget, Offer, ResumeDoc } from '../../types'
import { JOB_STATUS, logoUrl, newOffer } from '../../lib/offers'
import { useCompanyDomain } from '../../lib/companyDomain'
import { useDocs, useOffer } from '../../store/documents'
import { OfferFields } from '../OfferFields'
import { matchKeywords, overallScore, parseScore, runChecks, cvStems, type CheckStatus } from '../../lib/ats'
import { isRomeCode, loadFiche, loadRomeIndex, searchRome, type RomeHit, type RomeIndex } from '../../lib/rome'
import { resumeToText } from '../../lib/export'
import { Modal, TextInput } from '../ui'
import { useCountUp } from '../../lib/useCountUp'

const STATUS_ICON: Record<CheckStatus, ReactNode> = {
  ok: <CheckCircle2 size={16} className="st-ok" />,
  warn: <AlertTriangle size={16} className="st-warn" />,
  error: <XCircle size={16} className="st-error" />,
  info: <Info size={16} className="st-info" />,
}

function Gauge({ value: target, label, sub, open, onClick, title, chevron = true }: { value: number; label: string; sub?: ReactNode; open?: boolean; onClick?: () => void; title?: string; chevron?: boolean }) {
  const value = useCountUp(target) ?? target
  const r = 34
  const c = 2 * Math.PI * r
  const color = value >= 75 ? 'var(--ok)' : value >= 50 ? 'var(--warn)' : 'var(--error)'
  const body = (
    <>
      <svg width="86" height="86" viewBox="0 0 86 86">
        <circle cx="43" cy="43" r={r} fill="none" stroke="var(--line)" strokeWidth="8" />
        <circle cx="43" cy="43" r={r} fill="none" stroke={color} strokeWidth="8" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} strokeLinecap="round" transform="rotate(-90 43 43)" />
        <text x="43" y="49" textAnchor="middle" fontSize="20" fontWeight="700" fill="currentColor">
          {value}
        </text>
      </svg>
      <span className="gauge-label">
        {label}
        {onClick && chevron && <ChevronDown size={12} className="gauge-chev" />}
      </span>
      {sub && <span className="gauge-sub">{sub}</span>}
    </>
  )
  return onClick ? (
    <button type="button" className={`gauge clickable${open ? ' open' : ''}`} onClick={onClick} aria-expanded={open} title={title}>
      {body}
    </button>
  ) : (
    <div className="gauge" title={title}>
      {body}
    </div>
  )
}

/** Volet qui se déplie en douceur (hauteur animée). */
function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={`fold${open ? ' open' : ''}`} aria-hidden={!open}>
      <div className="fold-in">{children}</div>
    </div>
  )
}

interface Props {
  /** CV, avec `job` = offre rattachée */
  doc: ResumeDoc
  pages: number
  onLink: (offerId: string | undefined) => void
  onDeep: (action: 'ats' | 'tailor', missing: string[]) => void
  onImportLink: () => void
}

const fmtDate = (t?: number) => (t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export function OfferLogo({ offer, size = 28 }: { offer: Offer; size?: number }) {
  const [broken, setBroken] = useState(false)
  // sans logo ni site renseigné : le site officiel retrouvé d'après le nom de l'entreprise
  const auto = useCompanyDomain(offer.logo || offer.website ? undefined : offer.company)
  const src = logoUrl(offer) ?? (auto ? logoUrl({ website: auto }) : undefined)
  const letter = (offer.company || offer.title || '?').trim().charAt(0).toUpperCase()
  return src && !broken ? (
    <img className="offer-logo" src={src} alt="" width={size} height={size} onError={() => setBroken(true)} />
  ) : (
    <span className="offer-logo fallback" style={{ width: size, height: size, fontSize: size * 0.45 }}>
      {letter}
    </span>
  )
}

function OffersList({ doc, onLink, onImportLink }: Pick<Props, 'doc' | 'onLink' | 'onImportLink'>) {
  const offersMap = useDocs((s) => s.offers)
  const saveOffer = useDocs((s) => s.saveOffer)
  const offers = useMemo(() => Object.values(offersMap).sort((a, b) => b.createdAt - a.createdAt), [offersMap])
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? offers : offers.slice(0, 5)
  return (
    <section className="style-group">
      <div className="offers-head">
        <h3>Offre rattachée à ce CV</h3>
        <div className="row-gap">
          <button className="btn sm" onClick={onImportLink} title="Lire une annonce depuis son lien, avec Claude">
            <Link2 size={14} /> Depuis un lien
          </button>
          <button
            className="btn sm"
            onClick={() => {
              const o = newOffer()
              saveOffer(o)
              onLink(o.id)
            }}
          >
            <Plus size={14} /> Nouvelle
          </button>
        </div>
      </div>
      {offers.length === 0 ? (
        <p className="muted small">Aucune offre pour l'instant. Créez-en une ou collez son lien : elle sera visible dans l'onglet « Candidatures » de l'accueil, avec ce CV et la lettre associée.</p>
      ) : (
        <ul className="offers">
          {shown.map((j) => {
            const linked = j.id === doc.offerId
            const score = j.scores?.[doc.id]
            return (
              <li key={j.id} className={linked ? 'on' : ''} onClick={() => onLink(linked ? undefined : j.id)} title={linked ? 'Cliquer pour détacher ce CV de l\'offre' : 'Rattacher ce CV à cette offre'}>
                <OfferLogo offer={j} size={24} />
                <div className="offer-main">
                  <strong>{j.title || 'Offre sans titre'}</strong>
                  <span>{[j.company, fmtDate(j.createdAt)].filter(Boolean).join(' · ')}</span>
                </div>
                <span className={`offer-status st-${j.status ?? 'todo'}`}>{JOB_STATUS[j.status ?? 'todo']}</span>
                {score !== undefined && <span className={`offer-score ${score >= 75 ? 'good' : score >= 55 ? 'mid' : 'low'}`}>{score}</span>}
                {linked && <Check size={15} className="st-ok" />}
              </li>
            )
          })}
        </ul>
      )}
      {offers.length > 5 && (
        <button className="btn ghost sm self-start" onClick={() => setShowAll((v) => !v)}>
          {showAll ? 'Afficher moins' : `Afficher les ${offers.length} offres`}
        </button>
      )}
    </section>
  )
}

/** Score ATS du CV, recalculé à chaque modification et enregistré sur l'offre rattachée. */
export function useAtsScore(doc0: ResumeDoc, pages: number) {
  // le calcul suit la saisie sans la ralentir
  const doc = useDeferredValue(doc0)
  const saveOffer = useDocs((s) => s.saveOffer)
  const offer = useOffer(doc.offerId)
  const job: JobTarget = offer ?? {}
  const cvText = useMemo(() => resumeToText(doc), [doc])
  const extras = useMemo(() => job.extra ?? [], [job.extra])
  // mots déjà masqués dans au moins deux autres candidatures : masqués d'office ici
  const allOffers = useDocs((s) => s.offers)
  const learned = useMemo(() => {
    const n = new Map<string, number>()
    for (const o of Object.values(allOffers)) if (o.id !== offer?.id) for (const k of new Set(o.ignored ?? [])) n.set(k, (n.get(k) ?? 0) + 1)
    return [...n].filter(([k, c]) => c >= 2 && !(job.kept ?? []).includes(k)).map(([k]) => k)
  }, [allOffers, offer?.id, job.kept])
  const match = useMemo(
    () => (job.description?.trim() ? matchKeywords(cvText, job.description, job.ignored ?? [], extras, { company: job.company, location: offer?.location, learned }) : null),
    [cvText, job.description, job.ignored, extras, job.company, offer?.location, learned],
  )
  const checks = useMemo(() => runChecks(doc, pages), [doc, pages])
  const score = overallScore(match, checks)
  useEffect(() => {
    if (offer && match && offer.scores?.[doc.id] !== score) saveOffer({ ...offer, scores: { ...offer.scores, [doc.id]: score } })
  }, [score, match, offer, doc.id, saveOffer])
  return { match, checks, score, cvText }
}

export function AtsPanel({ doc, pages, onLink, onDeep, onImportLink }: Props) {
  const saveOffer = useDocs((s) => s.saveOffer)
  const offer = useOffer(doc.offerId)
  const job: JobTarget = offer ?? {}
  const setJob = (j: JobTarget) => offer && saveOffer({ ...offer, ...j })
  const [extra, setExtra] = useState('')
  const [showText, setShowText] = useState(false)
  const readRef = useRef<HTMLElement>(null)
  const { match, checks, score, cvText } = useAtsScore(doc, pages)
  const extras = useMemo(() => job.extra ?? [], [job.extra])
  const atsChecks = checks.filter((c) => c.kind === 'ats')
  const writing = checks.filter((c) => c.kind === 'redaction')
  const readability = parseScore(checks)
  const missing = match?.keywords.filter((k) => k.match === 'none' || k.match === 'partial') ?? []
  const found = match?.keywords.filter((k) => k.match === 'full' || k.match === 'near') ?? []
  const ignored = job.ignored ?? []


  const toggleIgnore = (key: string) => setJob({ ignored: ignored.includes(key) ? ignored.filter((k) => k !== key) : [...ignored, key] })
  const addExtra = () => {
    const v = extra.trim()
    if (!v || !cvStems(v).length) return
    setJob({ extra: [...extras, v] })
    setExtra('')
  }

  const [open, setOpenState] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('resume-ats-open') ?? '{}')
    } catch {
      return {}
    }
  })
  const toggle = (k: string) =>
    setOpenState((o) => {
      const n = { ...o, [k]: !o[k] }
      try {
        localStorage.setItem('resume-ats-open', JSON.stringify(n))
      } catch {
        /* ignore */
      }
      return n
    })
  const warnN = atsChecks.filter((c) => c.status === 'warn' || c.status === 'error').length
  const writeN = writing.filter((c) => c.status === 'warn' || c.status === 'error').length
  const noText = !job.description?.trim()

  return (
    <div className="panel-content ats-panel">
      {/* l'offre, en une ligne : ses informations et le choix d'une autre offre se déplient au clic */}
      <section className="style-group ats-offer">
        <div className="ats-offer-bar">
          {offer ? (
            <>
              <OfferLogo offer={offer} size={30} />
              <div className="offer-main">
                <strong title={offer.title}>{offer.title || 'Offre sans titre'}</strong>
                <span>{[offer.company, JOB_STATUS[offer.status ?? 'todo']].filter(Boolean).join(' · ')}</span>
              </div>
            </>
          ) : (
            <div className="offer-main">
              <strong>Aucune offre rattachée</strong>
              <span>Rattachez-en une pour mesurer les mots-clés</span>
            </div>
          )}
          {offer && (
            <button className={`ats-ic${open.offer ? ' on' : ''}`} onClick={() => toggle('offer')} aria-expanded={!!open.offer} title="L'annonce : intitulé, entreprise, texte" aria-label="Voir l'annonce">
              <FileText size={16} />
            </button>
          )}
          <button className={`ats-ic${open.offers || !offer ? ' on' : ''}`} onClick={() => toggle('offers')} aria-expanded={!!open.offers || !offer} title="Rattacher ce CV à une autre offre" aria-label="Changer d'offre">
            <ArrowLeftRight size={16} />
          </button>
        </div>
        {offer && (
          <Fold open={!!open.offer}>
            <OfferFields key={offer.id} offer={offer} onChange={(o) => saveOffer(o)} compact />
          </Fold>
        )}
        <Fold open={!!open.offers || !offer}>
          <OffersList doc={doc} onLink={onLink} onImportLink={onImportLink} />
        </Fold>
      </section>

      {/* l'essentiel : les trois notes et les deux actions Claude ; chaque note déplie son détail */}
      <section className="style-group ats-core">
        <div className="ats-scores">
          <Gauge value={score} label="Global" title="Score global : 75 % mots-clés, 25 % lisibilité" sub={<span className="muted">75 / 25</span>} />
          {match && (
            <Gauge
              value={match.score}
              label="Mots-clés"
              sub={
                <>
                  {match.matched}/{match.total}
                  {missing.length > 0 && <em className="gs-miss">−{missing.length}</em>}
                </>
              }
              title="Mots-clés de l'offre retrouvés dans le CV (détail juste en dessous)"
            />
          )}
          <Gauge
            value={readability}
            label="Lisibilité"
            sub={warnN ? <em className="gs-warn">{warnN} à revoir</em> : <span className="st-ok">tout bon</span>}
            chevron={false}
            onClick={() => {
              // déplie l'encart Lisibilité et y descend en douceur
              if (!open.read) toggle('read')
              setTimeout(() => readRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
            }}
            title="Contrôles de lecture par les logiciels de recrutement : cliquer pour aller au détail"
          />
          <div className="ats-actions">
            <button className="ats-claude" onClick={() => onDeep('ats', missing.map((k) => k.label))} disabled={noText} title={noText ? "Analyse approfondie avec Claude : il faut le texte de l'annonce" : 'Analyse approfondie avec Claude'} aria-label="Analyse approfondie avec Claude">
              <ScanSearch size={19} />
            </button>
            <button className="ats-claude ghost" onClick={() => onDeep('tailor', missing.map((k) => k.label))} disabled={noText} title={noText ? "Adapter le CV avec Claude : il faut le texte de l'annonce" : 'Adapter le CV à l’offre avec Claude'} aria-label="Adapter le CV avec Claude">
              <WandSparkles size={19} />
            </button>
            <button className="ats-claude plain" onClick={() => setShowText(true)} title="Voir le texte tel qu'un ATS le lit" aria-label="Voir le texte lu par un ATS">
              <ScanText size={19} />
            </button>
          </div>
        </div>
        {!match && <p className="muted small">Collez le texte d'une offre pour mesurer la correspondance des mots-clés.</p>}
      </section>

      {/* mots-clés : toujours affichés, c'est le cœur du travail sur le CV */}
      {match && (
        <>
          <section className="style-group">
            <h3>Mots-clés manquants ({missing.length})</h3>
            <p className="muted small">Ajoutez-les là où ils sont exacts (compétences, puces, résumé). Cliquez sur un mot-clé non pertinent pour l'ignorer.</p>
            <div className="kw-list">
              {missing.map((k) => (
                <button key={k.key} className={`kw ${k.match === 'partial' ? 'partial' : 'missing'}${k.zone ? ' ctx' : ''}`} onClick={() => toggleIgnore(k.key)} title={`${k.match === 'partial' ? 'Partiellement présent (une partie des mots).' : 'Absent du CV.'}${k.zone ? " Vient de la présentation de l'entreprise : compte peu dans le score." : ''} Cliquer pour ignorer.`}>
                  {k.label}
                  {k.freq > 1 && <em>×{k.freq}</em>}
                </button>
              ))}
              {!missing.length && <span className="muted small">Aucun, bravo.</span>}
            </div>
            <h3>Mots-clés présents ({found.length})</h3>
            <div className="kw-list">
              {found.map((k) => (
                <button key={k.key} className={`kw found${k.match === 'near' ? ' near' : ''}`} onClick={() => toggleIgnore(k.key)} title={k.match === 'near' ? 'Présent sous une forme proche (autre ordre ou autre forme du mot). Cliquer pour ignorer.' : `${k.inCv} occurrence(s) dans le CV. Cliquer pour ignorer.`}>
                  {k.match === 'near' && '≈ '}
                  {k.label}
                  {k.match === 'full' && <em>{k.inCv}</em>}
                </button>
              ))}
            </div>
            <div className="row-gap">
              <TextInput value={extra} onChange={setExtra} placeholder="Ajouter un mot-clé à suivre" />
              <button className="btn sm" onClick={addExtra}>
                <Plus size={14} />
              </button>
            </div>
            {(job.description ?? '').length < 1500 && (
              <RomeKeywords
                title={job.title ?? offer?.title ?? ''}
                code={offer?.romeCode}
                have={new Set([...match.keywords.map((k) => k.key), ...extras.map((e) => cvStems(e).join(' '))])}
                onAdd={(ks, codes) =>
                  setJob({
                    extra: [...extras, ...ks.filter((k) => !extras.includes(k))],
                    romeExtra: [...new Set([...(job.romeExtra ?? []), ...ks])],
                    romeCodes: [...new Set([...(job.romeCodes ?? []), ...codes])],
                  })
                }
              />
            )}
            {match.auto.length > 0 && (
              <p className="muted small kw-auto">
                Masqués d'office, car vous les avez masqués dans d'autres candidatures :{' '}
                {match.auto.map((k) => (
                  <button key={k.key} className="kw ghost" onClick={() => setJob({ kept: [...(job.kept ?? []), k.key] })} title="Réafficher ce mot-clé pour cette candidature">
                    {k.label}
                  </button>
                ))}
              </p>
            )}
            {ignored.length > 0 && (
              <button className="btn ghost sm self-start" onClick={() => setJob({ ignored: [] })}>
                <RotateCcw size={14} /> Rétablir {ignored.length} mot(s)-clé(s) ignoré(s)
              </button>
            )}
          </section>
        </>
      )}

      {/* bilan de fin de rédaction : lisibilité (comptée) et conseils (non comptés) ; les points à revoir restent visibles, repliés */}
      <section className="style-group ats-tips" ref={readRef}>
        <button className={`ats-fold-btn${open.read ? ' open' : ''}`} onClick={() => toggle('read')} aria-expanded={!!open.read}>
          <ScanText size={15} />
          <span>Lisibilité par les ATS</span>
          <span className="muted small">comptée dans le score</span>
          {warnN > 0 ? <em className="gs-warn">{warnN} à revoir</em> : <span className="st-ok small">tout bon</span>}
          <ChevronDown size={14} className="gauge-chev" />
        </button>
        <Fold open={!open.read && warnN > 0}>
          <ul className="checks">
            {atsChecks
              .filter((c) => c.status === 'warn' || c.status === 'error')
              .map((c) => (
                <li key={c.id}>
                  {STATUS_ICON[c.status]}
                  <div>
                    <strong>{c.label}</strong>
                    <span>{c.detail}</span>
                  </div>
                </li>
              ))}
          </ul>
        </Fold>
        <Fold open={!!open.read}>
          <ul className="checks">
            {atsChecks.map((c) => (
              <li key={c.id}>
                {STATUS_ICON[c.status]}
                <div>
                  <strong>{c.label}</strong>
                  <span>{c.detail}</span>
                </div>
              </li>
            ))}
          </ul>
          <button className="btn ghost sm self-start" onClick={() => setShowText(true)}>
            <ScanText size={14} /> Voir le texte lu par un ATS
          </button>
        </Fold>
      </section>

      {/* conseils pour le recruteur, hors score : une ligne qui se déplie */}
      <section className="style-group ats-tips">
        <button className={`ats-fold-btn${open.write ? ' open' : ''}`} onClick={() => toggle('write')} aria-expanded={!!open.write}>
          <PenLine size={15} />
          <span>Conseils de rédaction</span>
          <span className="muted small">non comptés</span>
          {writeN > 0 ? <em className="gs-warn">{writeN} à revoir</em> : <span className="st-ok small">tout bon</span>}
          <ChevronDown size={14} className="gauge-chev" />
        </button>
        <Fold open={!open.write && writeN > 0}>
          <ul className="checks">
            {writing
              .filter((c) => c.status === 'warn' || c.status === 'error')
              .map((c) => (
                <li key={c.id}>
                  {STATUS_ICON.warn}
                  <div>
                    <strong>{c.label}</strong>
                    <span>{c.detail}</span>
                  </div>
                </li>
              ))}
          </ul>
        </Fold>
        <Fold open={!!open.write}>
          <p className="muted small">Ces conseils visent le recruteur qui lira le CV, pas le logiciel. Suivez-les seulement s'ils servent votre candidature.</p>
          <ul className="checks">
            {writing.map((c) => (
              <li key={c.id}>
                {STATUS_ICON[c.status === 'error' ? 'warn' : c.status]}
                <div>
                  <strong>{c.label}</strong>
                  <span>{c.detail}</span>
                </div>
              </li>
            ))}
          </ul>
        </Fold>
      </section>
      {showText && (
        <Modal open wide onClose={() => setShowText(false)} title="Texte lu par un ATS">
          <p className="muted small">Ce que retient un logiciel de recrutement : le texte brut, dans l'ordre de lecture, sans mise en page. S'il manque une information ou si l'ordre est étrange, l'ATS la verra mal.</p>
          <pre className="ats-text">{cvText}</pre>
        </Modal>
      )}
    </div>
  )
}


/**
 * Annonce trop courte pour un ATS : mots-clés proposés d'après la fiche métier ROME (savoir-faire et savoirs),
 * à ajouter un par un aux mots-clés suivis.
 */
// sigles courants des intitulés de la distribution, développés pour la recherche ROME
const ACRONYMS: Record<string, string> = {
  PFT: 'produits frais traditionnels',
  PGC: 'produits de grande consommation',
  DPH: 'droguerie parfumerie hygiène',
  FL: 'fruits et légumes',
  'F&L': 'fruits et légumes',
  LS: 'libre service',
  PLS: 'produits libre service',
  BOF: 'beurre oeufs fromages',
}

/** Métiers ROME proches de l'intitulé : intitulé nettoyé, sigles développés, puis sans les sigles. */
function romeHitsFor(ix: RomeIndex, title: string, code?: string): { hits: RomeHit[]; picks: string[] } {
  const clean = title.replace(/\b[HF]\s*\/\s*[HF]\b/gi, '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()
  const acr = /\b[A-Z&]{2,4}\b/g
  const expanded = clean.replace(acr, (a) => ACRONYMS[a] ?? a)
  const stripped = clean.replace(acr, (a) => (ACRONYMS[a] ? ' ' : a)).replace(/\s+/g, ' ').trim()
  const out: RomeHit[] = []
  const picks: string[] = []
  const add = (hs: RomeHit[]) => hs.forEach((h) => !out.some((o) => o.code === h.code) && out.push(h))
  // le métier de base (intitulé sans sigle), puis la spécialité (sigles développés)
  add(searchRome(ix, stripped, 2))
  if (out[0]) picks.push(out[0].code)
  if (expanded !== clean) {
    const e = searchRome(ix, expanded, 3)
    if (e[0] && !picks.includes(e[0].code)) picks.push(e[0].code)
    add(e)
  }
  // code joint à l'annonce par la veille : proposé, sans être choisi d'office (il peut être approximatif)
  if (isRomeCode(code) && ix.metiers[code!] && !out.some((o) => o.code === code)) out.push({ code: code!, intitule: ix.metiers[code!], score: 0, matches: [] })
  return { hits: out.slice(0, 6), picks }
}

/**
 * Annonce trop courte pour un ATS : mots-clés proposés d'après une ou plusieurs fiches métier ROME
 * (leurs savoirs, sans les diplômes), à ajouter un par un ou tous ensemble aux mots-clés suivis.
 */
function RomeKeywords({ title, code, have, onAdd }: { title: string; code?: string; have: Set<string>; onAdd: (k: string[], codes: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const [ix, setIx] = useState<RomeIndex | null>(null)
  const [hits, setHits] = useState<RomeHit[]>([])
  const [picks, setPicks] = useState<string[]>([])
  const [typed, setTyped] = useState('')
  const [fiches, setFiches] = useState<Record<string, { key: string; label: string }[]>>({})
  useEffect(() => {
    if (!open || ix) return
    loadRomeIndex()
      .then((x) => {
        setIx(x)
        const r = romeHitsFor(x, title, code)
        setHits(r.hits)
        setPicks((p) => (p.length ? p : r.picks))
      })
      .catch(() => setHits([]))
  }, [open, ix, title, code])
  useEffect(() => {
    for (const c of picks)
      if (!fiches[c])
        loadFiche(c)
          .then((f) => {
            const seen = new Set<string>()
            const out: { key: string; label: string }[] = []
            for (const g of f.savoirs) {
              if (/certification|diplom/i.test(g.g)) continue
              for (const i of g.items) {
                const label = i.l.split(' / ')[0].replace(/\s*\(.*?\)\s*/g, ' ').trim()
                const key = cvStems(label).join(' ')
                if (key && !seen.has(key)) seen.add(key), out.push({ key, label })
              }
            }
            setFiches((m) => ({ ...m, [c]: out }))
          })
          .catch(() => setFiches((m) => ({ ...m, [c]: [] })))
  }, [picks, fiches])
  const toggle = (c: string) => setPicks((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]))
  const ready = picks.every((c) => fiches[c])
  // savoirs communs à plusieurs fiches choisies d'abord
  const count = new Map<string, { label: string; codes: string[] }>()
  for (const c of picks) for (const k of fiches[c] ?? []) count.set(k.key, { label: count.get(k.key)?.label ?? k.label, codes: [...(count.get(k.key)?.codes ?? []), c] })
  const left = [...count].filter(([k]) => !have.has(k)).sort((a, b) => b[1].codes.length - a[1].codes.length).map(([key, v]) => ({ key, label: v.label, n: v.codes.length, codes: v.codes }))
  return (
    <div className={`ats-rome${open ? ' open' : ''}`}>
      <button type="button" className="ats-rome-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Info size={14} /> Annonce courte : compléter avec la fiche métier
        <ChevronDown size={14} className="ats-rome-chev" />
      </button>
      <div className="ats-rome-fold">
        <div>
          <p className="muted small">Métiers proches de l'intitulé : choisissez-en un ou plusieurs.</p>
          <div className="ats-rome-codes">
            {hits.map((h) => (
              <button key={h.code} type="button" className={`ats-rome-pick${picks.includes(h.code) ? ' on' : ''}`} onClick={() => toggle(h.code)} aria-pressed={picks.includes(h.code)}>
                {picks.includes(h.code) && <Check size={12} />}
                <b>{h.code}</b> {h.intitule}
              </button>
            ))}
            <input
              className="input ats-rome-code"
              value={typed}
              placeholder="Autre code ROME"
              onChange={(e) => {
                const v = e.target.value.toUpperCase().trim()
                setTyped(v)
                if (isRomeCode(v) && ix?.metiers[v]) {
                  if (!hits.some((h) => h.code === v)) setHits((hs) => [...hs, { code: v, intitule: ix.metiers[v], score: 0, matches: [] }])
                  setPicks((p) => (p.includes(v) ? p : [...p, v]))
                  setTyped('')
                }
              }}
            />
          </div>
          {!picks.length ? null : !ready ? (
            <p className="muted small">Lecture de la fiche…</p>
          ) : left.length ? (
            <>
              <p className="muted small">Savoirs du métier absents de la liste : cliquez pour les suivre.</p>
              <div className="kw-list">
                {left.map((k) => (
                  <button key={k.key} type="button" className="kw ats-rome-add" onClick={() => onAdd([k.label], k.codes)} title={k.n > 1 ? `Commun à ${k.n} fiches` : undefined}>
                    <Plus size={11} /> {k.label}
                  </button>
                ))}
                <button type="button" className="kw ats-rome-all" onClick={() => onAdd(left.map((k) => k.label), picks)}>
                  Tout ajouter ({left.length})
                </button>
              </div>
            </>
          ) : (
            <p className="muted small">Tous les savoirs de ces fiches sont déjà suivis.</p>
          )}
        </div>
      </div>
    </div>
  )
}

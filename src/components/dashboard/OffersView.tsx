import { docNameFor } from '../../lib/filename'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { FileUser, Mail, MailCheck, Building2, ChevronDown, Sparkles, BarChart3, BellRing, Undo2, BookOpen, CalendarClock, CalendarDays, Globe, Briefcase, Columns3, ExternalLink, FolderOpen, FilePlus2, FileSignature, List, Link2, MessagesSquare, MoreVertical, Pencil, Plus, Trash2 } from 'lucide-react'
import { FollowUpModal, FollowUpPlanner, InterviewModal, InterviewPlanner, InterviewReport, RecruiterUpdateModal, ShareModal, followUpLabel } from './OfferTools'
import { FEELING, MODE_LABEL, withOutcome, toReport, datedInterviews, daysUntil, fmtIn, fmtLong, fmtShort, slotWhere, upcomingInterview } from '../../lib/interviews'
import { announcedBy, followUpsSinceUpdate, nextFollowUp, setDefaultFollowUpDays, setSilentDays, silentSince } from '../../lib/followup'
import { OfferStats } from './OfferStats'
import { Timeline, pastSteps } from './MetroTimeline'
import { PayInline, SalaryBlock, useFuel } from './PayTools'
import { commuteOf } from '../../lib/commute'
import { geocode } from '../../lib/match'
import { payOf } from '../../lib/pay'
import { ReplyCard, useMailInbox } from './MailInbox'
import { MAIL_MARK, type InboxItem } from '../../lib/replies'
import { CompanyAnalysisModal, CompanyCard, SpontaneousModal } from './SpontaneousTools'
import type { AnyDoc, JobStatus, LetterDoc, Offer, ResumeDoc } from '../../types'
import { useDocs } from '../../store/documents'
import { useFeed } from '../../store/feed'
import { JOB_STATUS, newOffer } from '../../lib/offers'
import { uid } from '../../lib/ids'
import { newLetter } from '../../data/factory'
import { DocThumb } from '../DocThumb'
import { OfferFields } from '../OfferFields'
import { OfferImportModal } from '../OfferImportModal'
import { OfferLogo } from '../editor/AtsPanel'
import { useRomeDrawer } from '../RomeDrawer'
import { Menu, MenuItem, Modal, Segmented, Select, confirmAction, toast } from '../ui'
import { openPath } from './DocCard'
import { useDocHover } from './DocsBrowser'
import { CvPickModal } from './CvPick'
import { CountUp } from '../../lib/useCountUp'
import { ExpandSearch } from './Expand'
import { FolderBoard, FolderCard, FolderOpen as FolderOpenView, tintOf } from './Folders'

type Filter = 'all' | Stage
type View = 'folders' | 'cards' | 'columns' | 'stats'

const docName = (o: Offer) => (o.spontaneous ? (o.posts?.length === 1 ? docNameFor(o.posts[0]) : 'Candidature spontanée') : docNameFor(o.title, o.location))

function NewCvForOffer({ offer, resumes, onClose }: { offer: Offer; resumes: ResumeDoc[]; onClose: () => void }) {
  const [from, setFrom] = useState(resumes[0]?.id ?? '')
  const add = useDocs((s) => s.add)
  const navigate = useNavigate()
  return (
    <Modal
      open
      onClose={onClose}
      title="CV pour cette offre"
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button
            className="btn primary"
            disabled={!from}
            onClick={() => {
              const src = resumes.find((r) => r.id === from)
              if (!src) return
              const copy: ResumeDoc = { ...structuredClone(src), id: uid(), name: docName(offer), offerId: offer.id, createdAt: Date.now(), updatedAt: Date.now() }
              add(copy)
              onClose()
              navigate(`/cv/${copy.id}`)
              toast.ok('Copie créée : adaptez-la à l\'offre (onglets ATS et Claude)')
            }}
          >
            Créer la copie
          </button>
        </>
      }
    >
      <div className="form-stack">
        <p className="muted small">Une copie du CV choisi est créée, nommée « {docName(offer)} » et rattachée à l'offre. Le CV d'origine reste intact.</p>
        <Select value={from} onChange={setFrom} options={resumes.map((r) => ({ value: r.id, label: r.name }))} />
      </div>
    </Modal>
  )
}

const DAY = 86400000
const since = (t?: number) => {
  if (!t) return ''
  const d = Math.floor((Date.now() - t) / DAY)
  return d <= 0 ? "aujourd'hui" : d === 1 ? 'hier' : `il y a ${d} j`
}
const frDay = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
const href = (u: string) => (/^https?:/i.test(u) ? u : `https://${u}`)

type Stage = 'now' | 'interview' | 'wait' | 'done' | 'silent'
type Next = { text: string; tone: 'hot' | 'ok' | 'muted' | ''; stage: Stage; act?: 'followup' | 'planner' | 'prep' | 'cv' | 'open' | 'interview' | 'report' | 'analysis'; title?: string; slot?: string }

/** Prochaine étape d'une candidature, et le groupe où elle se range (à faire, entretien, en attente, terminée). */
function nextStep(o: Offer, docs: AnyDoc[]): Next {
  const st = o.status ?? 'todo'
  if (st === 'rejected') return { text: `Refusée${o.statusAt?.rejected ? ` le ${frDay(o.statusAt.rejected)}` : ''}`, tone: 'muted', stage: 'done' }
  // « Sans réponse » choisi à la main : candidature close, rangée avec les refus
  if (st === 'silent') return { text: `Sans réponse${o.statusAt?.silent ? ` depuis le ${frDay(o.statusAt.silent)}` : ''}`, tone: 'muted', stage: 'silent' }
  if (st === 'offer') return { text: 'Proposition reçue : à étudier', tone: 'ok', stage: 'now', act: 'open' }
  if (o.spontaneous && !o.analysis && st === 'todo') return { text: "Analyser l'entreprise", tone: 'hot', stage: 'now', act: 'analysis', title: 'Claude cherche ses besoins et note ton adéquation' }
  if (st === 'interview') {
    const past = toReport(o)
    if (past) return { text: "Compte rendu d'entretien", tone: 'hot', stage: 'now', act: 'report', slot: past.id, title: `Entretien du ${fmtLong(past.at)} : confirmez-le et notez vos impressions` }
    const next = upcomingInterview(o)
    if (next) {
      const d = daysUntil(next.at)
      const day = d <= 1 ? `${fmtIn(next.at)}, ${fmtShort(next.at).split(', ')[1]}` : fmtShort(next.at).split(', ')[0]
      const title = `Entretien ${fmtLong(next.at)}${slotWhere(next) ? `, ${slotWhere(next)}` : ''}`
      // préparation à faire : urgente à 5 jours de l'entretien
      if (!o.interview) return d <= 5 ? { text: `Préparer l'entretien (${fmtIn(next.at)})`, tone: 'hot', stage: 'now', act: 'prep', title } : { text: `Entretien ${day}`, tone: '', stage: 'interview', act: 'interview', title }
      return { text: `Entretien ${day} · prêt`, tone: 'ok', stage: 'interview', act: 'prep', title }
    }
    if (!datedInterviews(o).length) return { text: "Entretien : préciser la date", tone: 'hot', stage: 'now', act: 'interview' }
    const lastFu = Math.max(0, ...(o.followUps ?? []))
    if (o.answerBy && daysUntil(o.answerBy) < 0 && lastFu > o.answerBy - DAY) return { text: `Relancé le ${frDay(lastFu)}, en attente`, tone: 'muted', stage: 'interview', act: 'interview' }
    if (o.answerBy) return daysUntil(o.answerBy) >= 0 ? { text: `Retour attendu le ${frDay(o.answerBy)}`, tone: '', stage: 'interview', act: 'interview' } : { text: `Sans retour depuis le ${frDay(o.answerBy)}`, tone: 'hot', stage: 'now', act: 'followup' }
    const last = datedInterviews(o).at(-1)!
    return { text: last.feeling ? `Entretien passé · ${FEELING[last.feeling].label.toLowerCase()}` : 'Entretien passé, en attente', tone: 'muted', stage: 'interview', act: 'report', slot: last.id, title: 'Ajoutez la date de retour annoncée pour être averti au bon moment' }
  }
  if (st === 'todo') return docs.some((d) => d.kind === 'resume') ? { text: 'À envoyer', tone: 'hot', stage: 'now', act: 'open' } : { text: 'Préparer le CV', tone: 'hot', stage: 'now', act: 'cv' }
  const fu = followUpLabel(o)
  if (fu?.due) return { text: fu.label === 'Seconde relance' ? 'Seconde relance à faire' : "Relancer aujourd'hui", tone: 'hot', stage: 'now', act: 'followup' }
  const n = nextFollowUp(o)
  const promised = announcedBy(o)
  if (promised) return { text: `Retour annoncé le ${frDay(promised)}`, tone: 'ok', stage: 'wait', act: 'planner', title: n ? `Sans nouvelles, relance proposée le ${frDay(n)}` : undefined }
  if (n) return { text: `${followUpsSinceUpdate(o).length ? 'Seconde relance' : 'Relance'} le ${frDay(n)}`, tone: '', stage: 'wait', act: 'planner' }
  const quiet = silentSince(o)
  if (quiet) return { text: `Sans réponse depuis le ${frDay(quiet)}`, tone: 'muted', stage: 'wait', act: 'planner', title: 'Aucune nouvelle depuis la dernière relance (délai réglable dans Réglages, Relances)' }
  return { text: o.noFollowUp ? 'Sans relance' : 'En attente', tone: 'muted', stage: 'wait', act: 'planner' }
}

/** Réponses montrées dans chaque candidature ouverte (la carte est recréée quand la candidature change de groupe). */
const keptMails = new Map<string, InboxItem[]>()

function OfferRow({ offer, docs, resumes, onEdit, open, onOpen, narrow, mails, offers, detail }: { offer: Offer; docs: AnyDoc[]; resumes: ResumeDoc[]; onEdit: () => void; open: boolean; onOpen: (v: boolean) => void; narrow?: boolean; mails?: InboxItem[]; offers: Offer[]; /** fiche détaillée (fenêtre) : intitulé entier, statut sur la ligne des onglets, actions en icônes */ detail?: boolean }) {
  const navigate = useNavigate()
  const saveOffer = useDocs((s) => s.saveOffer)
  const removeOffer = useDocs((s) => s.removeOffer)
  const markMany = useDocs((s) => s.markMany)
  const feedIds = useFeed((s) => s.feed?.items)
  const sourceIds = [...new Set([offer.sourceId, ...(offer.jobIds ?? [])].filter((x): x is string => !!x))]
  /** Annule la candidature : l'annonce d'origine redevient une annonce à examiner, les documents restent dans « Documents ». */
  const backToJobs = async () => {
    const live = sourceIds.filter((id) => feedIds?.some((i) => i.id === id))
    const msg = [
      `Renvoyer « ${offer.title ?? ''} » dans les annonces ?`,
      'La candidature est retirée de cet onglet.',
      docs.length ? `Ses ${docs.length} document(s) (CV, lettre) sont conservés dans « Documents ».` : '',
      status !== 'todo' ? `Attention : son suivi (statut « ${JOB_STATUS[status]} », relances, entretiens) sera perdu.` : '',
      live.length ? '' : "L'annonce n'est plus dans la veille (expirée ou retirée) : elle ne réapparaîtra que si elle est de nouveau publiée.",
    ]
      .filter(Boolean)
      .join('\n\n')
    if (!(await confirmAction(msg))) return
    markMany(sourceIds, 'none')
    removeOffer(offer.id)
    toast.ok(live.length ? "Annonce renvoyée dans « Annonces »" : 'Candidature retirée')
  }
  const add = useDocs((s) => s.add)
  const [cvModal, setCvModal] = useState(false)
  const [followUp, setFollowUp] = useState(false)
  const [planner, setPlanner] = useState(false)
  const [share, setShare] = useState(false)
  const [prep, setPrep] = useState(false)
  const [ivPlan, setIvPlan] = useState<false | true | 'add'>(false)
  const [analysing, setAnalysing] = useState(false)
  const [replying, setReplying] = useState(false)
  const [reportFor, setReportFor] = useState<string | null>(null)
  const [tab, setTab] = useState<'suivi' | 'docs' | 'echanges' | 'entreprise'>(offer.spontaneous ? 'entreprise' : 'suivi')
  // réponses Gmail montrées dans la candidature ouverte : gardées après la décision, pour pouvoir l'annuler
  const [kept, setKept] = useState<InboxItem[]>(() => (open ? keptMails.get(offer.id) ?? [] : []))
  useEffect(() => {
    setKept((k) => {
      if (!open) {
        keptMails.delete(offer.id)
        return k.length ? [] : k
      }
      const add = (mails ?? []).filter((m) => !k.some((x) => x.r.id === m.r.id))
      if (!add.length) return k
      keptMails.set(offer.id, [...k, ...add])
      return [...k, ...add]
    })
  }, [open, mails, offer.id])
  const minPay = useDocs((s) => s.watch.profile?.salary?.min)
  const pay = payOf(offer)
  const [payEdit, setPayEdit] = useState(false)
  const profile = useDocs((s) => s.watch.profile)
  const prices = useFuel((s) => s.prices?.prices)
  const commute = commuteOf(offer, profile, prices)
  const slots = datedInterviews(offer)
  const openRome = useRomeDrawer((s) => s.open)
  const linkedCv = docs.find((d): d is ResumeDoc => d.kind === 'resume')
  const scores = Object.entries(offer.scores ?? {}).filter(([id]) => docs.some((d) => d.id === id))
  const best = scores.length ? Math.max(...scores.map(([, v]) => v)) : undefined
  const next = nextStep(offer, docs)
  const sent = offer.statusAt?.applied
  const status = offer.status ?? 'todo'
  const sortedDocs = [...docs].sort((a, b) => Number(b.kind === 'resume') - Number(a.kind === 'resume') || b.updatedAt - a.updatedAt)
  // aperçu au survol, comme sur la page Documents
  const docHover = useDocHover()
  const removeDoc = async (d: AnyDoc) => {
    if (!(await confirmAction(`Supprimer « ${d.name} » ? Le document est supprimé, pas seulement détaché de la candidature.`))) return
    docHover.hide()
    useDocs.getState().remove(d.id)
    toast.ok('Document supprimé')
  }

  const createLetter = () => {
    const l: LetterDoc = newLetter(linkedCv?.templateId ?? 'epure', !linkedCv, linkedCv, docName(offer))
    l.offerId = offer.id
    if (offer.company) l.recipient = { ...l.recipient, company: offer.company }
    if (offer.title) l.subject = `Candidature au poste de ${offer.title}`
    add(l)
    navigate(`/lettre/${l.id}`)
  }
  const act = () => {
    if (next.act === 'followup') setFollowUp(true)
    else if (next.act === 'planner') setPlanner(true)
    else if (next.act === 'prep') setPrep(true)
    else if (next.act === 'interview') setIvPlan(true)
    else if (next.act === 'analysis') setAnalysing(true)
    else if (next.act === 'report' && next.slot) setReportFor(next.slot)
    else if (next.act === 'cv') setCvModal(true)
    else onOpen(true)
  }
  const fu = followUpLabel(offer)

  const sinceEl = <span className="or-since or-reveal">{status === 'todo' ? `ajoutée ${since(offer.createdAt)}` : sent ? `envoyée ${since(sent)}` : ''}</span>
  const statusEl = (
    <span className="or-status or-reveal">
              <select className={`status-select st-${status}`} value={status} onChange={(e) => {
                  const v = e.target.value as JobStatus
                  // refus ou proposition après un entretien sans issue notée : c'est son issue
                  const last = datedInterviews(offer).filter((s) => s.at <= Date.now()).pop()
                  if ((v === 'rejected' || v === 'offer') && last && !last.outcome) saveOffer(withOutcome({ ...offer, status: v }, last.id, v, Date.now()))
                  // sans réponse : plus de relance proposée
                  else saveOffer({ ...offer, status: v, ...(v === 'silent' ? { noFollowUp: true } : {}) })
                  // passage en entretien : on demande tout de suite la date, l'heure et le lieu
                  if (v === 'interview' && !offer.interviews?.length) setIvPlan(true)
                }} aria-label="Statut de la candidature">
                {(Object.keys(JOB_STATUS) as JobStatus[]).map((k) => (
                  <option key={k} value={k}>
                    {JOB_STATUS[k]}
                  </option>
                ))}
              </select>
            </span>
  )
  return (
    <article
      data-offer={offer.id}
      className={`offer-row${open ? ' open' : ''}${narrow ? ' narrow' : ''}${next.stage === 'now' ? ' hot' : ''}${status === 'rejected' ? ' done' : ''}`}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label, .or-open, .co-card, .menu-wrap')) return
        onOpen(!open)
      }}
    >
      <div className="or-line">
        <OfferLogo offer={offer} size={34} />
        <div className="or-main">
          <strong title={offer.title} className={detail ? 'full' : undefined}>{offer.title || 'Offre sans titre'}</strong>
          <span>
            {offer.spontaneous && (
              <em className="spont-badge" title="Candidature spontanée">
                Spontanée
              </em>
            )}
            {offer.company || 'Entreprise ?'}
            {offer.spontaneous && offer.analysis?.fit !== undefined && (
              <>
                {' · '}
                <span className={`co-fit-inline ${offer.analysis.fit >= 70 ? 'ok' : offer.analysis.fit >= 50 ? 'mid' : 'low'}`} title="Adéquation selon Claude">
                  adéquation {offer.analysis.fit}
                </span>
              </>
            )}
            {pay && (
              <>
                {' · '}
                <PayInline pay={pay} minBrut={minPay} commute={commute} />
              </>
            )}
          </span>
        </div>
        {!narrow && !detail && sinceEl}
        {pay ? null : (status === 'interview' || status === 'offer') && !narrow ? (
          <button
            className="pay-add sm"
            onClick={() => {
              setPayEdit(true)
              setTab('suivi')
              onOpen(true)
            }}
          >
            <Plus size={13} /> Salaire
          </button>
        ) : null}
        {!!mails?.length && (
          <button className={`mail-mark t-${mails[0].r.kind}`} onClick={() => onOpen(true)} title="Réponse lue dans Gmail, à confirmer">
            <Mail size={13} /> {MAIL_MARK[mails[0].r.kind]}
            {mails.length > 1 ? ` +${mails.length - 1}` : ''}
          </button>
        )}
        {!narrow && !detail && statusEl}
        <button className={`or-next ${next.tone}${next.tone === 'hot' || next.stage === 'now' ? '' : ' or-reveal'}`} onClick={act} title={next.title ?? (next.act === 'planner' && fu ? fu.title : undefined)}>
          {next.tone === 'hot' ? <BellRing size={13} /> : next.act === 'prep' ? <MessagesSquare size={13} /> : next.act === 'planner' ? <CalendarClock size={13} /> : null} {next.text}
        </button>
        <span className="or-docs or-reveal">
          {sortedDocs.slice(0, 3).map((d) => (
            <button key={d.id} className={`or-doc ${d.kind}${detail ? ' ic' : ''}`} onClick={() => navigate(openPath(d))} {...docHover.bind(d)} aria-label={d.kind === 'resume' ? `CV : ${d.name}` : `Lettre : ${d.name}`}>
              {detail ? d.kind === 'resume' ? <FileUser size={15} /> : <FileSignature size={15} /> : d.kind === 'resume' ? 'CV' : 'Lettre'}
            </button>
          ))}
          {sortedDocs.length > 3 && <span className="muted small">+{sortedDocs.length - 3}</span>}
          {offer.share && (
            <button className="or-web" onClick={() => setShare(true)} title="Dossier en ligne pour le recruteur" aria-label="Dossier en ligne pour le recruteur">
              <Globe size={14} />
            </button>
          )}
        </span>
        {!narrow && (
          <span className={`or-ats ${best === undefined ? '' : best >= 75 ? 'good' : best >= 55 ? 'mid' : 'low'}`} title={best === undefined ? undefined : 'Meilleur score ATS des CV rattachés'}>
            {best === undefined ? '' : <CountUp value={best} />}
          </span>
        )}
        <Menu
          align="right"
          trigger={(t) => (
            <button className="icon-btn or-reveal" onClick={t} title="Actions" aria-label="Actions">
              <MoreVertical size={16} />
            </button>
          )}
        >
          {(close) => (
            <>
              {!detail && (
<MenuItem
                icon={<Pencil size={14} />}
                onClick={() => {
                  close()
                  onEdit()
                }}
              >
                Modifier l'offre
              </MenuItem>
)}
              {!detail && offer.url && (
                <MenuItem
                  icon={<ExternalLink size={14} />}
                  onClick={() => {
                    close()
                    window.open(href(offer.url!), '_blank', 'noopener')
                  }}
                >
                  {offer.spontaneous ? 'Page carrières' : "Voir l'annonce"}
                </MenuItem>
              )}
              {!detail && (
<MenuItem
                icon={<Globe size={14} />}
                onClick={() => {
                  close()
                  setShare(true)
                }}
              >
                {offer.share ? 'Dossier pour le recruteur (en ligne)' : 'Dossier pour le recruteur…'}
              </MenuItem>
)}
              {!detail && status !== 'todo' && status !== 'rejected' && (
                <MenuItem
                  icon={<MailCheck size={14} />}
                  onClick={() => {
                    close()
                    setReplying(true)
                  }}
                >
                  Noter une réponse du recruteur…
                </MenuItem>
              )}
              {offer.spontaneous && (
                <MenuItem
                  icon={<Sparkles size={14} />}
                  onClick={() => {
                    close()
                    setAnalysing(true)
                  }}
                >
                  {offer.analysis ? "Refaire l'analyse de l'entreprise" : "Analyser l'entreprise"}
                </MenuItem>
              )}
              {!detail && (
<MenuItem
                icon={<CalendarDays size={14} />}
                onClick={() => {
                  close()
                  setIvPlan(true)
                }}
              >
                {offer.interviews?.length ? 'Entretien : date, heure et lieu' : 'Planifier un entretien…'}
              </MenuItem>
)}
              {!detail && (
<MenuItem
                icon={<MessagesSquare size={14} />}
                onClick={() => {
                  close()
                  setPrep(true)
                }}
              >
                {offer.interview ? "Préparation d'entretien" : "Préparer l'entretien"}
              </MenuItem>
)}
              {status === 'applied' && (
                <MenuItem
                  icon={<CalendarClock size={14} />}
                  onClick={() => {
                    close()
                    setPlanner(true)
                  }}
                >
                  Jour de candidature et relance
                </MenuItem>
              )}
              {!detail && status === 'applied' && (
                <MenuItem
                  icon={<BellRing size={14} />}
                  onClick={() => {
                    close()
                    setFollowUp(true)
                  }}
                >
                  Relancer maintenant
                </MenuItem>
              )}
              <MenuItem
                icon={<BookOpen size={14} />}
                onClick={() => {
                  close()
                  openRome({ query: offer.title, code: offer.romeCode, context: offer.description, label: 'Fiche métier du poste visé' })
                }}
              >
                Fiche métier
              </MenuItem>
              {sourceIds.length > 0 && (
                <MenuItem
                  icon={<Undo2 size={14} />}
                  onClick={() => {
                    close()
                    backToJobs()
                  }}
                >
                  Renvoyer dans les annonces
                </MenuItem>
              )}
              {!detail && (
<MenuItem
                danger
                icon={<Trash2 size={14} />}
                onClick={async () => {
                  close()
                  if (await confirmAction(`Supprimer l'offre « ${offer.title ?? ''} » ? Les CV et lettres sont conservés.`)) removeOffer(offer.id)
                }}
              >
                Supprimer l'offre
              </MenuItem>
)}
            </>
          )}
        </Menu>
      </div>

      {open && (
        <div className="or-open tabbed">
          {kept.length > 0 && (
            <div className="or-mails">
              {kept.map((it) => (
                <ReplyCard key={it.r.id} item={mails?.find((m) => m.r.id === it.r.id) ?? it} compact offers={offers} />
              ))}
            </div>
          )}
          <div className="or-tabs" role="tablist" aria-label="Fiche de la candidature">
            {([
              ['suivi', 'Suivi'],
              ['docs', `Documents (${docs.length})`],
              ['echanges', `Échanges (${pastSteps(offer)})`],
              ...(offer.spontaneous ? [['entreprise', 'Entreprise']] : []),
            ] as [typeof tab, string][]).map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
            {detail && (
              <span className="or-tabs-end">
                {sinceEl}
                {statusEl}
              </span>
            )}
          </div>
          <div className="or-tab" role="tabpanel">
            {tab === 'suivi' && (
              <section>
                <p className="or-loc">
                  <span>{[offer.location, offer.contract].filter(Boolean).join(' · ') || 'Lieu non précisé'}</span>
                  {status === 'applied' && (
                    <span className="muted">
                      {fu ? fu.title.split('.')[0] : 'Pas de relance prévue'}{' '}
                      <button className="link" onClick={() => setPlanner(true)}>
                        changer
                      </button>
                    </span>
                  )}
                </p>
                <SalaryBlock offer={offer} autoEdit={payEdit} commute={commute} />
                {(status === 'interview' || slots.length > 0) && (
                  <div className="or-iv">
                    {slots.map((s, i) => (
                      <div key={s.id} className={`iv-line${s.at < Date.now() - 2 * 3600000 && !s.done ? ' muted' : ''}`}>
                        <CalendarDays size={13} /> <strong>{slots.length > 1 ? `Entretien ${i + 1}` : 'Entretien'}</strong> {fmtShort(s.at)}
                        {s.at > Date.now() ? <span className="muted"> ({fmtIn(s.at)})</span> : ''}
                        {s.done && <span className={`feel-chip f-${s.feeling ?? 'none'}`}>{s.feeling ? FEELING[s.feeling].label : 'Passé'}</span>}
                        {s.at < Date.now() && (
                          <>
                            {' '}
                            <button className="link small" onClick={() => setReportFor(s.id)}>
                              {s.done ? (s.report ? 'modifier le compte rendu' : 'ajouter un compte rendu') : 'passé ? compte rendu'}
                            </button>
                          </>
                        )}
                        {slotWhere(s) && (
                          <>
                            <br />
                            <span className="small">
                              {s.mode === 'video' && s.place && /^https?:/i.test(s.place) ? (
                                <>
                                  {MODE_LABEL.video},{' '}
                                  <a href={s.place} target="_blank" rel="noreferrer">
                                    rejoindre
                                  </a>
                                  {s.with ? `, avec ${s.with}` : ''}
                                </>
                              ) : (
                                slotWhere(s)
                              )}
                            </span>
                          </>
                        )}
                        {s.report && (
                          <details className="iv-report">
                            <summary>Compte rendu</summary>
                            <p>{s.report}</p>
                          </details>
                        )}
                      </div>
                    ))}
                    {offer.answerBy && <p>Retour attendu le {new Date(offer.answerBy).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>}
                    <p>
                      {!slots.length && <span className="muted">Date de l'entretien non précisée </span>}
                      <button className="link" onClick={() => setIvPlan(true)}>
                        {slots.length ? 'modifier, ajouter une étape' : 'préciser'}
                      </button>
                    </p>
                  </div>
                )}
                {offer.share && (
                  <p className="ok-text">
                    Dossier en ligne pour le recruteur{' '}
                    <button className="link" onClick={() => setShare(true)}>
                      lien et réglages
                    </button>
                  </p>
                )}
                {!!offer.contacts?.length && <p>Contact : {offer.contacts.map((c) => [c.name, c.role, c.email].filter(Boolean).join(', ')).join(' ; ')}</p>}
                {offer.notes && <p className="muted">{offer.notes}</p>}
              </section>
            )}
            {tab === 'docs' && (
              <section>
                <div className="oc-docs">
                  {sortedDocs.map((d) => (
                    <div key={d.id} className="oc-doc-wrap">
                      <button className="oc-doc" onClick={() => navigate(openPath(d))} {...docHover.bind(d)}>
                        <DocThumb doc={d} width={86} />
                        <span className={`kind-badge ${d.kind}`}>{d.kind === 'resume' ? 'CV' : 'Lettre'}</span>
                      </button>
                      <button className="oc-doc-del" onClick={() => removeDoc(d)} title={`Supprimer ${d.name}`} aria-label={`Supprimer ${d.name}`}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
                <Menu
                  trigger={(t) => (
                    <button className="btn sm" onClick={t}>
                      <Plus size={14} /> Document <ChevronDown size={13} />
                    </button>
                  )}
                >
                  {(close) => (
                    <>
                      <MenuItem
                        icon={<FilePlus2 size={14} />}
                        onClick={() => {
                          close()
                          if (resumes.length) setCvModal(true)
                          else toast.error("Créez d'abord un CV dans l'onglet Documents")
                        }}
                      >
                        CV adapté à cette offre
                      </MenuItem>
                      <MenuItem
                        icon={<FileSignature size={14} />}
                        onClick={() => {
                          close()
                          createLetter()
                        }}
                      >
                        Lettre de motivation
                      </MenuItem>
                    </>
                  )}
                </Menu>
              </section>
            )}
            {tab === 'echanges' && <Timeline offer={offer} />}
            {tab === 'entreprise' && offer.spontaneous && <CompanyCard offer={offer} onAnalyse={() => setAnalysing(true)} />}
          </div>
          <section className="or-actions icons">
            {offer.url && (
              <a className="or-ic" href={href(offer.url)} target="_blank" rel="noreferrer" title={offer.spontaneous ? 'Page carrières' : "Voir l'annonce"} aria-label={offer.spontaneous ? 'Page carrières' : "Voir l'annonce"}>
                <ExternalLink size={16} />
              </a>
            )}
            <button className="or-ic" onClick={() => setIvPlan(true)} title={offer.interviews?.length ? 'Entretien : date, heure et lieu' : 'Planifier un entretien'} aria-label="Entretien">
              <CalendarDays size={16} />
            </button>
            <button className="or-ic" onClick={() => setPrep(true)} title={offer.interview ? "Préparation d'entretien" : "Préparer l'entretien"} aria-label="Préparer l'entretien">
              <MessagesSquare size={16} />
            </button>
            {status === 'applied' && (
              <button className="or-ic" onClick={() => setFollowUp(true)} title="Relancer maintenant" aria-label="Relancer">
                <BellRing size={16} />
              </button>
            )}
            {status !== 'todo' && status !== 'rejected' && (
              <button className="or-ic" onClick={() => setReplying(true)} title="Noter une réponse du recruteur" aria-label="Noter une réponse">
                <MailCheck size={16} />
              </button>
            )}
            <button className={`or-ic${offer.share ? ' on' : ''}`} onClick={() => setShare(true)} title={offer.share ? 'Dossier pour le recruteur (en ligne)' : 'Dossier pour le recruteur'} aria-label="Dossier pour le recruteur">
              <Globe size={16} />
            </button>
            <span className="or-actions-end">
              <button className="or-ic" onClick={onEdit} title="Modifier l'offre" aria-label="Modifier l'offre">
                <Pencil size={16} />
              </button>
              <button
                className="or-ic danger"
                onClick={async () => {
                  if (await confirmAction(`Supprimer l'offre « ${offer.title ?? ''} » ? Les CV et lettres sont conservés.`)) removeOffer(offer.id)
                }}
                title="Supprimer l'offre"
                aria-label="Supprimer l'offre"
              >
                <Trash2 size={16} />
              </button>
            </span>
          </section>
        </div>
      )}
      {cvModal &&
        (offer.description?.trim() ? (
          <CvPickModal
            job={{ title: offer.title ?? '', text: offer.description, company: offer.company, location: offer.location }}
            title="CV adapté à cette offre"
            confirm="Créer la copie"
            onClose={() => setCvModal(false)}
            onPick={(src) => {
              const copy: ResumeDoc = { ...structuredClone(src), reference: undefined, id: uid(), name: docName(offer), offerId: offer.id, createdAt: Date.now(), updatedAt: Date.now() }
              useDocs.getState().add(copy)
              setCvModal(false)
              navigate(`/cv/${copy.id}`)
              toast.ok(`Copie de « ${src.name} » créée : adaptez-la à l'offre (onglets ATS et Claude)`)
            }}
          />
        ) : (
          <NewCvForOffer offer={offer} resumes={resumes} onClose={() => setCvModal(false)} />
        ))}
      {followUp && <FollowUpModal offer={offer} onClose={() => setFollowUp(false)} />}
      {planner && <FollowUpPlanner offer={offer} onClose={() => setPlanner(false)} />}
      {share && <ShareModal offer={offer} onClose={() => setShare(false)} />}
      {prep && <InterviewModal offer={offer} onClose={() => setPrep(false)} />}
      {replying && <RecruiterUpdateModal offer={offer} onClose={() => setReplying(false)} onInterview={() => setIvPlan(true)} />}
      {analysing && <CompanyAnalysisModal offer={offer} onClose={() => setAnalysing(false)} />}
      {ivPlan && <InterviewPlanner offer={offer} addNext={ivPlan === 'add'} onClose={() => setIvPlan(false)} />}
      {reportFor && <InterviewReport offer={offer} slotId={reportFor} onClose={() => setReportFor(null)} onNext={() => setIvPlan('add')} />}
      {docHover.node}
    </article>
  )
}

export function OffersView() {
  const offersMap = useDocs((s) => s.offers)
  setDefaultFollowUpDays(useDocs((s) => s.watch.profile?.followUpDays))
  setSilentDays(useDocs((s) => s.watch.profile?.silentDays))
  // trajets : lieux des candidatures localisés, prix du carburant du jour autour de l'adresse de départ
  const commuteFrom = useDocs((s) => s.watch.profile?.commuteFrom)
  const loadPrices = useFuel((s) => s.load)
  const [, setGeoTick] = useState(0)
  useEffect(() => loadPrices(commuteFrom), [commuteFrom, loadPrices])
  useEffect(() => {
    if (commuteFrom) geocode(Object.values(offersMap).map((o) => o.location), () => setGeoTick((n) => n + 1), commuteFrom)
  }, [offersMap, commuteFrom])
  const inbox = useMailInbox()
  const mailsOf = useMemo(() => {
    const m = new Map<string, InboxItem[]>()
    for (const it of inbox.pending) if (it.offer) m.set(it.offer.id, [...(m.get(it.offer.id) ?? []), it])
    return m
  }, [inbox])
  const docsMap = useDocs((s) => s.docs)
  const saveOffer = useDocs((s) => s.saveOffer)
  const [filter, setFilter] = useState<Filter>('all')
  const [view, setView] = useState<View>(() => {
    try {
      // passage aux dossiers : proposé une fois à tout le monde
      if (!localStorage.getItem('resume-offers-v2')) {
        localStorage.setItem('resume-offers-v2', '1')
        localStorage.removeItem('resume-offers-view')
      }
      return (localStorage.getItem('resume-offers-view') as View) || 'folders'
    } catch {
      return 'folders'
    }
  })
  const [editing, setEditing] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [spontaneous, setSpontaneous] = useState(false)
  const [analyseNew, setAnalyseNew] = useState<Offer | null>(null)
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [doneOpen, setDoneOpen] = useState(false)
  // retour de l'éditeur : le dossier se rouvre sur l'aperçu de la pièce modifiée
  const [folder, setFolder] = useState<{ id: string; el: HTMLElement | null; piece?: string } | null>(() => {
    try {
      const r = JSON.parse(sessionStorage.getItem('resume-folder-return') ?? 'null') as { offer: string; piece: string } | null
      sessionStorage.removeItem('resume-folder-return')
      return r ? { id: r.offer, el: null, piece: r.piece } : null
    } catch {
      return null
    }
  })
  const [details, setDetails] = useState<string | null>(null)
  const [relanceFor, setRelanceFor] = useState<string | null>(null)
  // candidature ouverte depuis une autre vue (carte des entreprises)
  useEffect(() => {
    const take = () => {
      const id = sessionStorage.getItem('resume-open-offer')
      if (!id) return
      sessionStorage.removeItem('resume-open-offer')
      setOpenId(id)
      setDoneOpen(true)
      setTimeout(() => document.querySelector(`[data-offer="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120)
    }
    take()
    window.addEventListener('resume-open-offer', take)
    return () => window.removeEventListener('resume-open-offer', take)
  }, [])
  // les plus récentes d'abord (date d'envoi, sinon de création)
  const offers = useMemo(() => Object.values(offersMap).sort((a, b) => (b.statusAt?.applied ?? b.createdAt) - (a.statusAt?.applied ?? a.createdAt)), [offersMap])
  const docs = useMemo(() => Object.values(docsMap), [docsMap])
  const resumes = useMemo(() => docs.filter((d): d is ResumeDoc => d.kind === 'resume').sort((a, b) => b.updatedAt - a.updatedAt), [docs])
  const docsOf = (o: Offer) => docs.filter((d) => d.offerId === o.id)
  const stageOf = (o: Offer) => nextStep(o, docsOf(o)).stage
  const nq = q.trim().toLowerCase()
  const searched = offers.filter((o) => !nq || `${o.title ?? ''} ${o.company ?? ''} ${o.location ?? ''}`.toLowerCase().includes(nq))
  const shown = searched.filter((o) => filter === 'all' || stageOf(o) === filter)
  const count = (st: Stage) => offers.filter((o) => stageOf(o) === st).length
  const editingOffer = editing ? offersMap[editing] : undefined
  const row = (o: Offer, narrow?: boolean, detail?: boolean) => (
    <OfferRow key={o.id} detail={detail} offer={o} docs={docsOf(o)} resumes={resumes} onEdit={() => setEditing(o.id)} open={openId === o.id} onOpen={(v) => setOpenId(v ? o.id : null)} narrow={narrow} mails={mailsOf.get(o.id)} offers={offers} />
  )
  const STAGES: { id: Stage; title: string; sub: string; column?: Stage }[] = [
    { id: 'now', title: 'À faire maintenant', sub: 'relances dues, entretiens à préparer, candidatures à envoyer' },
    { id: 'wait', title: 'En attente de réponse', sub: 'la relance est proposée à la date prévue' },
    { id: 'interview', title: 'Entretiens', sub: 'à venir ou en attente du retour' },
    { id: 'done', title: 'Refusées', sub: 'repliées' },
    // dossier à part, posé sous les refusées dans la même colonne
    { id: 'silent', title: 'Sans réponse', sub: 'repliées', column: 'done' },
  ]

  // en mode dossiers, la barre (compteurs, recherche, affichage, ajout) flotte sur le plan de travail
  const boardMode = view === 'folders' && offers.length > 0
  const toolbar = (
      <div className={`dash-filter${boardMode ? ' board-overlay' : ''}`}>
        <div className="offer-counters" role="tablist" aria-label="Filtrer les candidatures">
          {([
            { id: 'all', n: offers.length, label: 'candidatures' },
            { id: 'now', n: count('now'), label: 'à faire maintenant' },
            { id: 'wait', n: count('wait'), label: 'en attente de réponse' },
            { id: 'interview', n: count('interview'), label: 'entretiens' },
            { id: 'done', n: count('done') + count('silent'), label: 'refusées ou sans réponse' },
          ] as { id: Filter; n: number; label: string }[]).map((k) => (
            <button key={k.id} role="tab" aria-selected={filter === k.id} className={`oc-counter c-${k.id}${filter === k.id ? ' on' : ''}`} onClick={() => setFilter(k.id)}>
              <strong>{k.n}</strong>
              <span>{k.label}</span>
            </button>
          ))}
        </div>
        <div className="row-gap">
          <ExpandSearch value={q} onChange={setQ} />
          <Segmented
            value={view}
            onChange={(v) => {
              setView(v)
              try {
                localStorage.setItem('resume-offers-view', v)
              } catch {
                /* ignore */
              }
            }}
            options={[
              { value: 'folders', label: <FolderOpen size={15} />, title: 'Dossiers' },
              { value: 'cards', label: <List size={15} />, title: 'Liste par étapes' },
              { value: 'columns', label: <Columns3 size={15} />, title: 'Colonnes par statut' },
              { value: 'stats', label: <BarChart3 size={15} />, title: 'Statistiques de recherche' },
            ]}
          />
          <Menu
            align="right"
            trigger={(t) => (
              <button className="btn primary" onClick={t}>
                <Plus size={16} /> Candidature <ChevronDown size={14} />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuItem
                  icon={<Link2 size={15} />}
                  onClick={() => {
                    close()
                    setImporting(true)
                  }}
                >
                  À une offre, depuis son lien
                </MenuItem>
                <MenuItem
                  icon={<Pencil size={15} />}
                  onClick={() => {
                    close()
                    const o = newOffer()
                    saveOffer(o)
                    setEditing(o.id)
                  }}
                >
                  À une offre, saisie à la main
                </MenuItem>
                <MenuItem
                  icon={<Building2 size={15} />}
                  onClick={() => {
                    close()
                    setSpontaneous(true)
                  }}
                >
                  Candidature spontanée
                </MenuItem>
              </>
            )}
          </Menu>
        </div>
      </div>
  )
  return (
    <>
      {!boardMode && toolbar}
      {!offers.length ? (
        <div className="empty-state">
          <Briefcase size={28} className="muted" />
          <h2>Aucune offre</h2>
          <p>Ajoutez une offre depuis son lien : vous y rattacherez ensuite un CV et une lettre de motivation, et suivrez l'avancement de la candidature.</p>
          <div className="row-gap">
            <button className="btn primary" onClick={() => setImporting(true)}>
              <Link2 size={16} /> Ajouter une offre
            </button>
            <button className="btn" onClick={() => setSpontaneous(true)}>
              <Building2 size={16} /> Candidature spontanée
            </button>
          </div>
        </div>
      ) : view === 'stats' ? (
        <OfferStats offers={offers} />
      ) : view === 'folders' ? (
        boardMode ? (
          <FolderBoard
            groups={(filter === 'all' ? STAGES : STAGES.filter((g) => g.id === filter || g.column === filter)).map((g) => ({ id: g.id, title: g.title, sub: g.sub, column: g.column, items: shown.filter((o) => stageOf(o) === g.id) })).filter((g) => g.items.length)}
            defaultFolded={['done', 'silent']}
            card={(o) => <FolderCard offer={o} docs={docsOf(o)} next={nextStep(o, docsOf(o)).text} onOpen={(el) => setFolder({ id: o.id, el })} />}
            tabOf={(o) => tintOf(o).tab}
            overlay={toolbar}
          />
        ) : (
          <p className="muted">Aucune candidature ici{nq ? ' pour cette recherche' : ''}.</p>
        )
      ) : view === 'columns' ? (
        <div className={`offer-columns${openId && shown.some((o) => o.id === openId) ? ' has-open' : ''}`}>
          {(Object.keys(JOB_STATUS) as JobStatus[]).map((st) => {
            const col = shown.filter((o) => (o.status ?? 'todo') === st)
            return (
              <div key={st} className={`offer-col st-${st}`}>
                <h3>
                  {JOB_STATUS[st]} <span>{col.length}</span>
                </h3>
                {col.map((o) => row(o, true))}
              </div>
            )
          })}
        </div>
      ) : (
        <div className={`offer-list${openId && shown.some((o) => o.id === openId) ? ' has-open' : ''}`}>
          {!shown.length && <p className="muted">Aucune candidature ici{nq ? ' pour cette recherche' : ''}.</p>}
          {(filter === 'all' ? STAGES : STAGES.filter((g) => g.id === filter || g.column === filter)).map((g) => {
            const items = shown.filter((o) => stageOf(o) === g.id)
            if (!items.length) return null
            const closed = g.id === 'done' || g.id === 'silent'
            const collapsed = closed && filter === 'all' && !doneOpen && !items.some((o) => o.id === openId) && !nq
            return (
              <section key={g.id} className={`job-zone oz-${g.id}`}>
                <div className="zone-head">
                  <span className="zone-dot" />
                  <h3>{g.title}</h3>
                  <span className="muted small">{g.sub}</span>
                  <span className="zone-line" />
                  <span className="muted small">{items.length}</span>
                  {closed && doneOpen && filter === 'all' && (
                    <button className="btn xs ghost" onClick={() => setDoneOpen(false)}>
                      Replier
                    </button>
                  )}
                </div>
                {collapsed ? (
                  <button className="zone-more" onClick={() => setDoneOpen(true)}>
                    Afficher les {items.length} candidature{items.length > 1 ? 's' : ''} {g.id === 'silent' ? 'sans réponse' : `refusée${items.length > 1 ? 's' : ''}`}
                  </button>
                ) : (
                  items.map((o) => row(o))
                )}
              </section>
            )
          })}
        </div>
      )}
      {editingOffer && (
        <Modal
          open
          wide
          onClose={() => setEditing(null)}
          title="Offre d'emploi"
          footer={
            <button className="btn primary" onClick={() => setEditing(null)}>
              Fermer
            </button>
          }
        >
          <OfferFields offer={editingOffer} onChange={saveOffer} compact />
        </Modal>
      )}
      {folder && offersMap[folder.id] && (
        <FolderOpenView
          offer={offersMap[folder.id]}
          docs={docsOf(offersMap[folder.id])}
          next={nextStep(offersMap[folder.id], docsOf(offersMap[folder.id])).text}
          origin={folder.el}
          initialPiece={folder.piece}
          onClose={() => setFolder(null)}
          onEditOffer={() => setEditing(folder.id)}
          onDetails={() => {
            setOpenId(folder.id)
            setDetails(folder.id)
          }}
          actions={(() => {
            const o = offersMap[folder.id]
            const fu = followUpLabel(o)
            return (
              <span className="fo-icons">
                {/* relance due : préparer le mail (ou noter un appel, un message LinkedIn), modèle et adresse compris */}
                {fu?.due && (
                  <button className="fo-chip relance" onClick={() => setRelanceFor(o.id)} title={fu.title}>
                    <BellRing size={15} /> {fu.label === 'Seconde relance' ? 'Préparer la seconde relance' : 'Préparer la relance'}
                  </button>
                )}
                <button className="fo-chip" onClick={() => {
                  setOpenId(folder.id)
                  setDetails(folder.id)
                }}>
                  Fiche détaillée
                </button>
              </span>
            )
          })()}
        />
      )}
      {relanceFor && offersMap[relanceFor] && <FollowUpModal offer={offersMap[relanceFor]} onClose={() => setRelanceFor(null)} />}
      {details && offersMap[details] && (
        <Modal open wide bare onClose={() => setDetails(null)} title="Fiche de la candidature">
          <div className="offer-list details-in-modal">{row(offersMap[details], false, true)}</div>
        </Modal>
      )}
      <OfferImportModal open={importing} onClose={() => setImporting(false)} />
      {spontaneous && <SpontaneousModal onClose={() => setSpontaneous(false)} onCreated={(o) => setAnalyseNew(o)} />}
      {analyseNew && <CompanyAnalysisModal offer={useDocs.getState().offers[analyseNew.id] ?? analyseNew} onClose={() => setAnalyseNew(null)} />}
    </>
  )
}


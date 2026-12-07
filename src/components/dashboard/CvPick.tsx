// Choix du CV de départ pour une candidature : les CV existants classés par proximité avec l'annonce.
import { useMemo, useState } from 'react'
import { Check, ChevronDown, ChevronUp, Sparkles, Star } from 'lucide-react'
import type { ResumeDoc } from '../../types'
import { useDocs } from '../../store/documents'
import { rankCvs, type CvRank, type JobForPick } from '../../lib/cvPick'
import { Modal } from '../ui'
import { CountUp } from '../../lib/useCountUp'

const pctTone = (n: number) => (n >= 70 ? 'ok' : n >= 45 ? 'mid' : 'low')

export function useCvRanking(job: JobForPick | null) {
  const docs = useDocs((s) => s.docs)
  return useMemo(() => {
    if (!job?.text.trim()) return []
    const cvs = Object.values(docs).filter((d): d is ResumeDoc => d.kind === 'resume')
    return rankCvs(cvs, job)
  }, [docs, job])
}

function Row({ r, on, onPick }: { r: CvRank; on: boolean; onPick: () => void }) {
  const offer = useDocs((s) => (r.doc.offerId ? s.offers[r.doc.offerId] : undefined))
  return (
    <button className={`cvp-row${on ? ' on' : ''}`} onClick={onPick}>
      <span className={`cvp-score ${pctTone(r.score)}`}><CountUp value={r.score} /> %</span>
      <span className="cvp-main">
        <strong>
          {r.doc.name}
          {r.doc.reference && (
            <em className="cvp-ref" title="CV de référence">
              <Star size={11} /> référence
            </em>
          )}
        </strong>
        <span className="muted small">
          {[offer ? `utilisé pour ${offer.company || offer.title}` : '', `${r.matched}/${r.total} mots-clés de l'annonce`].filter(Boolean).join(' · ')}
        </span>
        {r.missing.length > 0 && <span className="small cvp-miss">Manque : {r.missing.join(', ')}</span>}
      </span>
      {on && <Check size={16} className="cvp-check" />}
    </button>
  )
}

/** Fenêtre de choix : les 3 meilleurs CV, le premier présélectionné ; « Choisir un autre CV » pour toute la liste. */
export function CvPickModal({ job, title = 'CV de départ', confirm = 'Créer le CV adapté', onPick, onClose }: { job: JobForPick; title?: string; confirm?: string; onPick: (cv: ResumeDoc) => void; onClose: () => void }) {
  const ranked = useCvRanking(job)
  const [sel, setSel] = useState<string | undefined>(undefined)
  const [all, setAll] = useState(false)
  const chosen = ranked.find((r) => r.doc.id === sel) ?? ranked[0]
  const shown = all ? ranked : ranked.slice(0, 3)
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Annuler
          </button>
          <button className="btn primary" disabled={!chosen} onClick={() => chosen && onPick(chosen.doc)}>
            <Sparkles size={14} /> {confirm}
          </button>
        </>
      }
    >
      <div className="form-stack cvp">
        <p className="muted small">
          Tes CV classés selon les mots-clés de l'annonce qu'ils contiennent déjà et la ressemblance de leur intitulé avec le poste. Une copie du CV choisi est créée pour cette candidature, l'original reste intact.
        </p>
        {!ranked.length && <p className="notice">Aucun CV à comparer : le texte de l'annonce est vide, ou tu n'as pas encore de CV.</p>}
        <div className="cvp-list">
          {shown.map((r) => (
            <Row key={r.doc.id} r={r} on={r.doc.id === chosen?.doc.id} onPick={() => setSel(r.doc.id)} />
          ))}
        </div>
        {ranked.length > 3 && (
          <button className="link small cvp-more" onClick={() => setAll(!all)}>
            {all ? (
              <>
                <ChevronUp size={13} /> Seulement les 3 meilleurs
              </>
            ) : (
              <>
                <ChevronDown size={13} /> Choisir un autre CV ({ranked.length - 3} de plus)
              </>
            )}
          </button>
        )}
      </div>
    </Modal>
  )
}

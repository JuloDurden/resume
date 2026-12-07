// CV existant le plus adapté comme base pour une offre : mots-clés de l'annonce déjà présents (analyse ATS),
// ressemblance de l'intitulé, petit bonus aux CV de référence et aux CV récents.
import type { ResumeDoc } from '../types'
import { matchKeywords } from './ats'
import { resumeToText } from './export'
import { titleSimilarity } from './match'

export interface CvRank {
  doc: ResumeDoc
  /** score global sur 100 */
  score: number
  /** score ATS (mots-clés) sur 100 */
  ats: number
  matched: number
  total: number
  /** mots-clés importants absents du CV */
  missing: string[]
  title: number
}

export interface JobForPick {
  title: string
  text: string
  company?: string
  location?: string
}

const DAY = 86400000

export function rankCvs(cvs: ResumeDoc[], job: JobForPick, now = Date.now()): CvRank[] {
  if (!job.text.trim()) return []
  const out = cvs.map((doc) => {
    const m = matchKeywords(resumeToText(doc), job.text, [], [], { company: job.company, location: job.location })
    const title = Math.max(titleSimilarity(job.title, doc.header.title ?? ''), titleSimilarity(doc.header.title ?? '', job.title))
    const bonus = (doc.reference ? 3 : 0) + (now - doc.updatedAt < 45 * DAY ? 2 : 0)
    const missing = m.keywords
      .filter((k) => k.match === 'none' || k.match === 'partial')
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 5)
      .map((k) => k.label)
    return { doc, score: Math.min(100, Math.round(m.score * 0.75 + title * 25 + bonus)), ats: m.score, matched: m.matched, total: m.total, missing, title }
  })
  return out.sort((a, b) => b.score - a.score || b.doc.updatedAt - a.doc.updatedAt)
}

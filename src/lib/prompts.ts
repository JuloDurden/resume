import type { ContactLink, DateValue, InterviewSlot, JobTarget, LetterDoc, ResumeDoc, Section, SectionItem, SectionType } from '../types'
import { ICONS, PICKABLE_ICONS } from './icons'
import { resumeContentJson } from './export'
import { uid } from './ids'
import { SECTION_DEFS } from '../data/sectionDefs'

export type ClaudeAction = 'summary' | 'bullets' | 'tailor' | 'letter' | 'ats' | 'translate' | 'interview' | 'improve-letter'

export interface ActionDef {
  id: ClaudeAction
  label: string
  description: string
  needsJob?: boolean
  result: 'text' | 'bullets' | 'resume-json' | 'letter-json' | 'none'
}

export const ACTIONS: ActionDef[] = [
  { id: 'tailor', label: 'Adapter le CV à l\'offre', description: 'Claude réécrit le CV pour l\'offre et vous collez le résultat : le CV de la candidature est mis à jour (une copie est créée depuis un CV de référence).', needsJob: true, result: 'resume-json' },
  { id: 'letter', label: 'Rédiger la lettre de motivation', description: 'Lettre personnelle et naturelle à partir du CV et de l\'offre, sur le ton de vos lettres réécrites.', needsJob: true, result: 'letter-json' },
  { id: 'summary', label: 'Améliorer le résumé', description: 'Un résumé percutant de 3 à 4 lignes.', result: 'text' },
  { id: 'bullets', label: 'Réécrire les puces d\'un poste', description: 'Puces orientées résultats, avec verbes d\'action.', result: 'bullets' },
  { id: 'ats', label: 'Analyse ATS approfondie', description: 'Diagnostic détaillé du CV face à l\'offre, à lire dans Claude.', needsJob: true, result: 'none' },
  { id: 'interview', label: 'Préparer l\'entretien', description: 'Questions probables et éléments de réponse tirés du CV.', needsJob: true, result: 'none' },
  { id: 'translate', label: 'Traduire le CV en anglais', description: 'Une copie anglaise du CV est créée.', result: 'resume-json' },
]

const RULES = `Règles impératives :
- N'invente aucune expérience, compétence, certification, date ni chiffre. Si un résultat chiffré serait utile mais absent, écris [X] pour que je le complète.
- Écris en français (sauf demande contraire), sans tiret cadratin ni tiret demi-cadratin.
- Style sobre et factuel, sans superlatifs creux.
- Écris comme une personne écrit son CV : des phrases courtes et naturelles, jamais une juxtaposition de mots-clés.`

/** Claude connaît souvent l'utilisateur (mémoire, projets, conversations) : la lettre peut en profiter, sans rien inventer. */
const KNOW_ME = `- Si tu as des souvenirs de nos échanges ou un projet qui me concerne (parcours, façon d'écrire, ce que je cherche, ce que je veux mettre en avant ou éviter), sers-t'en pour que la lettre me ressemble. Uniquement des faits que je t'ai donnés moi-même ou qui figurent dans le CV ; en cas de doute, laisse de côté.`

const jobBlock = (job?: JobTarget) =>
  (job as { spontaneous?: boolean } | undefined)?.spontaneous && job?.description?.trim()
    ? `\n<candidature_spontanee>\nPas d'annonce : voici ce que j'ai appris de l'entreprise et ses besoins probables. Traite-les comme les attentes d'une offre, sans jamais écrire qu'il existe une annonce.\n${job.company ? `Entreprise : ${job.company}\n` : ''}${job.description.trim()}\n</candidature_spontanee>\n`
    : job?.description?.trim()
    ? `\n<offre_d_emploi>\n${job.title ? `Intitulé : ${job.title}\n` : ''}${job.company ? `Entreprise : ${job.company}\n` : ''}${job.description.trim()}\n</offre_d_emploi>\n`
    : ''

/** Annonce courte complétée par des savoirs de fiches métier ROME (panneau ATS) : à traiter comme des attentes implicites du métier, pas de l'offre. */
const romeBlock = (job?: JobTarget) => {
  const kept = (job?.romeExtra ?? []).filter((k) => (job?.extra ?? []).includes(k))
  return kept.length
    ? `\n<fiche_metier>\nL'annonce est courte : j'ai complété ses attentes avec des savoirs de la fiche métier ROME${job?.romeCodes?.length ? ` (${job.romeCodes.join(', ')})` : ''}. Ce sont les attentes habituelles du métier, pas des exigences écrites dans l'offre : elles pèsent moins que le texte de l'annonce.\n${kept.map((k) => `- ${k}`).join('\n')}\n</fiche_metier>\n`
    : ''
}

const cvBlock = (doc: ResumeDoc) => `\n<cv format="json">\n${JSON.stringify(resumeContentJson(doc), null, 2)}\n</cv>\n`

const JSON_SCHEMA = `Réponds uniquement avec un bloc \`\`\`json contenant un objet de même structure que le CV fourni :
{"header": {"name", "title", "contacts": [{"kind", "value"}]}, "sections": [{"type", "title", "items": [...]}]}
Conserve les types de section et les champs (title, subtitle, location, start, end, current, description, bullets, tags, level, icon, link). Les puces acceptent **gras** et *italique*.`

export function buildPrompt(action: ClaudeAction, doc: ResumeDoc, opts: { itemId?: string; letter?: LetterDoc; keywords?: string[]; styleExample?: string } = {}): string {
  const job = doc.job
  switch (action) {
    case 'summary':
      return `Tu es un expert du recrutement en France. Rédige le résumé de profil (3 phrases complètes, 350 à 500 caractères) placé en haut de mon CV : qui je suis, ce que j'apporte de précis, ce que je cherche, sans énumération d'outils.${job?.description ? ' Il doit répondre aux attentes de l\'offre ci-dessous.' : ''}
${RULES}
${cvBlock(doc)}${jobBlock(job)}
Réponds uniquement avec le texte du résumé, sans titre ni commentaire. Propose ensuite, après une ligne "---", deux variantes plus courtes.`
    case 'bullets': {
      const item = doc.sections.flatMap((s) => s.items).find((i) => i.id === opts.itemId)
      return `Tu es un expert du recrutement en France. Réécris les puces de ce poste pour qu'elles soient orientées résultats : une action, un périmètre, un résultat mesurable. Chaque puce est une vraie phrase qui commence par un nom d'action (« Administration de… », « Recueil et formalisation de… », « Pilotage de… »), pas une liste au format « Thème : nom, nom, nom ». 3 à 6 puces, une ligne et demie maximum chacune.${job?.description ? ' Mets en avant ce qui répond à l\'offre ci-dessous et reprends ses mots-clés quand c\'est exact.' : ''}
${RULES}

<poste>
${JSON.stringify({ poste: item?.title, entreprise: item?.subtitle, contexte: item?.description, puces: item?.bullets }, null, 2)}
</poste>
${jobBlock(job)}
Réponds uniquement avec les puces, une par ligne, chacune commençant par "- ".`
    }
    case 'tailor':
      return `Tu es un recruteur expérimenté en France qui connaît aussi le fonctionnement des ATS. Adapte mon CV à l'offre ci-dessous, sans rien inventer.
Le CV sera filtré par un logiciel, mais c'est un recruteur humain qui décidera, en le parcourant en moins d'une minute : il doit se lire comme un CV écrit par une personne, pas comme une liste de mots-clés. Cherche le juste milieu : les bons mots, dans de vraies phrases.
- Titre : l'intitulé de l'offre s'il correspond honnêtement à mon parcours, sinon l'intitulé le plus proche.
- Résumé : 3 phrases complètes, 450 caractères au plus. Qui je suis, ce que j'apporte de précis pour ce poste, ce que je cherche. Pas d'énumération d'outils ni de certifications (elles figurent plus bas).
- Puces d'expérience : 3 à 5 par poste, la plus utile pour l'offre en premier. Chaque puce est une phrase d'une à deux lignes qui commence par un nom d'action (« Administration de Microsoft 365 et du site WordPress… », « Recueil et formalisation des besoins de 5 équipes métier… », « Formation des utilisateurs à… ») et dit ce que j'ai fait, dans quel contexte, et le résultat ou l'objectif. Un verbe est possible quand la phrase le demande, mais garde la même forme dans tout le CV. Pas de format « Thème : nom, nom, nom ».
- Mots-clés de l'offre : reprends ceux qui décrivent exactement ce que j'ai fait, glissés dans les phrases. Chacun une ou deux fois dans tout le CV, pas répété dans le résumé, les puces, les réalisations et les compétences à la fois.
- Compétences : 8 à 12, courtes (2 à 4 mots), celles demandées par l'offre en tête, sans reprendre mot pour mot les réalisations. Une compétence peut porter des précisions entre parenthèses, par exemple « Microsoft 365 (Teams, SharePoint, Intune) » : garde ce format, ne garde que les précisions utiles pour l'offre (au plus 4), place en premier celles que l'offre cite, n'en invente aucune ; les précisions ne comptent pas dans les 8 à 12.
- Réalisations : 3 à 5 faits concrets et vérifiables, avec un chiffre quand il existe dans le CV.
- Formations, projets, langues et centres d'intérêt : garde le contenu, adapte seulement l'ordre si utile.
- Vise une page : en cas de doute, raccourcis plutôt que d'ajouter.${opts.keywords?.length ? `\n- Mots-clés absents de mon CV d'après l'analyse : ${opts.keywords.join(', ')}. Intègre-les uniquement s'ils correspondent à une compétence réelle déjà visible dans le CV.` : ''}${romeBlock(job) ? `\n- Savoirs de la fiche métier (bloc <fiche_metier>) : utilise-les pour choisir le vocabulaire du métier quand l'offre est muette, toujours après les mots de l'offre, et seulement s'ils décrivent ce que j'ai réellement fait.` : ''}
${RULES}
${cvBlock(doc)}${jobBlock(job)}${romeBlock(job)}
${JSON_SCHEMA}
Après le bloc JSON, liste en 5 lignes maximum les changements faits et les points que je dois vérifier.`
    case 'translate':
      return `Traduis mon CV en anglais professionnel (anglais britannique), en adaptant les intitulés de section et les formulations aux usages anglo-saxons. Garde les noms propres, entreprises et diplômes français tels quels avec une courte équivalence entre parenthèses si utile.
Ne rajoute aucune information.
${cvBlock(doc)}
${JSON_SCHEMA}`
    case 'letter':
      return `Aide-moi à écrire ma lettre de motivation ${(job as { spontaneous?: boolean } | undefined)?.spontaneous ? `pour une candidature spontanée chez ${job?.company || "l'entreprise ci-dessous"}` : "pour l'offre ci-dessous"}, à partir de mon CV.${(job as { spontaneous?: boolean } | undefined)?.spontaneous ? `
Il n'y a pas d'annonce : ne parle jamais d'« offre » ni d'« annonce ». Pars de leur situation (une actualité, un besoin identifié ci-dessous), montre en quoi mon parcours y répond concrètement, propose le ou les postes visés sans les imposer, et termine en demandant un échange plutôt qu'un entretien. L'objet est « Candidature spontanée - <poste visé> ». Si un interlocuteur est identifié, adresse-lui la lettre.` : ''} Elle doit sonner comme si je l'avais écrite moi-même : simple, directe, humaine, à la première personne. Un recruteur doit y entendre quelqu'un, pas lire un résumé de CV.
- 220 à 320 mots, 4 ou 5 paragraphes courts, phrases courtes, langage courant.
- Ouverture : pas de formule convenue (« Je me permets… », « Votre offre a retenu toute mon attention », « Fort de… »). Pars d'une chose vécue dans mon parcours qui fait écho au poste, en une ou deux phrases concrètes, puis relie-la à l'offre.
- Raconte plutôt qu'énumérer : une ou deux situations réelles tirées du CV, avec un détail concret (l'outil, le contexte, ce que j'ai fait, ce que ça a changé pour les équipes). Ne recopie pas le CV et n'aligne pas ses chiffres, ses outils et ses compétences.
- Mets en avant ce que j'apporte, pas ce qui me manque. Un écart avec l'offre (secteur, diplôme, outil, poste jamais occupé) ne s'aborde que s'il est central pour le poste, une seule fois et en une phrase, tournée vers l'avant : d'abord ce que j'ai déjà fait d'équivalent, puis ce que j'apprendrai ou ce que j'ai engagé pour aller plus loin (sur ce modèle : « Le secteur de l'énergie sera nouveau pour moi : j'y apporte … et j'apprendrai … avec l'équipe »). Jamais de liste de manques, jamais de phrase qui commence par un manque ou une négation (« Je dois être clair sur ce qui me manque », « Je n'ai jamais… », « Je ne connais pas… », « Mon diplôme est un Bac+2, pas un Bac+3 »). Ne compare pas mon diplôme à celui demandé : le CV le montre. Un outil ou un logiciel précis que je ne connais pas (un CRM, un ERP) ne se mentionne pas.
- Une phrase qui dit ce que je sais faire, avec des mots simples, en lien avec les missions de l'offre.
- Fin courte : la demande d'entretien en une phrase, sans surenchère.
- Pas de jargon RH, pas de mots-clés en série, pas de superlatifs. Dans la lettre, pas de [X] : si un chiffre manque, formule sans chiffre.
${KNOW_ME}${opts.styleExample ? `\n- Voici une lettre que j'ai réécrite moi-même : reprends son ton, sa façon de raconter et sa longueur, pas son contenu.\n<exemple_de_ma_lettre>\n${opts.styleExample}\n</exemple_de_ma_lettre>` : ''}
${RULES}
${cvBlock(doc)}${jobBlock(job)}
Réponds uniquement avec un bloc \`\`\`json de la forme :
{"subject": "Candidature au poste de ...", "salutation": "Madame, Monsieur,", "body": "paragraphe 1\\n\\nparagraphe 2\\n\\nparagraphe 3", "closing": "formule de politesse", "recipient": {"name": "", "title": "", "company": "", "address": ""}}`
    case 'improve-letter':
      return `Relis et améliore ma lettre de motivation : clarté, concision, orthographe. Garde ma voix, mes faits et ma façon de raconter ; ne la rends pas plus formelle, ne remplace pas les situations concrètes par des listes de compétences. Si une phrase met en avant un manque ou commence par une négation (« Je n'ai jamais… », « ce qui me manque »), reformule-la vers ce que j'apporte et ce que j'apprendrai, ou supprime-la si l'écart n'est pas central pour le poste.
${KNOW_ME}
${RULES}

<lettre>
${opts.letter ? JSON.stringify({ subject: opts.letter.subject, salutation: opts.letter.salutation, body: opts.letter.body, closing: opts.letter.closing }, null, 2) : ''}
</lettre>
${jobBlock(opts.letter?.job ?? job)}
Réponds uniquement avec un bloc \`\`\`json de la forme {"subject", "salutation", "body", "closing"} (paragraphes du body séparés par une ligne vide), puis liste en 3 lignes les principales modifications.`
    case 'ats':
      return `Tu es un expert des ATS (Taleo, Workday, SAP SuccessFactors, Teamtailor...) et du recrutement en France. Analyse mon CV face à l'offre :
1. Score de correspondance estimé sur 100 et justification courte.
2. Mots-clés et compétences de l'offre présents, absents, ou présents sous une autre formulation.
3. Exigences de l'offre non couvertes par le CV et comment les traiter honnêtement.
4. Les 5 modifications prioritaires, concrètes, avec la formulation proposée. Pour chacune, situe-la sans ambiguïté, avec les noms exacts tels qu'ils figurent dans mon CV :
   - la section (Résumé, Réalisations, Expérience, Compétences, Formation, Projets…) ;
   - pour une expérience : l'intitulé du poste, l'entreprise et les dates (ex. « Expérience › Responsable de secteur, Géant Casino (2007-2025) ») ;
   - l'action : remplacer une puce (cite-la mot pour mot), en ajouter une (dis après laquelle) ou en supprimer une ;
   - puis le texte proposé, prêt à coller.
   Ne propose jamais une « puce sur tel sujet » sans dire précisément où elle va.
5. Points de vigilance de lecture par un ATS.${romeBlock(job) ? `\nL'annonce étant courte, le bloc <fiche_metier> donne les attentes habituelles du métier : en 2 et 3, distingue ce qui vient de l'offre de ce qui vient de la fiche métier, et compte la fiche pour moins dans le score.` : ''}${opts.keywords?.length ? `\nMots-clés absents de mon CV d'après l'analyse automatique de l'application : ${opts.keywords.join(', ')}.` : ''}
Présente le résultat de façon structurée, avec des indicateurs visuels, et sois direct.
${RULES}
${cvBlock(doc)}${jobBlock(job)}${romeBlock(job)}`
    case 'interview':
      return `Prépare-moi à l'entretien pour l'offre ci-dessous :
1. Les 10 questions les plus probables (techniques, comportementales, motivation).
2. Pour chacune, les éléments de mon CV à utiliser, au format STAR quand c'est pertinent.
3. Les 3 points faibles de mon profil pour ce poste et comment les aborder.
4. 5 questions à poser au recruteur.
${RULES}
${cvBlock(doc)}${jobBlock(job)}`
  }
}

/* ---------- Lecture des réponses de Claude ---------- */

export function extractJson<T = unknown>(text: string): T {
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text)
  let body = fence ? fence[1] : text
  if (!fence) {
    const a = body.indexOf('{')
    const b = body.lastIndexOf('}')
    if (a < 0 || b < 0) throw new Error('Aucun JSON trouvé dans la réponse.')
    body = body.slice(a, b + 1)
  }
  return JSON.parse(body.trim()) as T
}

export function parseBullets(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^([-*•▸]|\d+[.)])\s+/.test(l))
    .map((l) => l.replace(/^([-*•▸]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
}

export function parseSummary(text: string): string {
  return text.split(/\n\s*---\s*\n/)[0].trim()
}

interface ClaudeResume {
  header?: { name?: string; title?: string; contacts?: { kind?: string; value?: string }[] }
  sections?: { type?: string; title?: string; items?: Partial<SectionItem>[] }[]
}

const CONTACT_KINDS: ContactLink['kind'][] = ['email', 'phone', 'location', 'linkedin', 'website', 'github', 'other', 'info']

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const strList = (v: unknown) => (Array.isArray(v) ? v.map(str).filter((x): x is string => !!x) : undefined)

function cleanDate(v: unknown): DateValue | undefined {
  if (!v) return
  if (typeof v === 'string' || typeof v === 'number') {
    const m = /(?:(\d{1,2})[/.-])?(\d{4})/.exec(String(v))
    return m ? { year: Number(m[2]), month: m[1] ? Number(m[1]) : undefined } : undefined
  }
  const o = v as DateValue
  const year = Number(o.year)
  if (!year || year < 1950 || year > 2100) return
  const month = Number(o.month)
  return { year, month: month >= 1 && month <= 12 ? month : undefined }
}

/** Nettoie une entrée renvoyée par Claude pour qu'elle respecte le format de l'application. */
export function cleanItem(raw: Partial<SectionItem> | undefined): SectionItem {
  const it = (raw ?? {}) as Record<string, unknown>
  const level = Number(it.level)
  return {
    id: uid(),
    title: str(it.title),
    subtitle: str(it.subtitle),
    location: str(it.location),
    start: cleanDate(it.start),
    end: cleanDate(it.end),
    current: it.current === true || undefined,
    description: str(it.description),
    bullets: strList(it.bullets),
    link: str(it.link),
    level: Number.isFinite(level) ? Math.max(0, Math.min(5, Math.round(level))) : undefined,
    tags: strList(it.tags),
    icon: typeof it.icon === 'string' && it.icon in ICONS ? it.icon : undefined,
    titleVariants: strList(it.titleVariants),
  }
}

/**
 * Lettre écrite ou retouchée à la main qui sert d'exemple de ton pour Claude : la plus récemment modifiée,
 * modifiée nettement après sa création (au moins 10 minutes), et assez longue pour être une vraie lettre.
 */
export function letterStyleExample(letters: LetterDoc[]): string | undefined {
  const l = letters
    .filter((x) => (x.body ?? '').trim().length > 600 && x.updatedAt - x.createdAt > 10 * 60000)
    .sort((a, b) => b.updatedAt - a.updatedAt)[0]
  return l?.body.trim()
}

/** Construit un nouveau CV à partir de la réponse JSON de Claude, en gardant le style et la disposition du CV source. */
export function resumeFromClaude(src: ResumeDoc, data: ClaudeResume, name: string): ResumeDoc {
  if (!data || !Array.isArray(data.sections)) throw new Error('Le JSON ne contient pas de liste "sections".')
  const sideTypes = new Set(src.layout.side.map((id) => src.sections.find((s) => s.id === id)?.type))
  const sections: Section[] = data.sections.map((s) => {
    const type = (s.type && s.type in SECTION_DEFS ? s.type : 'custom') as SectionType
    const prev = src.sections.find((x) => x.type === type)
    return {
      id: uid(),
      type,
      title: s.title || SECTION_DEFS[type].defaultTitle,
      options: prev ? { ...prev.options } : { ...SECTION_DEFS[type].defaults },
      items: (Array.isArray(s.items) ? s.items : []).map((it) => cleanItem(it)),
    }
  })
  const side = src.layout.columns === 2 ? sections.filter((s) => sideTypes.has(s.type)).map((s) => s.id) : []
  const main = sections.filter((s) => !side.includes(s.id)).map((s) => s.id)
  const contacts = Array.isArray(data.header?.contacts)
    ? data.header!.contacts!.filter((c) => c && typeof c.value === 'string' && c.value.trim()).map((c) => ({ id: uid(), kind: (CONTACT_KINDS.includes(c.kind as never) ? c.kind : 'other') as ContactLink['kind'], value: c.value!.trim() }))
    : src.header.contacts
  const now = Date.now()
  return {
    ...structuredClone(src),
    id: uid(),
    name,
    createdAt: now,
    updatedAt: now,
    header: { ...src.header, name: data.header?.name || src.header.name, title: data.header?.title ?? src.header.title, contacts },
    sections,
    layout: { ...src.layout, main, side },
  }
}

export const CLAUDE_URL = 'https://claude.ai/new'

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    return ok
  }
}

/* ---------- Import d'un CV PDF ---------- */

export function pdfImportPrompt(): string {
  const types = Object.values(SECTION_DEFS)
    .map((d) => `- "${d.type}" : ${d.label}`)
    .join('\n')
  return `Je te joins mon CV au format PDF. Convertis-le fidèlement en JSON pour que je puisse l'importer dans mon éditeur de CV.

Règles impératives :
- Recopie le texte tel quel : ne reformule pas, ne corrige pas, n'ajoute ni ne supprime aucune information.
- Respecte l'ordre des sections et des entrées du PDF. Si le CV a deux colonnes, traite chaque section entièrement avant de passer à la suivante.
- Une entrée par poste, diplôme, certification, langue, etc. Chaque ligne à puce devient un élément de "bullets", sans le symbole de puce.
- Dates au format {"month": 1 à 12, "year": AAAA} ; omets "month" s'il n'est pas indiqué. Pour un poste en cours, mets "current": true sans "end".
- Garde le **gras** présent dans les puces en l'entourant de deux astérisques.
- N'écris jamais de tiret cadratin ni de tiret demi-cadratin.

Format attendu, un seul bloc \`\`\`json :
{
  "header": {
    "name": "Prénom Nom",
    "title": "Titre sous le nom",
    "contacts": [{"kind": "email | phone | location | linkedin | website | github | other | info (texte sans lien, ex. permis)", "value": "..."}]
  },
  "sections": [
    {"type": "...", "title": "titre de la section tel qu'il apparaît", "items": [ ... ]}
  ]
}

Types de section disponibles (choisis le plus proche, sinon "custom") :
${types}

Champs d'une entrée selon le type :
- summary, text : {"description": "texte, paragraphes séparés par une ligne vide"}
- experience, education, projects, volunteering, custom : {"title": "poste ou diplôme", "subtitle": "entreprise ou école", "location": "ville", "start": {...}, "end": {...}, "current": false, "description": "contexte éventuel", "bullets": ["..."], "link": "url éventuelle"}
- certifications, awards, publications : {"title", "subtitle": "organisme", "end": {"year": AAAA}, "description"}
- skills : une entrée par groupe {"title": "nom du groupe ou vide", "tags": ["compétence 1", "compétence 2 (précision, précision)"], "level": 0 à 5 si une jauge est affichée}
- languages : {"title": "Anglais", "subtitle": "niveau écrit (ex. C1, courant)", "level": 0 à 5}
- achievements, interests : {"icon": un nom parmi ${PICKABLE_ICONS.join(', ')}, "title", "description"}
- references : {"title": "nom", "subtitle": "poste, entreprise", "description": "coordonnées"}

Après le bloc JSON, signale en une ou deux lignes ce que tu n'as pas pu lire ou classer avec certitude.`
}

/* ---------- Import d'une offre depuis son lien ---------- */

export function offerImportPrompt(url: string): string {
  return `Ouvre et lis cette offre d'emploi : ${url}

Si tu ne peux pas accéder à la page, dis-le clairement et n'invente rien : je te collerai le texte de l'annonce.

Sinon, réponds uniquement avec un bloc \`\`\`json de la forme :
{
  "title": "intitulé exact du poste",
  "company": "nom de l'employeur (pas le site d'annonces)",
  "location": "ville ou lieu",
  "contract": "CDI, CDD, alternance... si indiqué",
  "website": "domaine du site officiel de l'employeur (ex. montpellier.fr), si tu le connais avec certitude",
  "description": "texte complet de l'annonce : missions, profil, compétences, conditions. Recopie-le sans le résumer.",
  "contacts": [{"name": "", "role": "", "email": "", "phone": ""}]
}

Règles :
- Ne renseigne "contacts" qu'avec les personnes explicitement citées dans l'annonce (recruteur, responsable du recrutement). Sinon, laisse une liste vide. Ne cherche pas d'informations personnelles ailleurs.
- Laisse vide tout champ absent de l'annonce.
- N'écris jamais de tiret cadratin ni de tiret demi-cadratin.`
}

export interface ClaudeOffer {
  title?: string
  company?: string
  location?: string
  contract?: string
  website?: string
  description?: string
  contacts?: { name?: string; role?: string; email?: string; phone?: string }[]
}

/* ---------- Classement d'annonces par Claude ---------- */

export interface RankItem {
  id: string
  title: string
  company?: string
  location?: string
  contract?: string
  text?: string
  score?: number
}

export function jobRankPrompt(cvText: string, items: RankItem[], opts: { degree: number; targets: string[] }): string {
  const list = items
    .map(
      (i, n) =>
        `### Annonce ${n + 1} (id: ${i.id})
${i.title}${i.company ? `, ${i.company}` : ''}${i.location ? `, ${i.location}` : ''}${i.contract ? `, ${i.contract}` : ''}
${(i.text ?? '').replace(/\s+/g, ' ').slice(0, 1400) || '(texte de l\'annonce non disponible : juge sur l\'intitulé)'}`,
    )
    .join('\n\n')
  return `Tu es un conseiller en recrutement. Voici mon CV puis ${items.length} annonces. Évalue honnêtement, pour chacune, si je dois postuler.

Contexte :
- Métiers visés : ${opts.targets.join(', ') || 'voir le CV'}.
- Mon niveau de diplôme : ${opts.degree ? `bac+${opts.degree}` : 'sans diplôme du supérieur'} (plus mes certifications du CV).
- Je me repositionne : les postes junior ou débutant me conviennent très bien, ne les pénalise pas.
- Signale clairement une exigence bloquante (diplôme imposé, années d'expérience, langue, permis...).

Réponds uniquement avec un bloc \`\`\`json de la forme :
{"reviews": [{"id": "id exact de l'annonce", "score": 0 à 100, "verdict": "une phrase : postuler ou non, et pourquoi", "pros": ["points forts de mon profil pour ce poste"], "cons": ["manques ou risques"], "tip": "conseil concret pour la candidature (ce qu'il faut mettre en avant)"}]}

Règles : une entrée par annonce, avec l'id recopié à l'identique ; 2 à 4 éléments dans pros et cons ; phrases courtes ; n'écris jamais de tiret cadratin ni de tiret demi-cadratin.

## Mon CV
${cvText}

## Annonces
${list}`
}

export interface ClaudeReviews {
  reviews?: { id?: string; score?: number; verdict?: string; pros?: string[]; cons?: string[]; tip?: string }[]
}

/* ---------- Préparation d'entretien ---------- */

export function interviewPrepPrompt(cvText: string, offer: { title?: string; company?: string; location?: string; description?: string; url?: string; interviews?: InterviewSlot[] }): string {
  const slots = (offer.interviews ?? []).filter((s) => s.at || s.with || s.mode)
  const iv = slots.length
    ? `\n\n## L'entretien\n${slots.map((s, i) => `${slots.length > 1 ? `Étape ${i + 1} : ` : ''}${[s.at ? new Date(s.at).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '', s.mode === 'phone' ? 'par téléphone' : s.mode === 'video' ? 'en visio' : s.mode === 'site' ? 'sur place' : '', s.with ? `avec ${s.with}` : '', s.notes ?? ''].filter(Boolean).join(', ')}${s.done ? ` (passé${s.feeling ? `, impression : ${{ great: 'très bien passé', good: 'plutôt bien', mixed: 'mitigé', bad: 'pas bien passé' }[s.feeling]}` : ''})` : ''}${s.report ? `\nMon compte rendu :\n${s.report.trim()}` : ''}`).join('\n')}${slots.some((s) => s.done) ? "\nUne ou plusieurs étapes sont déjà passées : prépare l'étape suivante en t'appuyant sur mes comptes rendus (questions déjà posées, points à approfondir ou à corriger), sans répéter ce qui est acquis." : ''}\nAdapte la préparation à ce format et à ces interlocuteurs (un échange téléphonique avec un recruteur ne se prépare pas comme un entretien technique avec le futur manager).`
    : ''
  return `Tu es un coach en recrutement. Prépare-moi à l'entretien pour le poste ci-dessous, à partir de mon CV. Sois concret et honnête, n'invente rien sur mon parcours.

Réponds uniquement avec un bloc \`\`\`json de la forme :
{
  "company": "ce qu'il faut savoir sur l'employeur avant l'entretien (activité, taille, actualité, valeurs), en 4 à 6 phrases ; si tu ne le connais pas avec certitude, dis-le et indique quoi vérifier",
  "pitch": "ma présentation en 1 minute, à la première personne, adaptée à ce poste",
  "questions": [{"q": "question probable", "why": "ce que le recruteur cherche à vérifier", "answer": "ma réponse, au format STAR quand c'est pertinent, en m'appuyant sur une expérience réelle de mon CV"}],
  "weaknesses": [{"point": "point faible de mon profil pour ce poste", "how": "comment l'aborder positivement"}],
  "ask": ["question pertinente à poser au recruteur"],
  "checklist": ["chose à préparer ou vérifier avant l'entretien"]
}

Règles : 8 à 10 questions (motivation, métier, comportement, mises en situation), 3 points faibles, 5 questions à poser, 5 éléments de checklist ; phrases courtes ; n'écris jamais de tiret cadratin ni de tiret demi-cadratin.

## Mon CV
${cvText}

## Le poste
${[offer.title, offer.company, offer.location].filter(Boolean).join(', ')}${offer.url ? `\nLien : ${offer.url}` : ''}
${offer.description?.trim() || '(texte de l\'annonce non disponible : appuie-toi sur l\'intitulé et sur ce que tu sais de l\'employeur)'}${iv}`
}

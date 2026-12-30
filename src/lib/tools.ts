/*
 * Référentiel d'outils techniques : familles, variantes d'écriture, détection dans les annonces
 * et famille suggérée pour un outil ajouté à la main.
 */

export type ToolLevel = 0 | 1 | 2 | 3
export const LEVELS = ['Non', 'Débutant', 'Intermédiaire', 'Expert'] as const
/** poids d'un niveau dans la couverture d'une annonce */
export const LEVEL_WEIGHT = [0, 0.4, 0.75, 1] as const

export interface ToolEntry {
  level?: ToolLevel
  /** famille (référentiel, famille perso ou « Divers ») */
  family?: string
  /** ajouté à la main */
  custom?: boolean
  at: number
}

/** normes, méthodes et protocoles : ni logiciel ni produit */
export const NORMS = 'Normes & méthodes'

/** [nom affiché, variantes d'écriture] par famille ; les noms trop ambigus (Go, R, C, Word, Teams...) sont écartés */
export const FAMILIES: [string, [string, string[]?][]][] = [
  ['Gestion de projet & agilité', [['Jira'], ['Confluence'], ['Trello'], ['Notion'], ['Asana'], ['Monday', ['monday.com']], ['ClickUp'], ['MS Project', ['microsoft project']], ['Wrike'], ['Azure DevOps', ['azure boards']], ['Miro'], ['Klaxoon']]],
  ['Supervision & ITSM', [['GLPI'], ['Nexthink'], ['DEX', ['digital employee experience']], ['ControlUp'], ['1E', ['1e tachyon']], ['Lakeside SysTrack', ['systrack']], ['Jamf'], ['Workspace ONE', ['airwatch']], ['TeamViewer'], ['AnyDesk'], ['Lansweeper'], ['PDQ'], ['Zabbix'], ['Centreon'], ['Nagios'], ['ServiceNow'], ['Zendesk'], ['Jira Service Management', ['jira service desk']], ['EasyVista'], ['Freshdesk', ['freshservice']], ['OTRS'], ['Grafana'], ['Prometheus'], ['Datadog'], ['PRTG'], ['Splunk'], ['Ivanti'], ['SCCM', ['mecm', 'configuration manager']], ['Intune']]],
  ['Systèmes & virtualisation', [['Windows Server'], ['Windows', ['windows 10', 'windows 11', 'windows 7']], ['Android'], ['iOS'], ['Active Directory', ['ad ds', 'azure ad', 'entra id']], ['GPO', ['stratégies de groupe', 'group policy']], ['Linux'], ['Ubuntu'], ['Debian'], ['Red Hat', ['rhel', 'centos']], ['macOS', ['mac os']], ['VMware', ['vsphere', 'esxi', 'vcenter']], ['Hyper-V'], ['Proxmox'], ['Citrix'], ['Veeam'], ['Exchange'], ['PowerShell'], ['DNS'], ['DHCP'], ['WSUS'], ['Nutanix']]],
  ['Réseau & sécurité', [['Cisco'], ['Fortinet', ['fortigate']], ['Stormshield'], ['Palo Alto'], ['pfSense'], ['VPN'], ['VLAN'], ['TCP/IP', ['tcp ip']], ['Wi-Fi', ['wifi']], ['Firewall', ['pare-feu']], ['SIEM'], ['EDR'], ['Wireshark'], ['Microsoft Sentinel', ['azure sentinel', 'sentinel']], ['Aruba'], ['Meraki']]],
  ['Cloud & DevOps', [['Kubernetes', ['k8s']], ['Docker'], ['Ansible'], ['Terraform'], ['AWS', ['amazon web services']], ['Azure'], ['Google Cloud', ['gcp']], ['OpenShift'], ['Helm'], ['Jenkins'], ['GitLab CI', ['gitlab-ci', 'gitlab']], ['GitHub Actions'], ['ArgoCD', ['argo cd']], ['Puppet'], ['Vault'], ['Nginx'], ['Apache']]],
  ['Développement', [['HTML / CSS', ['html', 'css', 'html5', 'css3']], ['JavaScript', ['js']], ['TypeScript'], ['React', ['react.js', 'reactjs']], ['Angular'], ['Vue.js', ['vuejs']], ['Node.js', ['nodejs']], ['PHP'], ['Symfony'], ['Laravel'], ['Python'], ['Django'], ['Java'], ['Spring'], ['C#', ['c sharp']], ['.NET', ['dotnet', 'asp.net']], ['C++'], ['Bash', ['shell script', 'scripts shell']], ['Perl'], ['Ruby'], ['Kotlin'], ['Swift UI', ['swiftui']], ['Git', ['github']], ['API REST', ['api rest', 'api restful', 'restful']], ['Postman'], ['Selenium'], ['Cypress'], ['JUnit']]],
  ['Données & BI', [['SQL'], ['MySQL'], ['PostgreSQL', ['postgres']], ['Oracle'], ['SQL Server'], ['MongoDB'], ['Power BI', ['powerbi']], ['Tableau'], ['Qlik', ['qlikview', 'qlik sense', 'qlik view', 'nprinting']], ['Business Objects', ['bo', 'sap bo']], ['Looker'], ['Excel avancé', ['excel', 'tableaux croisés dynamiques', 'vba']], ['Power Query'], ['Talend'], ['Snowflake'], ['BigQuery'], ['Databricks'], ['Spark'], ['ETL']]],
  ['Bureautique & collaboratif', [['Microsoft 365', ['office 365', 'o365', 'pack office', 'suite office', 'microsoft office', 'powerpoint', 'microsoft teams', 'microsoft word']], ['Google Workspace', ['g suite', 'gsuite']], ['SharePoint'], ['Outlook'], ['WordPress'], ['Slack'], ['Zoom'], ['Canva']]],
  ['Création graphique & vidéo', [['Photoshop'], ['Illustrator'], ['InDesign'], ['Affinity', ['affinity photo', 'affinity designer']], ['Figma'], ['Adobe XD'], ['Premiere Pro', ['adobe premiere']], ['After Effects'], ['DaVinci Resolve'], ['Final Cut', ['final cut pro']], ['Blender'], ['Cinema 4D'], ['Unreal Engine', ['ue5', 'unreal']], ['Unity'], ['Lightroom'], ['GIMP'], ['Suite Adobe', ['adobe creative suite', 'creative cloud']]]],
  ['CAO, DAO & cartographie', [['AutoCAD', ['auto cad', 'autocad lt']], ['Revit'], ['SolidWorks'], ['CATIA'], ['SketchUp'], ['ArchiCAD'], ['Civil 3D'], ['Covadis'], ['Navisworks'], ['Autodesk Inventor'], ['Fusion 360'], ['Rhino 3D', ['rhinoceros 3d']], ['QGIS'], ['ArcGIS']]],
  ['IA générative', [['ChatGPT', ['openai']], ['Claude'], ['Gemini'], ['Mistral'], ['Copilot', ['microsoft copilot', 'github copilot']], ['Midjourney'], ['Stable Diffusion'], ['ComfyUI', ['comfy ui']], ['Prompt engineering'], ['LangChain']]],
  ['Gestion & logiciels métier', [['SAP'], ['Salesforce'], ['HubSpot'], ['Microsoft Dynamics', ['dynamics 365']], ['Odoo'], ['Sage'], ['Cegid'], ['Divalto'], ['AS400', ['as/400', 'ibm i']], ['Gold', ['gold symphonia']], ['ERP'], ['CRM'], ['WMS'], ['SIRH'], ['Workday'], ['ADP']]],
  [NORMS, [['ITIL'], ['Agile'], ['Scrum'], ['Kanban'], ['SAFe'], ['PRINCE2', ['prince 2']], ['PMP'], ['Lean'], ['Six Sigma'], ['COBIT'], ['TOGAF'], ['ISO 9001'], ['ISO 14001'], ['ISO 20000'], ['ISO 27001'], ['ISO 45001'], ['NIS 2', ['nis2']], ['RGPD', ['gdpr']], ['WCAG', ['rgaa']], ['HACCP'], ['APSAD'], ['EN12845', ['en 12845']], ['Réseaux mobiles (GSM à 5G)', ['gsm', 'gprs', 'umts', 'hspa', 'lte', 'lte-a', '4g', '5g']], ['Réseaux IoT (LPWA)', ['lpwa', 'lpwan', 'lora', 'lorawan', 'sigfox', 'nb-iot', 'c-v2x']]]],
]

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** nom normalisé (ou variante) vers [nom affiché, famille] */
const INDEX = new Map<string, [string, string]>()
for (const [fam, tools] of FAMILIES)
  for (const [name, alts] of tools) for (const k of [name, ...(alts ?? [])]) if (!INDEX.has(norm(k))) INDEX.set(norm(k), [name, fam])

export const toolOf = (s: string) => INDEX.get(norm(s))

/** familles reconnues sans être au référentiel : motifs de noms */
const GUESS: [RegExp, string][] = [
  [/\b(iso|iec|nf|en) ?\d{3,}|\b(norme|methode|certification)\b/, NORMS],
  [/\b(windows|macos|ubuntu|debian|linux|fedora|android|ios|server|vmware|hyper.?v|citrix)\b/, 'Systèmes & virtualisation'],
  [/\b(adobe|photo|illustr|figma|sketch|canva|blender|maya|3ds|cinema|render|video|davinci|premiere|after effects|comfy|stable diffusion|krita|procreate)/, 'Création graphique & vidéo'],
  [/\b(autocad|cad|cao|dao|revit|solidworks|catia|autodesk|bim|qgis|arcgis|sig)\b/, 'CAO, DAO & cartographie'],
  [/\b(gpt|llm|ia |ai |diffusion|copilot|gemini|claude|mistral|midjourney|dall)/, 'IA générative'],
  [/\b(sql|bi\b|data|tableau|qlik|looker|etl|warehouse|dataviz)/, 'Données & BI'],
  [/\b(aws|azure|gcp|cloud|docker|kube|ansible|terraform|ci\/cd|devops|jenkins)/, 'Cloud & DevOps'],
  [/\b(js|script|python|java|php|ruby|rust|kotlin|framework|\.net|react|vue|angular|node)/, 'Développement'],
  [/\b(firewall|vpn|cisco|fortinet|reseau|network|securite|security|wifi|routeur|switch)/, 'Réseau & sécurité'],
  [/\b(ticket|itsm|supervision|monitoring|helpdesk|glpi)/, 'Supervision & ITSM'],
  [/\b(jira|trello|projet)/, 'Gestion de projet & agilité'],
  [/\b(office|excel|word|outlook|sheets|docs|365|workspace)/, 'Bureautique & collaboratif'],
  [/\b(erp|crm|sap|sage|paie|compta|sirh|wms)/, 'Gestion & logiciels métier'],
]

/** Famille d'un outil : celle du référentiel, sinon devinée d'après son nom (undefined si rien ne correspond). */
export function familyOf(name: string): { family: string; known: boolean } | undefined {
  const t = toolOf(name)
  if (t) return { family: t[1], known: true }
  const n = ` ${norm(name)} `
  const g = GUESS.find(([re]) => re.test(n))
  return g ? { family: g[1], known: false } : undefined
}

// mots courants en français : détectés seulement sous une forme sans ambiguïté
const ONLY: Record<string, string[]> = { Notion: ['notion.so', 'notion (outil)'], Zoom: ['zoom meetings', 'zoom video'], Tableau: ['tableau software', 'tableau desktop', 'tableau server'], Claude: ['claude.ai', 'claude (anthropic)'], Gold: ['gold symphonia'], Monday: ['monday.com'], Sage: ['sage 100', 'sage x3', 'sage paie'],
  // « vous êtes agile », « safe », « lean » : la méthode seulement
  Agile: ['methode agile', 'methodes agiles', 'methodologie agile', 'methodologies agiles', 'mode agile', 'environnement agile', 'gestion de projet agile', 'projet agile', 'projets agiles', 'cadre agile', 'agile scrum', 'agile/scrum', 'scrum/agile', 'agile methodology', 'agile methodologies', 'agile environment'],
  SAFe: ['safe agile', 'scaled agile', 'agile safe', 'framework safe', 'methode safe'],
  Lean: ['lean management', 'lean manufacturing', 'lean six sigma', 'methode lean', 'demarche lean'] }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** expressions de détection, une par outil (nom et variantes, en mot entier) */
const DETECT: { name: string; family: string; re: RegExp }[] = FAMILIES.flatMap(([fam, tools]) =>
  tools.map(([name, alts]) => ({ name, family: fam, re: new RegExp(`(?:^|[^a-z0-9+#])(?:${(ONLY[name] ?? [name, ...(alts ?? [])]).map((k) => esc(norm(k))).join('|')})(?![a-z0-9+#])`) })),
)
// un outil cité dans une phrase de ce type est un plus, pas une exigence
// (« souhaité » n'en fait pas partie : dans les annonces, il annonce le plus souvent une exigence)
const NICE = /\b(un plus|apprecie|appreciee|idealement|serait un atout|est un atout|bonus|nice to have|eventuellement|serait appreciee?)\b/

// mention légale sur les données des candidats, pas une compétence RGPD
const LEGAL = /\b(donnees (personnelles|a caractere)|vos donnees|candidat\w*|processing|privacy|confidentialite)\b/

export interface FoundTool {
  name: string
  family: string
  /** exigé (sinon simplement apprécié) */
  required: boolean
}

// pied de page d'un site d'emploi : autres offres et recherches similaires (« Emploi Développeur Java »)
const SITE_FOOTER = /\n\s*(ces offres pourraient aussi vous (correspondre|int[ée]resser)|(offres|recherches|annonces|emplois) similaires|similar jobs)\b[\s\S]*$/i
export const withoutFooter = (text: string) => {
  const k = text.search(SITE_FOOTER)
  return k > 500 ? text.slice(0, k) : text
}

/** Outils cités dans une annonce (intitulé et texte), avec leur caractère exigé ou apprécié. */
export function toolsIn(title: string, text: string, extra: { name: string; family: string }[] = []): FoundTool[] {
  const sentences = norm(`${title}. ${withoutFooter(text)}`).split(/(?<=[.!?;\n•])\s+|\n+/)
  const out = new Map<string, FoundTool>()
  // un ajout perso entré depuis au référentiel (WCAG, iOS) garde la détection et la famille du référentiel
  const custom = extra.filter((x) => !toolOf(x.name)).map((x) => ({ ...x, re: new RegExp(`(?:^|[^a-z0-9+#])${esc(norm(x.name))}(?![a-z0-9+#])`) }))
  for (const s of sentences) {
    const nice = NICE.test(s)
    for (const d of [...DETECT, ...custom]) {
      if (!d.re.test(s) || (d.name === 'RGPD' && LEGAL.test(s))) continue
      const prev = out.get(d.name)
      out.set(d.name, { name: d.name, family: d.family, required: (prev?.required ?? false) || !nice })
    }
  }
  // « Azure DevOps » ne compte pas aussi comme « Azure », ni « Jira Service Management » comme « Jira »
  for (const [a, b] of [['Azure DevOps', 'Azure'], ['Jira Service Management', 'Jira'], ['Windows Server', 'Windows'], ['SQL Server', 'SQL']]) if (out.has(a)) out.delete(b)
  return [...out.values()]
}


/* ---------- Découverte : noms d'outils absents du référentiel ----------
   Dans une annonce, un nom propre cité près de « outils », « logiciels », « maîtrise de », « environnement technique »...
   ou un nom de l'intitulé repris dans le texte (« Chef de projet Nexthink ») est proposé comme outil, à confirmer. */
const STOP = new Set(
  `word ticketing wind espagnol espagnole italien italienne allemand allemande neerlandais portugais chinois arabe vous nous votre notre vos nos le la les un une des du de et ou en au aux pour par sur avec dans ce cette ces il elle ils elles si chef projet projets responsable manager ingenieur technicien technicienne experimente experimentee senior junior confirme confirmee montpellier france paris lyon marseille toulouse bordeaux nantes lille bac cdi cdd interim hf fh groupe societe entreprise client clients mission missions profil poste description competences qualites avantages experience experiences formation rejoignez rejoindre equipe equipes service services support gestion mise suivi etre afin ainsi tous toutes tout chaque plus tres bonne bon excellent excellente maitrise connaissance connaissances outils outil logiciels logiciel anglais francais english the and of to for with in on our you we your europe region occitanie sud nord est ouest lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre microsoft google adobe apple amazon ia ai digital digitale numerique informatique solution solutions plateforme plateformes environnement technique techniques technologies stack pack suite office expert experte cette votre leur leurs travail niveau minimum idealement souhaite apprecie atout plus maitriser connaitre utiliser utilisation methode methodes agile scrum kanban itil iso rgpd api web cloud saas data dsi pme eti kpi sla erp crm sirh rh`.split(' '),
)
const CONTEXT = /(outils?|logiciels?|solutions?|plateformes?|environnement technique|technologies|stack|ma[iî]trise (?:de|d'|des|du)|connaissances? (?:de|d'|des|du)|exp[ée]rience (?:sur|avec|de)|expertise (?:sur|de|en)|utilisation (?:de|d'|des))/gi
// énumération de sociétés ou de clients (« LCL, Pacifica et Crédit Agricole Assurances »), pas d'outils
const ORGS = /\b(caisses?|assurances|banques?|filiales?|mutuelles?|clients? (?:grands comptes )?(?:tels? que|comme))\b/i
const initials = (s: string) => s.trim().split(/\s+/).map((w) => w[0]).join('').toUpperCase()

const NAME = /^(?![A-Z]\d{4}$)(?:[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*|[A-Z][a-z0-9]{2,}|[A-Z][A-Z0-9]{3,7}|V\d+)$/

export function candidatesIn(title: string, text: string, company = ''): string[] {
  const out = new Set<string>()
  const skip = new Set(norm(company).split(' '))
  const word = (w: string) => NAME.test(w) && !STOP.has(norm(w)) && !skip.has(norm(w))
  text = withoutFooter(text)
  for (const m of text.matchAll(CONTEXT)) {
    const win = text.slice(m.index! + m[0].length, m.index! + m[0].length + 160).split(/[.!?\n]/)[0]
      // parenthèse après un outil connu (« Qlik (View, Sense) ») : ses modules ; après un sigle : son développé (« OT (Operational Technology) »)
      .replace(/([^\s,;:(]+)\s*\(([^)]*)(?:\)|$)/g, (all, w: string, inner: string) => (toolOf(w) || initials(inner) === w ? w : all))
    const lead = text.slice(Math.max(0, m.index! - 120), m.index!).split(/[.!?\n]/).pop()!
    if (ORGS.test(win) || ORGS.test(lead)) continue
    // « Septeo Solutions », « CA Technologies » : un nom de société, pas une annonce de liste
    if (/^[A-Z]/.test(m[0]) && /(?:^|\s)[A-Z][\w&-]* $/.test(lead)) continue
    // une liste (« Nexthink, ServiceNow et Intune ») : chaque élément d'un à trois mots, tous des noms propres
    for (const part of win.split(/,|;|\s+et\s+|\s+ou\s+|\/|\(|\)|:|·|•/)) {
      // « la maîtrise d'AutoCAD est appréciée » : le nom s'arrête au verbe
      const ws = part.replace(/\s(est|sont|serait|seraient|exigée?s?|requise?s?|souhaitée?s?|appréciée?s?|indispensables?|obligatoires?)(?=\s|$).*/, '').trim().split(/\s+/).filter(Boolean)
      if (!ws.length || ws.length > 3 || !ws.every(word)) continue
      const name = ws.join(' ')
      if (!toolOf(name) && !ws.some((w) => toolOf(w))) out.add(name)
    }
  }
  void title
  return [...out]
}


/* ---------- Extrait de l'annonce qui cite un outil ---------- */

export interface ToolExcerpt {
  before: string
  /** l'outil, tel qu'il est écrit dans l'annonce */
  hit: string
  after: string
  /** la phrase parle de l'entreprise elle-même : peut-être son propre produit */
  own?: boolean
}

// sans accents ni majuscules, un caractère pour un caractère : les positions restent celles du texte
const fold = (s: string) =>
  s
    .split('')
    .map((c) => {
      const x = c.normalize('NFD')[0].toLowerCase()
      return x.length === 1 ? (x === '’' ? "'" : x) : c
    })
    .join('')

const OWN = /\b(notre|nos|our)\b[^.]{0,40}\b(solutions?|plateformes?|logiciels?|produits?|applications?|platforms?|products?|software)\b|\bediteur (de|du|d')|\bnous (developpons|editons|concevons|commercialisons)\b|\bwe (build|develop|provide|design)\b/

/** Phrase complète de l'annonce où l'outil est cité (undefined s'il n'est que dans l'intitulé ou introuvable). */
export function excerptOf(name: string, text: string, company = ''): ToolExcerpt | undefined {
  const src = withoutFooter(text)
  const f = fold(src)
  const ref = toolOf(name)?.[0] ?? name
  const alts = FAMILIES.flatMap(([, ts]) => ts).find(([n]) => n === ref)?.[1] ?? []
  const keys = ONLY[ref] ?? [ref, ...alts]
  const body = keys.map((k) => esc(fold(k)).replace(/[\s']+/g, "[\\s']+")).join('|')
  const m = new RegExp(`(^|[^a-z0-9+#])(${body})(?![a-z0-9+#])`).exec(f)
  if (!m) return undefined
  const at = m.index + m[1].length
  const end = at + m[2].length
  const stop = /[.!?](?=\s)|\n/g
  let from = 0
  let to = src.length
  for (let s = stop.exec(src); s; s = stop.exec(src)) {
    if (s.index < at) from = s.index + 1
    else if (s.index >= end) {
      to = s.index + (s[0] === '\n' ? 0 : 1)
      break
    }
  }
  let before = src.slice(from, at).trimStart()
  let after = src.slice(end, to).trimEnd()
  // simple élément de liste (« AutoCAD ») : les lignes voisines le situent
  if (before.length + after.length < 12) {
    const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean)
    const prev = lines(src.slice(0, from)).slice(-2)
    const next = lines(src.slice(to)).slice(0, 2)
    before = [...prev, before].filter((x, k, l) => x || k === l.length - 1).join(' · ')
    after = [after, ...next].join(' · ')
  }
  // phrase à rallonge : on garde ce qui entoure l'outil
  if (before.length > 220) before = `… ${before.slice(before.indexOf(' ', before.length - 200) + 1)}`
  if (after.length > 220) after = `${after.slice(0, after.lastIndexOf(' ', 200))} …`
  const firm = fold(company).split(/[^a-z0-9]+/).find((w) => w.length >= 4 && !/^(groupe|group|societe|cabinet|agence|montpellier|france)$/.test(w))
  const line = fold(src.slice(from, to))
  const own = OWN.test(line) || (!!firm && new RegExp(`\\b${firm}\\b`).test(line))
  return { before, hit: src.slice(at, end), after, own: own || undefined }
}

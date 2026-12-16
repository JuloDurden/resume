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

/** [nom affiché, variantes d'écriture] par famille ; les noms trop ambigus (Go, R, C, Word, Teams...) sont écartés */
export const FAMILIES: [string, [string, string[]?][]][] = [
  ['Gestion de projet & agilité', [['Jira'], ['Confluence'], ['Trello'], ['Notion'], ['Asana'], ['Monday', ['monday.com']], ['ClickUp'], ['MS Project', ['microsoft project']], ['Wrike'], ['Azure DevOps', ['azure boards']], ['Miro'], ['Klaxoon']]],
  ['Supervision & ITSM', [['GLPI'], ['Zabbix'], ['Centreon'], ['Nagios'], ['ServiceNow'], ['Zendesk'], ['Jira Service Management', ['jira service desk']], ['EasyVista'], ['Freshdesk', ['freshservice']], ['OTRS'], ['Grafana'], ['Prometheus'], ['Datadog'], ['PRTG'], ['Splunk'], ['ITIL'], ['Ivanti'], ['SCCM', ['mecm', 'configuration manager']], ['Intune']]],
  ['Systèmes & virtualisation', [['Windows Server'], ['Windows 10', ['windows 11']], ['Active Directory', ['ad ds', 'azure ad', 'entra id']], ['GPO', ['stratégies de groupe', 'group policy']], ['Linux'], ['Ubuntu'], ['Debian'], ['Red Hat', ['rhel', 'centos']], ['macOS', ['mac os']], ['VMware', ['vsphere', 'esxi', 'vcenter']], ['Hyper-V'], ['Proxmox'], ['Citrix'], ['Veeam'], ['Exchange'], ['PowerShell'], ['DNS'], ['DHCP'], ['WSUS'], ['Nutanix']]],
  ['Réseau & sécurité', [['Cisco'], ['Fortinet', ['fortigate']], ['Stormshield'], ['Palo Alto'], ['pfSense'], ['VPN'], ['VLAN'], ['TCP/IP', ['tcp ip']], ['Wi-Fi', ['wifi']], ['Firewall', ['pare-feu']], ['SIEM'], ['EDR'], ['Wireshark'], ['ISO 27001'], ['Aruba'], ['Meraki']]],
  ['Cloud & DevOps', [['Kubernetes', ['k8s']], ['Docker'], ['Ansible'], ['Terraform'], ['AWS', ['amazon web services']], ['Azure'], ['Google Cloud', ['gcp']], ['OpenShift'], ['Helm'], ['Jenkins'], ['GitLab CI', ['gitlab-ci', 'gitlab']], ['GitHub Actions'], ['ArgoCD', ['argo cd']], ['Puppet'], ['Vault'], ['Nginx'], ['Apache']]],
  ['Développement', [['HTML / CSS', ['html', 'css', 'html5', 'css3']], ['JavaScript', ['js']], ['TypeScript'], ['React', ['react.js', 'reactjs']], ['Angular'], ['Vue.js', ['vuejs']], ['Node.js', ['nodejs']], ['PHP'], ['Symfony'], ['Laravel'], ['Python'], ['Django'], ['Java'], ['Spring'], ['C#', ['c sharp']], ['.NET', ['dotnet', 'asp.net']], ['C++'], ['Bash', ['shell script', 'scripts shell']], ['Perl'], ['Ruby'], ['Kotlin'], ['Swift UI', ['swiftui']], ['Git', ['github']], ['API REST', ['api rest', 'api restful', 'restful']], ['Postman'], ['Selenium'], ['Cypress'], ['JUnit']]],
  ['Données & BI', [['SQL'], ['MySQL'], ['PostgreSQL', ['postgres']], ['Oracle'], ['SQL Server'], ['MongoDB'], ['Power BI', ['powerbi']], ['Tableau'], ['Qlik', ['qlikview', 'qlik sense']], ['Looker'], ['Excel avancé', ['excel', 'tableaux croisés dynamiques', 'vba']], ['Power Query'], ['Talend'], ['Snowflake'], ['BigQuery'], ['Databricks'], ['Spark'], ['ETL']]],
  ['Bureautique & collaboratif', [['Microsoft 365', ['office 365', 'o365', 'pack office', 'suite office', 'microsoft office']], ['Google Workspace', ['g suite', 'gsuite']], ['SharePoint'], ['Outlook'], ['WordPress'], ['Slack'], ['Zoom'], ['Canva']]],
  ['Création graphique & vidéo', [['Photoshop'], ['Illustrator'], ['InDesign'], ['Affinity', ['affinity photo', 'affinity designer']], ['Figma'], ['Adobe XD'], ['Premiere Pro', ['adobe premiere']], ['After Effects'], ['DaVinci Resolve'], ['Final Cut', ['final cut pro']], ['Blender'], ['Cinema 4D'], ['Unreal Engine', ['ue5', 'unreal']], ['Unity'], ['Lightroom'], ['GIMP'], ['Suite Adobe', ['adobe creative suite', 'creative cloud']]]],
  ['IA générative', [['ChatGPT', ['openai']], ['Claude'], ['Gemini'], ['Mistral'], ['Copilot', ['microsoft copilot', 'github copilot']], ['Midjourney'], ['Stable Diffusion'], ['ComfyUI', ['comfy ui']], ['Prompt engineering'], ['LangChain']]],
  ['Gestion & logiciels métier', [['SAP'], ['Salesforce'], ['HubSpot'], ['Microsoft Dynamics', ['dynamics 365']], ['Odoo'], ['Sage'], ['Cegid'], ['Divalto'], ['AS400', ['as/400', 'ibm i']], ['Gold', ['gold symphonia']], ['ERP'], ['CRM'], ['WMS'], ['SIRH'], ['Workday'], ['ADP']]],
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
  [/\b(windows|macos|ubuntu|debian|linux|fedora|android|ios|server|vmware|hyper.?v|citrix)\b/, 'Systèmes & virtualisation'],
  [/\b(adobe|photo|illustr|figma|sketch|canva|blender|maya|3ds|cinema|render|video|davinci|premiere|after effects|comfy|stable diffusion|krita|procreate)/, 'Création graphique & vidéo'],
  [/\b(gpt|llm|ia |ai |diffusion|copilot|gemini|claude|mistral|midjourney|dall)/, 'IA générative'],
  [/\b(sql|bi\b|data|tableau|qlik|looker|etl|warehouse|dataviz)/, 'Données & BI'],
  [/\b(aws|azure|gcp|cloud|docker|kube|ansible|terraform|ci\/cd|devops|jenkins)/, 'Cloud & DevOps'],
  [/\b(js|script|python|java|php|ruby|rust|kotlin|framework|\.net|react|vue|angular|node)/, 'Développement'],
  [/\b(firewall|vpn|cisco|fortinet|reseau|network|securite|security|wifi|routeur|switch)/, 'Réseau & sécurité'],
  [/\b(ticket|itsm|supervision|monitoring|helpdesk|glpi)/, 'Supervision & ITSM'],
  [/\b(jira|trello|scrum|kanban|agile|projet)/, 'Gestion de projet & agilité'],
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
const ONLY: Record<string, string[]> = { Notion: ['notion.so', 'notion (outil)'], Zoom: ['zoom meetings', 'zoom video'], Tableau: ['tableau software', 'tableau desktop', 'tableau server'], Claude: ['claude.ai', 'claude (anthropic)'], Gold: ['gold symphonia'], Monday: ['monday.com'], Sage: ['sage 100', 'sage x3', 'sage paie'] }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** expressions de détection, une par outil (nom et variantes, en mot entier) */
const DETECT: { name: string; family: string; re: RegExp }[] = FAMILIES.flatMap(([fam, tools]) =>
  tools.map(([name, alts]) => ({ name, family: fam, re: new RegExp(`(?:^|[^a-z0-9+#])(?:${(ONLY[name] ?? [name, ...(alts ?? [])]).map((k) => esc(norm(k))).join('|')})(?![a-z0-9+#])`) })),
)
// un outil cité dans une phrase de ce type est un plus, pas une exigence
// (« souhaité » n'en fait pas partie : dans les annonces, il annonce le plus souvent une exigence)
const NICE = /\b(un plus|apprecie|appreciee|idealement|serait un atout|est un atout|bonus|nice to have|eventuellement|serait appreciee?)\b/

export interface FoundTool {
  name: string
  family: string
  /** exigé (sinon simplement apprécié) */
  required: boolean
}

/** Outils cités dans une annonce (intitulé et texte), avec leur caractère exigé ou apprécié. */
export function toolsIn(title: string, text: string, extra: { name: string; family: string }[] = []): FoundTool[] {
  const sentences = norm(`${title}. ${text}`).split(/(?<=[.!?;\n•])\s+|\n+/)
  const out = new Map<string, FoundTool>()
  const custom = extra.map((x) => ({ ...x, re: new RegExp(`(?:^|[^a-z0-9+#])${esc(norm(x.name))}(?![a-z0-9+#])`) }))
  for (const s of sentences) {
    const nice = NICE.test(s)
    for (const d of [...DETECT, ...custom]) {
      if (!d.re.test(s)) continue
      const prev = out.get(d.name)
      out.set(d.name, { name: d.name, family: d.family, required: (prev?.required ?? false) || !nice })
    }
  }
  // « Azure DevOps » ne compte pas aussi comme « Azure », ni « Jira Service Management » comme « Jira »
  for (const [a, b] of [['Azure DevOps', 'Azure'], ['Jira Service Management', 'Jira'], ['Windows Server', 'Windows 10'], ['SQL Server', 'SQL']]) if (out.has(a)) out.delete(b)
  return [...out.values()]
}

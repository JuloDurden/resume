/** Secteur géographique à couvrir lu dans une annonce (régions, départements), pour les postes de terrain. */

// préfecture de chaque département de métropole (lat, lon)
const DEPT: Record<string, [number, number]> = {
  '01': [46.21, 5.23], '02': [49.56, 3.62], '03': [46.57, 3.33], '04': [44.09, 6.24], '05': [44.56, 6.08], '06': [43.7, 7.27],
  '07': [44.74, 4.6], '08': [49.77, 4.72], '09': [42.97, 1.61], '10': [48.3, 4.08], '11': [43.21, 2.35], '12': [44.35, 2.57],
  '13': [43.3, 5.37], '14': [49.18, -0.37], '15': [44.93, 2.44], '16': [45.65, 0.16], '17': [46.16, -1.15], '18': [47.08, 2.4],
  '19': [45.27, 1.77], '2A': [41.93, 8.74], '2B': [42.7, 9.45], '21': [47.32, 5.04], '22': [48.51, -2.76], '23': [46.17, 1.87],
  '24': [45.18, 0.72], '25': [47.24, 6.02], '26': [44.93, 4.89], '27': [49.02, 1.15], '28': [48.44, 1.49], '29': [47.99, -4.1],
  '30': [43.84, 4.36], '31': [43.6, 1.44], '32': [43.65, 0.59], '33': [44.84, -0.58], '34': [43.61, 3.88], '35': [48.11, -1.68],
  '36': [46.81, 1.69], '37': [47.39, 0.69], '38': [45.19, 5.72], '39': [46.67, 5.55], '40': [43.89, -0.5], '41': [47.59, 1.33],
  '42': [45.44, 4.39], '43': [45.04, 3.88], '44': [47.22, -1.55], '45': [47.9, 1.9], '46': [44.45, 1.44], '47': [44.2, 0.62],
  '48': [44.52, 3.5], '49': [47.47, -0.55], '50': [49.12, -1.09], '51': [48.96, 4.36], '52': [48.11, 5.14], '53': [48.07, -0.77],
  '54': [48.69, 6.18], '55': [48.77, 5.16], '56': [47.66, -2.76], '57': [49.12, 6.18], '58': [46.99, 3.16], '59': [50.63, 3.06],
  '60': [49.43, 2.08], '61': [48.43, 0.09], '62': [50.29, 2.78], '63': [45.78, 3.08], '64': [43.3, -0.37], '65': [43.23, 0.08],
  '66': [42.7, 2.9], '67': [48.57, 7.75], '68': [48.08, 7.36], '69': [45.76, 4.84], '70': [47.62, 6.15], '71': [46.31, 4.83],
  '72': [48.0, 0.2], '73': [45.56, 5.92], '74': [45.9, 6.13], '75': [48.86, 2.35], '76': [49.44, 1.1], '77': [48.54, 2.66],
  '78': [48.8, 2.13], '79': [46.32, -0.46], '80': [49.89, 2.3], '81': [43.93, 2.15], '82': [44.02, 1.35], '83': [43.12, 5.93],
  '84': [43.95, 4.81], '85': [46.67, -1.43], '86': [46.58, 0.34], '87': [45.83, 1.26], '88': [48.17, 6.45], '89': [47.8, 3.57],
  '90': [47.64, 6.86], '91': [48.63, 2.44], '92': [48.89, 2.21], '93': [48.91, 2.44], '94': [48.79, 2.46], '95': [49.04, 2.08],
}

const d = (s: string) => s.split(' ')
// régions actuelles et anciennes, sur un texte sans accents ni tirets
const REGIONS: [RegExp, string, string[]][] = [
  [/\b(ile de france|idf|region parisienne)\b/, 'Île-de-France', d('75 77 78 91 92 93 94 95')],
  [/\bhauts de france\b/, 'Hauts-de-France', d('02 59 60 62 80')],
  [/\bnord pas de calais\b/, 'Nord-Pas-de-Calais', d('59 62')],
  [/\bpicardie\b/, 'Picardie', d('02 60 80')],
  [/\bnormandie\b/, 'Normandie', d('14 27 50 61 76')],
  [/\bgrand est\b/, 'Grand Est', d('08 10 51 52 54 55 57 67 68 88')],
  [/\bchampagne ardenne\b/, 'Champagne-Ardenne', d('08 10 51 52')],
  [/\blorraine\b/, 'Lorraine', d('54 55 57 88')],
  [/\balsace\b/, 'Alsace', d('67 68')],
  [/\bbretagne\b/, 'Bretagne', d('22 29 35 56')],
  [/\bpays de (la )?loire\b/, 'Pays de la Loire', d('44 49 53 72 85')],
  [/\b(centre val de loire|region centre)\b/, 'Centre-Val de Loire', d('18 28 36 37 41 45')],
  [/\bbourgogne franche comte\b/, 'Bourgogne-Franche-Comté', d('21 25 39 58 70 71 89 90')],
  [/\bbourgogne\b(?! franche)/, 'Bourgogne', d('21 58 71 89')],
  [/(?<!bourgogne )\bfranche comte\b/, 'Franche-Comté', d('25 39 70 90')],
  [/\b(auvergne rhone alpes|aura)\b/, 'Auvergne-Rhône-Alpes', d('01 03 07 15 26 38 42 43 63 69 73 74')],
  [/(?<!auvergne )\brhone alpes\b/, 'Rhône-Alpes', d('01 07 26 38 42 69 73 74')],
  [/\bauvergne\b(?! rhone)/, 'Auvergne', d('03 15 43 63')],
  [/\bnouvelle aquitaine\b/, 'Nouvelle-Aquitaine', d('16 17 19 23 24 33 40 47 64 79 86 87')],
  [/(?<!nouvelle )\baquitaine\b/, 'Aquitaine', d('24 33 40 47 64')],
  [/\bpoitou charentes?\b/, 'Poitou-Charentes', d('16 17 79 86')],
  [/\blimousin\b/, 'Limousin', d('19 23 87')],
  [/\boccitanie\b/, 'Occitanie', d('09 11 12 30 31 32 34 46 48 65 66 81 82')],
  [/\blanguedoc( roussillon)?\b/, 'Languedoc-Roussillon', d('11 30 34 48 66')],
  [/\bmidi pyrenees\b/, 'Midi-Pyrénées', d('09 12 31 32 46 65 81 82')],
  [/\b(paca|provence alpes cote d azur|region sud)\b/, 'Provence-Alpes-Côte d’Azur', d('04 05 06 13 83 84')],
  [/\bcorse\b/, 'Corse', d('2A 2B')],
]

// grandes villes, reconnues dans l'intitulé seulement (« Responsable régional (Amiens) », « (Remote, Paris) »)
const CITY: Record<string, string> = Object.fromEntries(
  `paris 75;marseille 13;aix en provence 13;lyon 69;villeurbanne 69;toulouse 31;nice 06;cannes 06;nantes 44;saint nazaire 44;strasbourg 67;montpellier 34;beziers 34;sete 34;bordeaux 33;lille 59;dunkerque 59;valenciennes 59;roubaix 59;rennes 35;reims 51;toulon 83;saint etienne 42;le havre 76;rouen 76;grenoble 38;dijon 21;angers 49;nimes 30;ales 30;clermont ferrand 63;le mans 72;brest 29;quimper 29;tours 37;amiens 80;limoges 87;annecy 74;perpignan 66;metz 57;besancon 25;orleans 45;mulhouse 68;colmar 68;caen 14;nancy 54;avignon 84;poitiers 86;versailles 78;la rochelle 17;pau 64;bayonne 64;biarritz 64;calais 62;arras 62;lens 62;troyes 10;lorient 56;vannes 56;chambery 73;niort 79;narbonne 11;carcassonne 11;valence 26;bourges 18;angouleme 16;chartres 28;evreux 27;beauvais 60;compiegne 60;saint quentin 02;laval 53;cholet 49;albi 81;castres 81;tarbes 65;agen 47;rodez 12;perigueux 24;brive 19;ajaccio 2A;bastia 2B;belfort 90;epinal 88;charleville mezieres 08;nevers 58;auxerre 89;chalon sur saone 71;macon 71;bourg en bresse 01;la roche sur yon 85;saint brieuc 22;cherbourg 50;la defense 92;nanterre 92;boulogne billancourt 92`
    .split(';')
    .map((x) => [x.replace(/ \S+$/, ''), x.replace(/^.* /, '')]),
)
const CITY_RE = new RegExp(`\\b(${Object.keys(CITY).join('|')})\\b`, 'g')

const norm = (s: string) =>
  ` ${s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[-–'’_]/g, ' ').replace(/[ \t]+/g, ' ')} `
// une phrase qui parle du territoire à couvrir
const ZONE = /\b(secteurs?|regions?|zones?|territoires?|departements?|perimetre|couvr\w*|basee? au coeur)\b/
const COMPANY = /\b(sites?|implantations?|implantee?s?|presente?s?|presence|siege|usines?|production|agences? (en|dans)|filiales?|patrimoine|bailleur|leader|premier|n ?1)\b/
const NUM = /^(0[1-9]|[1-8]\d|9[0-5]|2a|2b)$/

/** Régions et départements nommés comme secteur à couvrir (intitulé, puis phrases sur la zone). */
export function territoryOf(title: string, text: string): { label: string; depts: string[] } | undefined {
  // les phrases sur l'entreprise (« 26 sites dont 4 en Normandie ») ne décrivent pas le secteur du poste
  const parts = [title, ...text.split(/[.;!?\n•]+/)].map(norm).filter((p, k) => k === 0 || (ZONE.test(p) && !COMPANY.test(p)))
  const labels: string[] = []
  const depts = new Set<string>()
  // une ville ou une région dans l'intitulé situe le poste : le texte ne la contredit pas
  for (const [k, p] of parts.entries()) {
    if (k === 1 && depts.size) break
    if (k === 0)
      for (const m of p.matchAll(CITY_RE)) {
        depts.add(CITY[m[1]])
        labels.push(m[1].replace(/(^| )(?!(?:en|sur) )[a-z]/g, (c) => c.toUpperCase()))
      }
    for (const [re, label, ds] of REGIONS)
      if (re.test(p) && !labels.includes(label)) {
        labels.push(label)
        ds.forEach((x) => depts.add(x))
      }
    // « départements 75, 92, 93, 95 », « Secteurs : 62/59/80/60/02/95 »
    for (const m of p.matchAll(/\b(?:departements?|secteurs?)\s*:?\s*((?:(?:\d{2}|2[ab])\s*(?:,|\/|et|-|\s)\s*)+(?:\d{2}|2[ab]))\b/g)) {
      const nums = m[1].split(/[^\da-z]+|\bet\b/).filter((x) => NUM.test(x))
      if (nums.length) {
        nums.forEach((x) => depts.add(x.toUpperCase()))
        labels.push(`départements ${nums.map((x) => x.toUpperCase()).join(', ')}`)
      }
    }
  }
  return depts.size ? { label: labels.join(', '), depts: [...depts] } : undefined
}

const km = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => {
  const r = Math.PI / 180
  const x = (b.lon - a.lon) * r * Math.cos(((a.lat + b.lat) / 2) * r)
  const y = (b.lat - a.lat) * r
  return Math.sqrt(x * x + y * y) * 6371
}

/** Distance du domicile au département le plus proche du secteur (chef-lieu). */
export function territoryKm(home: { lat: number; lon: number }, depts: string[]): number | undefined {
  const ks = depts.map((x) => DEPT[x]).filter(Boolean).map(([lat, lon]) => km(home, { lat, lon }))
  return ks.length ? Math.round(Math.min(...ks)) : undefined
}

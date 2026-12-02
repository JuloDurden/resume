"""
Construit public/rome/skills.json à partir des fiches métiers (public/rome/fiches) :
libellés de compétences (savoir-faire et savoirs, hors certifications), leur thème France Travail,
pour chaque métier la liste de ses compétences, et les secteurs d'activité de chaque métier. Sert au radar à postes et au profil de compétences.

Usage : python3 scripts/build_rome_skills.py public/rome
"""
import json
import os
import sys

out = sys.argv[1]
labels, groups, lg = [], [], []
secteurs, si, ms = [], {}, {}
li, gi = {}, {}
metiers = {}
for name in sorted(os.listdir(os.path.join(out, 'fiches'))):
    f = json.load(open(os.path.join(out, 'fiches', name), encoding='utf-8'))
    ids = []
    blocks = [(g['g'], g['items']) for g in f['savoirFaire']] + [
        ('Savoirs · ' + g['g'], g['items']) for g in f['savoirs'] if g['g'] != 'Certifications et habilitations'
    ]
    for g, items in blocks:
        if g not in gi:
            gi[g] = len(groups)
            groups.append(g)
        for it in items:
            l = it['l'].strip()
            if l not in li:
                li[l] = len(labels)
                labels.append(l)
                lg.append(gi[g])
            if li[l] not in ids:
                ids.append(li[l])
    metiers[f['code']] = ids
    for x in f.get('secteurs', []):
        if x not in si:
            si[x] = len(secteurs)
            secteurs.append(x)
    ms[f['code']] = [si[x] for x in f.get('secteurs', [])]
with open(os.path.join(out, 'skills.json'), 'w', encoding='utf-8') as fh:
    json.dump({'labels': labels, 'groups': groups, 'lg': lg, 'metiers': metiers, 'secteurs': secteurs, 'ms': ms}, fh, ensure_ascii=False, separators=(',', ':'))
print(len(labels), 'compétences,', len(metiers), 'métiers')

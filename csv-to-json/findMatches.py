"""Finds repository records that are letters the site already has, by accession number
(20.801 = LSKAP20-801) or by shared wording of the transcriptions.
Reads the committed items.json shape; writes matchedItems.json for mergeNewMaterials.mjs
and leeser2_updated/site_matches.csv for people to review."""
import json, re, os, csv, collections
csv.field_size_limit(10**9)
B = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
items = [x for x in json.load(open(f'{B}/src/data/items.json')) if not x.get('addedFrom')]
owned = {re.sub(r'.*81431/([a-z0-9]+).*', r'\1', u) for x in items for u in x['manifestUrl']}
owned |= {u.split('/')[-2] for x in items for u in x['manifestUrl']}
recs = {r['unique_identifier'].split('81431/')[1]: r for r in csv.DictReader(open(f'{B}/leeser2_updated/leeser2_updated.csv', encoding='utf-8')) if r['uuid']}
TEI = os.path.expanduser('~/Github/leeser/TEI/')
def body(f):
    if not os.path.isfile(f): return ''
    m = re.search(r'<body.*</body>', open(f, encoding='utf-8', errors='replace').read(), re.S)
    return re.sub('<[^>]+>', ' ', m[0]) if m else ''
def shingles(t):
    w = re.findall(r'[^\W_]+', t.lower()); return {' '.join(w[i:i+4]) for i in range(len(w)-3)}
site = {x['id']: x for x in items}; low = {i.lower(): i for i in site}
S = {i: shingles(x['transcription'] or body(TEI + (x['xml'] or '-').split('/')[-1])) for i, x in site.items()}
idx = collections.defaultdict(list)
for i, v in S.items():
    for g in v: idx[g].append(i)
out, rows = {}, []
for a, r in recs.items():
    if a in owned: continue                                   # this record is the site item's own
    vals = [v for k, v in r.items() if k.startswith('metadata.identifier[') and v]
    if any(v.lower() in low for v in vals): continue          # already carries the site id
    fam = 'LSKAP' if 'Kaplan' in r['metadata.collection[1].value'] else 'KARP' if 'Karp' in r['metadata.provenance[1].value'] else None
    if not fam: continue
    acc = next((low[k] for v in vals if re.fullmatch(r'\d+\.\d+[a-z]?', v) and (k := 'lskap' + v.replace('.', '-')) in low), None)
    s = set() if r['transcription_status'].startswith('header') else shingles(body(f"{B}/leeser2_updated/{r['tei_file']}"))
    c = collections.Counter(o for g in s for o in idx[g] if o.startswith(fam))
    score = lambda o: c[o] / min(len(s), len(S[o])) if len(s) >= 15 and len(S.get(o, ())) >= 15 else 0
    best = max(c, key=score, default=None); b = score(best) if best else 0
    if acc and not (b >= .45 and score(acc) < .3): hit, how, sc = acc, 'accession number', score(acc)
    elif b >= .45: hit, how, sc = best, 'same wording', b; acc = None
    else: continue
    out[a] = hit
    note = f'wording is closer to {best} ({b:.2f})' if acc and best != acc and b > .45 else 'wording differs' if acc and len(s) >= 15 and len(S[acc]) >= 15 and sc < .3 else ''
    rows.append([a, r['metadata.title[1].value'], r['metadata.date[1].value'], hit, site[hit]['title'], '; '.join(site[hit]['date']), how, f'{sc:.2f}', note])
# strongest match first, so the best record supplies the images
rows.sort(key=lambda x: (x[3], -float(x[7]))); out = {x[0]: x[3] for x in rows}
json.dump(out, open(f'{B}/csv-to-json/matchedItems.json', 'w'), indent=1)
with open(f'{B}/leeser2_updated/site_matches.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f); w.writerow(['repository_ark', 'repository_title', 'repository_date', 'site_id', 'site_title', 'site_date', 'matched_by', 'wording_overlap', 'check']); w.writerows(rows)
print(len(out), collections.Counter(x[6] for x in rows))
d = collections.defaultdict(list)
for a, h in out.items(): d[h].append(a)
print('two records, one site item:', {h: v for h, v in d.items() if len(v) > 1})
for x in rows:
    if x[8] or float(x[7]) < .6: print(x[0], x[1][-85:], '|', x[3], x[4][-60:], '|', *x[6:])

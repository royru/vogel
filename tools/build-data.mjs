// Regenerates birds.json. Run: node tools/build-data.mjs
// Raw API responses are kept in .cache/, so re-runs are quick; delete it to fetch fresh data.
import { addVogelwarte, fetchSitemaps } from './vogelwarte.mjs';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const SPECIES = 200;
const MAX_IMAGES = 12;
const EXCLUDE = new Set(['Anas bahamensis', 'Cairina moschata', 'Cygnus atratus']); // escaped park birds
const WRONG_SPAN = new Set(['Streptopelia decaocto']); // Wikidata says 30 cm
const ROOT = new URL('../', import.meta.url);
const CACHE = new URL('.cache/', ROOT);
const INAT = 'https://api.inaturalist.org/v1/';
const INAT2 = 'https://api.inaturalist.org/v2/';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const BAD_IMAGE = /\b(eggs?|nests?|skeleton|skull|museum|mhnt|specimen|illustration|stamp|map|dead|feathers?|naumann|carcass|taxidermy|chicks?|nestlings?)\b/i;

const vogelwarte = fetchSitemaps();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
await mkdir(CACHE, { recursive: true });

// One request at a time per host, politely spaced, honouring Retry-After.
const queues = {};
function get(base, params) {
  const host = new URL(base).host;
  const job = (queues[host] ?? Promise.resolve()).then(() => load(base, params));
  queues[host] = job.catch(() => {});
  return job;
}
async function load(base, params) {
  const body = new URLSearchParams(params);
  const file = new URL(createHash('sha1').update(base + body).digest('hex') + '.json', CACHE);
  try { return JSON.parse(await readFile(file, 'utf8')); } catch {}
  const inat = base.startsWith(INAT) || base.startsWith(INAT2), post = !inat;
  for (let attempt = 1; ; attempt++) {
    // A failed or stalled connection counts as a temporary problem (status 599).
    const failed = e => ({ ok: false, status: 599, headers: new Headers(), reason: e.message });
    const res = await fetch(post ? base : `${base}?${body}`, {
      method: post ? 'POST' : 'GET',
      body: post ? body : undefined,
      headers: { 'User-Agent': 'bird-newtab-data-builder/1.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(20000),
    }).then(async r => ({ ok: r.ok, status: r.status, headers: r.headers, json: r.ok ? await r.json() : null })).catch(failed);
    const { json } = res;
    if (json && !json.error) {
      await writeFile(file, JSON.stringify(json));
      await sleep(inat ? 1000 : 300);
      return json;
    }
    const problem = json ? json.error.code : res.status;
    const temporary = json ? /too-busy|maxlag|ratelimited/.test(problem) : problem === 429 || problem >= 500;
    if (attempt === 6 || !temporary) throw new Error(`${problem} from ${base}`);
    const wait = Number(res.headers.get('retry-after')) || 10 * attempt;
    console.log(`${problem} from ${new URL(base).host}, waiting ${wait}s`);
    await sleep(wait * 1000);
  }
}

const text = html => (html ?? '').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]*>/g, ' ')
  .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;|&#160;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();

// ---- Species, names, families (iNaturalist)
const counts = locale => get(INAT + 'observations/species_counts',
  { place_id: 7236, taxon_id: 3, quality_grade: 'research', per_page: 500, locale });
const [de, en] = [await counts('de'), await counts('en')];
const enName = new Map(en.results.map(r => [r.taxon.id, r.taxon.preferred_common_name]));
const families = new Map((await get(INAT + 'taxa', { taxon_id: 3, rank: 'family', per_page: 200, order_by: 'observations_count', locale: 'de' }))
  .results.map(f => [f.id, f.preferred_common_name ?? f.name]));
const birds = de.results.filter(r => r.taxon.rank === 'species' && !EXCLUDE.has(r.taxon.name)).slice(0, SPECIES).map(({ taxon: t }) => ({
  id: t.id, la: t.name, de: t.preferred_common_name, en: enName.get(t.id),
  family: families.get(t.ancestor_ids.find(a => families.has(a))),
}));

// ---- Facts (Wikidata, matched by iNaturalist id so renamed species still match)
const facts = await get('https://query.wikidata.org/sparql', { query: `
SELECT DISTINCT ?id ?k ?v WHERE {
  VALUES ?id { ${birds.map(b => `"${b.id}"`).join(' ')} }
  ?x wdt:P3151 ?id.
  { ?x wdt:P18 ?v BIND("img" AS ?k) }
  UNION { ?x wdt:P51 ?v BIND("audio" AS ?k) }
  UNION { ?x p:P2050/psn:P2050/wikibase:quantityAmount ?v BIND("span" AS ?k) }
  UNION { ?x wdt:P141/rdfs:label ?v FILTER(lang(?v)="de") BIND("iucn" AS ?k) }
  UNION { ?x rdfs:label|skos:altLabel ?v FILTER(lang(?v) IN ("de","en")) BIND(lang(?v) AS ?k) }
}` });
const fact = new Map(birds.map(b => [String(b.id), {}]));
for (const { id, k, v } of facts.results.bindings) (fact.get(id.value)[k.value] ??= []).push(v.value);
const fileTitle = url => 'File:' + decodeURIComponent(url.split('/').pop()).replace(/_/g, ' ');

// ---- Commons images and sounds
const IMAGEINFO = { action: 'query', format: 'json', formatversion: 2, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata',
  iiurlwidth: 1920, iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl' };
const credit = p => {
  const i = p.imageinfo[0], m = i.extmetadata ?? {};
  return { by: text(m.Artist?.value).slice(0, 80) || 'Wikimedia Commons', lic: m.LicenseShortName?.value ?? '',
    licUrl: m.LicenseUrl?.value, page: i.descriptionurl };
};
const rejected = new Set(JSON.parse(await readFile(new URL('tools/rejected.json', ROOT), 'utf8')));
const usable = p => {
  const i = p.imageinfo?.[0];
  return i?.mime === 'image/jpeg' && i.width > 1920 && i.width / i.height >= 1.2 && i.width / i.height <= 2.2
    && !BAD_IMAGE.test(p.title) && !rejected.has(i.descriptionurl);
};
const toImage = p => ({ url: p.imageinfo[0].thumburl.split('?')[0], ...credit(p) });
async function byTitle(titles) {
  const out = new Map();
  for (const part of chunk([...new Set(titles)], 50))
    for (const p of (await get(COMMONS, { ...IMAGEINFO, titles: part.join('|') })).query.pages)
      if (p.imageinfo) out.set(p.title, p);
  return out;
}
// Alternate between photographers so one prolific author does not fill a species.
function varied(pages) {
  const groups = Object.values(Object.groupBy(pages, p => credit(p).by));
  const out = [];
  while (out.length < MAX_IMAGES && groups.some(g => g.length))
    for (const g of groups) if (g.length && out.length < MAX_IMAGES) out.push(g.shift());
  return out;
}

// iNaturalist helpers. Its photo licences are all version 4.0.
const ccUrl = code => code === 'cc0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : `https://creativecommons.org/licenses/${code.slice(3)}/4.0/`;
const inatCredit = (o, code) => ({ by: o.user.name || o.user.login, lic: code === 'cc0' ? 'CC0' : `${code.toUpperCase().replace('CC-', 'CC ')} 4.0`,
  licUrl: ccUrl(code), page: o.uri });
// Most favourited, openly licensed photos, one per photographer, for species with few on Commons.
async function favourites(b, count) {
  const res = await get(INAT2 + 'observations', { taxon_id: b.id, photos: true, photo_license: 'cc0,cc-by,cc-by-sa',
    quality_grade: 'research', order_by: 'votes', per_page: 100,
    fields: '(uri:!t,user:(id:!t,name:!t,login:!t),photos:(url:!t,license_code:!t,original_dimensions:(width:!t,height:!t)))' });
  const seen = new Set(), out = [];
  for (const o of res.results) {
    const p = o.photos[0], { width: w, height: h } = p?.original_dimensions ?? {};
    if (out.length === count) break;
    if (seen.has(o.user.id) || !/^cc(0|-by|-by-sa)$/.test(p?.license_code ?? '') || !p.url.includes('inaturalist-open-data')
      || !(w >= 1600 && w / h >= 1.2 && w / h <= 2.2) || rejected.has(o.uri)) continue;
    seen.add(o.user.id);
    out.push({ url: p.url.replace('/square.', '/original.').split('?')[0], ...inatCredit(o, p.license_code) });
  }
  return out;
}

const of = (b, k) => fact.get(String(b.id))[k] ?? [];
const files = await byTitle(birds.flatMap(b => [...of(b, 'img'), ...of(b, 'audio')].map(fileTitle)));

// Check in batches which species have a "Quality images" category, to avoid a request for each empty one.
const category = b => `Category:Quality images of ${b.la}`;
const filled = new Set();
for (const part of chunk(birds, 50))
  for (const p of (await get(COMMONS, { action: 'query', format: 'json', formatversion: 2, prop: 'categoryinfo', titles: part.map(category).join('|') })).query.pages)
    if (p.categoryinfo?.files) filled.add(p.title);

const images = Promise.all(birds.map(async b => {
  const res = !filled.has(category(b)) ? {} : await get(COMMONS, { ...IMAGEINFO, generator: 'categorymembers', gcmtitle: category(b),
    gcmtype: 'file', gcmlimit: 50, gcmsort: 'timestamp', gcmdir: 'desc' });
  const quality = (res.query?.pages ?? []).filter(usable);
  const main = of(b, 'img').map(u => fileTitle(u));
  const extra = main.map(t => files.get(t)).filter(p => p && usable(p) && !quality.some(q => q.title === p.title));
  b.images = varied([...quality, ...extra]).map(toImage);
  if (b.images.length < 5) b.images.push(...await favourites(b, 6 - b.images.length));
}));
const sounds = Promise.all(birds.map(async b => {
  const p = of(b, 'audio').map(u => files.get(fileTitle(u))).find(Boolean);
  if (p) { b.sound = { url: p.imageinfo[0].url.split('?')[0], ...credit(p) }; return; }
  const res = await get(INAT + 'observations', { taxon_id: b.id, sounds: true, sound_license: 'cc0,cc-by,cc-by-sa',
    quality_grade: 'research', order_by: 'votes', per_page: 10 });
  for (const o of res.results) {
    const s = o.sounds.find(s => /^cc(0|-by|-by-sa)$/.test(s.license_code ?? '') && s.file_url && !s.hidden);
    if (!s) continue;
    b.sound = { url: s.file_url.split('?')[0], ...inatCredit(o, s.license_code) };
    return;
  }
}));
await Promise.all([images, sounds]);

// ---- Assemble
const key = s => s.toLowerCase();
const owners = new Map();
for (const b of birds) for (const n of new Set([b.de, b.en, ...of(b, 'de'), ...of(b, 'en')].filter(Boolean).map(key)))
  owners.set(n, (owners.get(n) ?? 0) + 1);
for (const b of birds) {
  b.de ??= of(b, 'de')[0]; b.en ??= of(b, 'en')[0];
  b.de = b.de?.replace(/ß/g, 'ss'); // Swiss spelling
  const main = new Set([b.la, b.de, b.en].map(key));
  b.alt = [...new Set([...of(b, 'de'), ...of(b, 'en')])].filter(n => !main.has(key(n)) && owners.get(key(n)) === 1); // unambiguous only
  const span = of(b, 'span').map(v => Math.round(v * 100)).filter(v => v >= 10 && v <= 320);
  if (span.length && !WRONG_SPAN.has(b.la)) b.span = [Math.min(...span), Math.max(...span)];
  if (of(b, 'iucn')[0]) b.iucn = of(b, 'iucn')[0];
}
// A photo listed under several species has no single right answer.
const uses = {};
for (const b of birds) for (const i of b.images) uses[i.page] = (uses[i.page] ?? 0) + 1;
for (const b of birds) b.images = b.images.filter(i => uses[i.page] === 1);
addVogelwarte(birds.filter(b => b.de), await vogelwarte);
const ready = birds.filter(b => b.images.length && b.de && b.en);
await writeFile(new URL('birds.json', ROOT), '[\n' + ready.map(b => JSON.stringify(b)).join(',\n') + '\n]\n');
const n = f => ready.filter(f).length;
console.log({ birds: ready.length, images: ready.reduce((s, b) => s + b.images.length, 0), fewerThan3: n(b => b.images.length < 3),
  sounds: n(b => b.sound), wingspan: n(b => b.span), iucn: n(b => b.iucn), family: n(b => b.family), vogelwarte: n(b => b.vw) });
console.log('no usable image:', birds.filter(b => !b.images.length).map(b => b.de).join(', ') || 'none');

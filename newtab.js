import { LANGS, isCorrect, options, pick } from './quiz.js';
import { isBlocked, parseSites } from './sites.js';

const $ = id => document.getElementById(id);
const store = {
  get: (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const birds = await (await fetch('birds.json')).json();
const audio = new Audio();
let lang = store.get('lang', 'de');
let bird, image, done, verdict, failures = 0;

const choose = lastId => {
  const b = pick(birds, store.get('levels', {}), lastId);
  return { id: b.id, url: b.images[Math.floor(Math.random() * b.images.length)].url };
};

// Changes the layout. If that moves the photo, it glides to its new place and size while the text fades in.
let moving = [];
function setState(state) {
  if (document.body.dataset.state === state) return;
  const frame = $('frame'), from = frame.getBoundingClientRect();
  moving.forEach(a => a.cancel());
  moving = [];
  document.body.dataset.state = state;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  queueMicrotask(() => { // the new content is in place by then, but not painted yet
    const to = frame.getBoundingClientRect();
    if (from.width === to.width && from.top === to.top) return;
    const box = (r, x, y) => ({ width: `${r.width}px`, height: `${r.height}px`, marginBottom: `${to.height - r.height}px`, transform: `translate(${x}px, ${y}px)` });
    moving = [
      frame.animate([box(from, from.left - to.left, from.top - to.top), box(to, 0, 0)], { duration: 300, easing: 'cubic-bezier(.3, 0, .1, 1)' }),
      ...['title', 'text', 'credit'].map(id => $(id).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 180, fill: 'backwards', easing: 'ease-out' })),
    ];
  });
}

// The next photo is picked and preloaded early, so that the next tab opens instantly.
function show() {
  const queued = store.get('queued');
  bird = birds.find(b => b.id === queued?.id);
  image = bird?.images.find(i => i.url === queued.url);
  if (!image) {
    const c = choose(bird?.id);
    bird = birds.find(b => b.id === c.id);
    image = bird.images.find(i => i.url === c.url);
  }
  store.set('queued', choose(bird.id));
  sessionStorage.shown = JSON.stringify({ id: bird.id, url: image.url });
  done = false;
  audio.pause();
  $('photo').classList.remove('ready');
  $('photo').src = image.url;
  $('name').value = '';
  $('title').textContent = '';
  setState('question');
  $('guess').hidden = $('reveal').hidden = false;
  $('choices').hidden = $('answer').hidden = true;
  $('sound').hidden = !bird.sound;
  soundState(false);
  credits();
  showNote();
}

$('photo').onload = () => {
  failures = 0;
  $('photo').classList.add('ready');
  new Image().src = store.get('queued').url;
};
$('photo').onerror = () => {
  if (++failures < 4) show();
  else $('credit').textContent = 'Das Foto konnte nicht geladen werden. Bist du offline?';
};

function link(label, href) {
  const a = document.createElement('a');
  a.textContent = label;
  a.href = href;
  return a;
}
// Source pages usually contain the bird's name, so they are linked only after the reveal.
function creditLine(label, c) {
  const line = document.createElement('div');
  line.append(`${label}: `, done ? link(c.by, c.page) : c.by, ' · ', c.licUrl ? link(c.lic, c.licUrl) : c.lic);
  return line;
}
function credits() {
  $('credit').replaceChildren(creditLine('Foto', image), ...(bird.sound ? [creditLine('Stimme', bird.sound)] : []));
}

function offerChoices() {
  setState('choices');
  $('title').textContent = 'Leider nein';
  $('guess').hidden = true;
  $('choices').hidden = false;
  $('choices').replaceChildren(...options(bird, birds).map(b => {
    const button = document.createElement('button');
    const small = document.createElement('small');
    small.textContent = lang === 'la' ? b.de : b.la;
    button.append(b[lang], small);
    button.onclick = () => b === bird
      ? finish('right', 'Richtig ausgewählt.', 0)
      : finish('wrong', `Leider nein, nicht ${b[lang]}.`, 0);
    return button;
  }));
  $('choices').focus();
}

function finish(kind, message, level) {
  if (done) return;
  done = true;
  if (guessed) setFree();
  renderHold();
  verdict = { kind, message };
  const levels = store.get('levels', {});
  levels[bird.id] = level === 'up' ? (levels[bird.id] ?? 0) + 1 : level;
  store.set('levels', levels);
  renderAnswer();
  $('next').focus({ focusVisible: false });
}

const LABELS = { de: 'Deutsch', en: 'Englisch', la: 'Latein' };

function renderAnswer() {
  setState('answer');
  $('guess').hidden = $('choices').hidden = $('reveal').hidden = true;
  $('answer').hidden = false;
  $('verdict').className = verdict.kind;
  $('verdict').textContent = verdict.message;
  $('verdict').hidden = !verdict.message;
  $('title').textContent = bird[lang];
  const span = bird.span && [...new Set(bird.span)].join('–');
  const facts = [
    ...LANGS.filter(l => l !== lang).map(l => [LABELS[l], bird[l]]),
    ['Familie', bird.family],
    ['Spannweite', span && `${span} cm`],
    ['Bestand weltweit', bird.iucn && bird.iucn[0].toUpperCase() + bird.iucn.slice(1)],
  ];
  $('facts').replaceChildren(...facts.filter(([, value]) => value).map(([label, value]) => {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = label;
    dd.textContent = value;
    row.append(dt, dd);
    return row;
  }));
  credits();
  showNote();
  renderAbout();
}

// First sentences of the Wikipedia article. A few articles are only found under the common name.
async function renderAbout() {
  const b = bird, site = lang === 'en' ? 'en' : 'de';
  const more = b.vw ? site === 'en'
    ? ['More at the ', link('Swiss Ornithological Institute', `https://www.vogelwarte.ch/en/birds-of-switzerland/${b.vw[1]}/`), '.']
    : ['Mehr bei der ', link('Vogelwarte', `https://www.vogelwarte.ch/de/voegel-der-schweiz/${b.vw[0]}/`), '.'] : [];
  $('about').replaceChildren(...more);
  for (const title of [b.la, b[site]]) {
    try {
      const res = await fetch(`https://${site}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
      if (!res.ok) continue;
      const page = await res.json();
      if (b !== bird || !done || site !== (lang === 'en' ? 'en' : 'de')) return;
      $('about').replaceChildren(shorten(page.extract, site), ' ', link('Wikipedia', page.content_urls.desktop.page), ', CC BY-SA. ', ...more);
      return;
    } catch { return; } // offline: the facts are enough
  }
}
function shorten(text, locale) {
  let out = '';
  for (const { segment } of new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(text)) {
    if (out && (out + segment).length > 420) break;
    out += segment;
  }
  return out.trim();
}

$('guess').onsubmit = e => {
  e.preventDefault();
  if (!$('name').value.trim()) return;
  guessed = true;
  if (isCorrect($('name').value, bird, birds)) finish('right', 'Richtig.', 'up');
  else offerChoices();
};
$('reveal').onclick = () => finish('', '', 0);
$('next').onclick = show;
$('sound').onclick = () => {
  if (!audio.paused) return audio.pause();
  if (audio.src !== bird.sound.url) audio.src = bird.sound.url;
  audio.play().catch(e => { if (e.name !== 'AbortError') $('sound').textContent = 'Stimme nicht verfügbar'; });
};
function soundState(playing) {
  $('sound').classList.toggle('playing', playing);
  $('sound').textContent = playing ? 'Stimme anhalten' : 'Stimme hören';
}
audio.onplay = () => soundState(true);
audio.onpause = audio.onended = () => soundState(false);

// Advanced mode: background.js keeps this tab here until a guess was made and answered. "Auflösen" alone does not count.
const tabKey = `tab${(await chrome.tabs.getCurrent()).id}`;
let guessed = false, free = false, target;
const blocklist = () => store.get('mode', 'simple') === 'advanced' ? store.get('sites', '') : '';
const shareBlocklist = () => chrome.storage.local.set({ blocklist: blocklist() });
const blocked = url => isBlocked(url, parseSites(blocklist()));

chrome.storage.session.onChanged.addListener(({ [tabKey]: change }) => {
  if (!free && change?.newValue?.held && change.newValue.count !== change.oldValue?.count) showHold(change.newValue.held);
});
function showHold(url) {
  target = url;
  renderHold();
  if (!$('guess').hidden) $('name').focus();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  $('hold').animate({ transform: [0, -6, 5, -4, 2, 0].map(x => `translateX(${x}px)`) }, { duration: 420, easing: 'ease-in-out' });
}
function setFree() {
  free = true;
  chrome.storage.session.set({ [tabKey]: { free } });
}
function renderHold() {
  if (!target) return;
  const site = new URL(target).hostname.replace(/^www\./, '');
  $('hold').textContent = `Zuerst ein Vogel, dann ${site}.`;
  $('hold').hidden = free || !blocked(target);
  $('go').textContent = `Weiter zu ${site}`;
  $('go').hidden = !free;
}
$('go').onclick = () => { location.href = target; };

// Private notes on photos, only collected: { photo address: text }.
function showNote() {
  $('note-button').hidden = !done || !store.get('showNotes', false);
  $('note').value = store.get('notes', {})[image.url] ?? '';
}
$('note').oninput = () => {
  const { [image.url]: _, ...notes } = store.get('notes', {});
  if ($('note').value.trim()) notes[image.url] = $('note').value;
  store.set('notes', notes);
};
$('export').onclick = () => {
  const notes = store.get('notes', {});
  const list = birds.flatMap(b => b.images.filter(i => notes[i.url]).map(i => ({ note: notes[i.url], bird: b.de, latin: b.la, photo: i.url, page: i.page })));
  const a = link('', URL.createObjectURL(new Blob([JSON.stringify(list, null, 2)], { type: 'application/json' })));
  a.download = 'vogel-notizen.json';
  a.click();
  URL.revokeObjectURL(a.href);
};

function showMenu() {
  const mode = store.get('mode', 'simple');
  $('menu').elements.mode.value = mode;
  $('sites-field').hidden = mode !== 'advanced';
  $('menu').elements.showNotes.checked = store.get('showNotes', false);
  $('export').hidden = !Object.keys(store.get('notes', {})).length;
}
$('menu').onsubmit = e => e.preventDefault();
$('menu').oninput = () => {
  store.set('mode', $('menu').elements.mode.value);
  store.set('sites', $('sites').value);
  shareBlocklist();
  store.set('showNotes', $('menu').elements.showNotes.checked);
  showMenu();
  renderHold();
  showNote();
};
// Another tab may have changed the settings in the meantime.
$('menu').onbeforetoggle = e => {
  if (e.newState !== 'open') return;
  $('sites').value = store.get('sites', '');
  showMenu();
};

const langButtons = [...document.querySelectorAll('[data-lang]')];
const showLang = () => langButtons.forEach(b => b.setAttribute('aria-pressed', b.dataset.lang === lang));
for (const b of langButtons) b.onclick = () => {
  lang = b.dataset.lang;
  store.set('lang', lang);
  showLang();
  if (done) renderAnswer();
  else if (!$('choices').hidden) offerChoices();
};

addEventListener('keydown', e => {
  if (e.key === 'Escape') return document.activeElement.blur();
  if (e.target.matches('input, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  const button = { ArrowRight: 'next', s: 'sound', r: 'reveal' }[e.key];
  if (button && !$(button).hidden) $(button).click();
});

showLang();
shareBlocklist();
// If the site had already opened, this tab was sent back: show the same bird again.
const { held } = (await chrome.storage.session.get(tabKey))[tabKey] ?? {};
if (held && sessionStorage.shown) store.set('queued', JSON.parse(sessionStorage.shown));
show();
if (held) showHold(held);

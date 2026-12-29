// Pure quiz logic, kept apart from the page so it can be tested with Node.
export const LANGS = ['de', 'en', 'la'];

export const norm = s => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .normalize('NFD').replace(/[^a-z]/g, '');

export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

const closest = (guess, bird) => Math.min(...[bird.de, bird.en, bird.la, ...bird.alt].map(n => distance(guess, norm(n))));

// Small typos are fine, unless the guess is at least as close to another bird.
export function isCorrect(text, bird, birds) {
  const guess = norm(text);
  if (!guess) return false;
  const d = closest(guess, bird);
  if (d === 0) return true;
  if (d > (guess.length >= 9 ? 2 : guess.length >= 5 ? 1 : 0)) return false;
  return birds.every(b => b === bird || closest(guess, b) > d);
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Three wrong answers, relatives first, plus the right one.
export function options(bird, birds) {
  const others = shuffle(birds.filter(b => b !== bird));
  const related = b => bird.family && b.family === bird.family;
  return shuffle([bird, ...[...others.filter(related), ...others.filter(b => !related(b))].slice(0, 3)]);
}

// Level: missing = new, 0 = missed, 1+ = times known in a row. Missed birds return more often.
export const weight = level => level === undefined ? 2 : level === 0 ? 6 : 1 / level;

export function pick(birds, levels, lastId) {
  const pool = birds.filter(b => b.id !== lastId);
  let r = Math.random() * pool.reduce((s, b) => s + weight(levels[b.id]), 0);
  return pool.find(b => (r -= weight(levels[b.id])) < 0) ?? pool.at(-1);
}

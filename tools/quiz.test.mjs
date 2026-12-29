// Run: node --test 'tools/*.test.mjs'
import test from 'node:test';
import assert from 'node:assert/strict';
import { isCorrect, options, pick } from '../quiz.js';

const bird = (id, de, en, la, family, alt = []) => ({ id, de, en, la, family, alt });
const birds = [
  bird(1, 'Mauerläufer', 'Wallcreeper', 'Tichodroma muraria', 'A'),
  bird(2, 'Rabenkrähe', 'Carrion Crow', 'Corvus corone', 'B'),
  bird(3, 'Nebelkrähe', 'Hooded Crow', 'Corvus cornix', 'B'),
  bird(4, 'Kolkrabe', 'Common Raven', 'Corvus corax', 'B', ['Raven']),
  bird(5, 'Elster', 'Eurasian Magpie', 'Pica pica', 'B'),
  bird(6, 'Amsel', 'Eurasian Blackbird', 'Turdus merula', 'C', ['Schwarzdrossel']),
];

test('accepts all languages, aliases, umlaut spellings and small typos', () => {
  for (const g of ['Mauerläufer', 'mauerlaeufer', 'mauerlaufer', 'WALLCREEPER', 'tichodroma muraria', 'Mauerläfer'])
    assert.ok(isCorrect(g, birds[0], birds), g);
  assert.ok(isCorrect('schwarzdrossel', birds[5], birds));
});
test('rejects wrong, empty and other birds\' names, however similar', () => {
  assert.ok(!isCorrect('  ', birds[0], birds));
  assert.ok(!isCorrect('123', birds[0], birds));
  assert.ok(!isCorrect('Corvus cornix', birds[1], birds));
  assert.ok(!isCorrect('Corvus corone', birds[3], birds));
  assert.ok(!isCorrect('Krähe', birds[1], birds));
});
test('offers four distinct birds including the right one, relatives first', () => {
  for (let i = 0; i < 50; i++) {
    const o = options(birds[1], birds);
    assert.equal(new Set(o).size, 4);
    assert.ok(o.includes(birds[1]) && o.every(b => b.family === 'B'));
  }
});
test('never repeats the last bird and favours missed ones', () => {
  const seen = {};
  for (let i = 0; i < 4000; i++) { const b = pick(birds, { 2: 0, 3: 6 }, 1); seen[b.id] = (seen[b.id] ?? 0) + 1; }
  assert.equal(seen[1], undefined);
  assert.ok(seen[2] > 3 * seen[3]);
});

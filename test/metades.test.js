import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { handPts } from './sim.js';

// hands.js importa o MediaPipe (só roda no navegador); testa a lógica isolada.
const src = await readFile(new URL('../src/hands.js', import.meta.url), 'utf8');
const pega = (nome) => src.match(new RegExp(`export function ${nome}[\\s\\S]*?\\n}\\n`))[0].replace('export ', '');
const { repartePorDona, caixaDaMao } = new Function(`${pega('repartePorDona')}; ${pega('caixaDaMao')}; return { repartePorDona, caixaDaMao };`)();
const mao = (x, dx = 0) => handPts(x, 300, 70).map((p) => ({ ...p, x: p.x + dx }));
const W = 1280;

test('uma mão em cada metade: duas mãos, cada uma com sua dona', () => {
  const r = repartePorDona([], [[mao(300)], [mao(950)]], W);
  assert.deepEqual(r.map((m) => m.dona), [0, 1]);
});
test('as duas metades veem a mesma mão: vale só a da dona', () => {
  const r = repartePorDona([], [[mao(560, 3)], [mao(560, -2)]], W);
  assert.equal(r.length, 1); assert.equal(r[0].dona, 0); assert.equal(r[0].pts[0].x, mao(560, 3)[0].x);
});
test('mão perto do meio não fica trocando de dona', () => {
  let ant = repartePorDona([], [[mao(600)], []], W);
  assert.equal(ant[0].dona, 0);
  ant = repartePorDona(ant, [[mao(600, 45)], []], W);          // passou um pouco do meio: continua
  assert.equal(ant.length, 1); assert.equal(ant[0].dona, 0);
  ant = repartePorDona(ant, [[mao(600, 200)], [mao(600, 200)]], W);   // passou de vez: troca
  assert.equal(ant.length, 1); assert.equal(ant[0].dona, 1);
});
test('metade vê a mão da outra (ainda não tapada): ignora', () => {
  assert.equal(repartePorDona([], [[mao(700)], []], W).length, 0);
});
test('a caixa cobre a mão inteira com folga', () => {
  const pts = mao(300), [x, y, w, h] = caixaDaMao(pts);
  for (const p of pts) assert.ok(p.x > x && p.x < x + w && p.y > y && p.y < y + h);
});
test('nada visto: lista vazia', () => assert.deepEqual(repartePorDona([], [[], []], W), []));

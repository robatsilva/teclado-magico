import test from 'node:test';
import assert from 'node:assert/strict';
import { Gravador, desmonta } from '../src/ar-grava.js';

test('gravação vai e volta sem perder nada', () => {
  const g = new Gravador(); g.comeca({ versao: 'x', quant: 15 });
  const quadros = [];
  for (let k = 0; k < 47; k++) { const q = new Uint8Array(240 * 159).map((_, i) => (i * 7 + k * 31) & 255); quadros.push(q); g.quadro(q, 240, 159, 1000 + k * 33, k % 5 === 0, 0.01); }
  g.nota({ t: 1500, i: 3, midi: 65, via: 'imagem' });
  const m = g.monta(), r = desmonta(m.px, m.W);
  assert.equal(r.meta.n, 47);
  assert.equal(r.meta.notas[0].midi, 65);
  assert.deepEqual(r.meta.t.slice(0, 2), [1000, 1033]);
  assert.deepEqual(r.quadros[46], quadros[46]);
  assert.deepEqual(r.quadros[20], quadros[20]);
});

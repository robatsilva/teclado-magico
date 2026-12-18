import test from 'node:test';
import assert from 'node:assert/strict';
import { homografia, matrizDosCantos, cantosPadrao, girada } from '../src/mesa-geo.js';
import { LARG, COMP } from '../src/ar-geo.js';

const leva = (m, x, y, z) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]; };

test('homografia leva os 4 pontos exatamente', () => {
  const o = [[0, 0], [1, 0], [1, 1], [0, 1]], d = [[10, 20], [200, 30], [180, 150], [30, 140]];
  const H = homografia(o, d);
  o.forEach(([x, y], i) => { const w = H[6] * x + H[7] * y + H[8]; assert.ok(Math.abs((H[0] * x + H[1] * y + H[2]) / w - d[i][0]) < 1e-6); assert.ok(Math.abs((H[3] * x + H[4] * y + H[5]) / w - d[i][1]) < 1e-6); });
});

test('matrizDosCantos põe os cantos do teclado nos cantos marcados', () => {
  const c = cantosPadrao(false), n = 15, W = n * LARG, m = matrizDosCantos(c, n);
  const p = leva(m, -W / 2, 0, COMP / 2);
  assert.ok(Math.abs(p[0] - (c.nl.x * 2 - 1)) < 1e-5 && Math.abs(p[1] - (1 - c.nl.y * 2)) < 1e-5);
  const q = leva(m, W / 2, 0, -COMP / 2);
  assert.ok(Math.abs(q[0] - (c.fr.x * 2 - 1)) < 1e-5 && Math.abs(q[1] - (1 - c.fr.y * 2)) < 1e-5);
  assert.ok(leva(m, 0, 0.008, 0)[2] < leva(m, 0, 0.001, 0)[2]);     // preta fica na frente da branca
  const g = leva(girada(m), -W / 2, 0, COMP / 2);
  assert.ok(Math.abs(g[0] + p[0]) < 1e-6 && Math.abs(g[1] + p[1]) < 1e-6);
});

test('quadrilátero cruzado é recusado', () => {
  assert.equal(matrizDosCantos({ nl: { x: 0.2, y: 0.8 }, nr: { x: 0.8, y: 0.8 }, fr: { x: 0.26, y: 0.5 }, fl: { x: 0.74, y: 0.5 } }, 15), null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { teclas, assenta, mult, inversaRigida, tecladaPorRaio, malha, LARG } from '../src/ar-geo.js';

test('15 brancas dão 10 pretas e duas oitavas de Dó a Dó', () => {
  const t = teclas(15);
  assert.equal(t.filter((k) => !k.preta).length, 15);
  assert.equal(t.filter((k) => k.preta).length, 10);
  assert.deepEqual(t.slice(0, 8).map((k) => k.midi), [60, 62, 64, 65, 67, 69, 71, 72]);
  assert.equal(t[14].midi, 84);
  assert.ok(Math.abs((t[14].x1 - t[0].x0) - 15 * LARG) < 1e-9);
});

test('assenta: teclado deitado na mesa, lado de tocar virado para a câmera', () => {
  const m = assenta([1, 0.7, -2], [0, 1, 0], [1, 1.2, -1.5]);
  assert.deepEqual([...m.slice(4, 7)].map((v) => +v.toFixed(3)), [0, 1, 0]);     // y = normal
  assert.deepEqual([...m.slice(8, 11)].map((v) => +v.toFixed(3)), [0, 0, 1]);    // z = para a câmera
  assert.deepEqual([...m.slice(0, 3)].map((v) => +v.toFixed(3)), [1, 0, 0]);     // x = direita de quem toca
  const i = mult(m, inversaRigida(m));
  for (let k = 0; k < 16; k++) assert.ok(Math.abs(i[k] - (k % 5 === 0 ? 1 : 0)) < 1e-5);
});

test('raio da câmera acha a tecla certa, e a preta ganha da branca', () => {
  const t = teclas(8), m = assenta([0, 0, 0], [0, 1, 0], [0, 0.4, 0.3]);
  const mira = (x, z) => { const o = [0.05, 0.4, 0.3], d = [x - o[0], -o[1], z - o[2]]; return tecladaPorRaio(m, o, d, t); };
  assert.equal(t[mira(-4 * LARG + 0.5 * LARG, 0.05)].midi, 60);       // primeiro Dó, parte de baixo
  assert.equal(t[mira(3.5 * LARG, 0.05)].midi, 72);                   // último Dó
  assert.equal(t[mira(-3 * LARG, -0.04)].midi, 61);                   // Dó sustenido
  assert.equal(mira(1, 1), -1);                                       // fora do teclado
  assert.equal(tecladaPorRaio(m, [0, 0.4, 0.3], [0, 1, 0], t), -1);   // apontando para cima
});

test('malha tem triângulos inteiros e cor para cada ponto', () => {
  const g = malha(teclas(15), new Set([0, 16]));
  assert.equal(g.n % 3, 0);
  assert.equal(g.cor.length, g.n * 4);
  assert.equal(g.n, 6 * (1 + 15 + 10 * 4));
});

import { assentaPelaTela } from '../src/ar-geo.js';
test('assentaPelaTela: o comprido do teclado acompanha o lado comprido da tela; lado de tocar para a câmera', () => {
  // câmera 40 cm acima e 30 cm atrás (z+) do ponto, com o lado comprido da tela apontando para x+
  const cam = new Float32Array([0, 0, -1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0.4, 0.3, 1]);
  const m = assentaPelaTela([0, 0, 0], cam);
  assert.ok(Math.abs(Math.abs(m[0]) - 1) < 1e-6 && Math.abs(m[5] - 1) < 1e-6);      // comprido ao longo de x, deitado
  assert.ok(m[10] > 0.99);                                                          // lado de tocar virado para a câmera (z+)
  // câmera bem em cima: mantém o lado de antes, mesmo que a tela gire 180°
  const cima = new Float32Array([0, 0, 1, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0.4, 0, 1]);
  assert.ok(assentaPelaTela([0, 0, 0], cima, m)[10] > 0.99);
});

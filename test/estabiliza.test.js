import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Estabilizador, aplica, inverte } from '../src/estabiliza.js';
import { rng } from './sim.js';

const W = 320, H = 180;
// Mesa com manchas suaves; T leva a referência ao quadro atual.
const r0 = rng(5), manchas = Array.from({ length: 140 }, () => [r0() * 420 - 50, r0() * 280 - 50, 3 + r0() * 6, (r0() - 0.5) * 120]);
function quadro(T, { ruido = 2, semente = 1, mao = null } = {}) {
  const g = new Uint8Array(W * H), I = inverte(T), r = rng(semente);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = aplica(I, { x, y }); let v = 120;
    for (const [mx, my, s, f] of manchas) { const d = ((p.x - mx) ** 2 + (p.y - my) ** 2) / (s * s); if (d < 9) v += f * Math.exp(-d / 2); }
    if (mao && x > mao[0] && x < mao[2] && y > mao[1] && y < mao[3]) v = 200 + 20 * Math.sin(x / 3);
    g[y * W + x] = Math.max(0, Math.min(255, v + (r() - 0.5) * 2 * ruido));
  }
  return g;
}
const giro = (graus, esc, tx, ty) => ({ a: esc * Math.cos(graus * Math.PI / 180), b: esc * Math.sin(graus * Math.PI / 180), tx, ty });
const erro = (T, V) => Math.max(...[[60, 60], [260, 60], [60, 140], [260, 140]].map(([x, y]) => { const p = aplica(T, { x, y }), q = aplica(V, { x, y }); return Math.hypot(p.x - q.x, p.y - q.y); }));
const ID = giro(0, 1, 0, 0);

test('inverte desfaz aplica', () => {
  const T = giro(12, 1.2, 8, -5), p = aplica(inverte(T), aplica(T, { x: 33, y: 71 }));
  assert.ok(Math.hypot(p.x - 33, p.y - 71) < 1e-9);
});
test('balanço do corpo: acompanha com erro abaixo de 1 pixel, sem acumular', () => {
  const e = new Estabilizador(), n = e.referencia(quadro(ID), W, H); assert.ok(n >= 12, `pontos: ${n}`);
  for (let i = 1; i <= 60; i++) {
    const V = giro(3 * Math.sin(i / 9), 1 + 0.04 * Math.sin(i / 13), 12 * Math.sin(i / 7), 8 * Math.sin(i / 5));
    const T = e.acompanha(quadro(V, { semente: i }));
    assert.ok(e.ok && erro(T, V) < 1, `quadro ${i}: ok=${e.ok} erro=${erro(T, V)}`);
  }
});
test('mãos passando pela mesa não arrastam o teclado', () => {
  const e = new Estabilizador(); e.referencia(quadro(ID), W, H);
  for (let i = 1; i <= 25; i++) {
    const V = giro(0, 1, i * 0.4, 0), T = e.acompanha(quadro(V, { semente: i, mao: [40 + i * 4, 60, 130 + i * 4, 150] }));
    assert.ok(e.ok && erro(T, V) < 1, `quadro ${i}: ok=${e.ok} inliers=${e.inliers}/${e.pontos.length} erro=${erro(T, V)}`);
  }
});
test('tranco: reencontra a mesa', () => {
  const e = new Estabilizador(); e.referencia(quadro(ID), W, H);
  const V = giro(1, 1, 15, -12); const T = e.acompanha(quadro(V));
  assert.ok(e.ok && erro(T, V) < 1);
});
test('câmera tapada: avisa que perdeu e mantém a última posição', () => {
  const e = new Estabilizador(); e.referencia(quadro(ID), W, H);
  const antes = { ...e.T }; e.acompanha(new Uint8Array(W * H).fill(90));
  assert.equal(e.ok, false); assert.deepEqual(e.T, antes);
});
test('mesa lisa: não inventa pontos', () => {
  const e = new Estabilizador(), r = rng(2);
  const liso = Uint8Array.from({ length: W * H }, () => 120 + (r() - 0.5) * 6);
  e.referencia(liso, W, H); assert.equal(e.ok, false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { achaPontas, Pontas } from '../src/pontas.js';
import { grade } from '../src/ar-toque.js';

const g = grade(15);
// Máscara com «dedos»: cada um é uma coluna de 9 pontos de largura, do topo dado até embaixo.
function mascara(dedos) {
  const a = new Uint8Array(g.w * g.h);
  for (const [cx, topo] of dedos) for (let y = topo; y < g.h; y++) for (let x = cx - 4; x <= cx + 4; x++) a[y * g.w + x] = 255;
  return a;
}
const linha = (v) => { for (let y = 0; y < g.h; y++) if (g.mapa.v[y * g.w + 120] <= v) return y; };

test('acha a ponta de cada dedo e ignora o que está fora das teclas', () => {
  const p = achaPontas(mascara([[80, linha(0.4)], [130, linha(0.5)], [180, linha(-0.2)]]), g.w, g.h, g.mapa);
  assert.deepEqual(p.map((q) => q.x), [80, 130]);
});

test('levanta, desce e para: toca uma vez, na ponta que bateu', () => {
  const pts = new Pontas(), base = linha(0.3), ys = [0, 0, 0, 0, -3, -6, -6, -3, 0, 0, 0, 0, 0, 0];
  const notas = [];
  ys.forEach((d, k) => { for (const b of pts.passo(achaPontas(mascara([[80, base + d], [150, base]]), g.w, g.h, g.mapa), k * 33)) notas.push(b); });
  assert.equal(notas.length, 1);
  assert.equal(notas[0].x, 80);
});

test('mão pousada, dedo que só anda de lado e mão inteira chegando não tocam', () => {
  const base = linha(0.3);
  let pts = new Pontas(), n = 0;
  for (let k = 0; k < 30; k++) n += pts.passo(achaPontas(mascara([[80, base], [150, base]]), g.w, g.h, g.mapa), k * 33).length;
  for (let k = 0; k < 30; k++) n += pts.passo(achaPontas(mascara([[80 + k, base], [150, base]]), g.w, g.h, g.mapa), (30 + k) * 33).length;
  assert.equal(n, 0);
  pts = new Pontas(); n = 0;      // quatro dedos descendo juntos = mão andando
  [0, 0, 0, -6, -6, 0, 0, 0, 0].forEach((d, k) => { n += pts.passo(achaPontas(mascara([[60, base + d], [90, base + d], [120, base + d], [150, base + d]]), g.w, g.h, g.mapa), k * 33).length; });
  assert.equal(n, 0);
});

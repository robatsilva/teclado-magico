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

// Leitor de mãos: pontas com nome (mão + dedo) e base (meio da mão).
const maoEm = (ys, bx = 100, by = 150) => [8, 12, 16, 20].map((j, k) => ({ id: 'Right' + j, x: 100 + 14 * k, y: by - 50 + ys[k], bx, by }));
const roda = (quadros) => { const p = new Pontas({ levanta: 3, desce: 5, quieto: 1.5, subida: 5 }), n = []; quadros.forEach((q, k) => { for (const b of p.passo(q, k * 33)) n.push(b); }); return n; };
const repouso = (n) => Array.from({ length: n }, () => maoEm([0, 0, 0, 0]));

test('mão: dedo que levanta e bate toca uma vez, na posição real', () => {
  const sobe = [-5, -10, -14, -14, -8, 0, 0, 0, 0];
  const n = roda([...repouso(12), ...sobe.map((d) => maoEm([d, 0, 0, 0])), ...repouso(4)]);
  assert.equal(n.length, 1); assert.ok(Math.abs(n[0].x - 100) < 1 && Math.abs(n[0].y - 100) < 1);
});
test('mão: a mão inteira deslizando não toca nada', () => {
  const q = repouso(12); for (let k = 0; k < 12; k++) q.push(maoEm([0, 0, 0, 0], 100 - 3 * k, 150 - 8 + Math.abs(k - 4) * 2)); q.push(...Array.from({ length: 6 }, () => maoEm([0, 0, 0, 0], 64, 156)));
  assert.equal(roda(q).length, 0);
});
test('mão: vizinho arrastado pelo dedo que levanta não toca', () => {
  const med = [-6, -14, -20, -24, -24, -24, -24, -18, -8, 0, 0, 0], viz = [-3, -6, -7, -3, 0, 0, 0, 0, 0, 0, 0, 0];
  const n = roda([...repouso(12), ...med.map((d, k) => maoEm([0, d, viz[k], 0])), ...repouso(4)]);
  assert.equal(n.length, 1); assert.ok(Math.abs(n[0].x - 114) < 1);
});
test('mão: todos os dedos assentando juntos não tocam', () => {
  const d = [-4, -8, -8, -8, -8, -8, -8, -8, -8, -8, -8, -8, -8, -8, -8, -8, -6, -4, -2, 0, 0, 0, 0];
  assert.equal(roda([...repouso(12), ...d.map((v) => maoEm([v, v * 1.2, v * 1.1, v]))]).length, 0);
});

import { Cutuca, separaApontando } from '../src/pontas.js';
const aponta = (y, x = 140) => [{ id: 'Right8', x, y, bx: 150, by: 140 }, { id: 'Right12', x: 155, y: 150, bx: 150, by: 140 }, { id: 'Right16', x: 163, y: 152, bx: 150, by: 140 }, { id: 'Right20', x: 170, y: 155, bx: 150, by: 140 }];
test('apontando: um dedo esticado e os outros dobrados', () => {
  const j = separaApontando(aponta(90));
  assert.deepEqual(j.apontando.map((p) => p.id), ['Right8']); assert.equal(j.resto.length, 0);
  const m = separaApontando(maoEm([0, 0, 0, 0]));
  assert.equal(m.apontando.length, 0); assert.equal(m.resto.length, 4);
});
test('cutucada: o dedo que aponta chega e para = uma nota; parado não repete; sair e voltar toca de novo', () => {
  const c = new Cutuca(), ys = [98, 92, 88, 85, 85, 85, 85, 85, 85, 86, 85, 95, 104, null, null, null, null, null, 97, 90, 85, 85, 85, 85, 85]; let n = 0;
  ys.forEach((y, k) => { n += c.passo(y == null ? [] : separaApontando(aponta(y)).apontando, k * 45).length; });
  assert.equal(n, 2);
});
test('cutucada: dedo andando sem parar não toca; piscada do leitor não repete a nota', () => {
  const c = new Cutuca(); let n = 0;
  for (let k = 0; k < 14; k++) n += c.passo(separaApontando(aponta(80, 100 + 4 * k)).apontando, k * 45).length;
  assert.equal(n, 0);
  const d = new Cutuca(), ys = [85, 85, 85, 85, 85, null, null, null, null, null, 85, 85, 85, 85, 85]; let m = 0;
  ys.forEach((y, k) => { m += d.passo(y == null ? [] : separaApontando(aponta(y)).apontando, k * 45).length; });
  assert.equal(m, 1);
});

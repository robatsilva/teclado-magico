import test from 'node:test';
import assert from 'node:assert/strict';
import { teclas, LARG, COMP } from '../src/ar-geo.js';
import { grade, pontaDoToque, teclaEm, andou, RW } from '../src/ar-toque.js';
import { Movimento, Gatilho } from '../src/simples.js';

test('grade: linha 0 é o fundo do teclado e o teclado cabe com margem', () => {
  const g = grade(15);
  assert.equal(g.w, RW);
  assert.ok(g.h > 100 && g.h < 180);
  const meio = g.w >> 1;
  let primeira = -1, ultima = -1;
  for (let y = 0; y < g.h; y++) if (g.mapa.u[y * g.w + meio] === g.mapa.u[y * g.w + meio]) { if (primeira < 0) primeira = y; ultima = y; }
  assert.ok(g.mapa.v[primeira * g.w + meio] > 1 && g.mapa.v[ultima * g.w + meio] < 0);
  assert.ok(Number.isNaN(g.mapa.u[(g.h >> 1) * g.w + 2]));       // margem do lado fica fora
});

test('teclaEm: branca embaixo, preta no fundo, bordas seguras', () => {
  const ts = teclas(15);
  assert.equal(ts[teclaEm(0.5 / 15, 0.1, ts)].midi, 60);
  assert.equal(ts[teclaEm(14.5 / 15, 0.1, ts)].midi, 84);
  assert.equal(ts[teclaEm(1 / 15, 0.8, ts)].midi, 61);          // entre Dó e Ré, no fundo: Dó sustenido
  assert.equal(ts[teclaEm(1 / 15 + 0.001, 0.1, ts)].midi, 62);  // mesmo lugar, embaixo: Ré
  assert.equal(ts[teclaEm(3 / 15 + 0.001, 0.8, ts)].midi, 65);          // entre Mi e Fá não há preta
  assert.equal(ts[teclaEm(1.2, 1.5, ts)].midi, 84);
});

// Dedo (faixa escura) que vem do lado de quem toca e avança/desce até a tecla, numa mesa com textura.
function cena(g, cx, ponta) {
  const im = new Uint8Array(g.w * g.h);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) im[y * g.w + x] = 150 + ((x * 7 + y * 13) % 9);
  for (let y = ponta; y < g.h; y++) for (let x = cx - 4; x <= cx + 4; x++) im[y * g.w + x] = 60;
  return im;
}

test('dedo desce na tecla: o gatilho dispara uma vez e a ponta cai na tecla certa', () => {
  const g = grade(15), ts = teclas(15), mov = new Movimento(), gat = new Gatilho();
  const esc = (g.x1 - g.x0) / g.w;
  const cx = Math.round((-15 * LARG / 2 + 4.5 * LARG - g.x0) / esc);                  // meio da 5ª branca (Sol)
  const yTecla = Math.round((COMP / 2 - 0.3 * COMP - g.z0) / ((g.z1 - g.z0) / g.h));  // v = 0,3
  // Na imagem desentortada, dedo levantado aparece mais para o fundo; ao descer, vem para a linha da tecla.
  const pontas = [yTecla - 14, yTecla - 14, yTecla - 14, yTecla - 10, yTecla - 5, yTecla, yTecla, yTecla, yTecla, yTecla];
  let notas = 0, quando = 0;
  pontas.forEach((p, i) => {
    const t = i * 33, r = mov.poe(cena(g, cx, p), t, g.w, g.mapa), ev = gat.passo(r, g.mapa, g.w);
    if (ev) { notas++; quando = ev.t; }
  });
  assert.equal(notas, 1);
  const p = pontaDoToque(mov.energia(quando - 140, quando + 10), g.mapa);
  assert.equal(ts[teclaEm(p.u, p.v, ts)].midi, 67);
});

test('dedo parado em cima da tecla não toca', () => {
  const g = grade(15), mov = new Movimento(), gat = new Gatilho();
  let notas = 0;
  for (let i = 0; i < 20; i++) { const r = mov.poe(cena(g, 100, 70), i * 33, g.w, g.mapa); if (gat.passo(r, g.mapa, g.w)) notas++; }
  assert.equal(notas, 0);
});

test('andou mede distância e giro da câmera', () => {
  const a = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const b = Float32Array.from(a); b[12] = 0.03; b[13] = 0.04;
  assert.ok(Math.abs(andou(a, b).d - 0.05) < 1e-6);
  assert.ok(andou(a, b).ang < 1e-6);
});

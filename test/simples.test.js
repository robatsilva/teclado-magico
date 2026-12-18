import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Movimento, Gatilho, mapaDoTeclado, teclaDoToque, Fundo, quadPadrao } from '../src/simples.js';
import { Keyboard } from '../src/keyboard.js';
import { rng } from './sim.js';

const w = 160, h = 90, W = 1280, H = 720;
const kb = (tras = false) => { const k = new Keyboard(); k.setQuad(quadPadrao(tras, W, H), W, H); return k; };
// Quadro: mesa com ruído + retângulos (x, y, larg, alt, tom) em pontos da imagem pequena.
function quadro(formas, semente = 1) {
  const r = rng(semente), g = new Uint8Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 120 + (r() - 0.5) * 6;
  for (const [x, y, l, a, tom] of formas) for (let j = Math.max(0, y | 0); j < Math.min(h, y + a); j++) for (let i = Math.max(0, x | 0); i < Math.min(w, x + l); i++) g[j * w + i] = tom;
  return g;
}
const centro = (k, tecla, v) => { const p = k.point((tecla + 0.5) / k.count, v); return [p.x * w / W, p.y * h / H]; };

test('dedo que desce numa mão parada: acha a tecla do dedo, não a da mão', () => {
  for (const tras of [false, true]) {
    const k = kb(tras), mapa = mapaDoTeclado(k, w, h, W, H);
    for (let tecla = 0; tecla < 8; tecla++) {
      const m = new Movimento(), [mx, my] = centro(k, 3, tras ? 0.05 : 0.3), [dx, dy] = centro(k, tecla, 0.55);   // a mão fica atrás do dedo, sem encobrir
      const mao = [mx - 25, my - 8, 50, 16, 200], sobe = tras ? 6 : -6;
      [[dx - 3, dy + sobe - 4], [dx - 3, dy + sobe / 2 - 4], [dx - 3, dy - 4], [dx - 3, dy - 4]].forEach(([x, y], i) => m.poe(quadro([mao, [x, y, 6, 8, 210]], i + 1), 1000 + i * 33, w));
      const r = teclaDoToque(m.energia(900, 1200), mapa, 8);
      assert.equal(r.key, tecla, `${tras ? 'traseira' : 'frontal'} tecla ${tecla}: ${JSON.stringify(r)}`);
    }
  }
});
test('lápis comprido que desce: vale a ponta', () => {
  const k = kb(), mapa = mapaDoTeclado(k, w, h, W, H), m = new Movimento();
  const [x, y] = centro(k, 6, 0.6);
  [-10, -5, 0, 0].forEach((d, i) => m.poe(quadro([[x - 2, y - 40 + d, 4, 40, 30]], i + 1), 1000 + i * 33, w));
  assert.equal(teclaDoToque(m.energia(900, 1200), mapa, 8).key, 6);
});
test('batida sem movimento no teclado (barulho na sala): não toca', () => {
  const k = kb(), mapa = mapaDoTeclado(k, w, h, W, H), m = new Movimento();
  for (let i = 0; i < 4; i++) m.poe(quadro([[8 + i * 3, 8, 20, 10, 200]], i + 1), 1000 + i * 33, w);   // algo se mexe fora
  assert.ok(teclaDoToque(m.energia(900, 1200), mapa, 8).motivo);
});
// Cena com textura (objetos na mesa) para a câmera ter no que se apoiar.
const rt = rng(9), manchas = Array.from({ length: 60 }, () => [rt() * 200 - 20, rt() * 130 - 20, 4 + rt() * 10, 4 + rt() * 10, 40 + rt() * 180]);
const cena = (dx, dy, extra = [], sem = 1) => quadro([...manchas.map(([x, y, l, a, tom]) => [x + dx, y + dy, l, a, tom]), ...extra], sem);

test('celular na mão tremendo: desconta o movimento da câmera e ainda acha o dedo', () => {
  const k = kb(true), mapa = mapaDoTeclado(k, w, h, W, H), m = new Movimento();
  const [x, y] = centro(k, 5, 0.5), treme = [[0, 0], [2, -1], [3, 1], [1, 2], [-1, 1]];
  treme.forEach(([dx, dy], i) => m.poe(cena(dx, dy, [[x - 3 + dx, y - 14 + Math.min(i, 3) * 3 + dy, 6, 10, 250]], i + 1), 1000 + i * 33, w));
  assert.ok(m.desvio > 3, 'percebeu que a câmera andou');
  const r = teclaDoToque(m.energia(900, 1200), mapa, 8);
  assert.equal(r.key, 5, JSON.stringify(r));
});
test('celular tremendo sem nada se mexendo na cena: não toca', () => {
  const k = kb(true), mapa = mapaDoTeclado(k, w, h, W, H), m = new Movimento(), g = new Gatilho();
  let ev = 0;
  [[0, 0], [2, -1], [3, 1], [1, 2], [-1, 1], [0, 3], [2, 4], [1, 5], [0, 3]].forEach(([dx, dy], i) => { if (g.passo(m.poe(cena(dx, dy, [], i + 1), i * 33, w), mapa, w)) ev++; });
  assert.equal(ev, 0);
});
test('gatilho pela imagem: descer e parar toca uma vez; subir e andar de lado não tocam', () => {
  const k = kb(), mapa = mapaDoTeclado(k, w, h, W, H);
  const [x, y] = centro(k, 2, 0.5);
  const roda = (pos) => { const m = new Movimento(), g = new Gatilho(), ev = []; pos.forEach(([px, py], i) => { const e = g.passo(m.poe(quadro([[px - 3, py - 4, 6, 8, 215]], i + 1), i * 33, w), mapa, w); if (e) ev.push({ ...e, key: teclaDoToque(m.energia(e.t - 130, e.t), mapa, 8).key }); }); return ev; };
  const desce = roda([[x, y - 12], [x, y - 12], [x, y - 8], [x, y - 4], [x, y], [x, y], [x, y]]);
  assert.equal(desce.length, 1); assert.equal(desce[0].key, 2);
  const bateEVolta = roda([[x, y - 12], [x, y - 12], [x, y - 6], [x, y], [x, y - 6], [x, y - 12], [x, y - 12], [x, y - 12]]);
  assert.equal(bateEVolta.length, 1, 'bater e voltar sem parar: uma nota só'); assert.equal(bateEVolta[0].key, 2);
  assert.equal(roda([[x, y], [x, y], [x, y - 4], [x, y - 8], [x, y - 12], [x, y - 12], [x, y - 12]]).length, 0, 'subir');
  assert.equal(roda([[x, y], [x, y], [x + 6, y], [x + 12, y], [x + 18, y + 1], [x + 18, y + 1], [x + 18, y + 1]]).length, 0, 'de lado');
  const duas = roda([[x, y - 12], [x, y - 12], [x, y - 6], [x, y], [x, y], [x, y - 6], [x, y - 12], [x, y - 12], [x, y - 6], [x, y], [x, y], [x, y]]);
  assert.equal(duas.length, 2, 'duas batidas seguidas');
});
test('só conta o movimento perto da hora da batida', () => {
  const k = kb(), mapa = mapaDoTeclado(k, w, h, W, H), m = new Movimento();
  const [x1, y1] = centro(k, 1, 0.5), [x2, y2] = centro(k, 6, 0.5);
  m.poe(quadro([], 1), 0, w); m.poe(quadro([[x1 - 3, y1 - 4, 6, 8, 210]], 2), 33, w);            // antigo, tecla 1
  m.poe(quadro([[x1 - 3, y1 - 4, 6, 8, 210]], 3), 600, w);
  m.poe(quadro([[x1 - 3, y1 - 4, 6, 8, 210], [x2 - 3, y2 - 4, 6, 8, 210]], 4), 633, w);       // agora, tecla 6
  assert.equal(teclaDoToque(m.energia(500, 700), mapa, 8).key, 6);
});
test('agito mede se a cena está parada', () => {
  const m = new Movimento(); m.poe(quadro([], 1), 0, w); m.poe(quadro([], 2), 33, w);
  assert.ok(m.agito < 2.5, String(m.agito));
  m.poe(quadro([[20, 20, 80, 50, 220]], 3), 66, w); assert.ok(m.agito > 5, String(m.agito));
});
test('fundo: mão sobre a mesa vira frente; mesa vazia não', () => {
  const k = kb(), mapa = mapaDoTeclado(k, w, h, W, H), f = new Fundo(), alfa = new Uint8Array(w * h);
  const rgba = (g) => { const o = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < g.length; i++) o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = g[i]; return o; };
  f.captura(rgba(quadro([], 1)));
  assert.equal(f.frente(rgba(quadro([], 2)), alfa, mapa), 0);
  const [x, y] = centro(k, 4, 0.5), c = f.frente(rgba(quadro([[x - 10, y - 10, 20, 20, 215]], 3)), alfa, mapa);
  assert.ok(c > 0.01 && c < 0.3); assert.equal(alfa[(y | 0) * w + (x | 0)], 255);
});

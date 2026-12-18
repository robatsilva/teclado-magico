import test from 'node:test';
import assert from 'node:assert/strict';
import { telaParaPlano, imagemParaGrade, noMapa } from '../src/plano.js';
import { matrizDosCantos, cantosPadrao } from '../src/mesa-geo.js';
import { grade } from '../src/ar-toque.js';

const leva = (m, x, z) => { const cx = m[0] * x + m[8] * z + m[12], cy = m[1] * x + m[9] * z + m[13], cw = m[3] * x + m[11] * z + m[15]; return [cx / cw, cy / cw]; };

test('tela → plano desfaz plano → tela (câmera em perspectiva)', () => {
  const m = new Float32Array([1.2, 0.1, 0, 0.05, 0, 0.9, 0, -0.6, 0.2, -1.1, 0, 0.7, 0.03, -0.2, 0, 0.9]);
  const volta = telaParaPlano(m);
  for (const [x, z] of [[0, 0], [0.2, -0.05], [-0.15, 0.1]]) { const [nx, ny] = leva(m, x, z), p = volta(nx, ny); assert.ok(Math.abs(p.x - x) < 1e-4 && Math.abs(p.z - z) < 1e-4); }
});
test('cantos da webcam: o canto da imagem volta para o canto do teclado na grade', () => {
  const gr = grade(15), m = matrizDosCantos(cantosPadrao(15), 15);
  const paraGrade = imagemParaGrade(m, gr);
  for (const [x, z] of [[0, 0], [0.1, 0.05], [-0.12, -0.06]]) {
    const [nx, ny] = leva(m, x, z), p = paraGrade((nx + 1) / 2, (1 - ny) / 2);
    assert.ok(Math.abs(p.x - ((x - gr.x0) / (gr.x1 - gr.x0) * gr.w - 0.5)) < 0.05 && Math.abs(p.y - ((z - gr.z0) / (gr.z1 - gr.z0) * gr.h - 0.5)) < 0.05);
  }
});
test('ponto fora da grade não tem tecla', () => {
  const gr = grade(15);
  assert.ok(Number.isNaN(noMapa(gr.mapa.v, gr, { x: -3, y: 10 })) && Number.isNaN(noMapa(gr.mapa.v, gr, { x: 10, y: gr.h + 2 })));
  assert.ok(noMapa(gr.mapa.v, gr, { x: gr.w / 2, y: gr.h / 2 }) > 0);
});

import { regiaoDoTeclado, pedacoParaGrade } from '../src/plano.js';
test('pedaço da imagem: contém o teclado e o ponto do pedaço volta para a grade certa', () => {
  const gr = grade(15), m = matrizDosCantos({ nl: { x: 0.3, y: 0.6 }, nr: { x: 0.7, y: 0.6 }, fr: { x: 0.66, y: 0.45 }, fl: { x: 0.34, y: 0.45 } }, 15);
  const r = regiaoDoTeclado(m, gr);
  assert.ok(r && r.x0 < 0.3 && r.x1 > 0.7 && r.y0 < 0.45 && r.y1 > 0.6 && r.y0 > 0.2);
  const [nx, ny] = leva(m, 0.05, 0.02), ix = (nx + 1) / 2, iy = (1 - ny) / 2;
  const p = pedacoParaGrade(m, gr, r)((ix - r.x0) / (r.x1 - r.x0), (iy - r.y0) / (r.y1 - r.y0));
  assert.ok(Math.abs(p.x - ((0.05 - gr.x0) / (gr.x1 - gr.x0) * gr.w - 0.5)) < 0.05 && Math.abs(p.y - ((0.02 - gr.z0) / (gr.z1 - gr.z0) * gr.h - 0.5)) < 0.05);
});

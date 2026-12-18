// Câmera parada (webcam): o teclado é preso à imagem por 4 cantos. Contas puras.
import { LARG, COMP } from './ar-geo.js?v=202612181404';

// Homografia 3×3 (por linhas) que leva 4 pontos de origem aos 4 de destino.
export function homografia(o, d) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = o[i], [u, v] = d[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
  }
  return [...A.map((l, i) => l[8] / l[i]), 1];
}

// cantos: { nl, nr, fr, fl } em fração da imagem (0–1, origem em cima à esquerda); n/f = lado de
// quem toca / fundo, l/r = esquerda/direita de quem toca. Devolve a matriz 4×4 (por colunas) que
// leva um ponto do teclado (x, altura, z, em metros) à tela, no lugar da «câmera» da realidade
// aumentada. A altura só serve para a ordem do desenho (preta por cima da branca).
export function matrizDosCantos(c, n) {
  const W = n * LARG, t = (p) => [p.x * 2 - 1, 1 - p.y * 2];
  const H = homografia([[-W / 2, COMP / 2], [W / 2, COMP / 2], [W / 2, -COMP / 2], [-W / 2, -COMP / 2]], [t(c.nl), t(c.nr), t(c.fr), t(c.fl)]);
  if (!H) return null;
  // w tem de ser positivo em todo o teclado, senão o quadrilátero está «dobrado».
  for (const [x, z] of [[-W / 2, COMP / 2], [W / 2, COMP / 2], [W / 2, -COMP / 2], [-W / 2, -COMP / 2]]) if (H[6] * x + H[7] * z + H[8] <= 0.05) return null;
  return new Float32Array([H[0], H[3], 0, H[6], 0, 0, -20, 0, H[1], H[4], 0, H[7], H[2], H[5], 0, H[8]]);
}

// Move o teclado inteiro (dx, dy em fração da imagem) ou muda o tamanho em volta do meio (f).
export function mexeCantos(c, dx, dy, f = 1) {
  const mx = (c.nl.x + c.nr.x + c.fr.x + c.fl.x) / 4, my = (c.nl.y + c.nr.y + c.fr.y + c.fl.y) / 4, o = {};
  for (const k in c) o[k] = { x: mx + (c[k].x - mx) * f + dx, y: my + (c[k].y - my) * f + dy };
  return o;
}

// Vira a tela 180° (a imagem e o teclado juntos).
export function girada(m) { const o = Float32Array.from(m); for (const i of [0, 1, 4, 5, 8, 9, 12, 13]) o[i] = -o[i]; return o; }

// Cantos padrão, já em fração da imagem. gira = a tela está virada 180°.
// aspecto = largura / altura da imagem (celular em pé dá imagem estreita: teclado mais largo e baixo).
export function cantosPadrao(gira, aspecto = 16 / 9) {
  const w = aspecto >= 1 ? 0.6 : 0.84, h = Math.min(0.5, w * aspecto / 3.5), y0 = 0.65 - h / 2, y1 = 0.65 + h / 2;
  const d = { nl: { x: 0.5 - w / 2, y: y1 }, nr: { x: 0.5 + w / 2, y: y1 }, fr: { x: 0.5 + w * 0.4, y: y0 }, fl: { x: 0.5 - w * 0.4, y: y0 } };
  if (!gira) return d;
  const o = {}; for (const k in d) o[k] = { x: 1 - d[k].x, y: 1 - d[k].y };
  return o;
}

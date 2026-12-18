// Teclado preso no ambiente: geometria pura (sem navegador), para dar para testar.
// Medidas de piano de verdade, em metros. No teclado: x = ao longo das teclas (esquerda →
// direita de quem toca), y = para cima da mesa, z = na direção de quem toca.
export const LARG = 0.0235, COMP = 0.15, PRETA_L = 0.0137, PRETA_C = 0.095, PRETA_ALT = 0.008;
const BRANCAS = [0, 2, 4, 5, 7, 9, 11], TEM_PRETA = [true, true, false, true, true, true, false];
export const NOMES = ['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si'];

// n teclas brancas a partir de um Dó (base = nota MIDI). Devolve brancas primeiro, depois pretas.
export function teclas(n, base = 60) {
  const W = n * LARG, t = [];
  for (let i = 0; i < n; i++) {
    const midi = base + 12 * Math.floor(i / 7) + BRANCAS[i % 7];
    t.push({ preta: false, midi, grau: i % 7, x0: -W / 2 + i * LARG, x1: -W / 2 + (i + 1) * LARG, z0: -COMP / 2, z1: COMP / 2, y: 0 });
  }
  for (let i = 0; i < n - 1; i++) {
    if (!TEM_PRETA[i % 7]) continue;
    const c = -W / 2 + (i + 1) * LARG;
    t.push({ preta: true, midi: t[i].midi + 1, x0: c - PRETA_L / 2, x1: c + PRETA_L / 2, z0: -COMP / 2, z1: -COMP / 2 + PRETA_C, y: PRETA_ALT });
  }
  return t;
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Matriz (4×4, por colunas) que põe o teclado no ponto p de uma superfície de normal n,
// com o lado de tocar virado para a câmera.
export function assenta(p, n, cam) {
  const y = norm(n);
  let z = sub(cam, p); const k = dot(z, y); z = sub(z, [y[0] * k, y[1] * k, y[2] * k]);
  if (Math.hypot(z[0], z[1], z[2]) < 1e-4) z = Math.abs(y[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];   // câmera bem em cima
  z = norm(z);
  const x = cross(y, z);
  return new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]);
}

// Teclado deitado no ponto p, ALINHADO COM A TELA: o comprido do teclado acompanha o lado comprido
// da tela (o celular fica deitado para caber o teclado), então na tela ele nunca aparece torto.
// cam: matriz da câmera (4×4, por colunas). ant: matriz anterior do teclado (para não virar de
// ponta-cabeça quando a câmera está bem em cima e não dá para saber de que lado está quem toca).
export function assentaPelaTela(p, cam, ant = null) {
  const y = [0, 1, 0], pos = [cam[12], cam[13], cam[14]];
  let x = [cam[4], 0, cam[6]];                                   // lado comprido da tela, deitado na mesa
  if (Math.hypot(x[0], x[2]) < 0.25) return assenta(p, y, pos);  // celular em pé: vale virado para a câmera
  x = norm(x);
  let z = cross(x, y);                                           // lado de quem toca
  const lado = [pos[0] - p[0], 0, pos[2] - p[2]], longe = Math.hypot(lado[0], lado[2]);
  let vira;
  if (longe > 0.12) vira = dot(z, lado) < 0;                     // dá para ver de que lado está a câmera
  else if (ant) vira = dot(z, [ant[8], ant[9], ant[10]]) < 0;    // câmera em cima: mantém como estava
  else vira = dot(z, [cam[0], 0, cam[2]]) > 0;                   // sem pista: lado de tocar à esquerda da tela
  if (vira) { x = [-x[0], 0, -x[2]]; z = [-z[0], 0, -z[2]]; }
  return new Float32Array([x[0], x[1], x[2], 0, 0, 1, 0, 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]);
}

export function mult(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}

// Inversa de uma matriz rígida (rotação + posição).
export function inversaRigida(m) {
  const o = new Float32Array(16);
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = m[r * 4 + c];
  for (let r = 0; r < 3; r++) o[12 + r] = -(o[r] * m[12] + o[4 + r] * m[13] + o[8 + r] * m[14]);
  o[15] = 1;
  return o;
}

// Raio (origem e direção, no mundo) → índice da tecla atingida, ou -1. Pretas ganham das brancas.
export function tecladaPorRaio(modelo, origem, direcao, ts) {
  const inv = inversaRigida(modelo);
  const P = (v, w) => [0, 1, 2].map((r) => inv[r] * v[0] + inv[4 + r] * v[1] + inv[8 + r] * v[2] + inv[12 + r] * w);
  const o = P(origem, 1), d = P(direcao, 0);
  if (Math.abs(d[1]) < 1e-6) return -1;
  for (const preta of [true, false]) {
    const t = ((preta ? PRETA_ALT : 0) - o[1]) / d[1];
    if (t <= 0) continue;
    const x = o[0] + t * d[0], z = o[2] + t * d[2];
    for (let i = 0; i < ts.length; i++) {
      const k = ts[i];
      if (k.preta === preta && x >= k.x0 && x < k.x1 && z >= k.z0 && z <= k.z1) return i;
    }
  }
  return -1;
}

// Triângulos do teclado: posições (xyz) e cores (rgba). apertadas: Set de índices.
export function malha(ts, apertadas = new Set(), alfa = 0.85) {
  const pos = [], cor = [];
  const quad = (a, b, c, d, rgba) => { for (const v of [a, b, c, a, c, d]) { pos.push(...v); cor.push(...rgba); } };
  const W = ts.filter((k) => !k.preta).length * LARG, m = 0.004;
  quad([-W / 2 - m, 0, -COMP / 2 - m], [W / 2 + m, 0, -COMP / 2 - m], [W / 2 + m, 0, COMP / 2 + m], [-W / 2 - m, 0, COMP / 2 + m], [0.05, 0.05, 0.07, alfa]);
  ts.forEach((k, i) => {
    const ap = apertadas.has(i);
    if (!k.preta) {
      const g = 0.0006, y = ap ? 0.0004 : 0.001;
      const c = ap ? [0.3, 0.75, 1, 0.95] : k.grau === 0 ? [1, 0.93, 0.7, alfa] : [0.96, 0.96, 0.94, alfa];
      quad([k.x0 + g, y, k.z0 + g], [k.x1 - g, y, k.z0 + g], [k.x1 - g, y, k.z1 - g], [k.x0 + g, y, k.z1 - g], c);
    } else {
      const y = ap ? k.y * 0.5 : k.y, c = ap ? [0.2, 0.55, 0.9, 1] : [0.07, 0.07, 0.09, 0.97], l = ap ? [0.15, 0.4, 0.7, 1] : [0.16, 0.16, 0.2, 0.97];
      quad([k.x0, y, k.z0], [k.x1, y, k.z0], [k.x1, y, k.z1], [k.x0, y, k.z1], c);
      quad([k.x0, y, k.z1], [k.x1, y, k.z1], [k.x1, 0.001, k.z1], [k.x0, 0.001, k.z1], l);
      quad([k.x0, y, k.z0], [k.x0, y, k.z1], [k.x0, 0.001, k.z1], [k.x0, 0.001, k.z0], l);
      quad([k.x1, y, k.z1], [k.x1, y, k.z0], [k.x1, 0.001, k.z0], [k.x1, 0.001, k.z1], l);
    }
  });
  return { pos: new Float32Array(pos), cor: new Float32Array(cor), n: pos.length / 3 };
}

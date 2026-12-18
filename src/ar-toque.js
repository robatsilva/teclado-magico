// Toque com o dedo no teclado preso na mesa. A imagem da câmera é «desentortada» para o plano do
// teclado (como se fosse vista de cima, sempre parada), e aí vale a mesma leitura de movimento do
// modo simples. Aqui fica só a parte de contas, sem navegador.
import { LARG, COMP } from './ar-geo.js?v=202612181245';

export const RW = 240;   // largura da imagem lida

// Retângulo da mesa que é lido (teclado + margem) e, para cada ponto, a posição no teclado:
// u (0–1 ao longo das teclas) e v (0 = lado de quem toca, 1 = fundo). Linha 0 = fundo.
export function grade(n) {
  const W = n * LARG, x0 = -W / 2 - 0.05, x1 = W / 2 + 0.05, z0 = -COMP / 2 - 0.06, z1 = COMP / 2 + 0.09;
  const w = RW, esc = (x1 - x0) / w, h = Math.round((z1 - z0) / esc);
  const u = new Float32Array(w * h).fill(NaN), v = new Float32Array(w * h).fill(NaN);
  let dentro = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = x0 + (x + 0.5) * esc, pz = z0 + (y + 0.5) * (z1 - z0) / h;
    const uu = (px + W / 2) / W, vv = (COMP / 2 - pz) / COMP;
    if (uu < 0 || uu >= 1 || vv < -0.35 || vv > 1.2) continue;
    u[y * w + x] = uu; v[y * w + x] = vv; dentro++;
  }
  return { x0, x1, z0, z1, w, h, mapa: { u, v, dentro } };
}

// Onde está a PONTA do que se mexeu (o trecho mais para o fundo do teclado).
export function pontaDoToque(energia, mapa, { minimo = 6, maxFracao = 0.45 } = {}) {
  if (!energia) return { motivo: 'sem imagem' };
  const idx = [];
  for (let i = 0; i < energia.length; i++) if (energia[i] > 0 && mapa.u[i] === mapa.u[i]) idx.push(i);
  if (idx.length < minimo) return { motivo: 'nada se mexeu no teclado', n: idx.length };
  if (idx.length > maxFracao * mapa.dentro) return { motivo: 'a imagem toda se mexeu', n: idx.length };
  idx.sort((a, b) => mapa.v[b] - mapa.v[a]);
  const k = Math.max(3, Math.ceil(idx.length * 0.25)), us = [], vs = [];
  for (let i = 0; i < k; i++) { us.push(mapa.u[idx[i]]); vs.push(mapa.v[idx[i]]); }
  us.sort((a, b) => a - b); vs.sort((a, b) => a - b);
  return { u: us[k >> 1], v: vs[k >> 1], n: idx.length };
}

// Posição (u, v) → índice da tecla (lista de ar-geo.teclas). Preta ganha onde existe.
export function teclaEm(u, v, ts) {
  const n = ts.filter((k) => !k.preta).length, W = n * LARG;
  const x = (Math.min(0.9999, Math.max(0, u)) - 0.5) * W, z = COMP / 2 - Math.min(1, Math.max(0, v)) * COMP;
  for (let i = n; i < ts.length; i++) { const k = ts[i]; if (x >= k.x0 && x < k.x1 && z <= k.z1) return i; }
  return Math.min(n - 1, Math.floor((x + W / 2) / LARG));
}

// Quanto a câmera andou entre duas poses (matrizes 4×4): metros e radianos.
export function andou(a, b) {
  const d = Math.hypot(a[12] - b[12], a[13] - b[13], a[14] - b[14]);
  const c = a[8] * b[8] + a[9] * b[9] + a[10] * b[10];
  return { d, ang: Math.acos(Math.min(1, Math.max(-1, c))) };
}

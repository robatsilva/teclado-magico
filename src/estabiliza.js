// Prende o teclado à mesa quando o celular se mexe (câmera traseira, celular no corpo).
// Guarda uma imagem de referência da mesa, acompanha pontos com textura e calcula quanto a
// câmera andou, girou ou se aproximou. Sempre compara com a referência: o erro não acumula.
// T = {a, b, tx, ty}: x' = a·x − b·y + tx ; y' = b·x + a·y + ty  (referência → quadro atual)

export const IDENT = { a: 1, b: 0, tx: 0, ty: 0 };
export const aplica = (T, p) => ({ ...p, x: T.a * p.x - T.b * p.y + T.tx, y: T.b * p.x + T.a * p.y + T.ty });
export function inverte(T) {
  const d = T.a * T.a + T.b * T.b, a = T.a / d, b = -T.b / d;
  return { a, b, tx: -(a * T.tx - b * T.ty), ty: -(b * T.tx + a * T.ty) };
}

const R = 6;                 // meio lado do recorte (13×13)
const MIN_PONTOS = 6;

export class Estabilizador {
  constructor() { this.limpa(); }
  limpa() { this.pontos = []; this.T = { ...IDENT }; this.ok = false; this.inliers = 0; this.perdas = 0; }

  // cinza: Uint8 w×h. ocupado(x, y): true onde há mão (não serve de referência).
  // Devolve quantos pontos bons achou.
  referencia(cinza, w, h, ocupado = () => false) {
    this.limpa(); this.w = w; this.h = h;
    const cand = [], m = R + 3;
    for (let y = m; y < h - m; y += 3) for (let x = m; x < w - m; x += 3) {
      if (ocupado(x, y)) continue;
      // Canto (Shi-Tomasi): precisa variar nas duas direções, senão desliza.
      let xx = 0, yy = 0, xy = 0;
      for (let j = -4; j <= 4; j += 2) for (let i = -4; i <= 4; i += 2) {
        const o = (y + j) * w + x + i;
        const gx = cinza[o + 1] - cinza[o - 1], gy = cinza[o + w] - cinza[o - w];
        xx += gx * gx; yy += gy * gy; xy += gx * gy;
      }
      const s = (xx + yy - Math.sqrt((xx - yy) ** 2 + 4 * xy * xy)) / 2;
      if (s > 350) cand.push({ x, y, s });
    }
    cand.sort((p, q) => q.s - p.s);
    for (const c of cand) {
      if (this.pontos.some((p) => Math.abs(p.x - c.x) < 16 && Math.abs(p.y - c.y) < 16)) continue;
      const rec = recorte(cinza, w, h, c.x, c.y);
      if (rec) this.pontos.push({ x: c.x, y: c.y, rec });
      if (this.pontos.length >= 26) break;
    }
    this.ok = this.pontos.length >= MIN_PONTOS;
    return this.pontos.length;
  }

  acompanha(cinza) {
    if (this.pontos.length < MIN_PONTOS) { this.ok = false; return this.T; }
    let r = this.tenta(cinza, this.T, 5, 1);
    if (!r && this.perdas++ % 4 === 0) {                               // movimento brusco: procura mais longe e depois refina
      for (const T0 of [this.T, IDENT]) {
        const largo = this.tenta(cinza, T0, 20, 2);
        if (largo && (r = this.tenta(cinza, largo.T, 4, 1))) break;
      }
    }
    this.ok = !!r;
    this.inliers = r ? r.n : 0;
    if (r) { this.T = r.T; this.perdas = 0; }
    return this.T;
  }

  tenta(cinza, T0, raio, passo) {
    const { w, h } = this, pares = [];
    for (const p of this.pontos) {
      const c = aplica(T0, { x: p.x, y: p.y });
      const a = busca(cinza, w, h, p.rec, Math.round(c.x), Math.round(c.y), raio, passo);
      if (a) pares.push([p, a]);
    }
    if (pares.length < MIN_PONTOS) return null;
    // Consenso: a maioria dos pontos precisa concordar; mão e pessoa passando ficam de fora.
    let melhor = [];
    const tol = passo > 1 ? 2.5 : 1.2;
    for (let i = 0; i < pares.length; i++) for (let k = 1; k <= 6; k++) {
      const j = (i + k * 5) % pares.length;
      const T = j !== i && dePar(pares[i], pares[j]);
      if (!T) continue;
      const dentro = pares.filter(([p, q]) => { const e = aplica(T, { x: p.x, y: p.y }); return Math.hypot(e.x - q.x, e.y - q.y) < tol; });
      if (dentro.length > melhor.length) melhor = dentro;
    }
    if (melhor.length < Math.max(MIN_PONTOS, pares.length * 0.4)) return null;
    const T = ajusta(melhor), esc = Math.hypot(T.a, T.b);
    return esc > 0.6 && esc < 1.6 ? { T, n: melhor.length } : null;
  }
}

function recorte(g, w, h, cx, cy) {
  if (cx < R || cy < R || cx >= w - R || cy >= h - R) return null;
  const v = new Float32Array((2 * R + 1) ** 2);
  let k = 0, s = 0;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) s += v[k++] = g[(cy + j) * w + cx + i];
  s /= k; let n = 0;
  for (let i = 0; i < k; i++) { v[i] -= s; n += v[i] * v[i]; }
  if (n < 400) return null;
  n = Math.sqrt(n); for (let i = 0; i < k; i++) v[i] /= n;
  return v;
}

// Correlação normalizada (ignora mudança de luz); posição com fração de pixel.
function corr(g, w, h, rec, cx, cy) {
  if (cx < R || cy < R || cx >= w - R || cy >= h - R) return -1;
  let s = 0, s2 = 0, sp = 0, k = 0;
  for (let j = -R; j <= R; j++) { let o = (cy + j) * w + cx - R; for (let i = -R; i <= R; i++) { const x = g[o++]; s += x; s2 += x * x; sp += x * rec[k++]; } }
  const va = s2 - s * s / k;
  return va < 100 ? -1 : sp / Math.sqrt(va);
}
function busca(g, w, h, rec, cx, cy, raio, passo) {
  let m = -1, mx = 0, my = 0;
  for (let y = cy - raio; y <= cy + raio; y += passo) for (let x = cx - raio; x <= cx + raio; x += passo) {
    const c = corr(g, w, h, rec, x, y);
    if (c > m) { m = c; mx = x; my = y; }
  }
  if (m < (passo > 1 ? 0.6 : 0.75)) return null;
  if (passo > 1) return { x: mx, y: my };
  const sub = (a, b, c) => { const d = a - 2 * b + c; return d < -1e-6 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * d))) : 0; };
  return {
    x: mx + sub(corr(g, w, h, rec, mx - 1, my), m, corr(g, w, h, rec, mx + 1, my)),
    y: my + sub(corr(g, w, h, rec, mx, my - 1), m, corr(g, w, h, rec, mx, my + 1)),
  };
}

function dePar([p1, q1], [p2, q2]) {
  const dx = p2.x - p1.x, dy = p2.y - p1.y, d = dx * dx + dy * dy;
  if (d < 900) return null;
  const ex = q2.x - q1.x, ey = q2.y - q1.y;
  const a = (dx * ex + dy * ey) / d, b = (dx * ey - dy * ex) / d;
  return { a, b, tx: q1.x - a * p1.x + b * p1.y, ty: q1.y - b * p1.x - a * p1.y };
}
function ajusta(pares) {
  const n = pares.length; let px = 0, py = 0, qx = 0, qy = 0;
  for (const [p, q] of pares) { px += p.x; py += p.y; qx += q.x; qy += q.y; }
  px /= n; py /= n; qx /= n; qy /= n;
  let d = 0, sa = 0, sb = 0;
  for (const [p, q] of pares) { const x = p.x - px, y = p.y - py, u = q.x - qx, v = q.y - qy; d += x * x + y * y; sa += x * u + y * v; sb += x * v - y * u; }
  const a = sa / d, b = sb / d;
  return { a, b, tx: qx - a * px + b * py, ty: qy - b * px - a * py };
}

// Ponte com o vídeo: reduz para 320 px de largura, em cinza, e devolve T em pixels do vídeo.
export class MesaFixa {
  constructor() { this.e = new Estabilizador(); this.cv = document.createElement('canvas'); this.ativo = false; this.perdidoDesde = 0; }
  limpa() { this.e.limpa(); this.ativo = false; this.perdidoDesde = 0; }
  cinza(video) {
    const w = 320, h = Math.round(320 * video.videoHeight / video.videoWidth);
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    this.c ||= this.cv.getContext('2d', { willReadFrequently: true });
    this.c.drawImage(video, 0, 0, w, h);
    const d = this.c.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return { g, w, h };
  }
  // maos: pontos em pixels do vídeo; a região delas não serve de referência.
  fixa(video, maos) {
    const { g, w, h } = this.cinza(video), k = w / video.videoWidth;
    const caixas = maos.map((m) => {
      const xs = m.pts.map((p) => p.x * k), ys = m.pts.map((p) => p.y * k);
      return [Math.min(...xs) - 12, Math.min(...ys) - 12, Math.max(...xs) + 12, Math.max(...ys) + 12];
    });
    const n = this.e.referencia(g, w, h, (x, y) => caixas.some(([a, b, c, d]) => x > a && x < c && y > b && y < d));
    this.ativo = this.e.ok; this.perdidoDesde = 0;
    return n;
  }
  // Devolve T (referência → quadro atual) ou null se não há o que compensar.
  atual(video, t) {
    if (!this.ativo) return null;
    const { g, w, h } = this.cinza(video);
    if (w !== this.e.w || h !== this.e.h) { this.limpa(); return null; }
    const T = this.e.acompanha(g), k = video.videoWidth / w;
    this.perdidoDesde = this.e.ok ? 0 : this.perdidoDesde || t;
    return { a: T.a, b: T.b, tx: T.tx * k, ty: T.ty * k };
  }
}

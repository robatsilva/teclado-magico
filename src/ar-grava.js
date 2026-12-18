// Gravação de teste: guarda exatamente o que o leitor de toque vê (a imagem do teclado «de cima»,
// em cinza) e as notas que saíram. Vira um arquivo PNG sem perda: os quadros lado a lado e, nas
// últimas linhas, os dados (JSON) escritos como pontos. Dá para reproduzir depois no computador.
export const COLS = 20, MAX_S = 10;

export class Gravador {
  constructor() { this.ativo = false; this.q = []; this.cor = []; this.meta = null; this.n = 0; }
  comeca(meta) { this.ativo = true; this.q = []; this.cor = []; this.n = 0; this.meta = { ...meta, t: [], rapido: [], fora: [], notas: [], sons: [], maos: [] }; this.ini = performance.now(); }
  para() { this.ativo = false; }
  tem() { return this.n > 0; }
  resta() { return Math.max(0, Math.ceil(MAX_S - (performance.now() - this.ini) / 1000)); }
  // px (opcional): RGBA do mesmo quadro; guarda a cor (U e V) em meia resolução.
  quadro(g, w, h, t, rapido, fora, px = null) {
    if (!this.ativo) return;
    if (this.n && (w !== this.meta.w || h !== this.meta.h)) return this.para();
    this.meta.w = w; this.meta.h = h;
    this.q.push(g); this.n++;
    if (px) {
      const w2 = w >> 1, h2 = h >> 1, uv = new Uint8Array(2 * w2 * h2);
      for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
        let R = 0, G = 0, B = 0;
        for (const o of [0, 4, w * 4, w * 4 + 4]) { const j = (y * 2 * w + x * 2) * 4 + o; R += px[j]; G += px[j + 1]; B += px[j + 2]; }
        uv[y * w2 + x] = Math.max(0, Math.min(255, Math.round(128 + (-0.169 * R - 0.331 * G + 0.5 * B) / 4)));
        uv[w2 * h2 + y * w2 + x] = Math.max(0, Math.min(255, Math.round(128 + (0.5 * R - 0.419 * G - 0.081 * B) / 4)));
      }
      this.cor.push(uv); this.meta.w2 = w2; this.meta.h2 = h2;
    }
    this.meta.t.push(Math.round(t)); this.meta.rapido.push(rapido ? 1 : 0); this.meta.fora.push(+fora.toFixed(2));
    if (t - this.ini > MAX_S * 1000) this.para();
  }
  nota(n) { if (this.ativo) this.meta.notas.push(n); }
  // O que o leitor de mãos viu no último quadro gravado (texto curto), para comparar depois.
  anota(s) { if (this.meta && this.n) this.meta.maos[this.n - 1] = s; }
  som(t) { if (this.ativo) this.meta.sons.push(Math.round(t)); }
  // Monta os pontos (um byte por ponto) da imagem final. Separado para dar para testar.
  monta() {
    const { w, h, w2, h2 } = this.meta, n = this.n, lin = Math.ceil(n / COLS), W = COLS * w;
    // Cor: depois dos quadros, 2·COLS por linha; cada quadro ocupa w2 × 2·h2 (U em cima, V embaixo).
    const temCor = this.cor.length === n && n > 0, linC = temCor ? Math.ceil(n / (2 * COLS)) : 0, altC = temCor ? linC * 2 * h2 : 0;
    const dados = new TextEncoder().encode(JSON.stringify({ ...this.meta, n, cols: COLS, cor: temCor, yCor: lin * h }));
    const extra = Math.ceil((dados.length + 4) / W), H = lin * h + altC + extra, px = new Uint8Array(W * H);
    this.q.forEach((g, k) => { const ox = (k % COLS) * w, oy = Math.floor(k / COLS) * h; for (let y = 0; y < h; y++) px.set(g.subarray(y * w, (y + 1) * w), (oy + y) * W + ox); });
    if (temCor) this.cor.forEach((uv, k) => { const ox = (k % (2 * COLS)) * w2, oy = lin * h + Math.floor(k / (2 * COLS)) * 2 * h2; for (let y = 0; y < 2 * h2; y++) px.set(uv.subarray(y * w2, (y + 1) * w2), (oy + y) * W + ox); });
    const o = (lin * h + altC) * W, L = dados.length;
    px[o] = L >>> 24; px[o + 1] = (L >>> 16) & 255; px[o + 2] = (L >>> 8) & 255; px[o + 3] = L & 255;
    px.set(dados, o + 4);
    return { px, W, H, extra };
  }
  async arquivo() {
    const { px, W, H } = this.monta();
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d'), im = c.createImageData(W, H);
    for (let i = 0, j = 0; i < px.length; i++, j += 4) { im.data[j] = im.data[j + 1] = im.data[j + 2] = px[i]; im.data[j + 3] = 255; }
    c.putImageData(im, 0, 0);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
    const d = new Date(), p = (x) => String(x).padStart(2, '0');
    return new File([blob], `teclado-gravacao-${p(d.getDate())}${p(d.getMonth() + 1)}-${p(d.getHours())}${p(d.getMinutes())}.png`, { type: 'image/png' });
  }
}

// Caminho de volta: pontos (um byte por ponto, W de largura) → { meta, quadros }.
export function desmonta(px, W) {
  const H = px.length / W;
  // Os dados começam na primeira linha depois dos quadros: procura de baixo para cima um JSON válido.
  for (let y = H - 1; y >= 0; y--) {
    const o = y * W, L = ((px[o] << 24) | (px[o + 1] << 16) | (px[o + 2] << 8) | px[o + 3]) >>> 0;
    if (L < 20 || o + 4 + L > px.length || px[o + 4] !== 123) continue;
    let meta; try { meta = JSON.parse(new TextDecoder().decode(px.subarray(o + 4, o + 4 + L))); } catch (_) { continue; }
    if (!meta || !meta.w || meta.cols * meta.w !== W) continue;
    const quadros = [];
    for (let k = 0; k < meta.n; k++) {
      const g = new Uint8Array(meta.w * meta.h), ox = (k % meta.cols) * meta.w, oy = Math.floor(k / meta.cols) * meta.h;
      for (let yy = 0; yy < meta.h; yy++) g.set(px.subarray((oy + yy) * W + ox, (oy + yy) * W + ox + meta.w), yy * meta.w);
      quadros.push(g);
    }
    return { meta, quadros };
  }
  return null;
}

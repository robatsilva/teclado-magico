// Gravação de teste: guarda exatamente o que o leitor de toque vê (a imagem do teclado «de cima»,
// em cinza) e as notas que saíram. Vira um arquivo PNG sem perda: os quadros lado a lado e, nas
// últimas linhas, os dados (JSON) escritos como pontos. Dá para reproduzir depois no computador.
export const COLS = 20, MAX_S = 15;

export class Gravador {
  constructor() { this.ativo = false; this.q = []; this.meta = null; this.n = 0; }
  comeca(meta) { this.ativo = true; this.q = []; this.n = 0; this.meta = { ...meta, t: [], rapido: [], fora: [], notas: [], sons: [] }; this.ini = performance.now(); }
  para() { this.ativo = false; }
  tem() { return this.n > 0; }
  resta() { return Math.max(0, Math.ceil(MAX_S - (performance.now() - this.ini) / 1000)); }
  quadro(g, w, h, t, rapido, fora) {
    if (!this.ativo) return;
    if (this.n && (w !== this.meta.w || h !== this.meta.h)) return this.para();
    this.meta.w = w; this.meta.h = h;
    this.q.push(g); this.n++;
    this.meta.t.push(Math.round(t)); this.meta.rapido.push(rapido ? 1 : 0); this.meta.fora.push(+fora.toFixed(2));
    if (t - this.ini > MAX_S * 1000) this.para();
  }
  nota(n) { if (this.ativo) this.meta.notas.push(n); }
  som(t) { if (this.ativo) this.meta.sons.push(Math.round(t)); }
  // Monta os pontos (um byte por ponto) da imagem final. Separado para dar para testar.
  monta() {
    const { w, h } = this.meta, n = this.n, lin = Math.ceil(n / COLS), W = COLS * w;
    const dados = new TextEncoder().encode(JSON.stringify({ ...this.meta, n, cols: COLS }));
    const extra = Math.ceil((dados.length + 4) / W), H = lin * h + extra, px = new Uint8Array(W * H);
    this.q.forEach((g, k) => { const ox = (k % COLS) * w, oy = Math.floor(k / COLS) * h; for (let y = 0; y < h; y++) px.set(g.subarray(y * w, (y + 1) * w), (oy + y) * W + ox); });
    const o = lin * h * W, L = dados.length;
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

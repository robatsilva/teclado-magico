// Modo simples: o teclado fica fixo na imagem e a tecla sai do MOVIMENTO dentro dele no instante
// da batida (o microfone diz quando). Não usa leitor de mãos: serve qualquer mão, luva ou objeto.
// Tudo em baixa resolução (240 px de largura), em cinza.

export const BW = 240;   // largura da imagem de análise

export class Movimento {
  constructor(n = 20) { this.n = n; this.q = []; this.ant = null; this.ant2 = null; this.agito = 0; this.desvio = 0; }
  limpa() { this.q.length = 0; this.ant = this.ant2 = null; this.agito = 0; this.desvio = 0; }
  // g: Uint8Array w×h. Primeiro descobre quanto a CÂMERA andou desde o quadro anterior (celular
  // na mão treme) e desconta; o que sobra de diferença é o que se mexeu na cena (dedo, objeto).
  // mapa (opcional): só os pontos FORA do teclado servem para medir a câmera, porque dentro
  // dele é onde a mão se mexe.
  poe(g, t, w, mapa = null) {
    // Compara com o quadro de dois atrás (uns 66 ms): nesse intervalo o dedo anda bem mais que
    // o tremor da mão, e dá para tolerar 1 ponto de desalinhamento sem apagar o dedo lento.
    const a = this.ant2 || this.ant; this.ant2 = this.ant; this.ant = g;
    if (!a || a.length !== g.length) { this.q.length = 0; this.agito = 255; this.ant2 = null; return null; }
    const h = g.length / w, LIM = 18;
    // Pontos de amostra e quantos mudaram, por quadrante da imagem.
    const am = [], quad = [0, 0, 0, 0], tot = [0, 0, 0, 0];
    let soma0 = 0;
    for (let y = 12; y < h - 12; y += 3) for (let x = 12; x < w - 12; x += 3) {
      const i = y * w + x;
      if (mapa && mapa.u[i] === mapa.u[i]) continue;
      am.push(i);
      const d = Math.abs(g[i] - a[i]), qd = (y < h / 2 ? 0 : 2) + (x < w / 2 ? 0 : 1);
      soma0 += d; tot[qd]++; if (d > LIM) quad[qd]++;
    }
    this.agito = am.length ? soma0 / am.length : 0;
    // A câmera andou só se a mudança aparece espalhada (3 dos 4 cantos). Um dedo ou uma mão
    // se mexendo muda um canto só; e em mesa lisa não há como medir, então fica parado.
    let dx = 0, dy = 0;
    if (quad.filter((c, k) => c > 0.03 * tot[k] + 1).length >= 3) {
      let melhor = quad[0] + quad[1] + quad[2] + quad[3];
      const zero = melhor;
      for (let j = -9; j <= 9; j++) for (let i = -9; i <= 9; i++) {
        if (!i && !j) continue;
        const desl = -j * w - i; let c = 0;
        for (let k = 0; k < am.length && c < melhor; k++) if (Math.abs(g[am[k]] - a[am[k] + desl]) > LIM) c++;
        if (c < melhor) { melhor = c; dx = i; dy = j; }
      }
      if (melhor > 0.6 * zero) { dx = 0; dy = 0; }      // nenhum deslocamento explica: não é a câmera
    }
    this.desvio += Math.hypot(dx, dy) / 2;
    const res = new Uint8Array(g.length), bruto = new Uint8Array(g.length); let soma = 0, cont = 0;
    for (let y = 6; y < h - 6; y += 3) for (let x = 6; x < w - 6; x += 3) { soma += Math.abs(g[y * w + x] - a[(y - dy) * w + x - dx]); cont++; }
    const corte = Math.max(14, 3.5 * soma / cont);
    // Nas bordas de objetos, meio pixel de tremor já muda muito o valor. Então a diferença só
    // conta se o quadro anterior não tiver, ali por perto (3×3), um valor parecido com o de agora.
    const R = dx || dy ? 2 : 1;   // câmera andando: gira e aproxima um pouco também, tolera mais
    for (let y = 11; y < h - 11; y++) {
      const o = y * w, o2 = (y - dy) * w - dx;
      for (let x = 11; x < w - 11; x++) {
        const v = g[o + x], p = o2 + x;
        if (Math.abs(v - a[p]) <= corte) continue;
        // Meio ponto de tremor numa borda dá um valor ENTRE os vizinhos de antes. Só é movimento
        // de verdade se o valor de agora sair da faixa do que havia ali por perto (3×3).
        let lo = a[p], hi = lo;
        for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const e = a[p + j * w + i]; if (e < lo) lo = e; else if (e > hi) hi = e; }
        const d = v < lo ? lo - v : v > hi ? v - hi : 0;
        if (d > corte) bruto[o + x] = d;
      }
    }
    // Dedo, mão ou lápis se mexendo dá uma mancha; tremor da câmera em cima de um objeto com
    // desenho dá pontos soltos. Só fica o ponto que tem pelo menos 3 vizinhos (5×5) também mexidos.
    for (let y = 11; y < h - 11; y++) for (let x = 11; x < w - 11; x++) {
      const p = y * w + x; if (!bruto[p]) continue;
      let viz = -1;
      for (let j = -2; j <= 2 && viz < 3; j++) for (let i = -2; i <= 2; i++) if (bruto[p + j * w + i]) viz++;
      if (viz >= 3) res[p] = bruto[p];
    }
    const r = { t, res, dx, dy };
    this.q.push(r);
    if (this.q.length > this.n) this.q.shift();
    return r;
  }
  ultimo() { const u = this.q[this.q.length - 1]; return u ? u.t : -Infinity; }
  // Soma do que se mexeu na cena nos quadros dentro de [t0, t1].
  energia(t0, t1) {
    let m = null;
    for (const r of this.q) {
      if (r.t < t0 || r.t > t1) continue;
      m ||= new Float32Array(r.res.length);
      for (let i = 0; i < m.length; i++) m[i] += r.res[i];
    }
    return m;
  }
}

// Gatilho só pela imagem (toque no ar, sem som): algo desce na imagem dentro do teclado e para
// ou volta. Subir, ou andar de lado entre teclas, não toca.
export class Gatilho {
  constructor({ minimo = 6, desce = 2.5, maxFracao = 0.45 } = {}) { Object.assign(this, { minimo, desce, maxFracao }); this.limpa(); }
  limpa() { this.topo = null; this.ant = null; this.armado = true; this.parado = 0; }
  // r: saída de Movimento.poe. Devolve {t, forca} no quadro em que a descida termina, ou null.
  passo(r, mapa, w) {
    if (!r) return null;
    let n = 0;
    const res = r.res, pts = [];
    for (let i = 0; i < res.length; i++) if (res[i] && mapa.u[i] === mapa.u[i]) { n++; pts.push(i); }
    const mexe = n >= this.minimo && n <= this.maxFracao * mapa.dentro;
    // Altura = onde está a PONTA do que se mexeu (o trecho mais adiante no teclado), não o centro:
    // o centro oscila conforme a forma muda; a ponta só desce enquanto o dedo desce.
    let cur = null;
    if (mexe) {
      pts.sort((p, q) => mapa.v[q] - mapa.v[p]);
      const k = Math.max(3, Math.ceil(n * 0.2)); let sy = 0, px = 0;
      for (let i = 0; i < k; i++) { sy += (pts[i] / w) | 0; px += pts[i] % w; }
      cur = { t: r.t, x: px / k, y: sy / k };
    }
    let ev = null;
    const a = this.ant;
    // Terminou de descer: parou, ou começou a voltar.
    if (a && this.topo && this.armado && (!cur || cur.y < a.y)) {
      const dy = a.y - this.topo.y, dx = Math.abs(a.x - this.topo.x);
      if (dy >= this.desce && dy >= 0.7 * dx && a.t - this.topo.t < 700) {
        ev = { t: a.t, forca: dy / Math.max(30, a.t - this.topo.t) };
        this.armado = false; this.baixo = a.y; this.bx = a.x;
      }
    }
    // Pulou longe de um quadro para o outro: não é o mesmo dedo descendo, é outra coisa. Recomeça.
    if (cur && a && Math.hypot(cur.x - a.x, cur.y - a.y) > 0.09 * w) { this.topo = cur; this.armado = true; }
    else if (cur) {
      this.parado = 0;
      // Depois da batida só vale de novo quando levanta, ou quando é outro dedo (outro lugar).
      if (!this.armado && Math.abs(cur.x - this.bx) > 0.04 * w) { this.topo = cur; this.armado = true; }
      else if (!this.armado && cur.y <= this.baixo - 1.5) { this.topo = cur; this.armado = true; }
      else if (!this.armado) { if (cur.y > this.baixo) this.baixo = cur.y; }
      // Ponto de partida da descida: o mais alto, ou onde está subindo agora, ou o de agora se o
      // guardado ficou velho (era de outra batida que não chegou a valer).
      else if (!this.topo || cur.y < this.topo.y || (a && cur.y < a.y - 0.5) || cur.t - this.topo.t > 600) this.topo = cur;
    } else if (++this.parado >= 12) { this.topo = null; this.armado = true; }   // ~0,4 s parado: esquece
    this.ant = cur;
    return ev;
  }
}

// Para cada ponto da imagem pequena, a posição dentro do teclado: u (0–1, ao longo das teclas)
// e v (0 = lado da pessoa, 1 = para onde os dedos apontam). NaN fora do teclado.
export function mapaDoTeclado(kb, w, h, W, H) {
  const u = new Float32Array(w * h).fill(NaN), v = new Float32Array(w * h).fill(NaN);
  let dentro = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const r = kb.uv((x + 0.5) * W / w, (y + 0.5) * H / h);
    if (!r || r.u < 0 || r.u >= 1 || r.v < -0.35 || r.v > 1.2) continue;
    u[y * w + x] = r.u; v[y * w + x] = r.v; dentro++;
  }
  return { u, v, dentro };
}

// Qual tecla foi tocada: pega o que se mexeu dentro do teclado e olha a PONTA (o trecho mais
// adiante, para onde os dedos apontam). Vale para um dedo de uma mão parada, para a mão inteira
// descendo e para um lápis. Devolve {key, u, n} ou {motivo}.
export function teclaDoToque(energia, mapa, teclas, { minimo = 6, maxFracao = 0.45 } = {}) {
  if (!energia) return { motivo: 'sem imagem' };
  const us = [], vs = [];
  for (let i = 0; i < energia.length; i++) if (energia[i] > 0 && mapa.u[i] === mapa.u[i]) { us.push(mapa.u[i]); vs.push(mapa.v[i]); }
  if (us.length < minimo) return { motivo: 'nada se mexeu no teclado', n: us.length };
  if (us.length > maxFracao * mapa.dentro) return { motivo: 'a imagem toda se mexeu', n: us.length };
  const ord = [...vs].sort((a, b) => a - b), corte = ord[Math.floor(ord.length * 0.75)];
  const ponta = us.filter((_, i) => vs[i] >= corte).sort((a, b) => a - b);
  const u = ponta[ponta.length >> 1];
  return { key: Math.min(teclas - 1, Math.floor(u * teclas)), u, n: us.length };
}

// Fundo da mesa vazia: o que for diferente dele é mão ou objeto, e é desenhado por cima das teclas.
export class Fundo {
  constructor() { this.ref = null; }
  limpa() { this.ref = null; }
  captura(rgba) { this.ref = Float32Array.from(rgba); }
  // Preenche alfa (Uint8, um por ponto) e devolve a fração do teclado coberta. A mesa que
  // continua igual vai sendo reaprendida devagar (a luz muda ao longo do tempo).
  frente(rgba, alfa, mapa, w) {
    const r = this.ref; if (!r || r.length !== rgba.length) return 1;
    alfa.fill(0);
    for (let i = 0, j = 0; i < alfa.length; i++, j += 4) {
      const d = Math.abs(rgba[j] - r[j]) + Math.abs(rgba[j + 1] - r[j + 1]) + Math.abs(rgba[j + 2] - r[j + 2]);
      if (d > 45) {
        // Sombra: tudo escurece na mesma proporção (a cor não muda). Mão ou objeto muda a cor,
        // clareia, ou escurece demais. Sombra não é «frente» e não pode tocar tecla.
        const a0 = r[j], a1 = r[j + 1], a2 = r[j + 2], c0 = rgba[j], c1 = rgba[j + 1], c2 = rgba[j + 2];
        let sombra = false;
        if (c0 <= a0 + 3 && c1 <= a1 + 3 && c2 <= a2 + 3 && a0 > 24 && a1 > 24 && a2 > 24) {
          const q0 = c0 / a0, q1 = c1 / a1, q2 = c2 / a2, mn = Math.min(q0, q1, q2), mx = Math.max(q0, q1, q2);
          sombra = mn > 0.4 && mx - mn < 0.1;
        }
        if (!sombra) alfa[i] = 255;
      } else if (d < 25) { r[j] += 0.03 * (rgba[j] - r[j]); r[j + 1] += 0.03 * (rgba[j + 1] - r[j + 1]); r[j + 2] += 0.03 * (rgba[j + 2] - r[j + 2]); }
    }
    // Mão com cor parecida com a da mesa sai cheia de buracos: tira pontos soltos e fecha os
    // buracos (encolhe 1, engorda 4, encolhe 3).
    if (w) {
      const tmp = this.tmp && this.tmp.length === alfa.length ? this.tmp : (this.tmp = new Uint8Array(alfa.length));
      passa(alfa, tmp, w, 1, false); passa(tmp, alfa, w, 4, true); passa(alfa, tmp, w, 3, false); alfa.set(tmp);
    }
    let cob = 0;
    for (let i = 0; i < alfa.length; i++) if (alfa[i] && mapa.u[i] === mapa.u[i]) cob++;
    return cob / Math.max(1, mapa.dentro);
  }
}

// Deixa no movimento só o que está na frente do fundo (mão, objeto), com 2 pontos de folga.
// Tira a sombra e os reflexos, que também «se mexem» mas não são dedo.
export function soFrente(res, alfa, w) {
  const gordo = new Uint8Array(alfa.length); passa(alfa, gordo, w, 2, true);
  for (let i = 0; i < res.length; i++) if (res[i] && !gordo[i]) res[i] = 0;
}

// Engorda (true) ou encolhe (false) a máscara em n pontos, em cruz, um ponto por vez.
function passa(src, dst, w, n, engorda) {
  const h = src.length / w, alvo = engorda ? 255 : 0;
  const bufs = [dst, n > 1 ? new Uint8Array(src.length) : null];
  let a = src;
  for (let k = 0; k < n; k++) {
    const b = bufs[k % 2];
    b.set(a);
    for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
      if (a[i] !== alvo && (a[i - 1] === alvo || a[i + 1] === alvo || a[i - w] === alvo || a[i + w] === alvo)) b[i] = alvo;
    }
    a = b;
  }
  if (a !== dst) dst.set(a);
}

// Teclado padrão, em frações da imagem. Frontal: a pessoa aparece em cima, dedos apontam para
// baixo. Traseira: a pessoa está embaixo, dedos apontam para cima.
export function quadPadrao(traseira, W, H) {
  const p = (x, y) => ({ x: x * W, y: y * H });
  return traseira
    ? { nl: p(0.08, 0.93), nr: p(0.92, 0.93), fr: p(0.82, 0.48), fl: p(0.18, 0.48) }
    : { nl: p(0.18, 0.50), nr: p(0.82, 0.50), fr: p(0.92, 0.95), fl: p(0.08, 0.95) };
}

// Lê o quadro do vídeo em baixa resolução, já espelhado como na tela.
export class Leitor {
  constructor() { this.cv = document.createElement('canvas'); }
  le(video, espelha) {
    const w = BW, h = Math.round(BW * video.videoHeight / video.videoWidth), cv = this.cv;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; this.c = null; }
    const c = this.c ||= cv.getContext('2d', { willReadFrequently: true });
    c.setTransform(espelha ? -1 : 1, 0, 0, 1, espelha ? w : 0, 0);
    c.imageSmoothingQuality = 'high';   // reduz com média de área: sem isso a textura fina «pisca» a cada tremor
    c.drawImage(video, 0, 0, w, h);
    const rgba = c.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return { g, rgba, w, h };
  }
}

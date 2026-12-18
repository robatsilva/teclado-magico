// Pontas dos dedos pelo recorte da mão (máscara «frente» no plano do teclado, linha 0 = fundo).
// Cada ponta é seguida no tempo; toca a que LEVANTA, DESCE e PARA. Assim a mão pousada, a mão que
// passeia e os outros dedos não tocam: só o dedo que bateu, e na tecla onde ele parou.

// Acha as pontas: colunas onde o topo do recorte é um pico (mais ao fundo que os vizinhos).
export function achaPontas(alfa, w, h, mapa, { lado = 5, salto = 3 } = {}) {
  const topo = new Int16Array(w).fill(-1);
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { const i = y * w + x; if (alfa[i] && mapa.u[i] === mapa.u[i]) { topo[x] = y; break; } }
  const T = (x) => (x < 0 || x >= w || topo[x] < 0 ? h + 20 : topo[x]);
  const pontas = [];
  for (let x = 2; x < w - 2; x++) {
    if (topo[x] < 0) continue;
    const y = topo[x], vv = mapa.v[y * w + x];
    if (!(vv >= 0.03 && vv <= 1.05)) continue;          // ponta fora das teclas (nó do dedo dobrado, punho) não conta
    let pico = true;
    for (let d = 1; d <= lado && pico; d++) if (T(x - d) < y || T(x + d) < y) pico = false;      // ninguém mais ao fundo por perto
    if (!pico || T(x - lado) - y < salto || T(x + lado) - y < salto) continue;                    // e os lados caem: é ponta, não borda reta
    // platô (ponta do dedo é arredondada/reta): fica com o meio
    let x0 = x, x1 = x; while (x0 > 0 && topo[x0 - 1] === y) x0--; while (x1 + 1 < w && topo[x1 + 1] === y) x1++;
    pontas.push({ x: (x0 + x1) / 2, y }); x = x1 + lado - 1;
  }
  return pontas;
}

export class Pontas {
  constructor({ levanta = 2.5, desce = 3, janela = 650, perto = 12 } = {}) { Object.assign(this, { levanta, desce, janela, perto }); this.limpa(); }
  limpa() { this.trilhas = []; }
  // pontas: saída de achaPontas. Devolve as batidas deste quadro: [{ x, y, forca }].
  passo(pontas, t) {
    const livres = pontas.map((p) => ({ ...p })), saida = [];
    for (const tr of this.trilhas) {
      let m = -1, dm = this.perto;
      livres.forEach((p, i) => { if (p.usada) return; const d = Math.abs(p.x - tr.x) + 0.3 * Math.abs(p.y - tr.y); if (d < dm) { dm = d; m = i; } });
      if (m < 0) { tr.sumiu = (tr.sumiu || 0) + 1; continue; }
      const p = livres[m]; p.usada = true; tr.sumiu = 0;
      const vy = p.y - tr.y; tr.x = p.x; tr.y = p.y;
      tr.hist.push({ t, y: p.y }); while (tr.hist.length && t - tr.hist[0].t > this.janela) tr.hist.shift();
      tr.parado = Math.abs(vy) <= 0.75 ? tr.parado + 1 : 0;
      if (!tr.armado) {
        if (p.y > tr.repouso) tr.repouso = p.y;                                   // afundou mais: novo repouso
        else if (p.y <= tr.repouso - this.levanta) { tr.armado = true; tr.hist = [{ t, y: p.y }]; }   // levantou: vale de novo
        continue;
      }
      let alto = tr.hist[0]; for (const q of tr.hist) if (q.y < alto.y) alto = q;         // ponto mais levantado da janela
      const desc = p.y - alto.y;
      if (desc >= this.desce && tr.parado >= 1 && tr.idade >= 3) {
        saida.push({ x: p.x, y: p.y, forca: Math.min(1, desc / Math.max(40, t - alto.t) * 8) });
        tr.armado = false; tr.repouso = p.y;
      }
      tr.idade++;
    }
    this.trilhas = this.trilhas.filter((tr) => (tr.sumiu || 0) < 4);
    for (const p of livres) if (!p.usada) this.trilhas.push({ x: p.x, y: p.y, hist: [{ t, y: p.y }], parado: 0, armado: true, repouso: p.y, idade: 0 });
    // Muitos dedos «batendo» no mesmo quadro = a mão inteira andou, não é batida.
    return saida.length > 2 ? [] : saida;
  }
}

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

// (ver Pontas.doSom) O microfone diz QUANDO; aqui se escolhe QUAL dedo, mesmo com batida pequena.
export class Pontas {
  constructor({ levanta = 2.5, desce = 3, janela = 650, perto = 12, quieto = 0.75, subida = 0, firme = 4, arrasto = 2 } = {}) { Object.assign(this, { levanta, desce, janela, perto, quieto, subida, firme, arrasto }); this.limpa(); }
  limpa() { this.trilhas = []; this.agora = 0; }
  // O som de uma batida chegou (tSom, já no relógio da imagem). O dedo que bateu é o que mais
  // desceu no meio segundo anterior. Devolve { x, y, desc } ou null se nenhum desceu.
  doSom(tSom, { antes = 520, minimo = 1 } = {}) {
    let melhor = null;
    for (const tr of this.trilhas) {
      if (tr.sumiu) continue;
      let alto = null, fim = null;
      for (const q of tr.hist) { if (q.t < tSom - antes || q.t > tSom + 40) continue; if (!alto || q.y < alto.y) alto = q; fim = q; }
      if (!alto || !fim || fim.t <= alto.t) continue;
      const desc = fim.y - alto.y;
      if (desc >= minimo && (!melhor || desc > melhor.desc)) melhor = { x: tr.x, y: tr.ay, desc, tr };
    }
    if (melhor) { melhor.tr.armado = false; melhor.tr.repouso = melhor.tr.y; delete melhor.tr; }
    return melhor;
  }
  arrastado(tr, desc, t) {
    if (tr.id == null) return false;
    const mao = String(tr.id).replace(/\d+$/, '');
    let juntos = 0;
    for (const o of this.trilhas) {
      if (o === tr || o.id == null || o.sumiu || String(o.id).replace(/\d+$/, '') !== mao) continue;
      let a = Infinity, b = -Infinity;
      for (const q of o.longo) if (q.t >= t - 350) { if (q.y < a) a = q.y; if (q.y > b) b = q.y; }
      if (b - a > desc * this.arrasto) return true;
      if (o.y - a >= desc * 0.5) juntos++;          // desceu junto com este
    }
    return juntos >= 2;                              // dois ou mais desceram juntos: a mão assentou, ninguém bateu
  }
  // pontas: saída de achaPontas. Devolve as batidas deste quadro: [{ x, y, forca }].
  passo(pontas, t) {
    const livres = pontas.map((p) => ({ ...p })), saida = [];
    for (const tr of this.trilhas) {
      let m = -1, dm = this.perto;
      // Ponta com nome (id = mão+dedo, do leitor de mãos) casa pelo nome; sem nome, pela mais próxima.
      livres.forEach((p, i) => { if (p.usada) return; if (tr.id != null || p.id != null) { if (tr.id === p.id) m = i; return; } const d = Math.abs(p.x - tr.x) + 0.3 * Math.abs(p.y - tr.y); if (d < dm) { dm = d; m = i; } });
      if (m < 0) { tr.sumiu = (tr.sumiu || 0) + 1; continue; }
      const p = livres[m]; p.usada = true; tr.sumiu = 0;
      // Ponta com base (bx, by = meio da mão, do leitor de mãos): a altura do dedo é medida contra a
      // mão, assim a mão que desliza ou entra no teclado não conta como dedo descendo.
      const y = p.by != null ? p.y - p.by : p.y, bx = p.bx || 0, by = p.by || 0;
      const vy = y - tr.y; tr.x = p.x; tr.y = y; tr.ay = p.y;
      tr.hist.push({ t, y, bx, by }); while (tr.hist.length && t - tr.hist[0].t > this.janela) tr.hist.shift();
      tr.longo.push({ t, y }); while (tr.longo.length && t - tr.longo[0].t > 1600) tr.longo.shift();
      tr.parado = Math.abs(vy) <= this.quieto ? tr.parado + 1 : 0;
      if (!tr.armado) {
        if (y > tr.repouso) tr.repouso = y;                                   // afundou mais: novo repouso
        else if (y <= tr.repouso - this.levanta) { tr.armado = true; tr.hist = [{ t, y, bx, by }]; }   // levantou: vale de novo
        continue;
      }
      let alto = tr.hist[0]; for (const q of tr.hist) if (q.y < alto.y) alto = q;         // ponto mais levantado da janela
      const desc = y - alto.y, andou = Math.abs(bx - alto.bx) + Math.abs(by - alto.by);
      // Dedo vizinho mexe um pouco junto com o que bate (sobe pouco e afunda). Batida de verdade
      // sobe bastante antes: mede a subida contra onde o dedo repousava antes de levantar.
      let subiu = Infinity;
      if (this.subida > 0) { const ys = []; for (const q of tr.longo) if (q.t <= alto.t - 60 && q.t >= alto.t - 900) ys.push(q.y); ys.sort((m, n) => m - n); subiu = ys.length >= 3 ? ys[ys.length >> 1] - alto.y : Infinity; }   // repouso = mediana de antes
      if (desc >= this.desce && subiu >= this.subida && andou <= this.firme && tr.parado >= 1 && tr.idade >= 3) {
        // Outro dedo da mesma mão mexendo muito mais que este: este só foi arrastado junto, não bateu.
        if (!this.arrastado(tr, desc, t)) saida.push({ x: p.x, y: p.y, forca: Math.min(1, desc / Math.max(40, t - alto.t) * 8) });
        tr.armado = false; tr.repouso = y;
      }
      tr.idade++;
    }
    this.trilhas = this.trilhas.filter((tr) => (tr.sumiu || 0) < 4);
    this.agora = t;
    for (const p of livres) if (!p.usada) { const y = p.by != null ? p.y - p.by : p.y, bx = p.bx || 0, by = p.by || 0; this.trilhas.push({ id: p.id, x: p.x, y, ay: p.y, longo: [{ t, y }], hist: [{ t, y, bx, by }], parado: 0, armado: true, repouso: y, idade: 0 }); }
    // Muitos dedos «batendo» no mesmo quadro = a mão inteira andou, não é batida.
    return saida.length > 2 ? [] : saida;
  }
}

// Jeito de criança: um dedo esticado «apontando», os outros dobrados, e a mão inteira desce para
// bater. Separa as pontas do leitor de mãos: { apontando: pontas esticadas de mãos nesse jeito,
// resto: pontas das outras mãos }. Dobrado = ponta perto dos nós dos dedos; esticado = bem à frente.
export function separaApontando(pontas, { dobrado = -3, esticado = -15 } = {}) {
  const maos = new Map();
  for (const p of pontas) { const m = String(p.id).replace(/\d+$/, ''); if (!maos.has(m)) maos.set(m, []); maos.get(m).push(p); }
  const apontando = [], resto = [];
  for (const l of maos.values()) {
    const dedos = l.filter((p) => !/4$/.test(p.id) && p.by != null);
    if (dedos.filter((p) => p.y - p.by > dobrado).length >= 2) apontando.push(...dedos.filter((p) => p.y - p.by < esticado));
    else resto.push(...l);
  }
  return { apontando, resto };
}

// Batida do dedo que aponta: a ponta desce (na imagem «vista de cima») e para, sem escorregar de lado.
export class Cutuca {
  constructor({ desce = 7, levanta = 3, janela = 650, quieto = 1.5, lado = 0.8 } = {}) { Object.assign(this, { desce, levanta, janela, quieto, lado }); this.limpa(); }
  limpa() { this.dedos = new Map(); }
  // pontas: as esticadas deste quadro. Devolve as batidas: [{ x, y, forca }].
  passo(pontas, t) {
    const saida = [], vistos = new Set();
    for (const p of pontas) {
      vistos.add(p.id);
      let d = this.dedos.get(p.id);
      if (!d) { this.dedos.set(p.id, { hist: [{ t, x: p.x, y: p.y }], y: p.y, x: p.x, parado: 0, armado: true, repouso: p.y, idade: 0, sumiu: 0 }); continue; }
      const vy = p.y - d.y; d.x = p.x; d.y = p.y; d.sumiu = 0; d.idade++;
      d.hist.push({ t, x: p.x, y: p.y }); while (d.hist.length && t - d.hist[0].t > this.janela) d.hist.shift();
      d.parado = Math.abs(vy) <= this.quieto ? d.parado + 1 : 0;
      if (!d.armado) {
        if (p.y > d.repouso) d.repouso = p.y;
        else if (p.y <= d.repouso - this.levanta) { d.armado = true; d.hist = [{ t, x: p.x, y: p.y }]; }
        continue;
      }
      let alto = d.hist[0]; for (const q of d.hist) if (q.y < alto.y) alto = q;
      const desc = p.y - alto.y;
      if (desc >= this.desce && d.parado >= 1 && d.idade >= 3 && Math.abs(p.x - alto.x) <= Math.max(6, this.lado * desc)) {
        saida.push({ x: p.x, y: p.y, forca: Math.min(1, desc / Math.max(40, t - alto.t) * 6) });
        d.armado = false; d.repouso = p.y;
      }
    }
    for (const [id, d] of this.dedos) if (!vistos.has(id) && ++d.sumiu > 3) this.dedos.delete(id);
    return saida;
  }
  // Som de batida: o dedo que aponta e mais desceu no meio segundo anterior (ou o único que há).
  doSom(tSom, { antes = 520 } = {}) {
    let melhor = null;
    for (const d of this.dedos.values()) {
      if (d.sumiu) continue;
      let alto = d.y; for (const q of d.hist) if (q.t >= tSom - antes && q.y < alto) alto = q.y;
      const desc = d.y - alto;
      if (!melhor || desc > melhor.desc) melhor = { x: d.x, y: d.y, desc, d };
    }
    if (melhor) { melhor.d.armado = false; melhor.d.repouso = melhor.y; delete melhor.d; }
    return melhor;
  }
}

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
      const vy = y - tr.y, antes = { x: tr.x, y: tr.y, ay: tr.ay }; tr.x = p.x; tr.y = y; tr.ay = p.y;
      tr.hist.push({ t, y, bx, by }); while (tr.hist.length && t - tr.hist[0].t > this.janela) tr.hist.shift();
      tr.longo.push({ t, y, by }); while (tr.longo.length && t - tr.longo[0].t > 1600) tr.longo.shift();
      tr.parado = Math.abs(vy) <= this.quieto ? tr.parado + 1 : 0;
      const vyAgora = vy;
      if (!tr.armado) {
        if (y > tr.repouso) tr.repouso = y;                                   // afundou mais: novo repouso
        else if (y <= tr.repouso - this.levanta || (this.subida > 0 && tr.parado >= 4)) { tr.armado = true; tr.hist = [{ t, y, bx, by }]; }   // levantou (ou sossegou): vale de novo   // levantou: vale de novo
        continue;
      }
      let alto = tr.hist[0]; for (const q of tr.hist) if (q.y < alto.y) alto = q;         // ponto mais levantado da janela
      // Batida curta (ou leitura lenta): o fundo da batida dura uma imagem só e o dedo já volta.
      // Aí vale o ponto de antes, que foi o mais fundo.
      const voltou = vy <= -this.quieto && tr.vyAnt >= this.quieto && antes.y > alto.y, yb = voltou ? antes.y : y;
      const desc = yb - alto.y, andou = Math.abs(bx - alto.bx) + Math.abs(by - alto.by);
      // Dedo vizinho mexe um pouco junto com o que bate (sobe pouco e afunda). Batida de verdade
      // sobe bastante antes: mede a subida contra onde o dedo repousava antes de levantar.
      let subiu = Infinity, afundou = 0, firmeBase = false;
      if (this.subida > 0) {
        const ys = []; for (const q of tr.longo) if (q.t <= alto.t - 60 && q.t >= alto.t - 900) ys.push(q.y); ys.sort((m, n) => m - n);
        const rep = ys.length >= 3 ? ys[ys.length >> 1] : null;                  // repouso = mediana de antes
        subiu = rep == null ? Infinity : rep - alto.y;
        // Só vale com a mão sossegada (base parada no último segundo) e dedo acompanhado há um tempo.
        let b0 = Infinity, b1 = -Infinity; for (const q of tr.longo) if (q.t >= t - 900 && q.by != null) { if (q.by < b0) b0 = q.by; if (q.by > b1) b1 = q.by; }
        firmeBase = ys.length >= 6 && b1 - b0 <= this.firme;
        afundou = rep == null ? 0 : yb - rep;      // em superfície macia o dedo bate sem levantar: afunda abaixo do repouso
      }
      if (desc >= this.desce && (subiu >= this.subida || (firmeBase && afundou > this.desce)) && andou <= this.firme && (tr.parado >= 1 || (voltou && firmeBase)) && tr.idade >= 3) {
        // Outro dedo da mesma mão mexendo muito mais que este: este só foi arrastado junto, não bateu.
        if (!this.arrastado(tr, desc, t)) saida.push({ x: voltou ? antes.x : p.x, y: voltou ? antes.ay : p.y, forca: Math.min(1, desc / Math.max(40, t - alto.t) * 8) });
        tr.armado = false; tr.repouso = yb;
      }
      tr.idade++; tr.vyAnt = vyAgora;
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

// Batida do dedo que aponta: a criança leva o dedo até a tecla e ele PARA ali um instante. Vale
// «andou e parou» em qualquer direção (a câmera não mede a altura do dedo). Para tocar de novo, a
// ponta precisa sair do lugar (ou sumir ao levantar e voltar andando).
export class Cutuca {
  constructor({ parou = 2, tempo = 140, levanta = 6, janela = 700 } = {}) { Object.assign(this, { parou, tempo, levanta, janela }); this.limpa(); }
  limpa() { this.dedos = new Map(); this.ultima = new Map(); }
  // pontas: as esticadas deste quadro. Devolve as batidas: [{ x, y, forca }].
  passo(pontas, t) {
    const saida = [], vistos = new Set();
    for (const p of pontas) {
      vistos.add(p.id);
      let d = this.dedos.get(p.id);
      if (!d) {
        // Voltou a aparecer: se acabou de bater, só vale de novo depois de andar (piscada do leitor não repete a nota).
        const u = this.ultima.get(p.id), recente = u && t - u.t < 1500;
        d = { hist: [], armado: !recente, ancora: recente ? u : null, sumiu: 0 }; this.dedos.set(p.id, d);
      }
      d.sumiu = 0; d.x = p.x; d.y = p.y;
      d.hist.push({ t, x: p.x, y: p.y }); while (d.hist.length && t - d.hist[0].t > this.janela) d.hist.shift();
      if (!d.armado) { if (Math.hypot(p.x - d.ancora.x, p.y - d.ancora.y) >= this.levanta) d.armado = true; else continue; }
      // Parado: tudo o que se viu nos últimos «tempo» ms (pelo menos 3 imagens) está junto do ponto de agora.
      let n = 0, quieto = true, cobre = false;
      for (let k = d.hist.length - 1; k >= 0; k--) {
        const q = d.hist[k];
        if (Math.abs(q.x - p.x) > this.parou || Math.abs(q.y - p.y) > this.parou) { quieto = false; break; }
        n++; if (t - q.t >= this.tempo && n >= 3) { cobre = true; break; }
      }
      if (quieto && cobre) {
        saida.push({ x: p.x, y: p.y, forca: 0.6 });
        d.armado = false; d.ancora = { x: p.x, y: p.y, t }; this.ultima.set(p.id, d.ancora);
      }
    }
    for (const [id, d] of this.dedos) if (!vistos.has(id) && ++d.sumiu > 3) this.dedos.delete(id);
    return saida;
  }
  // Som de batida: o dedo que aponta (o que estiver à vista) diz a tecla.
  doSom() {
    let melhor = null;
    for (const d of this.dedos.values()) if (!d.sumiu && (!melhor || d.y < melhor.y)) melhor = { x: d.x, y: d.y, d };
    if (melhor) { const d = melhor.d; d.armado = false; d.ancora = { x: d.x, y: d.y, t: d.hist.length ? d.hist[d.hist.length - 1].t : 0 }; delete melhor.d; }
    return melhor;
  }
}

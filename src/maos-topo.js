// Leitor de mãos do Google (MediaPipe) em cima da imagem INTEIRA da câmera (a mão aparece toda e
// com o formato natural). Não depende da cor da mesa nem da pele. Cada ponto achado é levado para
// a grade de leitura do teclado; devolve as pontas dos dedos, cada uma com nome (mão + dedo).
import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { desenhaEsqueleto } from './plano.js?v=202612181304';

const DEDOS = [4, 8, 12, 16, 20], BASE = [5, 9, 13, 17];

export async function criaMaosTopo() {
  const vision = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
  const cria = (delegate) => HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: new URL('../models/hand_landmarker.task', import.meta.url).href, delegate },
    // No processador (CPU), procurar a segunda mão a cada imagem custa metade do tempo: lá vale uma mão só.
    runningMode: 'VIDEO', numHands: delegate === 'CPU' ? 1 : 2, minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.3, minTrackingConfidence: 0.3,
  });
  // Em alguns celulares o leitor pela placa de vídeo (GPU) roda mas nunca acha mão nenhuma. Enquanto
  // nenhum dos dois jeitos viu uma mão, reveza GPU e processador (CPU); quem vir primeiro fica
  // (se foi o CPU, confere se a GPU também vê aquela imagem: vendo, fica a GPU, que é mais rápida).
  const GUARDA = 'teclado-maos-leitor', outro = (x) => (x === 'GPU' ? 'CPU' : 'GPU');
  const pedido = new URLSearchParams(location.search).get('maos');
  let ativo = pedido === 'cpu' ? 'CPU' : pedido === 'gpu' ? 'GPU' : 'GPU';
  let lembrado = false;      // este aparelho já mostrou, noutra vez, qual leitor enxerga a mão
  try { const g = localStorage.getItem(GUARDA); if (!pedido && (g === 'CPU' || g === 'GPU')) { ativo = g; lembrado = true; } } catch (_) {}
  const leitores = {};
  try { leitores[ativo] = await cria(ativo); } catch (_) { ativo = outro(ativo); leitores[ativo] = await cria(ativo); }
  let confirmado = !!pedido || lembrado, vazio = 0, criando = false, ultimaImg = null;
  const troca = () => {
    const o = outro(ativo);
    if (leitores[o]) { ativo = o; return; }
    if (criando) return;
    criando = true;
    cria(o).then((l) => { leitores[o] = l; if (!confirmado) { ativo = o; vazio = 0; } }).catch(() => { confirmado = true; }).finally(() => { criando = false; });
  };
  const tela = document.createElement('canvas'), grande = document.createElement('canvas'), masc = document.createElement('canvas');
  let ult = 0, alfa = null;
  return {
    get delegate() { return ativo; },
    get imagem() { return ultimaImg; },      // o que o leitor recebeu por último (para conferência)
    // fonte: vídeo/canvas, ou { px (RGBA, linha 0 em cima), w, h }. paraGrade: (x, y da imagem, 0…1) →
    // ponto da grade ou null. Devolve { maos, pontas: [{ id, x, y, bx, by }], esq: pontos de cada mão }.
    detecta(fonte, t, paraGrade) {
      let img = fonte;
      if (fonte.video) {      // vídeo + pedaço: recorta e amplia o pedaço
        const v = fonte.video, r = fonte.regiao, sw = (r.x1 - r.x0) * v.videoWidth, sh = (r.y1 - r.y0) * v.videoHeight, s = 640 / Math.max(sw, sh, 1);
        const w = Math.max(16, Math.round(sw * s)), h = Math.max(16, Math.round(sh * s));
        if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
        tela.getContext('2d').drawImage(v, r.x0 * v.videoWidth, r.y0 * v.videoHeight, sw, sh, 0, 0, w, h);
        img = tela;
      } else if (fonte.px) {
        if (tela.width !== fonte.w || tela.height !== fonte.h) { tela.width = fonte.w; tela.height = fonte.h; }
        tela.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(fonte.px.buffer, fonte.px.byteOffset, fonte.w * fonte.h * 4), fonte.w, fonte.h), 0, 0);
        img = tela;
        if (fonte.amplia) {      // imagem pequena (faixa do teclado): dobra o tamanho e põe sobra lisa embaixo
          if (grande.width !== fonte.w * 2 || grande.height !== fonte.h * 3) { grande.width = fonte.w * 2; grande.height = fonte.h * 3; }
          const c = grande.getContext('2d'); c.imageSmoothingQuality = 'high';
          c.fillStyle = '#808080'; c.fillRect(0, fonte.h * 2, fonte.w * 2, fonte.h); c.drawImage(tela, 0, 0, fonte.w * 2, fonte.h * 2);
          img = grande;
        }
      }
      const roda = (qual) => { const tt = Math.max(ult + 1, Math.round(t)); ult = tt; return leitores[qual].detectForVideo(img, tt); };   // o leitor exige tempo sempre crescente
      ultimaImg = img;
      let d = roda(ativo);
      if (d.landmarks.length) {
        if (!confirmado) {
          if (ativo === 'CPU' && leitores.GPU) { const g = roda('GPU'); if (g.landmarks.length) { ativo = 'GPU'; d = g; } }
          confirmado = true; try { localStorage.setItem(GUARDA, ativo); } catch (_) {}
        }
        vazio = 0;
      } else if (!confirmado && ++vazio >= 45) { vazio = 0; troca(); }
      const pontas = [], esq = [];
      d.landmarks.forEach((l, i) => {
        const g = l.map((q) => paraGrade(q.x, q.y)); esq.push(g);
        if (BASE.some((j) => !g[j])) return;
        const lado = (d.handedness[i] && d.handedness[i][0] && d.handedness[i][0].categoryName) || 'm' + i;
        let bx = 0, by = 0; for (const j of BASE) { bx += g[j].x / BASE.length; by += g[j].y / BASE.length; }   // meio da mão (nós dos dedos)
        for (const j of DEDOS) if (g[j]) pontas.push({ id: lado + j, x: g[j].x, y: g[j].y, bx, by });
      });
      return { maos: d.landmarks.length, pontas, esq };
    },
    // Recorte da mão (0…255 por ponto da grade), desenhado pelo esqueleto.
    mascara(esq, w, h) {
      if (masc.width !== w || masc.height !== h) { masc.width = w; masc.height = h; alfa = new Uint8Array(w * h); }
      const c = masc.getContext('2d', { willReadFrequently: true });
      desenhaEsqueleto(c, esq, w, h);
      const px = c.getImageData(0, 0, w, h).data;
      for (let i = 0, j = 3; i < alfa.length; i++, j += 4) alfa[i] = px[j];
      return alfa;
    },
  };
}

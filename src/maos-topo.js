// Leitor de mãos do Google (MediaPipe) em cima da imagem INTEIRA da câmera (a mão aparece toda e
// com o formato natural). Não depende da cor da mesa nem da pele. Cada ponto achado é levado para
// a grade de leitura do teclado; devolve as pontas dos dedos, cada uma com nome (mão + dedo).
import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { desenhaEsqueleto } from './plano.js?v=202612181145';

const DEDOS = [4, 8, 12, 16, 20], BASE = [5, 9, 13, 17];

export async function criaMaosTopo() {
  const vision = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
  const cria = (delegate) => HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: new URL('../models/hand_landmarker.task', import.meta.url).href, delegate },
    runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.3, minTrackingConfidence: 0.3,
  });
  let leitor, delegate = 'GPU';
  try { leitor = await cria('GPU'); } catch (_) { delegate = 'CPU'; leitor = await cria('CPU'); }
  const tela = document.createElement('canvas'), grande = document.createElement('canvas'), masc = document.createElement('canvas');
  let ult = 0, alfa = null;
  return {
    delegate,
    // fonte: vídeo/canvas, ou { px (RGBA, linha 0 em cima), w, h }. paraGrade: (x, y da imagem, 0…1) →
    // ponto da grade ou null. Devolve { maos, pontas: [{ id, x, y, bx, by }], esq: pontos de cada mão }.
    detecta(fonte, t, paraGrade) {
      let img = fonte;
      if (fonte.px) {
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
      const tt = Math.max(ult + 1, Math.round(t)); ult = tt;       // o leitor exige tempo sempre crescente
      const d = leitor.detectForVideo(img, tt), pontas = [], esq = [];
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

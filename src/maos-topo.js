// Leitor de mãos do Google (MediaPipe) em cima da imagem «vista de cima» do teclado. Não depende
// da cor da mesa nem da pele; precisa enxergar a mão inteira. Devolve as pontas dos dedos, cada uma
// com nome (mão + dedo), em pontos da grade de leitura.
import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

const DEDOS = [4, 8, 12, 16, 20], BASE = [5, 9, 13, 17];

export async function criaMaosTopo() {
  const vision = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
  const cria = (delegate) => HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: new URL('../models/hand_landmarker.task', import.meta.url).href, delegate },
    runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.3, minTrackingConfidence: 0.3,
  });
  let leitor, delegate = 'GPU';
  try { leitor = await cria('GPU'); } catch (_) { delegate = 'CPU'; leitor = await cria('CPU'); }
  const pequeno = document.createElement('canvas'), grande = document.createElement('canvas');
  let ult = 0;
  return {
    delegate,
    // px: RGBA w×h (linha 0 = fundo do teclado). Devolve { maos, pontas: [{ id, x, y }] }.
    detecta(px, w, h, t) {
      if (pequeno.width !== w || pequeno.height !== h) { pequeno.width = w; pequeno.height = h; grande.width = w * 2; grande.height = h * 3; }
      const im = new ImageData(new Uint8ClampedArray(px.buffer, px.byteOffset, w * h * 4), w, h);
      pequeno.getContext('2d').putImageData(im, 0, 0);
      const c = grande.getContext('2d'); c.imageSmoothingQuality = 'high'; // Sobra lisa embaixo (lado de quem toca): mão cortada na beirada da imagem o leitor não acha.
      c.fillStyle = '#808080'; c.fillRect(0, h * 2, w * 2, h); c.drawImage(pequeno, 0, 0, w * 2, h * 2);
      const tt = Math.max(ult + 1, Math.round(t)); ult = tt;       // o leitor exige tempo sempre crescente
      const d = leitor.detectForVideo(grande, tt), pontas = [];
      d.landmarks.forEach((l, i) => {
        const lado = (d.handedness[i] && d.handedness[i][0] && d.handedness[i][0].categoryName) || 'm' + i;
        let bx = 0, by = 0; for (const j of BASE) { bx += l[j].x * w / BASE.length; by += l[j].y * h * 1.5 / BASE.length; }   // meio da mão (nós dos dedos)
        for (const j of DEDOS) pontas.push({ id: lado + j, x: l[j].x * w, y: l[j].y * h * 1.5, bx, by });
      });
      return { maos: d.landmarks.length, pontas };
    },
  };
}

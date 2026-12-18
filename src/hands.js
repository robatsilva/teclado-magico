// HandLandmarker wrapper; motion tracking lives in tracks.js.
import { FilesetResolver, HandLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';
import { TrackStore, TIPS } from './tracks.js?v=202612181046';

export { TIPS };

export async function createHandTracker() {
  const vision = await FilesetResolver.forVisionTasks(new URL('../vendor/mediapipe/wasm', import.meta.url).href);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: new URL('../models/hand_landmarker.task', import.meta.url).href, delegate },
    runningMode: 'VIDEO',
    numHands: 1,
    // 0,3 em vez do padrão 0,5: na medição (tools/medicao) achou 78% das mãos contra 73%, com
    // ganho maior em pele escura (69% contra 59%) e poucos falsos.
    minHandDetectionConfidence: 0.3,
    minHandPresenceConfidence: 0.3,
    minTrackingConfidence: 0.3,
  });
  // Dois leitores, um para cada metade da imagem (com sobra no meio). A mão vista de frente e
  // de longe é pequena demais para o detector na imagem inteira; na metade ela dobra de tamanho.
  const cria = async (d) => [await HandLandmarker.createFromOptions(vision, opts(d)), await HandLandmarker.createFromOptions(vision, opts(d))];
  let leitores, delegate = 'GPU';
  try { leitores = await cria('GPU'); }
  catch (_) { delegate = 'CPU'; leitores = await cria('CPU'); }
  return new HandTracker(leitores, delegate);
}

export const METADES = [[0, 0.62], [0.38, 0.62]];   // [início, largura] em fração da largura

// Cada metade cuida de UMA mão (assim o detector pesado só roda enquanto falta mão).
// A mão tem dona: a metade do lado em que ela está. A dona só muda se a mão passar bem do
// meio (folga de 6%), e a outra metade recebe a imagem com essa mão tapada, para procurar a sua.
// anteriores/saída: [{pts (pixels do vídeo, sem espelho), dona}]. porMetade[k]: mãos vistas pela metade k.
export function repartePorDona(anteriores, porMetade, W) {
  const centro = (pts) => (pts[0].x + pts[9].x) / 2;
  const tam = (pts) => Math.hypot(pts[9].x - pts[0].x, pts[9].y - pts[0].y) || 1;
  const out = [];
  porMetade.forEach((maos, k) => {
    for (const pts of maos) {
      const cx = centro(pts), e = tam(pts);
      const ant = anteriores.find((a) => Math.hypot(a.pts[9].x - pts[9].x, a.pts[9].y - pts[9].y) < 0.8 * e);
      let dona = cx < W / 2 ? 0 : 1;
      if (ant && Math.abs(cx - W / 2) < 0.06 * W) dona = ant.dona;       // perto do meio: fica com quem estava
      if (dona !== k) continue;                                          // a outra metade é que responde por ela
      if (out.some((o) => Math.hypot(o.pts[9].x - pts[9].x, o.pts[9].y - pts[9].y) < 0.6 * e)) continue;
      out.push({ pts, dona });
    }
  });
  return out;
}

// Retângulo (pixels do vídeo) que tapa uma mão, com folga.
export function caixaDaMao(pts) {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const f = 0.18 * Math.max(x1 - x0, y1 - y0);
  return [x0 - f, y0 - f, x1 - x0 + 2 * f, y1 - y0 + 2 * f];
}

class HandTracker {
  constructor(leitores, delegate) {
    this.leitores = leitores;
    this.telas = leitores.map(() => document.createElement('canvas'));
    this.donas = [];             // mãos do quadro anterior, em pixels do vídeo
    this.delegate = delegate;
    this.store = new TrackStore();
    this.lastTs = 0;
    this.inferMs = 0;
    this.skip = 0;
    this.mirror = true;          // frontal: espelho; traseira: imagem direta
  }

  get tracks() { return this.store.tracks; }
  get hands() { return this.store.hands; }

  // Runs inference on the current video frame. keyAt(x,y) → key index or null.
  // toRef: leva o ponto para a posição de referência da mesa (celular que se mexe).
  process(video, t, keyAt, toRef = null) {
    // Save heat when nobody's there: only check every 3rd frame.
    if (this.hands.length === 0 && (this.skip++ % 3) !== 0) {
      this.donas = [];
      this.store.lastT = Math.max(this.store.lastT, t);   // nothing to wait for on skipped frames
      return this.hands;
    }
    const ts = Math.max(this.lastTs + 1, Math.round(t));
    const t0 = performance.now();
    const W = video.videoWidth, H = video.videoHeight;
    const porMetade = this.leitores.map((leitor, k) => {
      const x0 = Math.round(METADES[k][0] * W), w = Math.round(METADES[k][1] * W), cv = this.telas[k];
      if (cv.width !== w || cv.height !== H) { cv.width = w; cv.height = H; }
      const c = cv.getContext('2d');
      c.drawImage(video, x0, 0, w, H, 0, 0, w, H);
      c.fillStyle = '#000';
      for (const m of this.donas) if (m.dona !== k) { const [x, y, lw, lh] = caixaDaMao(m.pts); c.fillRect(x - x0, y, lw, lh); }
      const res = leitor.detectForVideo(cv, ts);
      return (res.landmarks || []).map((lm) => lm.map((p) => ({ x: x0 + p.x * w, y: p.y * H, z: p.z })));   // imagem inteira
    });
    this.lastTs = ts;
    this.inferMs = performance.now() - t0;
    this.donas = repartePorDona(this.donas, porMetade, W);
    const raw = this.donas.map((m) => ({ pts: m.pts.map((p) => {
      const q = { x: this.mirror ? W - p.x : p.x, y: p.y, z: p.z };
      return toRef ? toRef(q) : q;
    }) }));
    return this.store.ingest(raw, t, keyAt, W);
  }

  // Capture time of the newest processed frame (performance.now() clock).
  latestTime() { return this.store.lastT; }
}

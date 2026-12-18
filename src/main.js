// Screens, state, and the glue between camera, mic, fusion and sound.
import { startCamera, onFrames } from './camera.js?v=202612181253';
import { Keyboard, SCALES } from './keyboard.js?v=202612181253';
import { Renderer } from './render.js?v=202612181253';
import { startMic } from './audio-in.js?v=202612181253';
import { scoreTap, pickKeys, StopDetector, Retrigger, fitLatency, FUSION } from './fusion.js?v=202612181253';
import { Synth, PRESETS } from './synth.js?v=202612181253';
import { Debug, VERSAO } from './debug.js?v=202612181253';
import { MesaFixa, aplica, inverte } from './estabiliza.js?v=202612181253';
import { Leitor, Movimento, Gatilho, Fundo, mapaDoTeclado, teclaDoToque, quadPadrao } from './simples.js?v=202612181253';

const $ = (id) => document.getElementById(id);
const STORE = 'teclado-ar-v1';

const settings = {
  instrument: 'piano', sensitivity: 6, gateMs: 60, visionOnly: false,
  modo: 'simples', escalaAuto: true, quads: {}, facing: 'environment', calFacing: null, fillLight: false, debug: false, L: 0, calibrated: false, keyboard: null, rtt: null,
  ...load(),
};

const kb = new Keyboard();
kb.load(settings.keyboard);
kb.quad = null;                  // o celular com certeza mudou de lugar desde a última vez
const video = $('video');
const renderer = new Renderer($('view'), video);
const debug = new Debug($('debug'));
debug.on = settings.debug;

let ctx, synth, mic, camera, tracker;
let mode = 'start';              // start | place | calibrate | play | adjust
let hands = [];
const pending = [];              // onsets waiting for camera frames
const stopDet = new StopDetector();
const retrig = new Retrigger();
let pendingTimer = 0;
let frameErrors = 0;
let lastLightWarn = -Infinity;
let loopback = null;             // speaker→mic echo measurement in progress
let camLag = 0;
let lastStats = 0;                  // capture → landmarks ready (ms), smoothed
let place = null;                // span-gesture state
let calib = null;                // latency calibration state
let test = null;                 // accuracy test state
let lowRes = false, slowSince = 0;
let wakeLock = null;
const mesa = new MesaFixa();     // só na traseira: prende o teclado à mesa
let T = null;                    // referência → imagem de agora
let avisoPerdido = false;

// Modo simples: teclado fixo na tela, tecla pelo movimento (sem leitor de mãos).
const simples = () => settings.modo !== 'maos';
const leitor = new Leitor(), mov = new Movimento(), gat = new Gatilho(), fundo = new Fundo();
const mascara = document.createElement('canvas');
let mapa = null, mapaChave = '', alfa = null, quietoDesde = 0, desvioFundo = 0, cobertoDesde = 0, toques = 0;
const pendS = [];                // batidas ouvidas, à espera da imagem
const ultima = { som: -1e9, imagem: -1e9 };
const semLeitor = () => ({ mirror: true, delegate: '—', inferMs: 0, tracks: new Map(), store: { tracks: new Map(), hands: [], historyMs: 0 }, latestTime: () => 0, process: () => [] });

// ---------- Start ----------
$('startBtn').addEventListener('click', async () => {
  const status = $('startStatus');
  const missing = unsupported();
  if (missing) { status.textContent = missing; return; }
  $('startBtn').disabled = true;
  try {
    status.textContent = 'Ligando o som…';
    ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.resume();
    synth = new Synth(ctx);
    synth.preset = settings.instrument;

    status.textContent = 'Abrindo a câmera…';
    camera = await startCamera(video, { facing: settings.facing });

    status.textContent = 'Abrindo o microfone…';
    mic = await startMic(ctx, { onOnset, onLevel });
    mic.setSensitivity(settings.sensitivity);
    if (mic.processingOn.length) toast('Este navegador filtra o microfone; algumas batidas podem se perder. Prefira o Chrome no Android.', 7000);

    if (simples()) tracker = semLeitor();
    else {
      status.textContent = 'Carregando o leitor de mãos…';
      tracker = await (await import('./hands.js?v=202612181253')).createHandTracker();
    }
    usaCamera();

    await requestWakeLock();
    // Tela cheia: as barras do navegador comem um terço da altura com o celular deitado.
    try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (_) {}
    $('start').hidden = true;
    $('stage').hidden = false;
    applySettingsUI();
    enter('place');
    onFrames(video, frame);
    setInterval(checkLight, 2000);
  } catch (err) {
    console.error(err);
    status.textContent = startError(err);
    $('startBtn').disabled = false;
    if (camera) camera.stop();
    if (mic) mic.stop();
    if (ctx) ctx.close().catch(() => {});
    camera = mic = ctx = null;
  }
});

// ---------- Câmera: frontal (espelho) ou traseira (vê a própria mão) ----------
const traseira = () => settings.facing === 'environment';
function usaCamera() {
  tracker.mirror = renderer.mirror = !traseira();
  tracker.store.tracks.clear(); tracker.store.hands = [];
  mesa.limpa(); T = null; pending.length = 0; pendS.length = 0;
  kb.quad = null; saveKeyboard();
  lowRes = false; slowSince = 0;
  if (settings.calFacing !== settings.facing) { settings.calibrated = false; settings.L = 0; save(); }   // cada câmera tem seu atraso
}
async function trocaCamera(facing) {
  if (facing === settings.facing) return;
  const antes = settings.facing;
  camera.stop();                 // o celular só abre uma câmera por vez
  try { camera = await startCamera(video, { facing }); settings.facing = facing; }
  catch (err) {
    console.error(err);
    toast('Não consegui abrir essa câmera. Voltei para a outra.');
    camera = await startCamera(video, { facing: antes });
  }
  save(); usaCamera(); mostraEscolha(); enter('place');
}
function mostraEscolha() {
  for (const r of document.querySelectorAll('input[name=facing]')) r.checked = r.value === settings.facing;
  $('passosFrontal').hidden = traseira(); $('passosTraseira').hidden = !traseira();
  $('facingSel').value = settings.facing;
}
for (const r of document.querySelectorAll('input[name=facing]')) r.addEventListener('change', () => { settings.facing = r.value; save(); mostraEscolha(); });
$('facingSel').addEventListener('change', (e) => {
  $('settings').close();
  trocaCamera(e.target.value).catch((err) => toast(startError(err), 8000));
});
$('moverBtn').addEventListener('click', () => enter('place'));
mostraEscolha();
$('versao').textContent = `versão ${VERSAO.slice(4)}`;

// ---------- Per-frame loop ----------
function frame(t, now) {
  try { step(t); frameErrors = 0; camLag += 0.1 * (performance.now() - t - camLag); }
  catch (err) {
    console.error(err);
    debug.record('error', { message: String(err && err.message || err) });
    if (++frameErrors === 30) toast('O leitor de mãos está falhando neste aparelho. Recarregue a página.', 8000);
  }
}

function step(t) {
  const fit = kb.fit(video.videoWidth, video.videoHeight);
  if (fit === 'rescaled') debug.record('fit', { result: fit, w: video.videoWidth, h: video.videoHeight });
  if (fit === 'invalid') {
    debug.record('fit', { result: fit, w: video.videoWidth, h: video.videoHeight }); saveKeyboard(); if (!simples()) toast('A câmera mudou de posição. Coloque o teclado de novo.', 4000); enter('place'); }
  if (settings.escalaAuto) { const d = video.videoHeight > video.videoWidth ? 'easy' : 'major'; if (kb.scale !== d) { kb.scale = d; if (test) setTest(true); } }   // em pé: 5 teclas; deitado: 8
  if (simples()) return stepSimples(t);
  T = kb.quad ? mesa.atual(video, t) : null;
  const volta = T && inverte(T);
  hands = tracker.process(video, t, kb.quad ? (x, y) => kb.keyAt(x, y) : null, volta && ((p) => aplica(volta, p)));
  const perdido = mesa.perdidoDesde > 0 && t - mesa.perdidoDesde > 1500;
  if (perdido !== avisoPerdido) {
    avisoPerdido = perdido;
    if (mode === 'play') prompt(perdido ? 'Perdi a mesa de vista. Volte o celular para onde estava ou toque em ↺.' : '');
  }
  debug.frame(t);
  watchFrameRate(t);

  if (mode === 'place') stepPlace(t);
  const stops = stopDet.update(tracker.tracks);
  if (mode === 'play' && settings.visionOnly) {
    for (const s of stops) if (s.key != null) {
      const vel = clamp(0.3 + s.down / 15, 0.3, 1);
      const keys = playKeys([s.key], vel, s.t);
      if (keys.length) afterNote({ keys, via: 'vision', lag: performance.now() - s.t, best: { score: 0, down: s.down } });
    }
  }
  resolvePending();

  if (t - lastStats > 2000) {
    lastStats = t;
    debug.record('stats', { fps: debug.fps, inferMs: Math.round(tracker.inferMs), camLag: Math.round(camLag), hands: hands.length,
      w: video.videoWidth, h: video.videoHeight, mode, facing: settings.facing, mesa: mesa.ativo ? `${mesa.e.inliers}/${mesa.e.pontos.length}` : null, delegate: tracker.delegate, ctx: ctx && ctx.state });
  }
  $('vistas').textContent = `mãos: ${hands.length} · ${debug.fps} q/s · ${VERSAO.slice(4)}`;
  renderer.showHandles = mode === 'adjust';
  renderer.draw({ T, hands, keyboard: kb, placing: place && place.quad ? place : null });
  debug.render({
    infer: tracker.inferMs.toFixed(1) + 'ms', camLag: Math.round(camLag) + 'ms', rtt: settings.rtt == null ? '—' : Math.round(settings.rtt), hands: hands.length, L: Math.round(settings.L),
    res: `${video.videoWidth}x${video.videoHeight}`, mesa: mesa.ativo ? `${mesa.e.inliers}/${mesa.e.pontos.length}` : '—', mode, k: settings.sensitivity,
  });
}

// ---------- Modo simples ----------
const chaveQuad = () => `${settings.facing}-${video.videoHeight > video.videoWidth ? 'pe' : 'deitado'}`;
function preparaSimples() {
  const W = video.videoWidth, H = video.videoHeight, g = settings.quads[chaveQuad()];
  const q = g ? Object.fromEntries(Object.entries(g).map(([k, p]) => [k, { x: p.x * W, y: p.y * H }])) : quadPadrao(traseira(), W, H);
  kb.setQuad(q, W, H);
  mov.limpa(); gat.limpa(); fundo.limpa(); quietoDesde = 0; cobertoDesde = 0; pendS.length = 0; mesa.limpa(); T = null;
}
function guardaQuadSimples() {
  const W = video.videoWidth, H = video.videoHeight;
  settings.quads[chaveQuad()] = Object.fromEntries(Object.entries(kb.quad).map(([k, p]) => [k, { x: p.x / W, y: p.y / H }]));
  save();
}
function stepSimples(t) {
  const W = video.videoWidth, H = video.videoHeight;
  if (!kb.quad) preparaSimples();
  const f = leitor.le(video, !traseira());
  const chave = JSON.stringify(kb.quad) + f.w + f.h;
  if (chave !== mapaChave) { mapaChave = chave; mapa = mapaDoTeclado(kb, f.w, f.h, W, H); alfa = new Uint8Array(f.w * f.h); fundo.limpa(); }
  const r = mov.poe(f.g, t, f.w, mapa);
  debug.frame(t);

  // Fundo: com o celular parado, aprende a cena; o que entrar depois aparece por cima das teclas.
  // Com o celular na mão (a câmera anda) não dá: as teclas ficam transparentes.
  const quieto = r && !r.dx && !r.dy && mov.agito < 3;
  quietoDesde = quieto ? quietoDesde || t : 0;
  if (!fundo.ref && quietoDesde && t - quietoDesde > 900) { fundo.captura(f.rgba); desvioFundo = mov.desvio; cobertoDesde = 0; }
  if (fundo.ref && mov.desvio - desvioFundo > 3.5) fundo.limpa();
  let frente = null;
  if (fundo.ref) {
    const coberto = fundo.frente(f.rgba, alfa, mapa, f.w);
    cobertoDesde = coberto > 0.7 ? cobertoDesde || t : 0;
    if (cobertoDesde && t - cobertoDesde > 1500) fundo.limpa();          // a luz ou a cena mudou: aprende de novo
    else if (coberto <= 0.7) frente = pintaMascara(f.w, f.h);
  }

  if (mode === 'play') {
    const ev = gat.passo(r, mapa, f.w);
    if (settings.debug && (gat.ant || ev)) debug.record('gat', { y: gat.ant && +gat.ant.y.toFixed(1), topo: gat.topo && +gat.topo.y.toFixed(1), armado: gat.armado, ev: !!ev, dx: r && r.dx, dy: r && r.dy });
    if (ev) tocaSimples(ev.t, 'imagem', clamp(0.45 + ev.forca * 6, 0.4, 1), ev.t - 140, ev.t + 10);
  }
  resolveSimples();

  if (t - lastStats > 2000) {
    lastStats = t;
    debug.record('stats', { fps: debug.fps, camLag: Math.round(camLag), w: W, h: H, mode, modo: 'simples', facing: settings.facing,
      agito: +mov.agito.toFixed(1), desvio: Math.round(mov.desvio), fundo: !!fundo.ref, teclas: kb.count, ctx: ctx && ctx.state });
  }
  $('vistas').textContent = `toques: ${toques} · ${debug.fps} q/s · ${VERSAO.slice(4)}`;
  renderer.showHandles = mode === 'adjust';
  renderer.draw({ hands: [], keyboard: kb, frente, alfaTeclas: frente ? 1 : 0.55 });
  debug.render({ camLag: Math.round(camLag) + 'ms', agito: mov.agito.toFixed(1), desvio: Math.round(mov.desvio), fundo: fundo.ref ? 'sim' : 'não',
    res: `${W}x${H}`, teclas: kb.count, mode, k: settings.sensitivity });
}
function pintaMascara(w, h) {
  if (mascara.width !== w || mascara.height !== h) { mascara.width = w; mascara.height = h; }
  const c = mascara.getContext('2d'), img = c.createImageData(w, h);
  for (let i = 0; i < alfa.length; i++) img.data[i * 4 + 3] = alfa[i];
  c.putImageData(img, 0, 0);
  return mascara;
}
// Som e imagem podem perceber a mesma batida: quem chega primeiro toca, o outro é ignorado.
function tocaSimples(t, via, vel, t0, t1) {
  const agora = performance.now(), outra = via === 'som' ? 'imagem' : 'som';
  if (agora - ultima[outra] < 260) return;
  const r = teclaDoToque(mov.energia(t0, t1), mapa, kb.count);
  if (r.key == null) { debug.record('drop', { reason: r.motivo, via }); return; }
  const tocadas = playKeys([r.key], vel, t);
  if (!tocadas.length) return;
  ultima[via] = agora; toques++;
  afterNote({ keys: tocadas, via, lag: agora - t, best: { score: r.n, down: 0 } });
}
function resolveSimples() {
  const agora = performance.now();
  while (pendS.length) {
    const o = pendS[0];
    if (mov.ultimo() < o.t + 20 && agora - o.received < 120) return;     // espera a imagem do instante da batida
    pendS.shift();
    const vel = clamp(0.35 + 0.65 * Math.log10(Math.max(1, o.ratio / settings.sensitivity)) / 1.5, 0.35, 1);
    // O microfone do celular atrasa de 30 a 150 ms: olha um trecho largo antes do som.
    tocaSimples(o.t, 'som', vel, o.t - 260, o.t + 40);
  }
}

function watchFrameRate(t) {
  if (lowRes || debug.frames.length < 2 || !hands.length) { slowSince = 0; return; }
  if (debug.fps < 20) {
    if (!slowSince) slowSince = t;
    else if (t - slowSince > 3000) { lowRes = true; camera.lowerResolution(); toast('Baixei a resolução da câmera para ficar mais rápido.'); }
  } else slowSince = 0;
}

// ---------- Placement: two-hand span gesture ----------
function enter(m) {
  if (simples() && (m === 'place' || m === 'calibrate')) { if (m === 'place') preparaSimples(); m = 'play'; }
  debug.record('mode', { from: mode, to: m });
  mode = m;
  $('skipBtn').hidden = m !== 'calibrate';
  $('doneAdjustBtn').hidden = m !== 'adjust';
  place = null; calib = null;
  $('moverBtn').hidden = m === 'place' || simples();
  tracker.store.historyMs = m === 'calibrate' ? 30000 : 600;   // calibration needs the whole session
  if (m === 'place') {
    kb.quad = null; mesa.limpa(); T = null; avisoPerdido = false;
    place = { hold: 0, quad: null, prev: null, progress: 0, semMaos: 0 };
    prompt('Ponha as duas mãos abertas na mesa, onde você quer o teclado, e fique paradinha.');
  } else if (m === 'calibrate') {
    calib = { onsets: [], started: performance.now(), ready: false };
    prompt('Não bata ainda: estou medindo o som…');
    measureLoopback().then(() => {
      if (!calib) return;
      calib.ready = true;
      prompt(`Agora bata 10 vezes na tecla ${kb.label(Math.floor(kb.count / 2))}, com um dedo só, sem pressa.`);
    });
  } else if (m === 'adjust') {
    prompt('Arraste os cantos amarelos para encaixar o teclado na mesa.');
  } else if (m === 'play') {
    prompt('');
    if (test) nextTarget();
  }
}

const SPAN_HINTS = {
  level: 'Deixe as duas mãos na mesma altura.',
  flat: 'Estique bem os dedos na mesa.',
  apart: 'Afaste mais as mãos: elas marcam o tamanho do teclado.',
};
function stepPlace(t) {
  const resetHold = (msg) => { place.hold = t; place.prev = null; place.quad = null; place.progress = 0; prompt(msg); };
  if (hands.length !== 2) {
    place.semMaos ||= t;
    if (t - place.semMaos > 5000) return resetHold(traseira()
      ? 'Não achei suas duas mãos. Afaste o celular até elas aparecerem inteiras, com boa luz.'
      : 'Não achei suas duas mãos. Ponha o celular mais alto (uns 30 cm da mesa) e incline para baixo, ou troque para a câmera traseira em ⚙︎.');
  } else place.semMaos = 0;
  if (hands.length !== 2) return resetHold(hands.length ? 'Faltou uma mão! Ponha as duas abertas na mesa.' : 'Ponha as duas mãos abertas na mesa, onde você quer o teclado, e fique paradinha.');
  const [l, r] = hands;
  const W = video.videoWidth, H = video.videoHeight;
  const pose = Keyboard.isSpanPose(l, r, W, H);
  if (pose !== 'ok') return resetHold(SPAN_HINTS[pose]);
  prompt('Isso! Fique paradinha…');
  const q = Keyboard.quadFromHands(l, r);
  const moved = place.prev ? Math.max(...['nl', 'nr', 'fr', 'fl'].map((k) => Math.hypot(q[k].x - place.prev[k].x, q[k].y - place.prev[k].y))) : Infinity;
  place.prev = q;
  if (moved > W * 0.015 || q.nr.x - q.nl.x < W * 0.15) { place.hold = t; }
  // Smooth while holding.
  place.quad = place.quad && moved < W * 0.015 ? blendQuad(place.quad, q, 0.2) : q;
  place.progress = clamp((t - place.hold) / 1000, 0, 1);
  if (place.progress >= 1) {
    kb.setQuad(place.quad, W, H);
    saveKeyboard();
    const pontos = traseira() ? mesa.fixa(video, hands) : null;
    debug.record('place', { quad: kb.quad, facing: settings.facing, pontos });
    if (traseira() && !mesa.ativo) toast('Teclado pronto! Mesa muito lisa: não mexa o celular, ou deixe um objeto ao lado das mãos e toque em ↺.', 7000);
    else toast('Teclado pronto!', 2000);
    enter(settings.calibrated ? 'play' : 'calibrate');
  }
}
const blendQuad = (a, b, w) => Object.fromEntries(Object.keys(a).map((k) => [k, { x: a[k].x + (b[k].x - a[k].x) * w, y: a[k].y + (b[k].y - a[k].y) * w }]));

// ---------- Corner dragging (fine-tune) ----------
const view = $('view');
const naReferencia = (p) => (T ? aplica(inverte(T), p) : p);
view.addEventListener('pointerdown', (e) => {
  if (mode !== 'adjust' || !kb.quad) return;
  const p = naReferencia(renderer.toCanvas(e.clientX, e.clientY));
  let best = null, bd = 48 / p.s;
  for (const [k, q] of kb.corners()) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = k; } }
  if (best) { renderer.dragging = best; view.setPointerCapture(e.pointerId); }
});
view.addEventListener('pointermove', (e) => {
  if (!renderer.dragging) return;
  const p = naReferencia(renderer.toCanvas(e.clientX, e.clientY));
  kb.quad[renderer.dragging] = { x: p.x, y: p.y };
});
view.addEventListener('pointerup', () => { if (renderer.dragging) { renderer.dragging = null; saveKeyboard(); } });
$('doneAdjustBtn').addEventListener('click', () => { if (simples()) guardaQuadSimples(); enter('play'); });
$('skipBtn').addEventListener('click', () => { settings.calibrated = true; settings.calFacing = settings.facing; save(); enter('play'); });

// ---------- Audio onsets → fusion ----------
function onOnset(o) {
  if (loopback) { loopback.onsets.push(o.t); return; }
  const self = synth.isSelf(o.t, settings.gateMs, settings.rtt);
  debug.record('onset', { tOnset: o.t, ratio: o.ratio, peak: o.peak, self });
  flashMeter();
  if (self) return;
  if (simples()) { if (mode === 'play' && !settings.visionOnly) { pendS.push({ ...o, received: performance.now() }); resolveSimples(); } return; }
  if (mode === 'calibrate') return calibOnset(o);
  if (mode !== 'play' || settings.visionOnly || !kb.quad) return;
  pending.push({ ...o, tTap: o.t - settings.L, received: performance.now() });
  resolvePending();
}

function resolvePending() {
  const now = performance.now();
  while (pending.length) {
    const o = pending[0];
    // Wait until the camera has caught up to the tap moment (+ a little), but not forever.
    const ready = tracker.latestTime() >= o.tTap + FUSION.waitAfterTap || now - o.received > FUSION.maxWait;
    if (!ready) {
      if (!pendingTimer) pendingTimer = setTimeout(() => { pendingTimer = 0; resolvePending(); }, 10);
      return;
    }
    pending.shift();
    const cands = scoreTap(tracker.tracks, o.tTap);
    const keys = pickKeys(cands);
    if (!keys.length) { debug.record('drop', { reason: cands.length ? 'no key' : 'no finger moving down', tTap: o.tTap }); continue; }
    const vel = clamp(0.35 + 0.65 * Math.log10(Math.max(1, o.ratio / settings.sensitivity)) / 1.5, 0.35, 1);
    const played = playKeys(keys, vel, o.tTap);
    if (!played.length) { debug.record('drop', { reason: 'retrigger', keys }); continue; }
    afterNote({ keys: played, via: 'audio', lag: performance.now() - o.t, best: cands[0], cands: cands.slice(0, 4), ratio: o.ratio });
  }
}

function playKeys(keys, vel, t) {
  const ok = retrig.filter(keys, t);
  for (const k of ok) { synth.play(kb.midi(k), vel); renderer.press(k, vel); }
  return ok;
}

function afterNote(info) {
  debug.record('note', info);
  if (test) testResult(info.keys[0]);
}

// ---------- Latency calibration ----------
function calibOnset(o) {
  if (!calib.ready) return;
  calib.onsets.push(o.t);
  prompt(`Batidas: ${calib.onsets.length} de 10`);
  if (calib.onsets.length >= 10) {
    // Give the camera a moment to deliver the last stops.
    setTimeout(() => {
      if (!calib) return;
      const r = fitLatency(tracker.tracks, calib.onsets);
      if (r) {
        settings.L = r.L; settings.calibrated = true; settings.calFacing = settings.facing; save();
        debug.record('calibrate', r);
        toast('Pronto, pode tocar!', 3000);
        enter('play');
      } else {
        toast('Não consegui acertar o tempo. Bata com um dedo só, um pouco mais forte.', 4000);
        enter('calibrate');
      }
    }, 300);
  }
}

// Plays a few notes and times when the mic hears them: the speaker→mic round trip,
// used to centre the self-trigger gate. No echo heard (headphones) → rtt stays null.
async function measureLoopback() {
  loopback = { starts: [], onsets: [] };
  for (let i = 0; i < 4; i++) {
    loopback.starts.push(synth.play(kb.midi(i * 2 % kb.count), 1));
    await sleep(350);
  }
  await sleep(300);
  const diffs = loopback.starts
    .map((s) => loopback.onsets.find((o) => o >= s + 10 && o <= s + 400))   // <10 ms can't be an echo
    .map((o, i) => (o == null ? null : o - loopback.starts[i]))
    .filter((d) => d != null);
  loopback = null;
  diffs.sort((a, b) => a - b);
  // Need ≥3 echoes that agree within 40 ms; otherwise don't trust it.
  if (diffs.length >= 3 && diffs[diffs.length - 1] - diffs[0] <= 40) {
    settings.rtt = diffs[diffs.length >> 1];
  } else settings.rtt = null;
  save();
  debug.record('loopback', { diffs, rtt: settings.rtt });
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Accuracy test ----------
function nextTarget() {
  test.target = Math.floor(Math.random() * kb.count);
  test.shown = performance.now();
  renderer.target = test.target;
  clearTimeout(test.timer);
  test.timer = setTimeout(() => { test.miss++; debug.record('test', { target: test.target, got: null }); updateTestStats(); nextTarget(); }, 4000);
}
function testResult(got) {
  if (performance.now() - test.shown < 250) return;   // ignore leftovers from the previous prompt
  test.n++;
  if (got === test.target) test.ok++;
  test.confusion[test.target][got] = (test.confusion[test.target][got] || 0) + 1;
  debug.record('test', { target: test.target, got });
  updateTestStats();
  nextTarget();
}
function updateTestStats() {
  const tot = test.n + test.miss;
  $('testStats').textContent = `✓ ${test.ok}/${test.n} (${test.n ? Math.round(100 * test.ok / test.n) : 0}%) · perdidas ${test.miss}/${tot}`;
}
function setTest(on) {
  if (test) clearTimeout(test.timer);
  test = on ? { n: 0, ok: 0, miss: 0, confusion: Array.from({ length: kb.count }, () => ({})) } : null;
  $('testStats').hidden = !on;
  renderer.target = null;
  if (on) { updateTestStats(); if (mode === 'play') nextTarget(); }
}

// ---------- Level meter ----------
let meterHitUntil = 0;
function onLevel(d) {
  const db = (x) => 20 * Math.log10(Math.max(1e-5, x));
  const pct = (x) => clamp((db(x) + 80) / 80, 0, 1) * 100;
  $('meterBar').style.width = pct(d.rms) + '%';
  $('meterBar').classList.toggle('hit', performance.now() < meterHitUntil);
  $('meterThr').style.left = pct(d.floor * Math.sqrt(settings.sensitivity)) + '%';
}
function flashMeter() { meterHitUntil = performance.now() + 150; }

// ---------- Light check ----------
const probe = document.createElement('canvas');
probe.width = 32; probe.height = 18;
function checkLight() {
  if (!video.videoWidth) return;
  const c = probe.getContext('2d', { willReadFrequently: true });
  c.drawImage(video, 0, 0, 32, 18);
  const d = c.getImageData(0, 0, 32, 18).data;
  let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
  const lum = s / (d.length / 4) / 3;
  if (lum < 45 && !settings.fillLight && performance.now() - lastLightWarn > 30000) lastLightWarn = performance.now(), toast('Está escuro. Acenda uma luz ou ligue a luz da tela nos ajustes.', 3000);
}

// ---------- Settings UI ----------
function applySettingsUI() {
  const inst = $('instrument'), sc = $('scale');
  inst.innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('');
  sc.innerHTML = '<option value="auto">Automático (em pé 5, deitado 8)</option>' + Object.entries(SCALES).map(([k, s]) => `<option value="${k}">${s.name}</option>`).join('');
  inst.value = settings.instrument; sc.value = settings.escalaAuto ? 'auto' : kb.scale;
  $('modoSel').value = simples() ? 'simples' : 'maos';
  for (const id of ['replaceBtn', 'calibBtn']) $(id).hidden = simples();
  $('padraoBtn').hidden = !simples();
  $('octave').value = kb.octave;
  $('sens').value = settings.sensitivity; $('sensOut').value = settings.sensitivity;
  $('gate').value = settings.gateMs; $('gateOut').value = settings.gateMs;
  $('visionOnly').checked = settings.visionOnly;
  $('fillLight').checked = settings.fillLight; $('fill').hidden = !settings.fillLight;
  $('debugOn').checked = settings.debug;
  $('testOn').checked = !!test;
  $('latOut').value = settings.calibrated ? Math.round(settings.L) : '—';
}

$('settingsBtn').addEventListener('click', () => { applySettingsUI(); $('settings').showModal(); });
$('instrument').addEventListener('change', (e) => { settings.instrument = synth.preset = e.target.value; save(); synth.play(kb.midi(0), 0.6); });
$('scale').addEventListener('change', (e) => { settings.escalaAuto = e.target.value === 'auto'; if (!settings.escalaAuto) kb.scale = e.target.value; saveKeyboard(); if (test) setTest(true); });
$('modoSel').addEventListener('change', (e) => { settings.modo = e.target.value; save(); location.reload(); });   // o outro modo carrega outro código
$('padraoBtn').addEventListener('click', () => { $('settings').close(); delete settings.quads[chaveQuad()]; save(); preparaSimples(); });
$('octDown').addEventListener('click', () => { kb.octave = Math.max(1, kb.octave - 1); $('octave').value = kb.octave; saveKeyboard(); });
$('octUp').addEventListener('click', () => { kb.octave = Math.min(7, kb.octave + 1); $('octave').value = kb.octave; saveKeyboard(); });
$('sens').addEventListener('input', (e) => { settings.sensitivity = +e.target.value; $('sensOut').value = e.target.value; mic && mic.setSensitivity(settings.sensitivity); save(); });
$('gate').addEventListener('input', (e) => { settings.gateMs = +e.target.value; $('gateOut').value = e.target.value; save(); });
$('visionOnly').addEventListener('change', (e) => { settings.visionOnly = e.target.checked; save(); });
$('fillLight').addEventListener('change', (e) => { settings.fillLight = e.target.checked; $('fill').hidden = !e.target.checked; save(); });
$('debugOn').addEventListener('change', (e) => { settings.debug = debug.on = e.target.checked; save(); });
$('testOn').addEventListener('change', (e) => setTest(e.target.checked));
$('replaceBtn').addEventListener('click', () => { $('settings').close(); enter('place'); });
$('adjustBtn').addEventListener('click', () => { $('settings').close(); if (kb.quad) enter('adjust'); });
$('calibBtn').addEventListener('click', () => { $('settings').close(); if (kb.quad) enter('calibrate'); });
$('exportBtn').addEventListener('click', () => debug.export({
  versao: VERSAO, ua: navigator.userAgent, settings, keyboard: kb.toJSON(), fusion: FUSION,
  video: { w: video.videoWidth, h: video.videoHeight }, mic: mic && mic.settings,
  test: test && { n: test.n, ok: test.ok, miss: test.miss, confusion: test.confusion },
}));

// ---------- Lifecycle ----------
async function requestWakeLock() {
  try { if ('wakeLock' in navigator) wakeLock = await navigator.wakeLock.request('screen'); } catch (_) {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && ctx) { requestWakeLock(); ctx.resume(); if (video.paused) video.play().catch(() => {}); }
});


// ---------- Helpers ----------
function unsupported() {
  if (!window.isSecureContext) return 'A câmera e o microfone só funcionam em página segura (https://).';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'Este navegador não libera câmera e microfone. Use o Chrome no Android.';
  if (!window.AudioContext || !('audioWorklet' in AudioContext.prototype)) return 'Navegador antigo. Atualize o Chrome ou o Safari.';
  if (!window.WebAssembly) return 'Navegador antigo demais para o leitor de mãos.';
  return '';
}
function startError(err) {
  const n = err && err.name;
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'Câmera ou microfone bloqueados. Libere os dois nas permissões do site e toque em Começar de novo.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Não achei câmera ou microfone neste aparelho.';
  if (n === 'NotReadableError' || n === 'AbortError') return 'A câmera ou o microfone está em uso em outro app. Feche e tente de novo.';
  return `Não consegui começar: ${(err && err.message) || err}`;
}

function prompt(text) { $('prompt').textContent = text; }
let toastTimer;
function toast(text, ms = 4000) {
  const el = $('toast'); el.textContent = text; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (el.hidden = true), ms);
}
function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
function load() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (_) { return {}; } }
function save() { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch (_) {} }
function saveKeyboard() { settings.keyboard = kb.toJSON(); save(); }

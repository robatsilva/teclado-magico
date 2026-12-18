// Teclado preso no ambiente (realidade aumentada do Chrome no Android, WebXR).
// Passo 1: posicionar, fixar e andar em volta; a nota sai tocando na tecla na tela.
import { teclas, assenta, mult, inversaRigida, tecladaPorRaio, malha } from './ar-geo.js?v=202612180850';
import { Synth } from './synth.js?v=202612180850';
import { startMic } from './audio-in.js?v=202612180850';
import { Movimento, Gatilho } from './simples.js?v=202612180850';
import { grade, pontaDoToque, teclaEm, andou } from './ar-toque.js?v=202612180850';
import { VERSAO } from './debug.js?v=202612180850';

const $ = (id) => document.getElementById(id);
const DEMO = new URLSearchParams(location.search).has('demo');
const QUANT = [8, 15, 22];
let quant = 15, ts = teclas(quant, 60);
let gl, prog, loc, bufP, bufC;
let sessao = null, ref = null, fonte = null, ancora = null;
let modelo = null;          // onde o teclado está fixado (sem âncora)
let rel = null;             // teclado em relação à âncora
let previa = null, ultimoToque = null, querFixar = false;
let ctx = null, synth = null;
const apertadas = new Map();   // índice → até quando fica acesa

// ---- Toque com o dedo: leitura da imagem da câmera no plano do teclado ----
const mov = new Movimento(), gat = new Gatilho();
let gr = grade(quant), liga = null, leitura = null;   // liga: XRWebGLBinding; leitura: programa + alvo
let virada = false, viraDecidida = false, somaV = [0, 0], contV = 0, antV = [null, null];
let poseAnt = null, toques = 0, semCamera = '', verLeitura = false, mic = null;
const pend = [], ultima = { som: -1e9, imagem: -1e9 };

$('versao').textContent = 'Versão ' + VERSAO.slice(4);
const dica = (t) => { if ($('dica').textContent !== t) $('dica').textContent = t; };
const baseMidi = () => (quant === 22 ? 48 : 60);
function mudaQuant(d) {
  quant = QUANT[Math.max(0, Math.min(QUANT.length - 1, QUANT.indexOf(quant) + d))];
  ts = teclas(quant, baseMidi()); apertadas.clear();
  gr = grade(quant); mov.limpa(); gat.limpa(); antV = [null, null];
  $('quantas').textContent = quant + ' teclas';
}
mudaQuant(0);
$('menos').addEventListener('click', () => mudaQuant(-1));
$('mais').addEventListener('click', () => mudaQuant(1));
$('fixar').addEventListener('click', () => {
  mov.limpa(); gat.limpa(); poseAnt = null;
  if (modelo || ancora) { modelo = null; rel = null; if (ancora) { try { ancora.delete(); } catch (_) {} ancora = null; } $('fixar').textContent = 'Fixar aqui'; }
  else querFixar = true;
});
$('ver').addEventListener('click', () => { verLeitura = !verLeitura; });
$('sair').addEventListener('click', () => { if (sessao) sessao.end(); else location.reload(); });
// Toque nos botões não conta como toque no teclado.
$('barra').addEventListener('beforexrselect', (e) => e.preventDefault());

function preparaGL(canvas, opcoes) {
  gl = canvas.getContext('webgl', { alpha: true, antialias: true, ...opcoes });
  const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec3 p; attribute vec4 c; uniform mat4 m; varying vec4 v; void main(){ v = c; gl_Position = m * vec4(p, 1.0); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec4 v; uniform float a; void main(){ gl_FragColor = vec4(v.rgb * v.a * a, v.a * a); }'));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  loc = { p: gl.getAttribLocation(prog, 'p'), c: gl.getAttribLocation(prog, 'c'), m: gl.getUniformLocation(prog, 'm'), a: gl.getUniformLocation(prog, 'a') };
  bufP = gl.createBuffer(); bufC = gl.createBuffer();
}

// Desenha o teclado para uma vista (matriz de projeção × vista × teclado).
function desenha(pv, mod, alfa) {
  const agora = performance.now(), set = new Set();
  for (const [i, ate] of apertadas) { if (ate > agora) set.add(i); else apertadas.delete(i); }
  const g = malha(ts, set);
  gl.useProgram(prog);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.bindBuffer(gl.ARRAY_BUFFER, bufP); gl.bufferData(gl.ARRAY_BUFFER, g.pos, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(loc.p); gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, bufC); gl.bufferData(gl.ARRAY_BUFFER, g.cor, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(loc.c); gl.vertexAttribPointer(loc.c, 4, gl.FLOAT, false, 0, 0);
  gl.uniformMatrix4fv(loc.m, false, mult(pv, mod));
  gl.uniform1f(loc.a, alfa);
  gl.drawArrays(gl.TRIANGLES, 0, g.n);
}

function toca(i, forca = 0.8) {
  if (i < 0) return;
  apertadas.set(i, performance.now() + 220);
  if (synth) synth.play(ts[i].midi, forca);
}

// Prepara o desenho que «desentorta» a imagem da câmera para o plano do teclado.
function preparaLeitura() {
  const sh = (tipo, src) => { const x = gl.createShader(tipo); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const faz = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const p = faz('attribute vec2 q; uniform vec4 ret; uniform mat4 pvm; varying vec4 c; void main(){ c = pvm * vec4(mix(ret.x, ret.z, q.x), 0.0, mix(ret.y, ret.w, q.y), 1.0); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }',
    'precision highp float; varying vec4 c; uniform sampler2D tex; uniform float vira; void main(){ if (c.w <= 0.0) { gl_FragColor = vec4(0.0); return; } vec2 uv = c.xy / c.w * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; } if (vira > 0.5) uv.y = 1.0 - uv.y; gl_FragColor = vec4(texture2D(tex, uv).rgb, 1.0); }');
  const m = faz('attribute vec2 q; uniform vec4 onde; varying vec2 u; void main(){ u = q; gl_Position = vec4(mix(onde.x, onde.z, q.x), mix(onde.y, onde.w, q.y), 0.0, 1.0); }',
    'precision mediump float; varying vec2 u; uniform sampler2D tex; void main(){ gl_FragColor = vec4(texture2D(tex, vec2(u.x, 1.0 - u.y)).rgb, 1.0); }');
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
  leitura = { p, m, quad, alvo: null, tex: null, w: 0, h: 0, px: null,
    l: { q: gl.getAttribLocation(p, 'q'), ret: gl.getUniformLocation(p, 'ret'), pvm: gl.getUniformLocation(p, 'pvm'), vira: gl.getUniformLocation(p, 'vira'), tex: gl.getUniformLocation(p, 'tex') },
    lm: { q: gl.getAttribLocation(m, 'q'), onde: gl.getUniformLocation(m, 'onde'), tex: gl.getUniformLocation(m, 'tex') } };
}
function alvoDaLeitura() {
  const L = leitura; if (L.w === gr.w && L.h === gr.h) return;
  L.w = gr.w; L.h = gr.h; L.px = new Uint8Array(L.w * L.h * 4);
  L.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, L.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, L.w, L.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  L.alvo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, L.alvo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, L.tex, 0);
}
// Lê o plano do teclado. Devolve { g (cinza), fora (fração do teclado sem imagem) }.
function le(camTex, pvm, vira) {
  const L = leitura; alvoDaLeitura();
  gl.bindFramebuffer(gl.FRAMEBUFFER, L.alvo); gl.viewport(0, 0, L.w, L.h);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  gl.useProgram(L.p);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, camTex); gl.uniform1i(L.l.tex, 0);
  gl.uniform4f(L.l.ret, gr.x0, gr.z0, gr.x1, gr.z1); gl.uniformMatrix4fv(L.l.pvm, false, pvm); gl.uniform1f(L.l.vira, vira ? 1 : 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, L.quad); gl.enableVertexAttribArray(L.l.q); gl.vertexAttribPointer(L.l.q, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.readPixels(0, 0, L.w, L.h, gl.RGBA, gl.UNSIGNED_BYTE, L.px);
  const px = L.px, g = new Uint8Array(L.w * L.h); let fora = 0;
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
    if (!px[j + 3] && gr.mapa.u[i] === gr.mapa.u[i]) fora++;
  }
  return { g, fora: fora / gr.mapa.dentro };
}
function mostraLeitura(vp) {
  const L = leitura; gl.viewport(vp.x, vp.y, vp.width, vp.height);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(L.m);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, L.tex); gl.uniform1i(L.lm.tex, 0);
  const a = (vp.width / vp.height) * (L.h / L.w) * 0.9;
  gl.uniform4f(L.lm.onde, -0.95, 0.45 - a, -0.05, 0.45);
  gl.bindBuffer(gl.ARRAY_BUFFER, L.quad); gl.enableVertexAttribArray(L.lm.q); gl.vertexAttribPointer(L.lm.q, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
}
const difMedia = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.length; i += 7) { if (a[i] && b[i]) { s += Math.abs(a[i] - b[i]); n++; } } return n ? s / n : 0; };

// Som e imagem podem perceber a mesma batida: quem chega primeiro toca.
function tocaDedo(t, via, forca, t0, t1) {
  const agora = performance.now(), outra = via === 'som' ? 'imagem' : 'som';
  if (agora - ultima[outra] < 260) return;
  const p = pontaDoToque(mov.energia(t0, t1), gr.mapa);
  if (p.u == null) return;
  ultima[via] = agora; toques++;
  toca(teclaEm(p.u, p.v, ts), forca);
}
function resolveSom() {
  const agora = performance.now();
  while (pend.length) {
    const o = pend[0];
    if (mov.ultimo() < o.t + 20 && agora - o.received < 120) return;
    pend.shift();
    tocaDedo(o.t, 'som', 0.85, o.t - 260, o.t + 40);
  }
}
function ouviu(o) {
  if (!fixado() || (synth && synth.isSelf(o.t, 60))) return;
  pend.push({ ...o, received: performance.now() }); resolveSom();
}

// Um quadro de leitura: chamado quando o teclado está fixado e a câmera está liberada.
function leDedo(frame, pose) {
  const v = pose.views[0];
  if (!liga || !v.camera) { semCamera = 'sem imagem da câmera'; return; }
  const camTex = liga.getCameraImage(v.camera);
  if (!camTex) { semCamera = 'sem imagem da câmera'; return; }
  semCamera = '';
  const pvm = mult(mult(v.projectionMatrix, v.transform.inverse.matrix), atual), t = performance.now();
  const pm = v.transform.matrix, mexeu = poseAnt ? andou(poseAnt.m, pm) : { d: 0, ang: 0 }, dt = poseAnt ? Math.max(1, t - poseAnt.t) : 33;
  poseAnt = { m: Float32Array.from(pm), t };
  // Não sei de antemão se a imagem vem de ponta-cabeça: leio dos dois jeitos enquanto o celular
  // se mexe e fico com o jeito em que a mesa fica parada.
  if (!viraDecidida) {
    const outro = le(camTex, pvm, !virada).g;
    const este = le(camTex, pvm, virada).g;
    if (antV[0] && antV[0].length === este.length && (mexeu.d > 0.002 || mexeu.ang > 0.004)) { somaV[0] += difMedia(este, antV[0]); somaV[1] += difMedia(outro, antV[1]); contV++; }
    antV = [este, outro];
    if (contV >= 25 && (somaV[1] < somaV[0] * 0.75 || somaV[0] < somaV[1] * 0.75 || contV >= 150)) {
      if (somaV[1] < somaV[0]) { virada = !virada; mov.limpa(); gat.limpa(); }
      viraDecidida = true; antV = [null, null];
    }
  }
  const r0 = le(camTex, pvm, virada);
  if (r0.fora > 0.15) { mov.limpa(); gat.limpa(); semCamera = 'mostre o teclado inteiro'; return; }
  const r = mov.poe(r0.g, t, gr.w, gr.mapa);
  // Celular andando depressa: a mão (que está acima da mesa) «escorrega» na imagem. Não vale toque.
  if (mexeu.d / dt > 0.00012 || mexeu.ang / dt > 0.0004) { gat.limpa(); return; }
  const ev = gat.passo(r, gr.mapa, gr.w);
  if (ev) tocaDedo(ev.t, 'imagem', Math.min(1, Math.max(0.45, 0.45 + ev.forca * 6)), ev.t - 140, ev.t + 10);
  resolveSom();
}

async function comeca() {
  const st = $('startStatus');
  try {
    ctx = new AudioContext({ latencyHint: 'interactive' }); synth = new Synth(ctx); synth.preset = 'piano';
  } catch (_) { /* sem som: segue mesmo assim */ }
  if (DEMO) return demo();
  if (!navigator.xr || !(await navigator.xr.isSessionSupported('immersive-ar').catch(() => false))) {
    st.textContent = 'Este aparelho ou navegador não tem realidade aumentada. Precisa de Android com o Chrome e o «Google Play Services para RA» instalado.';
    return;
  }
  try {
    sessao = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['anchors', 'dom-overlay', 'camera-access'], domOverlay: { root: $('sobre') } });
  } catch (e) { st.textContent = 'Não consegui abrir a câmera em realidade aumentada: ' + e.message; return; }
  const canvas = $('tela');
  preparaGL(canvas, { xrCompatible: true });
  await gl.makeXRCompatible();
  sessao.updateRenderState({ baseLayer: new XRWebGLLayer(sessao, gl) });
  try { liga = new XRWebGLBinding(sessao, gl); preparaLeitura(); } catch (e) { liga = null; semCamera = 'leitura não abriu: ' + e.message; }
  if (ctx) startMic(ctx, { onOnset: ouviu, onLevel: () => {} }).then((m) => { mic = m; }).catch(() => {});
  ref = await sessao.requestReferenceSpace('local');
  const viewer = await sessao.requestReferenceSpace('viewer');
  fonte = await sessao.requestHitTestSource({ space: viewer });
  $('start').hidden = true; $('sobre').hidden = false;
  sessao.addEventListener('end', () => location.reload());
  sessao.addEventListener('selectstart', (e) => {
    const mod = atual; if (!mod || !fixado()) return;
    const pose = e.frame.getPose(e.inputSource.targetRaySpace, ref); if (!pose) return;
    const m = pose.transform.matrix;
    toca(tecladaPorRaio(mod, [m[12], m[13], m[14]], [-m[8], -m[9], -m[10]], ts));
  });
  sessao.requestAnimationFrame(quadro);
}

const fixado = () => !!(modelo || ancora);
let atual = null;   // matriz do teclado neste quadro (fixado ou prévia)

function quadro(t, frame) {
  sessao.requestAnimationFrame(quadro);
  const pose = frame.getViewerPose(ref); if (!pose) { dica('Procurando o ambiente… mexa o celular devagar.'); return; }
  const camada = sessao.renderState.baseLayer;
  if (fixado() && atual && leitura) { try { leDedo(frame, pose); } catch (e) { semCamera = 'erro na leitura: ' + e.message; } }
  gl.bindFramebuffer(gl.FRAMEBUFFER, camada.framebuffer);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  if (!fixado()) {
    const hits = frame.getHitTestResults(fonte), hp = hits.length ? hits[0].getPose(ref) : null;
    if (hp) {
      const m = hp.transform.matrix, c = pose.transform.position;
      previa = assenta([m[12], m[13], m[14]], [m[4], m[5], m[6]], [c.x, c.y, c.z]);
      ultimoToque = { hit: hits[0], m };
      dica('Teclado no lugar? Toque em «Fixar aqui».');
    } else if (!previa) dica('Aponte para a mesa e mexa o celular devagar.');
    if (querFixar && previa) {
      querFixar = false;
      modelo = previa; $('fixar').textContent = 'Mover';
      // Âncora: o celular corrige a posição sozinho conforme conhece melhor o ambiente.
      const guarda = modelo, base = ultimoToque;
      if (base && base.hit.createAnchor) {
        base.hit.createAnchor().then((a) => { if (modelo === guarda) { ancora = a; rel = mult(inversaRigida(base.m), guarda); } }).catch(() => {});
      }
    }
    atual = fixado() ? modelo : previa;
  } else {
    if (ancora && rel) {
      const ap = frame.getPose(ancora.anchorSpace, ref);
      if (ap) modelo = mult(ap.transform.matrix, rel);
    }
    atual = modelo;
    dica(semCamera ? 'Fixado, mas não leio o dedo: ' + semCamera + '. (Tocar na tela funciona.)'
      : `Fixado. Bata o dedo na tecla, na mesa. Toques: ${toques}${viraDecidida ? (virada ? ' · B' : ' · A') : ' · ajustando'}${mic ? '' : ' · sem microfone'}`);
  }
  if (!atual) return;
  for (const v of pose.views) {
    const vp = camada.getViewport(v);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    desenha(mult(v.projectionMatrix, v.transform.inverse.matrix), atual, fixado() ? 0.62 : 0.5);
    if (verLeitura && fixado() && leitura && leitura.tex && !semCamera) mostraLeitura(vp);
  }
}

// Demonstração sem câmera (para conferir o desenho no computador): ar.html?demo
function demo() {
  const canvas = $('tela'); canvas.hidden = false; $('start').hidden = true; $('sobre').hidden = false;
  canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio;
  preparaGL(canvas, {});
  const mod = assenta([0, 0, 0], [0, 1, 0], [0, 0.35, 0.4]);
  const f = 1 / Math.tan(0.55), asp = canvas.width / canvas.height, n = 0.02, far = 10;
  const proj = new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + n) / (n - far), -1, 0, 0, 2 * far * n / (n - far), 0]);
  dica('Demonstração (sem câmera).');
  let k = 0;
  const passo = (t) => {
    const a = Math.sin(t / 1500) * 0.5, cam = [Math.sin(a) * 0.45, 0.33, Math.cos(a) * 0.45];
    if (Math.floor(t / 400) !== k) { k = Math.floor(t / 400); toca(k % ts.length); }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(0.42, 0.35, 0.28, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const pv = mult(proj, olha(cam, [0, 0, 0]));
    desenha(pv, mod, 1);
    // Confere a leitura: a própria tela faz o papel de imagem da câmera.
    if (!leitura) { preparaLeitura(); demoTex = gl.createTexture(); }
    gl.bindTexture(gl.TEXTURE_2D, demoTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const r = le(demoTex, mult(pv, mod), false);
    window.__leitura = { fora: r.fora, w: gr.w, h: gr.h, meio: r.g[(gr.h >> 1) * gr.w + (gr.w >> 1)], erro: gl.getError() };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    mostraLeitura({ x: 0, y: 0, width: canvas.width, height: canvas.height });
    requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}
let demoTex = null;
function olha(cam, alvo) {
  const z = norm3([cam[0] - alvo[0], cam[1] - alvo[1], cam[2] - alvo[2]]);
  const x = norm3([z[2], 0, -z[0]]);                       // cruz(cima, z), cima = (0,1,0)
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return inversaRigida(new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, cam[0], cam[1], cam[2], 1]));
}
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

$('startBtn').addEventListener('click', comeca);
if (DEMO) comeca();

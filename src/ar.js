// Teclado preso no ambiente (realidade aumentada do Chrome no Android, WebXR).
// Passo 1: posicionar, fixar e andar em volta; a nota sai tocando na tecla na tela.
import { teclas, assenta, mult, inversaRigida, tecladaPorRaio, malha } from './ar-geo.js?v=202612180838';
import { Synth } from './synth.js?v=202612180838';
import { VERSAO } from './debug.js?v=202612180838';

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

$('versao').textContent = 'Versão ' + VERSAO.slice(4);
const dica = (t) => { if ($('dica').textContent !== t) $('dica').textContent = t; };
const baseMidi = () => (quant === 22 ? 48 : 60);
function mudaQuant(d) {
  quant = QUANT[Math.max(0, Math.min(QUANT.length - 1, QUANT.indexOf(quant) + d))];
  ts = teclas(quant, baseMidi()); apertadas.clear();
  $('quantas').textContent = quant + ' teclas';
}
mudaQuant(0);
$('menos').addEventListener('click', () => mudaQuant(-1));
$('mais').addEventListener('click', () => mudaQuant(1));
$('fixar').addEventListener('click', () => {
  if (modelo || ancora) { modelo = null; rel = null; if (ancora) { try { ancora.delete(); } catch (_) {} ancora = null; } $('fixar').textContent = 'Fixar aqui'; }
  else querFixar = true;
});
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

function toca(i) {
  if (i < 0) return;
  apertadas.set(i, performance.now() + 220);
  if (synth) synth.play(ts[i].midi, 0.8);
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
    sessao = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['hit-test'], optionalFeatures: ['anchors', 'dom-overlay'], domOverlay: { root: $('sobre') } });
  } catch (e) { st.textContent = 'Não consegui abrir a câmera em realidade aumentada: ' + e.message; return; }
  const canvas = $('tela');
  preparaGL(canvas, { xrCompatible: true });
  await gl.makeXRCompatible();
  sessao.updateRenderState({ baseLayer: new XRWebGLLayer(sessao, gl) });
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
    dica('Fixado. Ande em volta: ele fica aí. Toque numa tecla na tela para ouvir.');
  }
  if (!atual) return;
  for (const v of pose.views) {
    const vp = camada.getViewport(v);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    desenha(mult(v.projectionMatrix, v.transform.inverse.matrix), atual, fixado() ? 1 : 0.55);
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
    desenha(mult(proj, olha(cam, [0, 0, 0])), mod, 1);
    requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}
function olha(cam, alvo) {
  const z = norm3([cam[0] - alvo[0], cam[1] - alvo[1], cam[2] - alvo[2]]);
  const x = norm3([z[2], 0, -z[0]]);                       // cruz(cima, z), cima = (0,1,0)
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return inversaRigida(new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, cam[0], cam[1], cam[2], 1]));
}
const norm3 = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

$('startBtn').addEventListener('click', comeca);
if (DEMO) comeca();

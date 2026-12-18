// Teclado preso no ambiente (realidade aumentada do Chrome no Android, WebXR).
// Passo 1: posicionar, fixar e andar em volta; a nota sai tocando na tecla na tela.
import { teclas, assenta, assentaPelaTela, mult, inversaRigida, tecladaPorRaio, malha } from './ar-geo.js?v=202612181404';
import { Synth } from './synth.js?v=202612181404';
import { startMic } from './audio-in.js?v=202612181404';
import { Movimento, Gatilho, Fundo, soFrente } from './simples.js?v=202612181404';
import { Gravador } from './ar-grava.js?v=202612181404';
import { Rotulos, nomeDaTecla } from './rotulos-gl.js?v=202612181404';
import { achaPontas, Pontas, Cutuca, separaApontando } from './pontas.js?v=202612181404';
import { grade, pontaDoToque, teclaEm, andou } from './ar-toque.js?v=202612181404';
import { regiaoOuInteira, pedacoParaGrade, noMapa } from './plano.js?v=202612181404';
import { VERSAO } from './debug.js?v=202612181404';
import * as M from './metricas.js?v=202612181404';

const $ = (id) => document.getElementById(id);
const DEMO = new URLSearchParams(location.search).has('demo');
const QUANT = [8, 15, 22], ANGULO_MIN = 30;
let quant = 15, ts = teclas(quant, 60);
let gl, prog, loc, bufP, bufC;
let sessao = null, ref = null, fonte = null, ancora = null;
let modelo = null;          // onde o teclado está fixado (sem âncora)
let rel = null;             // teclado em relação à âncora
let previa = null, ultimoToque = null, querFixar = false, fantasma = false;
let ctx = null, synth = null;
const apertadas = new Map();   // índice → até quando fica acesa

// ---- Toque com o dedo: leitura da imagem da câmera no plano do teclado ----
const mov = new Movimento(), gat = new Gatilho(), pontas = new Pontas();
let gr = grade(quant), liga = null, leitura = null;   // liga: XRWebGLBinding; leitura: programa + alvo
let virada = false, viraDecidida = false, somaV = [0, 0], contV = 0, antV = [null, null];
let poseAnt = null, toques = 0, semCamera = '', verLeitura = false, mic = null;
let maos = null, comMaos = false, semMaoHa = 99, folga = 2;
const pontasMao = new Pontas({ levanta: 3, desce: 5, quieto: 1.5, subida: 5 }), cutuca = new Cutuca();
let apontando = false;
const pend = [], ultima = { som: -1e9, imagem: -1e9 };
let ultimaNota = -1e9;
const ultimas = [];   // nomes das últimas notas, para mostrar na faixa de cima
// Mão na frente das teclas: fundo da mesa vazia aprendido no plano do teclado.
const fundo = new Fundo(), grav = new Gravador();
let alfaMao = null, mascTex = null, temMao = false, quietoDesde = 0, cobertoDesde = 0;
function limpaLeitura() { pontasMao.limpa(); pontas.limpa(); mov.limpa(); gat.limpa(); fundo.limpa(); temMao = false; quietoDesde = 0; cobertoDesde = 0; poseAnt = null; antV = [null, null]; }
function atualizaMao(px, t, parado, r) {
  const n = gr.w * gr.h;
  if (!alfaMao || alfaMao.length !== n) alfaMao = new Uint8Array(n);
  if (!fundo.ref) {
    // Aprende a mesa vazia quando nada se mexe há 0,7 s (logo depois de fixar).
    let mexe = 0; if (r) for (let i = 0; i < r.res.length; i += 3) if (r.res[i]) mexe++;
    quietoDesde = parado && r && mexe < 4 ? quietoDesde || t : 0;
    if (quietoDesde && t - quietoDesde > 700) fundo.captura(px);
    temMao = false; return;
  }
  const cob = fundo.frente(px, alfaMao, gr.mapa, gr.w);
  if (r) soFrente(r.res, alfaMao, gr.w);      // sombra e reflexo não contam como dedo
  for (let i = 0, j = 3; i < n; i++, j += 4) if (!px[j]) alfaMao[i] = 0;      // fora da imagem da câmera
  cobertoDesde = cob > 0.6 ? cobertoDesde || t : 0;
  if (cobertoDesde && t - cobertoDesde > 1500) { fundo.limpa(); temMao = false; quietoDesde = 0; return; }   // luz mudou: aprende de novo
  sobeMasc(alfaMao);
  temMao = cob <= 0.6;
}
function sobeMasc(alfa) {
  if (!mascTex) { mascTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, mascTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
  gl.bindTexture(gl.TEXTURE_2D, mascTex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, gr.w, gr.h, 0, gl.ALPHA, gl.UNSIGNED_BYTE, alfa);
}
// A mão fica na frente do teclado? Com o leitor de mãos, só quando ele vê a mão (recorte pelo esqueleto).
const oclui = () => (maos ? comMaos : temMao);

$('versao').textContent = 'Versão ' + VERSAO.slice(4);
const dica = (t) => { if ($('dica').textContent !== t) $('dica').textContent = t; };
const baseMidi = () => (quant === 22 ? 48 : 60);
function mudaQuant(d) {
  quant = QUANT[Math.max(0, Math.min(QUANT.length - 1, QUANT.indexOf(quant) + d))];
  ts = teclas(quant, baseMidi()); apertadas.clear();
  gr = grade(quant); limpaLeitura();
  $('quantas').textContent = quant + ' teclas';
}
mudaQuant(0);
$('menos').addEventListener('click', () => mudaQuant(-1));
$('mais').addEventListener('click', () => mudaQuant(1));
$('fixar').addEventListener('click', () => {
  limpaLeitura();
  if (modelo || ancora) { modelo = null; rel = null; if (ancora) { try { ancora.delete(); } catch (_) {} ancora = null; } $('fixar').textContent = 'Fixar aqui'; }
  else querFixar = true;
});
$('gravar').addEventListener('click', () => { if (grav.ativo) grav.para(); else grav.comeca({ versao: VERSAO, quant, virada, ua: navigator.userAgent }); $('gravar').textContent = grav.ativo ? '⏹' : '⏺'; });
$('recomecar').addEventListener('click', () => {
  limpaLeitura(); modelo = null; rel = null; previa = null; fantasma = false; ultimoToque = null; querFixar = false; toques = 0;
  if (ancora) { try { ancora.delete(); } catch (_) {} ancora = null; }
  $('fixar').textContent = 'Fixar aqui';
});
$('salvar').addEventListener('click', async () => {
  const st = $('startStatus');
  try {
    const arq = await grav.arquivo();
    if (navigator.canShare && navigator.canShare({ files: [arq] })) await navigator.share({ files: [arq], title: 'Gravação do teclado' });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(arq); a.download = arq.name; a.click(); st.textContent = 'Arquivo salvo em Downloads: ' + arq.name; }
  } catch (e) { st.textContent = 'Não consegui enviar: ' + e.message; }
});
$('ver').addEventListener('click', () => { verLeitura = !verLeitura; });
$('sair').addEventListener('click', () => { if (sessao) sessao.end(); else location.reload(); });
// Toque nos botões não conta como toque no teclado.
$('barra').addEventListener('beforexrselect', (e) => e.preventDefault());

function preparaGL(canvas, opcoes) {
  gl = canvas.getContext('webgl', { alpha: true, antialias: true, ...opcoes });
  const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec3 p; attribute vec4 c; uniform mat4 m; uniform vec4 ret; varying vec4 v; varying vec2 k; void main(){ v = c; k = vec2((p.x - ret.x) / (ret.z - ret.x), (p.z - ret.y) / (ret.w - ret.y)); gl_Position = m * vec4(p, 1.0); }'));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec4 v; varying vec2 k; uniform float a; uniform float usa; uniform sampler2D masc; void main(){ float f = v.a * a; if (usa > 0.5) f *= 1.0 - texture2D(masc, k).a; gl_FragColor = vec4(v.rgb * f, f); }'));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  loc = { ret: gl.getUniformLocation(prog, 'ret'), usa: gl.getUniformLocation(prog, 'usa'), masc: gl.getUniformLocation(prog, 'masc'), p: gl.getAttribLocation(prog, 'p'), c: gl.getAttribLocation(prog, 'c'), m: gl.getUniformLocation(prog, 'm'), a: gl.getUniformLocation(prog, 'a') };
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
  // Onde a mão está (máscara no plano do teclado), o teclado não é desenhado: a mão fica na frente.
  const usa = !!(oclui() && mascTex);
  gl.uniform1f(loc.usa, usa ? 1 : 0); gl.uniform4f(loc.ret, gr.x0, gr.z0, gr.x1, gr.z1);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, usa ? mascTex : null); gl.uniform1i(loc.masc, 0);
  gl.drawArrays(gl.TRIANGLES, 0, g.n);
  gl.disableVertexAttribArray(loc.c);
  if (!rotulos) rotulos = new Rotulos(gl);
  rotulos.desenha(mult(pv, mod), ts, gr, usa ? mascTex : null);
}
let rotulos = null;

function toca(i, forca = 0.8) {
  if (i < 0) return;
  apertadas.set(i, performance.now() + 220); ultimaNota = performance.now();
  if (synth) synth.play(ts[i].midi, forca);
  M.evento({ nota: nomeDaTecla(ts, i), via: viaAtual, versao: VERSAO });
  grav.nota({ t: Math.round(performance.now()), i, midi: ts[i].midi, nome: nomeDaTecla(ts, i), via: viaAtual, camada: maos ? 'mao' : temMao ? 'recorte' : 'movimento' });
  ultimas.push(nomeDaTecla(ts, i)); if (ultimas.length > 8) ultimas.shift();
}
let viaAtual = 'tela';

// Prepara o desenho que «desentorta» a imagem da câmera para o plano do teclado.
function preparaLeitura() {
  const sh = (tipo, src) => { const x = gl.createShader(tipo); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const faz = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
  const p = faz('attribute vec2 q; uniform vec4 ret; uniform mat4 pvm; varying vec4 c; void main(){ c = pvm * vec4(mix(ret.x, ret.z, q.x), 0.0, mix(ret.y, ret.w, q.y), 1.0); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }',
    'precision highp float; varying vec4 c; uniform sampler2D tex; uniform float vira; void main(){ if (c.w <= 0.0) { gl_FragColor = vec4(0.0); return; } vec2 uv = c.xy / c.w * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; } if (vira > 0.5) uv.y = 1.0 - uv.y; gl_FragColor = vec4(texture2D(tex, uv).rgb, 1.0); }');
  const m = faz('attribute vec2 q; uniform vec4 onde; varying vec2 u; void main(){ u = q; gl_Position = vec4(mix(onde.x, onde.z, q.x), mix(onde.y, onde.w, q.y), 0.0, 1.0); }',
    'precision mediump float; varying vec2 u; uniform sampler2D tex; void main(){ gl_FragColor = vec4(texture2D(tex, vec2(u.x, 1.0 - u.y)).rgb, 1.0); }');
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
  // Imagem inteira: a linha 0 do que se lê é o alto da tela.
  const c = faz('attribute vec2 q; varying vec2 u; void main(){ u = q; gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }',
    'precision mediump float; varying vec2 u; uniform sampler2D tex; uniform float vira; uniform vec4 r; void main(){ vec2 i = mix(r.xy, r.zw, u); gl_FragColor = vec4(texture2D(tex, vec2(i.x, vira > 0.5 ? i.y : 1.0 - i.y)).rgb, 1.0); }');
  leitura = { p, m, c, lc: { q: gl.getAttribLocation(c, 'q'), r: gl.getUniformLocation(c, 'r'), vira: gl.getUniformLocation(c, 'vira'), tex: gl.getUniformLocation(c, 'tex') }, quad, alvo: null, tex: null, w: 0, h: 0, px: null,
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
  const px = L.px, g = new Uint8Array(L.w * L.h), mv = gr.mapa.v; let fora = 0, tot = 0;
  for (let i = 0, j = 0; i < g.length; i++, j += 4) {
    g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
    if (mv[i] >= 0 && mv[i] <= 1) { tot++; if (!px[j + 3]) fora++; }
  }
  return { g, fora: fora / Math.max(1, tot) };
}
// Copia a imagem inteira da câmera (reduzida, em pé como na tela) para o leitor de mãos.
function leCamera(camTex, cam, vira, r) {
  // A imagem da câmera vem encaixada na tela: vale o formato da tela, não o do sensor.
  const L = leitura, rw = (r.x1 - r.x0) * cam.width, rh = (r.y1 - r.y0) * cam.height, s = 512 / Math.max(rw, rh, 1), w = Math.max(16, Math.round(rw * s)), h = Math.max(16, Math.round(rh * s));
  if (L.cw !== w || L.ch !== h) {
    L.cw = w; L.ch = h; L.cpx = new Uint8Array(w * h * 4);
    L.ctex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, L.ctex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    L.calvo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, L.calvo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, L.ctex, 0);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, L.calvo); gl.viewport(0, 0, w, h);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(L.c);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, camTex); gl.uniform1i(L.lc.tex, 0); gl.uniform1f(L.lc.vira, vira ? 1 : 0); gl.uniform4f(L.lc.r, r.x0, r.y0, r.x1, r.y1);
  gl.bindBuffer(gl.ARRAY_BUFFER, L.quad); gl.enableVertexAttribArray(L.lc.q); gl.vertexAttribPointer(L.lc.q, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, L.cpx);
  return { px: L.cpx, w, h };
}
let camInfo = '', naFaixa = false, angulo = 90;
function formatoDaTela(v) {
  const vp = sessao.renderState.baseLayer.getViewport(v);
  camInfo = `câmera ${v.camera.width}×${v.camera.height}, tela ${vp.width}×${vp.height}`;
  return vp.width > 0 && vp.height > 0 ? vp : v.camera;
}
function mostraLeitura(vp) {
  const L = leitura; gl.viewport(vp.x, vp.y, vp.width, vp.height);
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(L.m);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, L.tex); gl.uniform1i(L.lm.tex, 0);
  const a = (vp.width / vp.height) * (L.h / L.w) * 0.9;
  gl.uniform4f(L.lm.onde, -0.95, 0.45 - a, -0.05, 0.45);
  gl.bindBuffer(gl.ARRAY_BUFFER, L.quad); gl.enableVertexAttribArray(L.lm.q); gl.vertexAttribPointer(L.lm.q, 2, gl.FLOAT, false, 0, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  if (L.ctex && maos) {      // embaixo: a imagem que o leitor de mãos recebe
    const b = (vp.width / vp.height) * (L.ch / L.cw) * 0.5;
    gl.bindTexture(gl.TEXTURE_2D, L.ctex); gl.uniform4f(L.lm.onde, -0.95, 0.4 - a - b, -0.45, 0.4 - a); gl.drawArrays(gl.TRIANGLES, 0, 6);
  }
}
const difMedia = (a, b) => { let s = 0, n = 0; for (let i = 0; i < a.length; i += 7) { if (a[i] && b[i]) { s += Math.abs(a[i] - b[i]); n++; } } return n ? s / n : 0; };

// Som e imagem podem perceber a mesma batida: quem chega primeiro toca.
function tocaDedo(t, via, forca, t0, t1) {
  const agora = performance.now(), outra = via === 'som' ? 'imagem' : 'som';
  // O microfone chega de 100 a 300 ms depois da imagem: a mesma batida não pode tocar duas vezes.
  if (agora - ultima[outra] < (via === 'som' ? 420 : 200) || agora - ultima[via] < 130) return;
  const p = pontaDoToque(mov.energia(t0, t1), gr.mapa);
  if (p.u == null) return;
  ultima[via] = agora; toques++;
  viaAtual = via; toca(teclaEm(p.u, p.v, ts), forca); viaAtual = 'tela';
}
// Leitor de mãos do Google: carrega depois de começar; enquanto não há mão à vista, vale o recorte.
function carregaMaos() {
  import('./maos-topo.js?v=202612181404').then((m) => m.criaMaosTopo()).then((m) => { maos = m; M.evento({ leitorPronto: m.delegate }); }).catch((e) => { maos = null; M.evento({ erro: 'leitor de mãos não carregou: ' + (e && e.message) }); });
}
// Devolve true se o leitor de mãos está valendo neste quadro (e já tocou o que tinha de tocar).
function passoMaos(fonte, paraGrade, t, tocar) {
  if (!maos) return false;
  const t0 = performance.now();
  let d; try { d = maos.detecta(fonte, t, paraGrade); } catch (_) { maos = null; return false; }
  M.conta('quadros'); M.conta('msLeitor', performance.now() - t0); if (d.maos) M.conta('comMao'); M.ultimo('leitor', maos.delegate);
  if (d.maos) M.evento({ p: d.pontas.map((p) => p.id.slice(-2) + ':' + Math.round(p.x) + '/' + p.y.toFixed(1) + '/' + (p.y - p.by).toFixed(1)).join(' ') }); M.foto(maos.imagem);
  M.ultimo('estado', { naFaixa, tocar, virada, viraDecidida, camInfo });
  if (d.maos) semMaoHa = 0; else semMaoHa++;
  grav.anota((naFaixa ? 'F ' : '') + d.pontas.map((p) => p.id.slice(-2) + ':' + Math.round(p.x) + '/' + p.y.toFixed(1) + '/' + (p.y - p.by).toFixed(1)).join(' '));
  const vale = semMaoHa < 10;
  if (vale !== comMaos) { comMaos = vale; pontasMao.limpa(); cutuca.limpa(); }
  // Recorte da mão pelo esqueleto (não pela cor): segura o último por 3 quadros se a mão piscar.
  if (d.maos || semMaoHa >= 3) sobeMasc(maos.mascara(d.esq, gr.w, gr.h));
  if (!tocar) { pontasMao.limpa(); cutuca.limpa(); return true; }
  folga = 0;
  // Dedo curto (mindinho) pousa um pouco antes da beirada da tecla: vale até 2 cm para fora.
  const nasTeclas = (p) => { const v = noMapa(gr.mapa.v, gr, p); return v >= (/4$/.test(p.id) ? 0.03 : -0.15) && v <= 1.05; };   // polegar fica fora das teclas e não conta
  // Dedo apontando (jeito de criança) bate descendo a mão inteira; os outros dedos, levantando e descendo.
  const jeito = separaApontando(d.pontas);      // separa antes de tirar quem está fora das teclas (os dobrados ficam fora)
  jeito.apontando = jeito.apontando.filter(nasTeclas); jeito.resto = jeito.resto.filter(nasTeclas);
  apontando = jeito.apontando.length > 0;
  if (apontando) M.conta('apontando');
  for (const b of cutuca.passo(jeito.apontando, t)) tocaPonta(b);
  for (const b of pontasMao.passo(jeito.resto, t)) tocaPonta(b);
  return true;
}
// Batida vista pela ponta do dedo (recorte da mão): toca a tecla onde a ponta parou.
function tocaPonta(b) {
  const agora = performance.now();
  if (agora - ultima.som < 200) return;
  let i = Math.min(gr.h - 1, Math.round(b.y) + folga) * gr.w + Math.round(b.x);
  if (!(gr.mapa.u[i] === gr.mapa.u[i])) i = Math.round(b.y) * gr.w + Math.round(b.x);
  if (!(gr.mapa.u[i] === gr.mapa.u[i])) return;
  ultima.imagem = agora; toques++;
  viaAtual = 'imagem'; toca(teclaEm(gr.mapa.u[i], gr.mapa.v[i], ts), 0.55 + 0.45 * b.forca); viaAtual = 'tela';
}
function resolveSom() {
  const agora = performance.now();
  while (pend.length) {
    const o = pend[0];
    if (mov.ultimo() < o.t + 20 && agora - o.received < 120) return;
    pend.shift();
    // Com as pontas dos dedos à vista, o som diz QUANDO e a ponta que mais desceu diz QUAL tecla.
    const b = comMaos ? (apontando && cutuca.doSom(o.t)) || pontasMao.doSom(o.t) : temMao ? pontas.doSom(o.t) : null;
    if (b) { if (agora - ultima.imagem < 420 || agora - ultima.som < 130) continue; ultima.som = agora; toques++; viaAtual = 'som'; toca(teclaDaPonta(b), 0.85); viaAtual = 'tela'; continue; }
    if (maos) continue;          // com o leitor de mãos, nota só sai de dedo visto
    tocaDedo(o.t, 'som', 0.85, o.t - 260, o.t + 40);
  }
}
function teclaDaPonta(b) {
  let i = Math.min(gr.h - 1, Math.round(b.y) + folga) * gr.w + Math.round(b.x);
  if (!(gr.mapa.u[i] === gr.mapa.u[i])) i = Math.round(b.y) * gr.w + Math.round(b.x);
  return gr.mapa.u[i] === gr.mapa.u[i] ? teclaEm(gr.mapa.u[i], gr.mapa.v[i], ts) : -1;
}
function ouviu(o) {
  if (!fixado() || (synth && synth.isSelf(o.t, 60)) || performance.now() - ultimaNota < 380) return;   // não ouve a própria nota
  M.evento({ som: Math.round(o.t) });
  grav.som(o.t); pend.push({ ...o, received: performance.now() }); resolveSom();
}

// Um quadro de leitura: chamado quando o teclado está fixado e a câmera está liberada.
function leDedo(frame, pose) {
  const v = pose.views[0];
  M.conta('leituras');
  if (!liga || !v.camera) { semCamera = 'sem imagem da câmera'; M.ultimo('semCamera', semCamera); return; }
  const camTex = liga.getCameraImage(v.camera);
  if (!camTex) { semCamera = 'sem imagem da câmera'; return; }
  semCamera = '';
  const pvm = mult(mult(v.projectionMatrix, v.transform.inverse.matrix), atual), t = performance.now();
  const pm = v.transform.matrix, mexeu = poseAnt ? andou(poseAnt.m, pm) : { d: 0, ang: 0 }, dt = poseAnt ? Math.max(1, t - poseAnt.t) : 33;
  poseAnt = { m: Float32Array.from(pm), t };
  // De que altura a câmera olha o teclado (90° = de cima; perto de 0° = rente à mesa, os dedos se escondem atrás da mão).
  { const k = inversaRigida(atual), x = pm[12], y = pm[13], z = pm[14], lx = k[0] * x + k[4] * y + k[8] * z + k[12], ly = k[1] * x + k[5] * y + k[9] * z + k[13], lz = k[2] * x + k[6] * y + k[10] * z + k[14];
    angulo = Math.atan2(ly, Math.hypot(lx, lz)) * 180 / Math.PI; M.ultimo('angulo', Math.round(angulo)); M.ultimo('dist', +Math.hypot(lx, ly, lz).toFixed(2)); }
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
  const rapido = mexeu.d / dt > 0.00012 || mexeu.ang / dt > 0.0004;
  grav.quadro(r0.g, gr.w, gr.h, t, rapido, r0.fora, leitura.px);
  if (r0.fora > 0.6) { mov.limpa(); gat.limpa(); temMao = false; semCamera = 'mais da metade do teclado está fora da imagem'; return; }
  // Leitor de mãos carregado: acha a mão na imagem inteira da câmera e só ele toca.
  if (maos) {
    const reg = regiaoOuInteira(pvm, gr);      // só o pedaço da imagem com o teclado e a mão, ampliado
    if (passoMaos(leCamera(camTex, formatoDaTela(v), virada, reg), pedacoParaGrade(pvm, gr, reg), t, !rapido && viraDecidida)) { resolveSom(); return; }
  }
  const r = mov.poe(r0.g, t, gr.w, gr.mapa);
  atualizaMao(leitura.px, t, !rapido, r);
  // Celular andando depressa: a mão (que está acima da mesa) «escorrega» na imagem. Não vale toque.
  if (rapido) { gat.limpa(); pontas.limpa(); pontasMao.limpa(); return; }
  // Com a mesa vazia aprendida, segue a ponta de cada dedo (mais certo). Sem ela, vale o movimento.
  let ev = null;
  if ((folga = 2) && temMao) { for (const b of pontas.passo(achaPontas(alfaMao, gr.w, gr.h, gr.mapa), t)) tocaPonta(b); }
  else { pontas.limpa(); ev = gat.passo(r, gr.mapa, gr.w); }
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
  if (ctx) startMic(ctx, { onOnset: ouviu, onLevel: () => {} }).then((m) => { mic = m; mic.setSensitivity(3.5); }).catch(() => {});
  ref = await sessao.requestReferenceSpace('local');
  const viewer = await sessao.requestReferenceSpace('viewer');
  // Pede também «pontos» além de «superfícies»: o celular acha pontos da mesa bem antes de fechar a
  // superfície inteira, então o teclado aparece mais cedo (ele é sempre posto deitado, de qualquer jeito).
  try { fonte = await sessao.requestHitTestSource({ space: viewer, entityTypes: ['plane', 'point'] }); }
  catch (_) { fonte = await sessao.requestHitTestSource({ space: viewer }); }
  $('start').hidden = true; $('sobre').hidden = false;
  sessao.addEventListener('end', () => {
    if (!grav.tem()) return location.reload();
    sessao = null; $('sobre').hidden = true; $('start').hidden = false; $('salvar').hidden = false; $('startBtn').hidden = true;
    $('startStatus').textContent = 'Gravação pronta (' + grav.n + ' imagens). Toque em «Enviar gravação».';
  });
  sessao.addEventListener('selectstart', (e) => {
    const mod = atual; if (!mod || !fixado()) return;
    const pose = e.frame.getPose(e.inputSource.targetRaySpace, ref); if (!pose) return;
    const m = pose.transform.matrix;
    toca(tecladaPorRaio(mod, [m[12], m[13], m[14]], [-m[8], -m[9], -m[10]], ts));
  });
  carregaMaos();
  sessao.requestAnimationFrame(quadro);
}

const fixado = () => !!(modelo || ancora);
let atual = null;   // matriz do teclado neste quadro (fixado ou prévia)

function quadro(t, frame) {
  sessao.requestAnimationFrame(quadro);
  const pose = frame.getViewerPose(ref); if (!pose) { dica('Procurando o ambiente… mexa o celular devagar.'); return; }
  const camada = sessao.renderState.baseLayer;
  if (fixado() && atual && leitura) { try { leDedo(frame, pose); } catch (e) { semCamera = 'erro na leitura: ' + e.message; M.ultimo('semCamera', semCamera); } }
  gl.bindFramebuffer(gl.FRAMEBUFFER, camada.framebuffer);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  if (!fixado()) {
    const hits = frame.getHitTestResults(fonte), hp = hits.length ? hits[0].getPose(ref) : null;
    const cm = pose.transform.matrix;
    if (hp) {
      // Mesa achada: teclado no meio da tela, deitado, alinhado com a tela e no tamanho real
      // (chegar perto aumenta, afastar diminui). Posição amaciada para não tremer.
      const m = hp.transform.matrix; let p = [m[12], m[13], m[14]];
      if (previa && !fantasma) { const a = [previa[12], previa[13], previa[14]]; if (Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) < 0.15) p = [a[0] + (p[0] - a[0]) * 0.35, a[1] + (p[1] - a[1]) * 0.35, a[2] + (p[2] - a[2]) * 0.35]; }
      previa = assentaPelaTela(p, cm, fantasma ? null : previa); fantasma = false;
      ultimoToque = { hit: hits[0], m };
      dica('Teclado no lugar? Toque em «Fixar aqui».');
    } else if (!previa || fantasma) {
      // Mesa ainda não achada: mostra já o teclado no meio da tela (a 45 cm), só para enquadrar.
      previa = assentaPelaTela([cm[12] - cm[8] * 0.45, cm[13] - cm[9] * 0.45, cm[14] - cm[10] * 0.45], cm, previa); fantasma = true;
      dica('Procurando a mesa… mexa o celular de lado, devagar.');
    }
    if (querFixar && fantasma) querFixar = false;      // sem a mesa não dá para fixar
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
      if (ap) { const k = mult(ap.transform.matrix, rel); modelo = assenta([k[12], k[13], k[14]], [0, 1, 0], [k[12] + k[8], k[13], k[14] + k[10]]); }
    }
    atual = modelo;
    dica(semCamera ? 'Fixado, mas não leio o dedo: ' + semCamera + '. (Tocar na tela funciona.)'
      : `${grav.ativo ? '⏺ gravando ' + grav.resta() + ' s · ' : ''}Saiu: ${ultimas.join(' ') || '—'}${maos || fundo.ref ? '' : ' · tire a mão um instante'}${comMaos ? ' · mão vista' + (naFaixa ? ' (faixa)' : '') : maos ? ' · mão não vista' : ''}${angulo < ANGULO_MIN ? ' · celular muito baixo: levante-o para ver os dedos de cima' : ''}${verLeitura && maos ? ' · leitor ' + maos.delegate + ' · ' + Math.round(angulo) + '°' : ''}${verLeitura && camInfo ? ' · ' + camInfo : ''}${viraDecidida ? (virada ? ' · B' : ' · A') : ' · ajustando'}${mic ? '' : ' · sem microfone'}`);
  }
  if (!atual) return;
  for (const v of pose.views) {
    const vp = camada.getViewport(v);
    gl.viewport(vp.x, vp.y, vp.width, vp.height);
    desenha(mult(v.projectionMatrix, v.transform.inverse.matrix), atual, !fixado() ? (fantasma ? 0.3 : 0.5) : oclui() ? 0.92 : 0.62);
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
    if (new URLSearchParams(location.search).get('demo') === 'mao') {   // confere o recorte: um «dedo» falso entrando
      const px = new Uint8Array(gr.w * gr.h * 4).fill(255);
      if (!fundo.ref) fundo.captura(px.map((v, i) => (i % 4 === 3 ? 255 : 120)));
      for (let y = 60; y < gr.h; y++) for (let x = 110; x < 122; x++) px.set([220, 170, 140, 255], (y * gr.w + x) * 4);
      for (let i = 0; i < px.length; i += 4) if (px[i] === 255) px.set([120, 120, 120, 255], i);
      atualizaMao(px, t, true, null);
    }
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

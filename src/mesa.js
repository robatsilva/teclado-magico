// Teclado na mesa com a câmera parada (webcam): 4 cantos prendem o teclado à imagem; o toque sai
// do dedo que desce e para (e do som da batida), lido na imagem «vista de cima».
import { teclas } from './ar-geo.js?v=202612181404';
import { grade, pontaDoToque, teclaEm } from './ar-toque.js?v=202612181404';
import { matrizDosCantos, girada, cantosPadrao, mexeCantos } from './mesa-geo.js?v=202612181404';
import { LeitorGL } from './leitor-gl.js?v=202612181404';
import { Movimento, Gatilho, Fundo, soFrente } from './simples.js?v=202612181404';
import { Gravador } from './ar-grava.js?v=202612181404';
import { nomeDaTecla } from './rotulos-gl.js?v=202612181404';
import { achaPontas, Pontas, Cutuca, separaApontando } from './pontas.js?v=202612181404';
import { Synth } from './synth.js?v=202612181404';
import { startMic } from './audio-in.js?v=202612181404';
import { regiaoOuInteira, pedacoParaGrade, noMapa } from './plano.js?v=202612181404';
import { VERSAO } from './debug.js?v=202612181404';
import * as M from './metricas.js?v=202612181404';

const $ = (id) => document.getElementById(id);
const GUARDA = 'teclado-mesa-v1', QUANT = [8, 15, 22], NOMES = ['nl', 'nr', 'fr', 'fl'];
const salvo = (() => { try { return JSON.parse(localStorage.getItem(GUARDA)) || {}; } catch (_) { return {}; } })();
const cfg = { quant: 15, gira: false, cantos: null, soImagem: false, camera: '', sens: 3.5, ...salvo };
const guarda = () => { try { localStorage.setItem(GUARDA, JSON.stringify(cfg)); } catch (_) {} };

let ts, gr, G = null, video = null, stream = null, ctx = null, synth = null, mic = null;
let ultimaNota = -1e9;
const ultimas = [];   // nomes das últimas notas, para mostrar na faixa de cima
let foraTecl = false, quadroNovo = false, temVFC = false;
let matriz = null, toques = 0, verLeitura = false, ultimoQuadro = -1;
const pontas = new Pontas();
const mov = new Movimento(), gat = new Gatilho(), fundo = new Fundo(), grav = new Gravador();
let maos = null, comMaos = false, semMaoHa = 99, folga = 2;
const pontasMao = new Pontas({ levanta: 3, desce: 5, quieto: 1.5, subida: 5 }), cutuca = new Cutuca();
let apontando = false, regMesa = null;
let travado = false;      // só toca depois de «Travar teclado»; antes, é hora de posicionar
const apertadas = new Map(), pend = [], ultima = { som: -1e9, imagem: -1e9 };
const notas = [];
let alfaMao = null, temMao = false, quietoDesde = 0, cobertoDesde = 0, viaAtual = 'tela';

$('versao').textContent = 'Versão ' + VERSAO.slice(4);
const dica = (t) => { if ($('dica').textContent !== t) $('dica').textContent = t; };

function limpaLeitura() { pontasMao.limpa(); pontas.limpa(); mov.limpa(); gat.limpa(); fundo.limpa(); temMao = false; quietoDesde = 0; cobertoDesde = 0; }
function refaz() {
  ts = teclas(cfg.quant, cfg.quant === 22 ? 48 : 60); gr = grade(cfg.quant); apertadas.clear();
  if (!cfg.cantos) cfg.cantos = cantosPadrao(cfg.gira, video && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9);
  matriz = matrizDosCantos(cfg.cantos, cfg.quant);
  $('quantas').textContent = cfg.quant + ' teclas';
  limpaLeitura(); poeCantos(); guarda();
}
// Os cantos são guardados em fração da imagem da câmera; na tela virada aparecem do outro lado.
function poeCantos() {
  for (const n of NOMES) { const c = cfg.cantos[n], e = $('c-' + n); e.style.left = (cfg.gira ? 1 - c.x : c.x) * 100 + '%'; e.style.top = (cfg.gira ? 1 - c.y : c.y) * 100 + '%'; }
}
for (const n of NOMES) {
  const e = $('c-' + n);
  e.addEventListener('pointerdown', (ev) => { e.setPointerCapture(ev.pointerId); ev.preventDefault(); });
  e.addEventListener('pointermove', (ev) => {
    if (!e.hasPointerCapture(ev.pointerId)) return;
    const r = $('palco').getBoundingClientRect();
    let x = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height));
    if (cfg.gira) { x = 1 - x; y = 1 - y; }
    const antes = cfg.cantos[n]; cfg.cantos[n] = { x, y };
    if (!matrizDosCantos(cfg.cantos, cfg.quant)) { cfg.cantos[n] = antes; return; }     // não deixa «dobrar» o teclado
    matriz = matrizDosCantos(cfg.cantos, cfg.quant); limpaLeitura(); poeCantos();
  });
  e.addEventListener('pointerup', guarda);
}
// Tenta pôr os cantos novos; se o teclado «dobrar», fica como estava.
function poeTeclado(novos) {
  const m = matrizDosCantos(novos, cfg.quant); if (!m) return;
  cfg.cantos = novos; matriz = m; limpaLeitura(); poeCantos();
}
// Antes de travar, arrastar em qualquer lugar da imagem leva o teclado inteiro.
{
  const cv = $('tela'); let ant = null;
  cv.addEventListener('pointerdown', (ev) => { if (travado) return; cv.setPointerCapture(ev.pointerId); ant = { x: ev.clientX, y: ev.clientY }; });
  cv.addEventListener('pointermove', (ev) => {
    if (travado || !ant || !cv.hasPointerCapture(ev.pointerId)) return;
    const r = $('palco').getBoundingClientRect(), s = cfg.gira ? -1 : 1;
    poeTeclado(mexeCantos(cfg.cantos, s * (ev.clientX - ant.x) / r.width, s * (ev.clientY - ant.y) / r.height));
    ant = { x: ev.clientX, y: ev.clientY };
  });
  cv.addEventListener('pointerup', () => { ant = null; guarda(); });
}
function trava(sim) {
  travado = sim; $('palco').classList.toggle('sem', sim); $('travar').textContent = sim ? 'Mover teclado' : 'Travar teclado';
  $('menor').hidden = $('maior').hidden = $('padrao').hidden = sim; $('cantos').textContent = sim ? 'Mostrar cantos' : 'Esconder cantos';
  limpaLeitura();
}
// O palco ocupa o maior espaço possível da tela, no formato da imagem da câmera.
function ajustaPalco() {
  if (!video || !video.videoHeight) return;
  const a = video.videoWidth / video.videoHeight, W = innerWidth, H = innerHeight, w = Math.min(W, H * a);
  $('palco').style.width = Math.round(w) + 'px'; $('palco').style.height = Math.round(w / a) + 'px';
}
addEventListener('resize', ajustaPalco);

function toca(i, forca = 0.8) {
  if (i < 0) return;
  apertadas.set(i, performance.now() + 220); ultimaNota = performance.now();
  if (synth) synth.play(ts[i].midi, forca);
  M.evento({ nota: nomeDaTecla(ts, i), via: viaAtual, versao: VERSAO });
  grav.nota({ t: Math.round(performance.now()), i, midi: ts[i].midi, nome: nomeDaTecla(ts, i), via: viaAtual, camada: maos ? 'mao' : temMao ? 'recorte' : 'movimento' });
  ultimas.push(nomeDaTecla(ts, i)); if (ultimas.length > 8) ultimas.shift();
  notas.push({ t: performance.now(), i, midi: ts[i].midi, via: viaAtual }); if (notas.length > 500) notas.shift();
}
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
  import('./maos-topo.js?v=202612181404').then((m) => m.criaMaosTopo()).then((m) => { maos = m; }).catch(() => { maos = null; });
}
// Devolve true se o leitor de mãos está valendo neste quadro (e já tocou o que tinha de tocar).
function passoMaos(fonte, paraGrade, t, tocar) {
  if (!maos) return false;
  const t0 = performance.now();
  let d; try { d = maos.detecta(fonte, t, paraGrade); } catch (_) { maos = null; return false; }
  M.conta('quadros'); M.conta('msLeitor', performance.now() - t0); if (d.maos) M.conta('comMao'); M.ultimo('leitor', maos.delegate);
  if (d.maos) M.evento({ p: d.pontas.map((p) => p.id.slice(-2) + ':' + Math.round(p.x) + '/' + p.y.toFixed(1) + '/' + (p.y - p.by).toFixed(1)).join(' ') }); M.foto(maos.imagem);
  if (d.maos) semMaoHa = 0; else semMaoHa++;
  grav.anota(d.pontas.map((p) => p.id.slice(-2) + ':' + Math.round(p.x) + '/' + p.y.toFixed(1) + '/' + (p.y - p.by).toFixed(1)).join(' '));
  const vale = semMaoHa < 10;
  if (vale !== comMaos) { comMaos = vale; pontasMao.limpa(); cutuca.limpa(); }
  // Recorte da mão pelo esqueleto (não pela cor): segura o último por 3 quadros se a mão piscar.
  if (d.maos || semMaoHa >= 3) G.sobeMascara(maos.mascara(d.esq, gr.w, gr.h), gr);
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
  if (cfg.soImagem || (synth && synth.isSelf(o.t, 60)) || performance.now() - ultimaNota < 380) return;   // não ouve a própria nota
  M.evento({ som: Math.round(o.t) });
  grav.som(o.t); pend.push({ ...o, received: performance.now() }); resolveSom();
}

function atualizaMao(px, t, r) {
  const n = gr.w * gr.h;
  if (!alfaMao || alfaMao.length !== n) alfaMao = new Uint8Array(n);
  if (!fundo.ref) {
    let mexe = 0; if (r) for (let i = 0; i < r.res.length; i += 3) if (r.res[i]) mexe++;
    quietoDesde = r && mexe < 4 ? quietoDesde || t : 0;
    if (quietoDesde && t - quietoDesde > 700) fundo.captura(px);
    temMao = false; return;
  }
  const cob = fundo.frente(px, alfaMao, gr.mapa, gr.w);
  if (r) soFrente(r.res, alfaMao, gr.w);      // sombra e reflexo não contam como dedo
  for (let i = 0, j = 3; i < n; i++, j += 4) if (!px[j]) alfaMao[i] = 0;
  cobertoDesde = cob > 0.6 ? cobertoDesde || t : 0;
  if (cobertoDesde && t - cobertoDesde > 1500) { fundo.limpa(); temMao = false; quietoDesde = 0; return; }
  G.sobeMascara(alfaMao, gr); temMao = cob <= 0.6;
}

function passo() {
  requestAnimationFrame(passo);
  if (!video || video.readyState < 2 || !video.videoWidth) return;
  // Só lê quando a câmera entrega um quadro novo (a tela redesenha mais vezes que a câmera filma).
  const t = performance.now(), novo = temVFC ? quadroNovo : video.currentTime !== ultimoQuadro;
  quadroNovo = false;
  if (novo) {
    ultimoQuadro = video.currentTime;
    G.sobeVideo(video);
    if (matriz) {
      const r0 = G.le(matriz, gr);
      grav.quadro(r0.g, gr.w, gr.h, t, false, r0.fora, r0.px);
      if (grav.n && !grav.ativo && !salvando) salvaGravacao();
      foraTecl = r0.fora > 0.5;
      if (foraTecl) { mov.limpa(); gat.limpa(); temMao = false; }
      else if (maos && passoMaos({ video, regiao: (regMesa = regiaoOuInteira(matriz, gr)) }, pedacoParaGrade(matriz, gr, regMesa), t, travado)) { /* leitor de mãos: acha a mão na imagem inteira e só ele toca */ }
      else if (travado) {
        const r = mov.poe(r0.g, t, gr.w, gr.mapa);
        atualizaMao(r0.px, t, r);
        // Com a mesa vazia aprendida, segue a ponta de cada dedo (mais certo). Sem ela, vale o movimento.
        let ev = null;
        if ((folga = 2) && temMao) { for (const b of pontas.passo(achaPontas(alfaMao, gr.w, gr.h, gr.mapa), t)) tocaPonta(b); }
        else { pontas.limpa(); ev = gat.passo(r, gr.mapa, gr.w); }
        if (ev) tocaDedo(ev.t, 'imagem', Math.min(1, Math.max(0.45, 0.45 + ev.forca * 6)), ev.t - 140, ev.t + 10);
      }
    }
    resolveSom();
  }
  const oclui = maos ? comMaos : temMao;      // com o leitor de mãos, o recorte vem do esqueleto da mão
  const set = new Set(); for (const [i, ate] of apertadas) { if (ate > t) set.add(i); else apertadas.delete(i); }
  G.fundo(cfg.gira);
  if (matriz) G.teclado(cfg.gira ? girada(matriz) : matriz, ts, set, oclui ? 0.92 : 0.6, gr, oclui);
  if (verLeitura) G.miniatura();
  dica(foraTecl ? 'Mais da metade do teclado está fora da imagem: arraste o teclado para dentro.' : !travado ? 'Câmera parada vendo a mesa de cima. Arraste o teclado para onde as mãos vão ficar, acerte o tamanho (tecla da largura de um dedo) e toque em «Travar teclado».' : `${grav.ativo ? '⏺ gravando ' + grav.resta() + ' s · ' : ''}Saiu: ${ultimas.join(' ') || '—'}${maos || fundo.ref ? '' : ' · tire as mãos do teclado um instante'}${mic || cfg.soImagem ? '' : ' · sem microfone'}${verLeitura && maos ? ' · leitor ' + maos.delegate : ''}${comMaos ? ' · mão vista' : maos ? ' · mão não vista' : ''}`);
}

let salvando = false;
async function salvaGravacao() {
  salvando = true; $('gravar').textContent = '⏺ Gravar teste';
  try {
    const arq = await grav.arquivo(), a = document.createElement('a');
    a.href = URL.createObjectURL(arq); a.download = arq.name; a.click();
    grav.n = 0; grav.q = [];
  } catch (_) {}
  salvando = false;
}

async function abreCamera() {
  if (stream) stream.getTracks().forEach((x) => x.stop());
  const v = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
  if (cfg.camera) v.deviceId = { exact: cfg.camera };
  try { stream = await navigator.mediaDevices.getUserMedia({ video: v }); }
  catch (e) { if (!cfg.camera) throw e; cfg.camera = ''; delete v.deviceId; stream = await navigator.mediaDevices.getUserMedia({ video: v }); }
  video.srcObject = stream; await video.play();
  if (video.requestVideoFrameCallback && !temVFC) { temVFC = true; const marca = () => { quadroNovo = true; video.requestVideoFrameCallback(marca); }; video.requestVideoFrameCallback(marca); }
  const cv = $('tela'); cv.width = video.videoWidth; cv.height = video.videoHeight;
  // Câmera da frente (celular de frente para a pessoa): vira a imagem para ela se ver como num espelho de mesa.
  const frente = stream.getVideoTracks()[0].getSettings().facingMode === 'user';
  if (cfg.frente !== frente) { if (frente || cfg.frente !== undefined) { cfg.gira = frente; cfg.cantos = null; } cfg.frente = frente; }
  ajustaPalco();
  limpaLeitura();
}
async function listaCameras() {
  const sel = $('camera'), ds = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
  sel.textContent = '';
  const atual = stream && stream.getVideoTracks()[0].getSettings().deviceId;
  ds.forEach((d, i) => { const o = document.createElement('option'); o.value = d.deviceId; o.textContent = d.label || 'Câmera ' + (i + 1); o.selected = d.deviceId === atual; sel.appendChild(o); });
  sel.hidden = ds.length < 2;
}

async function comeca() {
  const st = $('startStatus');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { st.textContent = 'Este navegador não libera a câmera.'; return; }
  try {
    $('startBtn').disabled = true; st.textContent = 'Abrindo a câmera…';
    try { ctx = new AudioContext({ latencyHint: 'interactive' }); synth = new Synth(ctx); synth.preset = 'piano'; } catch (_) {}
    video = $('video');
    await abreCamera();
    G = new LeitorGL($('tela'));
    refaz();
    $('start').hidden = true; $('cena').hidden = false;
    listaCameras().catch(() => {});
    if (ctx) startMic(ctx, { onOnset: ouviu, onLevel: () => {} }).then((m) => { mic = m; mic.setSensitivity(cfg.sens); }).catch(() => {});
    carregaMaos();
    requestAnimationFrame(passo);
  } catch (e) { $('startBtn').disabled = false; st.textContent = 'Não consegui abrir a câmera: ' + e.message; }
}

const muda = (d) => { cfg.quant = QUANT[Math.max(0, Math.min(QUANT.length - 1, QUANT.indexOf(cfg.quant) + d))]; refaz(); };
$('menos').addEventListener('click', () => muda(-1));
$('mais').addEventListener('click', () => muda(1));
$('girar').addEventListener('click', () => { cfg.gira = !cfg.gira; cfg.cantos = null; refaz(); });
$('padrao').addEventListener('click', () => { cfg.cantos = null; refaz(); });
$('cantos').addEventListener('click', () => { const s = $('palco').classList.toggle('sem'); $('cantos').textContent = s ? 'Mostrar cantos' : 'Esconder cantos'; });
$('travar').addEventListener('click', () => trava(!travado));
$('menor').addEventListener('click', () => { poeTeclado(mexeCantos(cfg.cantos, 0, 0, 1 / 1.08)); guarda(); });
$('maior').addEventListener('click', () => { poeTeclado(mexeCantos(cfg.cantos, 0, 0, 1.08)); guarda(); });
$('ajustes').addEventListener('click', () => { $('mais-ajustes').hidden = !$('mais-ajustes').hidden; });
// Controle: para a direita ouve batida mais fraca (limiar menor).
$('sens').value = 10 - cfg.sens;
$('sens').addEventListener('input', (e) => { cfg.sens = 10 - e.target.value; if (mic) mic.setSensitivity(cfg.sens); guarda(); });
$('soImagem').checked = cfg.soImagem;
$('soImagem').addEventListener('change', (e) => { cfg.soImagem = e.target.checked; guarda(); });
$('ver').addEventListener('click', () => { verLeitura = !verLeitura; });
$('gravar').addEventListener('click', () => {
  if (grav.ativo) grav.para(); else { grav.comeca({ versao: VERSAO, quant: cfg.quant, modo: 'mesa', sens: cfg.sens, ua: navigator.userAgent }); $('gravar').textContent = '⏹ Parar e salvar'; }
});
$('camera').addEventListener('change', async (e) => { cfg.camera = e.target.value; guarda(); try { await abreCamera(); refaz(); } catch (_) {} });
$('tela').addEventListener('pointerdown', () => { if (ctx && ctx.state !== 'running') ctx.resume(); });
$('startBtn').addEventListener('click', comeca);
window.__mesa = { cfg, refaz, trava, notas, get toques() { return toques; }, grav };   // para os ensaios automáticos

// Medidas ao vivo para quem está ajustando o leitor: só liga quando a página é aberta pelo servidor
// do PC na rede de casa (endereço local) com ?m=código. No site publicado não manda nada a ninguém.
const cod = new URLSearchParams(location.search).get('m');
export const ligada = !!cod && /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname);
let cont = {}, ult = {}, fila = [], ultFoto = 0, tela = null, mandando = false;

export function conta(nome, v = 1) { if (ligada) cont[nome] = (cont[nome] || 0) + v; }
export function ultimo(nome, valor) { if (ligada) ult[nome] = valor; }
export function evento(o) { if (ligada) fila.push({ t: Math.round(performance.now()), ...o }); }
// Manda (no máximo 1 a cada 2 s) uma cópia pequena da imagem que o leitor de mãos recebeu.
export function foto(fonte) {
  const agora = performance.now();
  if (!ligada || !fonte || agora - ultFoto < 2000) return;
  ultFoto = agora;
  try {
    const w = fonte.videoWidth || fonte.width, h = fonte.videoHeight || fonte.height, s = Math.min(1, 480 / Math.max(w, h));
    tela = tela || document.createElement('canvas'); tela.width = Math.round(w * s); tela.height = Math.round(h * s);
    tela.getContext('2d').drawImage(fonte, 0, 0, tela.width, tela.height);
    tela.toBlob((b) => { if (b) fetch('/quadro?m=' + encodeURIComponent(cod), { method: 'POST', body: b, headers: { 'content-type': 'image/jpeg' } }).catch(() => {}); }, 'image/jpeg', 0.7);
  } catch (_) {}
}
if (ligada) {
  addEventListener('error', (e) => evento({ erro: String(e.message || e).slice(0, 300), onde: (e.filename || '').split('/').pop() + ':' + e.lineno }));
  addEventListener('unhandledrejection', (e) => evento({ erro: 'promessa: ' + String(e.reason && e.reason.message || e.reason).slice(0, 300) }));
  evento({ inicio: location.pathname, ua: navigator.userAgent });
  setInterval(() => {
    if (Object.keys(cont).length || Object.keys(ult).length) fila.push({ t: Math.round(performance.now()), cont, ult });
    cont = {}; ult = {};
    if (!fila.length || mandando) return;
    const lote = fila.splice(0, 200); mandando = true;
    fetch('/metricas?m=' + encodeURIComponent(cod), { method: 'POST', body: JSON.stringify(lote), headers: { 'content-type': 'application/json' }, keepalive: true })
      .catch(() => {}).finally(() => { mandando = false; });
  }, 500);
}

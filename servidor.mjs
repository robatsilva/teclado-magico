// Serve a POC: http://localhost:8010 (webcam deste PC) e https://IP-do-PC:8443 (celular no mesmo Wi-Fi).
// A câmera do celular só abre em https, por isso o certificado caseiro (o navegador avisa; é esperado).
import http from 'node:http';
import https from 'node:https';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { networkInterfaces, homedir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('.', import.meta.url));
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.task': 'application/octet-stream' };
const LIBERADO = /^(index\.html|ar\.html|mesa\.html|style\.css|ar\.css|mesa\.css|(src|vendor|models)\/[\w./-]+)$/;   // só o app; nada mais da pasta

// Medidas ao vivo (só pela rede de casa, com o código sorteado ao ligar): a página manda números e,
// de vez em quando, a imagem que o leitor de mãos recebeu. Fica fora do OneDrive e do repositório.
const COD = process.env.COD || String(Math.floor(1000 + Math.random() * 9000));
const PASTA = join(homedir(), '.teclado-ar', 'metricas');
let nFoto = 0;
function recebe(req, res, u) {
  if (u.searchParams.get('m') !== COD) { res.writeHead(403); return res.end(); }
  const foto = u.pathname === '/quadro', max = foto ? 400e3 : 200e3, partes = []; let tam = 0;
  req.on('data', (c) => { tam += c.length; if (tam > max) req.destroy(); else partes.push(c); });
  req.on('end', () => {
    try {
      mkdirSync(PASTA, { recursive: true });
      const corpo = Buffer.concat(partes);
      if (foto) { writeFileSync(join(PASTA, `quadro-${String(nFoto++ % 40).padStart(2, '0')}.jpg`), corpo); writeFileSync(join(PASTA, 'quadro.jpg'), corpo); }
      else for (const l of JSON.parse(corpo.toString('utf8'))) appendFileSync(join(PASTA, 'metricas.jsonl'), JSON.stringify({ h: new Date().toISOString().slice(11, 23), ...l }) + '\n');
      res.writeHead(204); res.end();
    } catch { res.writeHead(400); res.end(); }
  });
}

async function atender(req, res) {
  if (req.method === 'POST') {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/metricas' || u.pathname === '/quadro') return recebe(req, res, u);
    res.writeHead(404); return res.end();
  }
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html'; } catch { p = ''; }
  if (!LIBERADO.test(p) || p.includes('..')) { res.writeHead(404); return res.end('nao encontrado'); }
  try {
    const corpo = await readFile(join(raiz, p));
    res.writeHead(200, { 'content-type': TIPOS[extname(p)] || 'application/octet-stream', 'cache-control': /^(vendor|models)\//.test(p) ? 'max-age=86400' : 'no-store' });
    res.end(corpo);
  } catch { res.writeHead(404); res.end('nao encontrado'); }
}

const portaPc = +process.env.PORTA || 8010;
http.createServer(atender).listen(portaPc, '127.0.0.1', () => console.log(`Neste PC:    http://localhost:${portaPc}`));

if (!process.argv.includes('--so-pc')) {
  const ips = Object.entries(networkInterfaces()).filter(([n]) => !/vEthernet|WSL|Docker|VirtualBox/i.test(n))
    .flatMap(([, l]) => l).filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.')).map((i) => i.address);
  // Fora do OneDrive: a chave não deve ser sincronizada.
  const dir = join(homedir(), '.teclado-ar');
  const key = join(dir, 'key.pem'), cert = join(dir, 'cert.pem');
  if (!existsSync(cert)) {
    mkdirSync(dir, { recursive: true });
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365', '-keyout', key, '-out', cert, '-subj', '/CN=teclado-ar', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore', env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
  }
  https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, atender).listen(8443, () => ips.forEach((ip) => console.log(`No celular:  https://${ip}:8443   (com medidas ao vivo: https://${ip}:8443/ar.html?m=${COD})`)));
}

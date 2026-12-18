// Carimba a versão em todos os endereços de código, para o celular nunca misturar arquivos
// novos com antigos guardados pelo navegador. Uso: node tools/carimba.mjs  (antes de publicar)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
const raiz = new URL('..', import.meta.url);
const d = new Date(), p = (n) => String(n).padStart(2, '0');
const v = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`;
const arquivos = ['index.html', 'ar.html', 'mesa.html', ...readdirSync(new URL('src/', raiz)).filter((f) => f.endsWith('.js')).map((f) => `src/${f}`)];
for (const f of arquivos) {
  const url = new URL(f, raiz);
  let s = readFileSync(url, 'utf8');
  s = s.replace(/(['"])(\.\/[\w./-]+\.(?:js|css))(\?v=\d+)?\1/g, (_, q, caminho) => `${q}${caminho}?v=${v}${q}`);
  s = s.replace(/(export const VERSAO = ')\d*(';)/, `$1${v}$2`);
  writeFileSync(url, s);
}
console.log('versão', v);

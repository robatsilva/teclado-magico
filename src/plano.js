// Caminho de volta da leitura: de um ponto da imagem da câmera para o ponto da mesa (plano do
// teclado) que aparece ali. Serve para achar a mão na imagem inteira e só depois saber a tecla.

// m: matriz 4×4 (em colunas) que leva o ponto (x, 0, z) do teclado para a tela (−1…1).
// Devolve a função (nx, ny) → { x, z } ou null (ponto atrás da câmera).
export function telaParaPlano(m) {
  const a = m[0], b = m[8], c = m[12], d = m[1], e = m[9], f = m[13], g = m[3], h = m[11], i = m[15];
  const A = e * i - f * h, B = c * h - b * i, C = b * f - c * e, D = f * g - d * i, E = a * i - c * g, F = c * d - a * f, G = d * h - e * g, H = b * g - a * h, I = a * e - b * d;
  if (!(Math.abs(a * A + b * D + c * G) > 1e-12)) return () => null;
  return (nx, ny) => {
    const X = A * nx + B * ny + C, Z = D * nx + E * ny + F, W = G * nx + H * ny + I;
    if (!(Math.abs(W) > 1e-9)) return null;
    const x = X / W, z = Z / W;
    return g * x + h * z + i > 0 ? { x, z } : null;
  };
}

// Ponto da imagem (0…1, linha 0 em cima) → ponto da grade de leitura (pode cair fora dela).
export function imagemParaGrade(m, gr) {
  const volta = telaParaPlano(m);
  return (lx, ly) => {
    const p = volta(2 * lx - 1, 1 - 2 * ly);
    return p ? { x: (p.x - gr.x0) / (gr.x1 - gr.x0) * gr.w - 0.5, y: (p.z - gr.z0) / (gr.z1 - gr.z0) * gr.h - 0.5 } : null;
  };
}

// Valor do mapa (u ou v) no ponto da grade; NaN se o ponto caiu fora.
export function noMapa(mapa, gr, p) {
  const x = Math.round(p.x), y = Math.round(p.y);
  return x >= 0 && x < gr.w && y >= 0 && y < gr.h ? mapa[y * gr.w + x] : NaN;
}

const DEDOS = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]], PALMA = [0, 1, 5, 9, 13, 17];
// Desenha o «esqueleto» das mãos (21 pontos cada, já na grade) engrossado: é o recorte que deixa
// a mão na frente do teclado. c: contexto 2D de um canvas w×h.
export function desenhaEsqueleto(c, maos, w, h) {
  c.clearRect(0, 0, w, h); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = '#fff';
  for (const g of maos) {
    if (!g || g.some((p) => !p)) continue;
    c.lineWidth = Math.min(60, Math.max(5, 0.3 * Math.hypot(g[5].x - g[17].x, g[5].y - g[17].y)));
    c.beginPath(); PALMA.forEach((j, k) => (k ? c.lineTo(g[j].x + 0.5, g[j].y + 0.5) : c.moveTo(g[j].x + 0.5, g[j].y + 0.5))); c.closePath(); c.fill(); c.stroke();
    for (const d of DEDOS) { c.beginPath(); d.forEach((j, k) => (k ? c.lineTo(g[j].x + 0.5, g[j].y + 0.5) : c.moveTo(g[j].x + 0.5, g[j].y + 0.5))); c.stroke(); }
  }
}

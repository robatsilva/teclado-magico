// Draws the mirrored camera image, the keyboard in perspective, fingertips and key presses.
import { TIPS } from './tracks.js?v=202612181026';
import { aplica } from './estabiliza.js?v=202612181026';

const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const PALM = [0, 1, 5, 9, 13, 17];
const FINGER_COLORS = ['#ffb347', '#7fdbff', '#a0f07a', '#ff85c0', '#c9a0ff'];

export class Renderer {
  constructor(canvas, video) {
    this.canvas = canvas;
    this.video = video;
    this.ctx = canvas.getContext('2d');
    this.pressed = new Map();   // key → {t, vel}
    this.target = null;         // key highlighted by the accuracy test
    this.dragging = null;
    this.mirror = true;
    this.mask = document.createElement('canvas');   // recorte da mão
  }

  press(key, vel = 0.8) { this.pressed.set(key, { t: performance.now(), vel }); }

  draw({ hands, keyboard, showHands = true, placing = null, flash = 0, T = null, frente = null, alfaTeclas = 1 }) {
    const { canvas, video, ctx } = this;
    const W = video.videoWidth, H = video.videoHeight;
    if (!W) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.save();
    if (this.mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, 0, 0, W, H);
    ctx.restore();

    // Mãos e teclado vivem na posição de referência; T leva os dois para a imagem de agora.
    const esc = T ? Math.hypot(T.a, T.b) : 1;
    const naTela = T ? hands.map((h) => ({ ...h, scale: h.scale * esc, pts: h.pts.map((p) => aplica(T, p)) })) : hands;
    if (keyboard.quad) {
      ctx.save();
      if (T) ctx.transform(T.a, T.b, -T.b, T.a, T.tx, T.ty);
      ctx.globalAlpha = alfaTeclas;
      this.drawKeyboard(keyboard, hands);
      ctx.restore();
      this.drawRealHands(naTela, W, H);
      if (frente) this.drawFrente(frente, W, H);   // a mão de verdade passa por cima das teclas
    }
    if (placing) this.drawPlacing(placing);
    if (showHands) this.drawHands(naTela);
    if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${0.25 * flash})`; ctx.fillRect(0, 0, W, H); }
  }

  drawKeyboard(kb, hands) {
    const ctx = this.ctx, n = kb.count, now = performance.now();
    const hover = new Set();
    for (const h of hands) for (const i of TIPS) { const k = kb.keyAt(h.pts[i].x, h.pts[i].y); if (k != null) hover.add(k); }
    const unit = Math.hypot(kb.quad.nr.x - kb.quad.nl.x, kb.quad.nr.y - kb.quad.nl.y) / n;
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n, g = 0.06 / n;
      const p = this.pressed.get(i);
      const age = p ? (now - p.t) / 350 : 1;
      const press = Math.max(0, 1 - age);
      const sink = press * 0.04;
      const poly = [kb.point(u0 + g, sink), kb.point(u1 - g, sink), kb.point(u1 - g, 1), kb.point(u0 + g, 1)];
      ctx.beginPath(); poly.forEach((q, j) => (j ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath();
      const base = this.target === i ? 'rgba(255,214,90,0.92)' : hover.has(i) ? 'rgba(214,240,255,0.92)' : 'rgba(250,250,246,0.82)';
      ctx.fillStyle = base; ctx.fill();
      if (press > 0) {
        ctx.save();
        ctx.shadowColor = '#7fe3ff'; ctx.shadowBlur = 30 * press;
        ctx.fillStyle = `rgba(70,190,255,${0.9 * press})`; ctx.fill();
        ctx.restore();
      } else if (p && age > 3) this.pressed.delete(i);
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(20,24,32,0.75)'; ctx.stroke();
      // Nome da nota na ponta da tecla; se a ponta sai da imagem, sobe até caber.
      let c = kb.point((u0 + u1) / 2, 0.82);
      for (let v = 0.74; v > 0.3 && (c.y > this.canvas.height - 24 || c.y < 24); v -= 0.08) c = kb.point((u0 + u1) / 2, v);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.font = `600 ${Math.max(14, Math.min(40, unit * 0.38))}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(kb.label(i), c.x, c.y);
    }
    // Playing line.
    const a = kb.point(0, 0.5), b = kb.point(1, 0.5);
    ctx.setLineDash([6, 6]); ctx.strokeStyle = 'rgba(20,24,32,0.25)';
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
    if (this.showHandles) {
      for (const [, q] of kb.corners()) {
        ctx.beginPath(); ctx.arc(q.x, q.y, 14, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,214,90,0.9)'; ctx.fill();
      }
    }
  }

  // Recorta a mão do vídeo (ossos engrossados + palma) e cola por cima das teclas.
  drawRealHands(hands, W, H) {
    if (!hands.length) return;
    const m = this.mask, c = m.getContext('2d');
    if (m.width !== W || m.height !== H) { m.width = W; m.height = H; }
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, H);
    c.strokeStyle = c.fillStyle = '#000'; c.lineCap = c.lineJoin = 'round';
    for (const h of hands) {
      const p = h.pts;
      for (const f of FINGERS) {
        c.lineWidth = h.scale * (f[0] === 1 ? 0.30 : 0.25);
        c.beginPath(); f.forEach((i, j) => (j ? c.lineTo(p[i].x, p[i].y) : c.moveTo(p[i].x, p[i].y))); c.stroke();
      }
      c.lineWidth = h.scale * 0.28;
      c.beginPath(); PALM.forEach((i, j) => (j ? c.lineTo(p[i].x, p[i].y) : c.moveTo(p[i].x, p[i].y)));
      c.closePath(); c.fill(); c.stroke();
    }
    c.globalCompositeOperation = 'source-in';
    c.save(); if (this.mirror) { c.translate(W, 0); c.scale(-1, 1); } c.drawImage(this.video, 0, 0, W, H); c.restore();
    this.ctx.drawImage(m, 0, 0);
  }

  // Modo simples: 'frente' é uma máscara pequena (alfa) do que está sobre a mesa; cola o vídeo
  // dessas regiões por cima das teclas, então a mão ou o objeto aparece por cima delas.
  drawFrente(frente, W, H) {
    const m = this.mask, c = m.getContext('2d');
    if (m.width !== W || m.height !== H) { m.width = W; m.height = H; }
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, W, H);
    c.imageSmoothingEnabled = true;
    c.drawImage(frente, 0, 0, W, H);
    c.globalCompositeOperation = 'source-in';
    c.save(); if (this.mirror) { c.translate(W, 0); c.scale(-1, 1); } c.drawImage(this.video, 0, 0, W, H); c.restore();
    this.ctx.drawImage(m, 0, 0);
  }

  drawHands(hands) {
    const ctx = this.ctx;
    for (const h of hands) {
      TIPS.forEach((i, f) => {
        const p = h.pts[i];
        ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
        ctx.fillStyle = FINGER_COLORS[f]; ctx.fill();
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.stroke();
      });
    }
  }

  drawPlacing({ progress, quad }) {
    const ctx = this.ctx;
    if (quad) {
      ctx.beginPath();
      [quad.nl, quad.nr, quad.fr, quad.fl].forEach((q, j) => (j ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
      ctx.closePath();
      ctx.fillStyle = `rgba(255,214,90,${0.15 + 0.35 * progress})`; ctx.fill();
      ctx.strokeStyle = '#ffd65a'; ctx.lineWidth = 3; ctx.stroke();
    }
  }

  // CSS pixel → canvas pixel (canvas is letterboxed with object-fit: contain).
  toCanvas(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    const s = Math.min(r.width / this.canvas.width, r.height / this.canvas.height);
    const ox = r.left + (r.width - this.canvas.width * s) / 2, oy = r.top + (r.height - this.canvas.height * s) / 2;
    return { x: (clientX - ox) / s, y: (clientY - oy) / s, s };
  }
}

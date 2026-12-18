// Desenho e leitura em WebGL, comuns à webcam parada: teclado por cima da imagem, imagem da
// câmera «desentortada» para o plano do teclado e recorte da mão.
import { malha } from './ar-geo.js?v=202612181307';
import { Rotulos } from './rotulos-gl.js?v=202612181307';

export class LeitorGL {
  constructor(canvas, opcoes = {}) {
    const gl = this.gl = canvas.getContext('webgl', { alpha: false, antialias: true, ...opcoes });
    if (!gl) throw new Error('este navegador não tem WebGL');
    const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const faz = (v, f, nomes) => {
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const l = {}; for (const n of nomes) l[n] = n.length === 1 && 'pcq'.includes(n) ? gl.getAttribLocation(p, n) : gl.getUniformLocation(p, n);
      return { p, l };
    };
    // Teclado: onde a máscara diz que há mão, não desenha (a mão fica na frente).
    this.tecl = faz('attribute vec3 p; attribute vec4 c; uniform mat4 m; uniform vec4 ret; varying vec4 v; varying vec2 k; void main(){ v = c; k = vec2((p.x - ret.x) / (ret.z - ret.x), (p.z - ret.y) / (ret.w - ret.y)); gl_Position = m * vec4(p, 1.0); }',
      'precision mediump float; varying vec4 v; varying vec2 k; uniform float a; uniform float usa; uniform sampler2D masc; void main(){ float f = v.a * a; if (usa > 0.5) f *= 1.0 - texture2D(masc, k).a; gl_FragColor = vec4(v.rgb * f, f); }',
      ['p', 'c', 'm', 'ret', 'a', 'usa', 'masc']);
    // Leitura: cada ponto do retângulo da mesa busca a sua cor na imagem da câmera.
    this.leit = faz('attribute vec2 q; uniform vec4 ret; uniform mat4 pvm; varying vec4 c; void main(){ c = pvm * vec4(mix(ret.x, ret.z, q.x), 0.0, mix(ret.y, ret.w, q.y), 1.0); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }',
      'precision highp float; varying vec4 c; uniform sampler2D tex; void main(){ if (c.w <= 0.0) { gl_FragColor = vec4(0.0); return; } vec2 uv = c.xy / c.w * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; } gl_FragColor = vec4(texture2D(tex, uv).rgb, 1.0); }',
      ['q', 'ret', 'pvm', 'tex']);
    // Imagem simples num retângulo da tela (vídeo de fundo e miniatura da leitura).
    this.img = faz('attribute vec2 q; uniform vec4 onde; uniform vec2 inv; varying vec2 u; void main(){ u = mix(q, 1.0 - q, inv); gl_Position = vec4(mix(onde.x, onde.z, q.x), mix(onde.y, onde.w, q.y), 0.0, 1.0); }',
      'precision mediump float; varying vec2 u; uniform sampler2D tex; void main(){ gl_FragColor = vec4(texture2D(tex, u).rgb, 1.0); }',
      ['q', 'onde', 'inv', 'tex']);
    this.quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), gl.STATIC_DRAW);
    this.bufP = gl.createBuffer(); this.bufC = gl.createBuffer();
    this.video = this.novaTex(); this.masc = this.novaTex(); this.temMasc = false;
    this.rotulos = new Rotulos(gl);
    this.alvo = null; this.alvoTex = null; this.w = 0; this.h = 0; this.px = null;
  }
  novaTex() {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  // Copia o quadro do vídeo (ou de um canvas) para a placa de vídeo, com a linha 0 embaixo.
  sobeVideo(fonte) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.video); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fonte); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }
  sobeMascara(alfa, gr) {
    const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.masc); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, gr.w, gr.h, 0, gl.ALPHA, gl.UNSIGNED_BYTE, alfa); this.temMasc = true;
  }
  quadro(prog) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.quad); gl.enableVertexAttribArray(prog.l.q); gl.vertexAttribPointer(prog.l.q, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLES, 0, 6); }
  // Lê o plano do teclado: { g (cinza), px (RGBA), fora (fração do teclado sem imagem) }.
  le(pvm, gr) {
    const gl = this.gl, L = this.leit;
    if (this.w !== gr.w || this.h !== gr.h) {
      this.w = gr.w; this.h = gr.h; this.px = new Uint8Array(gr.w * gr.h * 4);
      this.alvoTex = this.novaTex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gr.w, gr.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.alvo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.alvo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.alvoTex, 0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.alvo); gl.viewport(0, 0, gr.w, gr.h);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(L.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.video); gl.uniform1i(L.l.tex, 0);
    gl.uniform4f(L.l.ret, gr.x0, gr.z0, gr.x1, gr.z1); gl.uniformMatrix4fv(L.l.pvm, false, pvm);
    this.quadro(L);
    gl.readPixels(0, 0, gr.w, gr.h, gl.RGBA, gl.UNSIGNED_BYTE, this.px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const px = this.px, g = new Uint8Array(gr.w * gr.h), mv = gr.mapa.v; let fora = 0, tot = 0;
    for (let i = 0, j = 0; i < g.length; i++, j += 4) {
      g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
      if (mv[i] >= 0 && mv[i] <= 1) { tot++; if (!px[j + 3]) fora++; }
    }
    return { g, px, fora: fora / Math.max(1, tot) };
  }
  // Fundo: o vídeo na tela inteira (gira = virado 180°).
  fundo(gira) {
    const gl = this.gl, I = this.img; gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(I.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.video); gl.uniform1i(I.l.tex, 0);
    gl.uniform4f(I.l.onde, -1, -1, 1, 1); gl.uniform2f(I.l.inv, gira ? 1 : 0, gira ? 1 : 0);
    this.quadro(I);
  }
  // Miniatura do que o leitor vê (canto de cima, à esquerda).
  miniatura() {
    if (!this.alvoTex) return;
    const gl = this.gl, I = this.img, a = (gl.drawingBufferWidth / gl.drawingBufferHeight) * (this.h / this.w) * 0.7;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(I.p);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.alvoTex); gl.uniform1i(I.l.tex, 0);
    gl.uniform4f(I.l.onde, -0.97, 0.97 - a, -0.27, 0.97); gl.uniform2f(I.l.inv, 0, 1);
    this.quadro(I);
  }
  // Teclado por cima. m = matriz teclado → tela; usaMao = recorta onde a máscara marca.
  teclado(m, ts, apertadas, alfa, gr, usaMao) {
    const gl = this.gl, T = this.tecl, g = malha(ts, apertadas);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(T.p); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufP); gl.bufferData(gl.ARRAY_BUFFER, g.pos, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(T.l.p); gl.vertexAttribPointer(T.l.p, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufC); gl.bufferData(gl.ARRAY_BUFFER, g.cor, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(T.l.c); gl.vertexAttribPointer(T.l.c, 4, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(T.l.m, false, m); gl.uniform1f(T.l.a, alfa);
    const usa = !!(usaMao && this.temMasc);
    gl.uniform1f(T.l.usa, usa ? 1 : 0); gl.uniform4f(T.l.ret, gr.x0, gr.z0, gr.x1, gr.z1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, usa ? this.masc : null); gl.uniform1i(T.l.masc, 0);
    gl.drawArrays(gl.TRIANGLES, 0, g.n);
    gl.disableVertexAttribArray(T.l.c);
    this.rotulos.desenha(m, ts, gr, usa ? this.masc : null);
  }
}

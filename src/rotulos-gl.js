// Nome das notas escrito nas teclas brancas (Dó, Ré… e Dó2, Ré2… na oitava seguinte).
import { LARG, COMP, NOMES } from './ar-geo.js?v=202612181304';

export function nomeDaTecla(ts, i) {
  const brancas = ts.filter((k) => !k.preta), base = brancas[0].midi, k = ts[i];
  const oit = Math.floor((k.midi - base) / 12), n = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'][k.midi % 12];
  return n + (oit > 0 ? oit + 1 : '');
}

export class Rotulos {
  constructor(gl) {
    this.gl = gl; this.n = 0; this.base = -1;
    const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = this.p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, 'attribute vec3 p; attribute vec2 t; uniform mat4 m; uniform vec4 ret; varying vec2 u; varying vec2 k; void main(){ u = t; k = vec2((p.x - ret.x) / (ret.z - ret.x), (p.z - ret.y) / (ret.w - ret.y)); gl_Position = m * vec4(p, 1.0); }'));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 u; varying vec2 k; uniform float usa; uniform sampler2D tex; uniform sampler2D masc; void main(){ float f = texture2D(tex, u).a * 0.85; if (usa > 0.5) f *= 1.0 - texture2D(masc, k).a; gl_FragColor = vec4(vec3(0.08, 0.09, 0.12) * f, f); }'));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.l = { p: gl.getAttribLocation(p, 'p'), t: gl.getAttribLocation(p, 't'), m: gl.getUniformLocation(p, 'm'), ret: gl.getUniformLocation(p, 'ret'), usa: gl.getUniformLocation(p, 'usa'), tex: gl.getUniformLocation(p, 'tex'), masc: gl.getUniformLocation(p, 'masc') };
    this.buf = gl.createBuffer(); this.tex = gl.createTexture();
  }
  // Refaz a imagem dos nomes quando muda a quantidade de teclas.
  prepara(ts) {
    const gl = this.gl, brancas = ts.filter((k) => !k.preta), n = brancas.length;
    if (n === this.n && brancas[0].midi === this.base) return;
    this.n = n; this.base = brancas[0].midi;
    const cel = 80, cv = document.createElement('canvas'); cv.width = n * cel; cv.height = 48;
    const c = cv.getContext('2d'); c.font = '600 30px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#000';
    brancas.forEach((k, i) => c.fillText(nomeDaTecla(ts, ts.indexOf(k)), (i + 0.5) * cel, 26, cel - 6));
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const W = n * LARG, z0 = COMP / 2 - 0.036, z1 = COMP / 2 - 0.004, y = 0.0016;     // faixa perto de quem toca
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-W / 2, y, z0, 0, 0, W / 2, y, z0, 1, 0, W / 2, y, z1, 1, 1, -W / 2, y, z0, 0, 0, W / 2, y, z1, 1, 1, -W / 2, y, z1, 0, 1]), gl.STATIC_DRAW);
  }
  // Chamar logo depois de desenhar o teclado (mesma matriz). masc: textura do recorte da mão ou null.
  desenha(m, ts, gr, masc) {
    const gl = this.gl, l = this.l; this.prepara(ts);
    gl.useProgram(this.p); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(l.p); gl.vertexAttribPointer(l.p, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(l.t); gl.vertexAttribPointer(l.t, 2, gl.FLOAT, false, 20, 12);
    gl.uniformMatrix4fv(l.m, false, m); gl.uniform4f(l.ret, gr.x0, gr.z0, gr.x1, gr.z1); gl.uniform1f(l.usa, masc ? 1 : 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, masc || null); gl.uniform1i(l.masc, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.uniform1i(l.tex, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(l.t);
  }
}

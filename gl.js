// Render en WebGL: la cámara de fondo y, solo dentro de la máscara (la figura entre las manos), un filtro.

export const FILTERS = [
  { name: "Térmica", icon: "🔥", color: "#ff7a1a" },
  { name: "Cine negro", icon: "🎞️", color: "#e8e8e8" },
  { name: "Píxeles", icon: "👾", color: "#9b5cff" },
  { name: "Cómic", icon: "💥", color: "#ffd60a" },
  { name: "Rayos X", icon: "🩻", color: "#7cd4ff" },
  { name: "Neón", icon: "🌈", color: "#ff3df2" },
  { name: "Glitch", icon: "📺", color: "#2ef2ff" },
  { name: "Caleidoscopio", icon: "🔮", color: "#b38cff" },
  { name: "Lupa", icon: "🔍", color: "#ffffff" },
  { name: "Visión nocturna", icon: "🌙", color: "#3dff6e" },
  { name: "Psicodélico", icon: "🍭", color: "#ff5ca8" },
  { name: "Vintage", icon: "📜", color: "#e0b070" },
];

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5); // origen arriba a la izquierda, como la pantalla
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_video;
uniform sampler2D u_mask;
uniform vec2 u_res;      // tamaño de la pantalla en px
uniform vec4 u_cover;    // video en "cover": desplazamiento x, y y tamaño dibujado, en px
uniform int u_filter;
uniform float u_time;
uniform vec2 u_center;   // centro de la figura, en px
uniform float u_radius;  // tamaño de la figura, en px
uniform float u_hasVideo;

const float PI = 3.14159265;

vec2 toVideo(vec2 uv) {
  vec2 p = uv * u_res;
  return vec2(1.0 - (p.x - u_cover.x) / u_cover.z, (p.y - u_cover.y) / u_cover.w); // en espejo
}
vec3 cam(vec2 uv) {
  if (u_hasVideo < 0.5) {
    vec2 g = floor(uv * vec2(16.0, 9.0));
    return mix(vec3(0.12, 0.1, 0.2), vec3(0.3, 0.25, 0.5), mod(g.x + g.y, 2.0)) + 0.25 * vec3(uv, 1.0 - uv.x);
  }
  return texture2D(u_video, clamp(toVideo(uv), 0.001, 0.999)).rgb;
}
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
float edge(vec2 uv) {
  vec2 d = 1.5 / u_res;
  float tl = lum(cam(uv + vec2(-d.x, -d.y)));
  float t = lum(cam(uv + vec2(0.0, -d.y)));
  float tr = lum(cam(uv + vec2(d.x, -d.y)));
  float l = lum(cam(uv + vec2(-d.x, 0.0)));
  float r = lum(cam(uv + vec2(d.x, 0.0)));
  float bl = lum(cam(uv + vec2(-d.x, d.y)));
  float b = lum(cam(uv + vec2(0.0, d.y)));
  float br = lum(cam(uv + vec2(d.x, d.y)));
  float gx = -tl - 2.0 * l - bl + tr + 2.0 * r + br;
  float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
  return length(vec2(gx, gy));
}
vec3 thermal(float t) {
  t = clamp(t, 0.0, 1.0) * 4.0;
  vec3 c0 = vec3(0.0, 0.0, 0.18);
  vec3 c1 = vec3(0.35, 0.0, 0.65);
  vec3 c2 = vec3(0.95, 0.05, 0.3);
  vec3 c3 = vec3(1.0, 0.6, 0.0);
  vec3 c4 = vec3(1.0, 1.0, 0.7);
  if (t < 1.0) return mix(c0, c1, t);
  if (t < 2.0) return mix(c1, c2, t - 1.0);
  if (t < 3.0) return mix(c2, c3, t - 2.0);
  return mix(c3, c4, t - 3.0);
}

vec3 filt(vec2 uv) {
  vec3 c = cam(uv);
  float l = lum(c);
  vec2 px = uv * u_res;
  if (u_filter == 0) return thermal(smoothstep(0.05, 0.95, l));
  if (u_filter == 1) {
    float n = smoothstep(0.18, 0.82, l) + (hash(px + u_time) - 0.5) * 0.08;
    return vec3(n);
  }
  if (u_filter == 2) {
    float cell = max(8.0, u_radius / 9.0);
    vec2 q = (floor(px / cell) + 0.5) * cell;
    return floor(cam(q / u_res) * 6.0 + 0.5) / 6.0;
  }
  if (u_filter == 3) {
    vec3 q = floor(c * 4.0 + 0.5) / 4.0;
    q = clamp(mix(vec3(lum(q)), q, 1.7), 0.0, 1.0);
    float dots = step(length(fract(px / 7.0) - 0.5), 0.5 * (1.0 - l));
    q *= 1.0 - dots * 0.3;
    return mix(q, vec3(0.0), smoothstep(0.25, 0.5, edge(uv)));
  }
  if (u_filter == 4) {
    float x = 1.0 - l;
    return vec3(0.55, 0.8, 1.0) * x * 0.9 + vec3(0.6, 0.9, 1.0) * edge(uv) * 0.9;
  }
  if (u_filter == 5) {
    float h = fract((px.x + px.y) / 600.0 - u_time * 0.15);
    return hsv2rgb(vec3(h, 0.9, 1.0)) * smoothstep(0.08, 0.35, edge(uv)) * 1.6 + c * 0.05;
  }
  if (u_filter == 6) {
    float row = floor(px.y / 14.0);
    float n = hash(vec2(row, floor(u_time * 10.0)));
    float off = step(0.75, n) * (n - 0.75) * 0.25;
    float s = 0.006 + 0.004 * sin(u_time * 7.0);
    vec3 g = vec3(cam(uv + vec2(off + s, 0.0)).r, cam(uv + vec2(off, 0.0)).g, cam(uv + vec2(off - s, 0.0)).b);
    return g * (0.85 + 0.15 * step(0.5, fract(px.y / 4.0)));
  }
  if (u_filter == 7) {
    vec2 p = px - u_center;
    float a = atan(p.y, p.x) + u_time * 0.3;
    float seg = PI / 4.0;
    a = abs(mod(a, 2.0 * seg) - seg);
    return cam((u_center + length(p) * vec2(cos(a), sin(a))) / u_res);
  }
  if (u_filter == 8) {
    vec2 p = px - u_center;
    float r = length(p) / max(u_radius, 1.0);
    return cam((u_center + p * (0.45 + 0.25 * r * r)) / u_res) * 1.05;
  }
  if (u_filter == 9) {
    float n = hash(px * 0.5 + u_time * 60.0);
    float v = (l * 1.8 + (n - 0.5) * 0.25) * (0.8 + 0.2 * step(0.5, fract(px.y / 3.0)));
    return vec3(0.15, 1.0, 0.3) * v;
  }
  if (u_filter == 10) {
    float h = fract(l * 1.5 + u_time * 0.25 + (px.x + px.y) / 1500.0);
    return hsv2rgb(vec3(h, 0.85, 0.5 + l * 0.6));
  }
  vec3 s = vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131)));
  float d = length(px - u_center) / max(u_radius, 1.0);
  return s * (1.0 - 0.45 * smoothstep(0.5, 1.2, d)) + (hash(px + u_time) - 0.5) * 0.07;
}

void main() {
  vec3 base = cam(v_uv);
  float m = texture2D(u_mask, v_uv).a;
  vec3 col = base;
  if (m > 0.002) col = mix(base, filt(v_uv), m);
  gl_FragColor = vec4(col, 1.0);
}`;

export class FilterRenderer {
  constructor(canvas) {
    const gl = (this.gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: false }));
    if (!gl) throw new Error("Tu navegador no tiene WebGL");
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = (this.prog = gl.createProgram());
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.useProgram(p);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    this.u = {};
    for (const n of ["u_video", "u_mask", "u_res", "u_cover", "u_filter", "u_time", "u_center", "u_radius", "u_hasVideo"]) this.u[n] = gl.getUniformLocation(p, n);
    this.videoTex = this.#tex();
    this.maskTex = this.#tex();
    gl.uniform1i(this.u.u_video, 0);
    gl.uniform1i(this.u.u_mask, 1);
  }

  #tex() {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  }

  render({ video, mask, W, H, filter, time, center, radius }) {
    const { gl, u } = this;
    const c = gl.canvas;
    gl.viewport(0, 0, c.width, c.height);
    const hasVideo = video.readyState >= 2 && video.videoWidth > 0;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTex);
    if (hasVideo) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mask);
    const vw = video.videoWidth || 16;
    const vh = video.videoHeight || 9;
    const s = Math.max(W / vw, H / vh);
    gl.uniform2f(u.u_res, W, H);
    gl.uniform4f(u.u_cover, (W - vw * s) / 2, (H - vh * s) / 2, vw * s, vh * s);
    gl.uniform1i(u.u_filter, filter);
    gl.uniform1f(u.u_time, time);
    gl.uniform2f(u.u_center, center.x, center.y);
    gl.uniform1f(u.u_radius, radius);
    gl.uniform1f(u.u_hasVideo, hasVideo ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

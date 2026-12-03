// Marco mágico: entre las dos manos se forma una figura y dentro de ella la cámara se ve con un filtro.
import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
import { HandTracker, makeScreenMap, Point2Filter } from "./hands.js";
import { FilterRenderer, FILTERS } from "./gl.js";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const SHAPES = [
  { key: "frame", name: "Marco libre", icon: "🖼️" },
  { key: "circle", name: "Círculo", icon: "⭕" },
  { key: "triangle", name: "Triángulo", icon: "🔺" },
  { key: "diamond", name: "Rombo", icon: "🔷" },
  { key: "hexagon", name: "Hexágono", icon: "⬢" },
  { key: "star", name: "Estrella", icon: "⭐" },
  { key: "heart", name: "Corazón", icon: "❤️" },
];
const MASK_SCALE = 0.5; // la máscara se dibuja a media resolución (con borde suave)
const LOST_GRACE = 0.25; // segundos que la figura se mantiene si se pierde una mano
const GESTURE_COOLDOWN = 0.7;

const $ = (s) => document.querySelector(s);
const video = $("#video");
const glCanvas = $("#gl");
const overlay = $("#overlay");
const octx = overlay.getContext("2d");
const maskCanvas = document.createElement("canvas");
const mctx = maskCanvas.getContext("2d");

const saved = JSON.parse(localStorage.getItem("marco.settings") || "{}");
const S = { filter: saved.filter ?? 0, shape: saved.shape ?? "frame" };
const save = () => localStorage.setItem("marco.settings", JSON.stringify(S));
const log = (window.__marcoLog = []);

let renderer;
try {
  renderer = new FilterRenderer(glCanvas);
} catch (e) {
  $("#error").textContent = `No se pudo iniciar WebGL: ${e.message}`;
}

// ---------------------------------------------------------------- Tamaños
let W = 0;
let H = 0;
let DPR = 1;
function resize() {
  W = innerWidth;
  H = innerHeight;
  DPR = Math.min(devicePixelRatio || 1, 1.5);
  for (const c of [glCanvas, overlay]) {
    c.width = Math.round(W * DPR);
    c.height = Math.round(H * DPR);
  }
  octx.setTransform(DPR, 0, 0, DPR, 0, 0);
  maskCanvas.width = Math.round(W * MASK_SCALE);
  maskCanvas.height = Math.round(H * MASK_SCALE);
}

// ---------------------------------------------------------------- Figura entre las manos
const tracker = new HandTracker();
const filters = {}; // suavizado de cada punta de dedo, por papel (izq./der., pulgar/índice)
const shape = { path: null, center: { x: 0, y: 0 }, radius: 0, angle: 0, corners: [], alpha: 0, lastSeen: -1 };

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const smooth = (key, p, t) => (filters[key] ??= new Point2Filter()).filter(p, t);

function regular(n, c, r, rot) {
  return Array.from({ length: n }, (_, i) => {
    const a = rot + (i * Math.PI * 2) / n;
    return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
  });
}

function heart(c, r, rot) {
  const pts = [];
  for (let i = 0; i < 64; i++) {
    const t = (i / 64) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
    const k = r / 16;
    pts.push({ x: c.x + (x * Math.cos(rot) - y * Math.sin(rot)) * k, y: c.y + (x * Math.sin(rot) + y * Math.cos(rot)) * k + r * 0.1 });
  }
  return pts;
}

/** Calcula la figura a partir de las puntas de pulgar e índice de cada mano. */
function buildShape(L4, L8, R4, R8) {
  const A = mid(L4, L8);
  const B = mid(R4, R8);
  const center = mid(A, B);
  const radius = Math.hypot(B.x - A.x, B.y - A.y) / 2;
  const angle = Math.atan2(B.y - A.y, B.x - A.x);
  let path;
  let corners = [A, B];
  switch (S.shape) {
    case "frame": {
      const pts = [L8, R8, R4, L4];
      const c = { x: pts.reduce((s, p) => s + p.x, 0) / 4, y: pts.reduce((s, p) => s + p.y, 0) / 4 };
      path = pts.sort((p, q) => Math.atan2(p.y - c.y, p.x - c.x) - Math.atan2(q.y - c.y, q.x - c.x));
      corners = pts;
      return { path, center: c, radius: pts.reduce((s, p) => s + Math.hypot(p.x - c.x, p.y - c.y), 0) / 4, angle, corners };
    }
    case "circle":
      path = { circle: true };
      break;
    case "triangle":
      path = regular(3, center, radius, angle - Math.PI / 2);
      break;
    case "diamond":
      path = regular(4, center, radius, angle);
      break;
    case "hexagon":
      path = regular(6, center, radius, angle);
      break;
    case "star":
      path = regular(10, center, radius, angle - Math.PI / 2).map((p, i) =>
        i % 2 ? { x: center.x + (p.x - center.x) * 0.45, y: center.y + (p.y - center.y) * 0.45 } : p,
      );
      break;
    case "heart":
      path = heart(center, radius, angle);
      break;
  }
  return { path, center, radius, angle, corners };
}

function tracePath(ctx, sh, scale = 1) {
  ctx.beginPath();
  if (sh.path.circle) ctx.arc(sh.center.x * scale, sh.center.y * scale, sh.radius * scale, 0, Math.PI * 2);
  else sh.path.forEach((p, i) => (i ? ctx.lineTo(p.x * scale, p.y * scale) : ctx.moveTo(p.x * scale, p.y * scale)));
  ctx.closePath();
}

// ---------------------------------------------------------------- Gestos
const gestures = { pinch: false, fist: false, last: -10 };
let mouse = null;

function nextFilter(d = 1) {
  S.filter = (S.filter + d + FILTERS.length) % FILTERS.length;
  save();
  updateChips();
  shape.flash = 1;
  log.push({ type: "filter", filter: S.filter, name: FILTERS[S.filter].name });
}

function nextShape(d = 1) {
  const i = SHAPES.findIndex((s) => s.key === S.shape);
  S.shape = SHAPES[(i + d + SHAPES.length) % SHAPES.length].key;
  save();
  updateChips();
  shape.flash = 1;
  log.push({ type: "shape", shape: S.shape });
}

function update(t) {
  const hands = [...tracker.hands].sort((a, b) => a.P[0].x - b.P[0].x);
  let found = null;
  if (hands.length >= 2) {
    const [L, R] = [hands[0], hands.at(-1)];
    const p = (h, i, key) => smooth(key, h.P[i], t);
    found = buildShape(p(L, 4, "L4"), p(L, 8, "L8"), p(R, 4, "R4"), p(R, 8, "R8"));
    // gestos con las dos manos a la vez
    const bothPinch = L.pinching && R.pinching;
    const bothFist = L.gesture === "fist" && R.gesture === "fist";
    if (bothPinch && !gestures.pinch && t - gestures.last > GESTURE_COOLDOWN) {
      nextFilter();
      gestures.last = t;
    }
    if (bothFist && !gestures.fist && t - gestures.last > GESTURE_COOLDOWN) {
      nextShape();
      gestures.last = t;
    }
    gestures.pinch = bothPinch;
    gestures.fist = bothFist;
  } else if (mouse) {
    found = buildShape(mouse.a, mouse.a, mouse.b, mouse.b);
  }
  if (found && found.radius > 12) {
    Object.assign(shape, found, { lastSeen: t });
  }
  if (hands.length < 2) for (const k of Object.keys(filters)) if (t - shape.lastSeen > LOST_GRACE) delete filters[k];
  const visible = shape.path && t - shape.lastSeen < LOST_GRACE;
  shape.alpha += ((visible ? 1 : 0) - shape.alpha) * 0.25;

  const hint =
    hands.length === 0 && !mouse
      ? "✋🤚 Muestra las dos manos haciendo una L con el pulgar y el índice"
      : hands.length === 1
        ? "Falta la otra mano 🤚"
        : "🤏🤏 Pellizca con las dos manos: otro filtro · ✊✊ dos puños: otra figura";
  if ($("#hint").textContent !== hint) $("#hint").textContent = hint;
}

// ---------------------------------------------------------------- Dibujo
function drawMask() {
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
  if (!shape.path || shape.alpha < 0.01) return;
  mctx.filter = "blur(2px)";
  mctx.fillStyle = `rgba(255,255,255,${shape.alpha})`;
  tracePath(mctx, shape, MASK_SCALE);
  mctx.fill();
  mctx.filter = "none";
}

function drawOutline(ctx, t, withLabel = true) {
  if (!shape.path || shape.alpha < 0.01) return;
  const f = FILTERS[S.filter];
  shape.flash = Math.max(0, (shape.flash ?? 0) - 0.05);
  ctx.save();
  ctx.globalAlpha = shape.alpha;
  ctx.strokeStyle = f.color;
  ctx.shadowColor = f.color;
  ctx.shadowBlur = 18 + shape.flash * 30;
  ctx.lineWidth = 3 + shape.flash * 4;
  ctx.lineJoin = "round";
  tracePath(ctx, shape);
  ctx.stroke();
  // destellos que recorren el borde
  ctx.setLineDash([2, 22]);
  ctx.lineDashOffset = -t * 60;
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.shadowBlur = 12;
  ctx.fillStyle = "#fff";
  for (const p of shape.corners) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  if (withLabel) {
    const top = shape.path.circle ? shape.center.y - shape.radius : Math.min(...shape.path.map((p) => p.y));
    ctx.shadowBlur = 8;
    ctx.shadowColor = "#000";
    ctx.font = "700 20px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(`${f.icon} ${f.name}`, shape.center.x, Math.max(28, top - 16));
  }
  ctx.restore();
}

function drawHands() {
  octx.save();
  octx.strokeStyle = "rgba(255,255,255,0.35)";
  octx.lineWidth = 1.5;
  for (const h of tracker.hands) {
    octx.beginPath();
    for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 13], [13, 17], [0, 17]]) {
      octx.moveTo(h.P[a].x, h.P[a].y);
      octx.lineTo(h.P[b].x, h.P[b].y);
    }
    octx.stroke();
  }
  octx.restore();
}

// ---------------------------------------------------------------- Foto con cuenta regresiva
let countdown = null;
function photo() {
  if (countdown) return;
  countdown = { n: 3 };
  const tick = () => {
    $("#count").textContent = countdown.n;
    $("#count").classList.add("show");
    if (countdown.n === 0) {
      $("#count").classList.remove("show");
      capture();
      countdown = null;
      return;
    }
    countdown.n--;
    setTimeout(tick, 1000);
  };
  tick();
}

function capture() {
  const out = document.createElement("canvas");
  out.width = glCanvas.width;
  out.height = glCanvas.height;
  const c = out.getContext("2d");
  c.drawImage(glCanvas, 0, 0);
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawOutline(c, performance.now() / 1000, false);
  const a = document.createElement("a");
  a.download = `marco-magico-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.png`;
  a.href = out.toDataURL("image/png");
  a.click();
  $("#flash").classList.remove("go");
  void $("#flash").offsetWidth;
  $("#flash").classList.add("go");
  log.push({ type: "photo" });
}

// ---------------------------------------------------------------- Botones, teclado y ratón
function chips(container, items, isActive, onPick) {
  container.innerHTML = "";
  items.forEach((it, i) => {
    const b = document.createElement("button");
    b.innerHTML = `<span>${it.icon}</span><small>${it.name}</small>`;
    b.addEventListener("click", () => onPick(i));
    container.appendChild(b);
  });
  container.isActive = isActive;
}
function updateChips() {
  [...$("#filters").children].forEach((b, i) => b.classList.toggle("active", i === S.filter));
  [...$("#shapes").children].forEach((b, i) => b.classList.toggle("active", SHAPES[i].key === S.shape));
  $("#filters").children[S.filter]?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
}
chips($("#filters"), FILTERS, null, (i) => {
  S.filter = i;
  save();
  updateChips();
  shape.flash = 1;
});
chips($("#shapes"), SHAPES, null, (i) => {
  S.shape = SHAPES[i].key;
  save();
  updateChips();
  shape.flash = 1;
});
$("#photoBtn").addEventListener("click", photo);

window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") nextFilter(1);
  else if (e.key === "ArrowLeft") nextFilter(-1);
  else if (e.key === "ArrowUp") nextShape(-1);
  else if (e.key === "ArrowDown") nextShape(1);
  else if (e.key === " " || e.key.toLowerCase() === "p") {
    e.preventDefault();
    photo();
  } else if (e.key.toLowerCase() === "h") $("#help").classList.toggle("hidden");
});

// sin cámara: arrastra con el ratón para formar la figura
overlay.addEventListener("pointerdown", (e) => {
  overlay.setPointerCapture(e.pointerId);
  mouse = { a: { x: e.clientX, y: e.clientY }, b: { x: e.clientX, y: e.clientY } };
});
overlay.addEventListener("pointermove", (e) => {
  if (mouse) mouse.b = { x: e.clientX, y: e.clientY };
});
overlay.addEventListener("pointerup", () => (mouse = null));

// ---------------------------------------------------------------- Bucle
let landmarker = null;
let lastVideoTime = -1;
let frames = 0;
let fpsT = performance.now();

function loop(now) {
  requestAnimationFrame(loop);
  const t = now / 1000;
  let res = null;
  if (window.__marcoTestDetect) res = window.__marcoTestDetect(now);
  else if (landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    res = landmarker.detectForVideo(video, now);
  }
  if (res) tracker.update(res, makeScreenMap(video.videoWidth || 1280, video.videoHeight || 720, W, H), t);
  update(t);
  drawMask();
  renderer?.render({ video, mask: maskCanvas, W, H, filter: S.filter, time: t, center: shape.center, radius: shape.radius || 100 });
  octx.clearRect(0, 0, W, H);
  drawHands();
  drawOutline(octx, t);
  frames++;
  if (now - fpsT > 1000) {
    window.__marcoFps = Math.round((frames * 1000) / (now - fpsT));
    frames = 0;
    fpsT = now;
  }
}

async function createLandmarker() {
  const fileset = await FilesetResolver.forVisionTasks(WASM_URL);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
  });
  try {
    return await HandLandmarker.createFromOptions(fileset, opts("GPU"));
  } catch (e) {
    console.warn("GPU no disponible, usando CPU", e);
    return HandLandmarker.createFromOptions(fileset, opts("CPU"));
  }
}
const ready = createLandmarker().then((l) => (landmarker = l));

async function start() {
  const btn = $("#startBtn");
  btn.disabled = true;
  btn.textContent = "Iniciando…";
  try {
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
      audio: false,
    });
    await video.play();
    await ready;
    $("#start").classList.add("hidden");
  } catch (e) {
    console.error(e);
    $("#start").classList.add("hidden");
    $("#hint").textContent = "Sin cámara: arrastra con el ratón para formar la figura";
  }
}

window.__marco = { S, shape, tracker, FILTERS, SHAPES, nextFilter, nextShape };
addEventListener("resize", resize);
$("#startBtn").addEventListener("click", start);
resize();
updateChips();
requestAnimationFrame(loop);

// Manos sintéticas para probar sin cámara. Se controla desde fuera con:
//   window.__pose = "frame" | "pinch" | "fist" | "none"   y   window.__spread (separación en px)
(() => {
  const W = innerWidth;
  const H = innerHeight;
  window.__pose = "frame";
  window.__spread = 220;
  window.__tilt = 0;

  // mano "genérica" (índice hacia arriba, pulgar hacia la izquierda), en px relativos a la muñeca
  function local(pose) {
    const P = [];
    P[0] = [0, 0];
    const MCP = [[-30, -85], [-8, -90], [14, -86], [34, -78]];
    MCP.forEach(([mx, my], k) => {
      const i = 5 + k * 4;
      const extended = k === 0 && pose !== "fist";
      P[i] = [mx, my];
      if (extended) {
        P[i + 1] = [mx, my - 40];
        P[i + 2] = [mx, my - 65];
        P[i + 3] = [mx, my - 85];
      } else {
        P[i + 1] = [mx, my - 25];
        P[i + 2] = [mx + 2, my - 8];
        P[i + 3] = [mx + 3, my + 8];
      }
    });
    if (pose === "fist") [[-25, -20], [-32, -40], [-26, -52], [-18, -56]].forEach((p, k) => (P[1 + k] = p));
    else if (pose === "pinch") [[-30, -15], [-45, -60], [-40, -120], [-34, -165]].forEach((p, k) => (P[1 + k] = p));
    else [[-30, -15], [-55, -30], [-78, -45], [-98, -58]].forEach((p, k) => (P[1 + k] = p));
    return P;
  }
  // izquierda: espejo (pulgar hacia el centro, índice arriba); derecha: espejo + 180° (índice abajo)
  function place(pose, side, cx, cy) {
    const rot = side === "R" ? Math.PI + window.__tilt : window.__tilt;
    const pts = local(pose).map(([x, y]) => {
      const mx = -x;
      return [cx + mx * Math.cos(rot) - y * Math.sin(rot), cy + mx * Math.sin(rot) + y * Math.cos(rot)];
    });
    const v = document.querySelector("#video");
    const vw = v.videoWidth || 1280;
    const vh = v.videoHeight || 720;
    const sc = Math.max(W / vw, H / vh);
    const dw = vw * sc;
    const dh = vh * sc;
    return {
      lm: pts.map(([x, y]) => ({ x: (W - x - (W - dw) / 2) / dw, y: (y - (H - dh) / 2) / dh, z: 0 })),
      wl: pts.map(([x, y]) => ({ x: -(x - pts[0][0]) / 900, y: (y - pts[0][1]) / 900, z: 0 })),
    };
  }
  window.__marcoTestDetect = () => {
    const pose = window.__pose;
    if (pose === "none") return { landmarks: [], worldLandmarks: [] };
    const s = window.__spread;
    const cx = W / 2;
    const cy = H / 2;
    const hs = [place(pose, "L", cx - s, cy + 90), place(pose, "R", cx + s, cy - 90)];
    return { landmarks: hs.map((h) => h.lm), worldLandmarks: hs.map((h) => h.wl) };
  };
})();

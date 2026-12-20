/* 사진 속 가구 카드를 찾아 이름과 배치를 읽는다. 외부 라이브러리 없이 브라우저 안에서만 계산한다.
   1. findPanels  : 카드 아래쪽 밝은 나무판을 찾는다(카드마다 1개).
   2. alignCard   : 모든 카드에 공통인 틀 그림을 사진에 맞춰 카드의 기울기·원근을 구한다.
   3. IDENTIFIERS : 반듯하게 편 카드에서 어떤 카드인지 읽는다. 지금은 이름 글자 대조(nameText)만 있다.
                    일련번호나 표식을 인쇄하게 되면 같은 모양의 함수를 하나 추가하고 ACTIVE_IDENTIFIER만 바꾼다.
   4. layout      : 이웃한 카드끼리의 상대 위치로 격자 좌표(x, y)를 만든다. */
(function (root) {
  "use strict";
  const T = root.CARD_TEMPLATES || (typeof CARD_TEMPLATES !== "undefined" ? CARD_TEMPLATES : require("./card-templates.js"));
  const [CW, CH] = T.card;
  const MIN_ALIGN = 0.5;     // 카드 틀과 이만큼 닮고
  const MIN_SCORE = 0.5;     // 이름 글자도 이만큼 맞아야 하며
  const MIN_BOTH = 1.42;     // 둘의 합도 이만큼 돼야 카드로 본다(합성 사진에서 진짜 카드는 1.55 이상, 배경을 잘못 잡은 것은 1.31 이하)
  const SURE_SCORE = 0.6;    // 이름 글자가 이만큼 맞고
  const SURE_MARGIN = 0.1;   // 2등과 이만큼 차이 나야 확실하다고 본다

  function bytes(b64) {
    const s = atob(b64), a = new Float32Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return a;
  }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  /* ---------- 행렬 ---------- */
  const mul = (A, B) => {
    const C = new Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6];
    return C.map(v => v / C[8]);
  };
  const inv = m => {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / det);
  };
  const apply = (H, x, y) => {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  };
  function solve(A, b) {   // 가우스 소거(부분 피벗)
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) if (r !== c) {
        const f = M[r][c] / M[c][c];
        for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    return M.map((r, i) => r[n] / r[i]);
  }
  function affineFrom(src, dst) {   // 네 점 최소제곱
    const N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
    src.forEach(([x, y], k) => {
      const v = [x, y, 1];
      for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) N[i][j] += v[i] * v[j]; bx[i] += v[i] * dst[k][0]; by[i] += v[i] * dst[k][1]; }
    });
    const p = solve(N, bx), q = solve(N, by);
    return p && q ? [...p, ...q, 0, 0, 1] : null;
  }

  /* ---------- 명암 그림 ---------- */
  function toGray(img) {   // { data: RGBA, width, height }
    const { data, width: w, height: h } = img, g = new Float32Array(w * h);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * data[j] + 0.587 * data[j + 1] + 0.114 * data[j + 2];
    return { g, w, h };
  }
  function half(im) {
    const w = im.w >> 1, h = im.h >> 1, g = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = 2 * y * im.w + 2 * x;
      g[y * w + x] = (im.g[i] + im.g[i + 1] + im.g[i + im.w] + im.g[i + im.w + 1]) / 4;
    }
    return { g, w, h };
  }
  function pyramid(im) {
    const out = [im];
    while (Math.min(out.at(-1).w, out.at(-1).h) > 120) out.push(half(out.at(-1)));
    return out;
  }
  function sample(im, x, y) {
    if (!(x >= 0 && y >= 0 && x < im.w - 1 && y < im.h - 1)) return NaN;
    const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, i = iy * im.w + ix, g = im.g;
    return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + im.w] * (1 - fx) + g[i + im.w + 1] * fx) * fy;
  }
  // 카드 좌표 격자(box를 w×h로 나눔)의 명암을 사진에서 읽는다. 사진 축소판 중 크기가 가장 비슷한 것을 쓴다
  function warp(pyr, H, box, w, h) {
    const [x0, y0, x1, y1] = box, sx = (x1 - x0) / w, sy = (y1 - y0) / h, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const c = apply(H, mx, my), a = apply(H, mx + sx, my), b = apply(H, mx, my + sy);
    const step = Math.sqrt(Math.abs((a[0] - c[0]) * (b[1] - c[1]) - (a[1] - c[1]) * (b[0] - c[0])));
    const lv = clamp(Math.round(Math.log2(Math.max(step, 1e-6))), 0, pyr.length - 1), k = 1 / (1 << lv), im = pyr[lv];
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = apply(H, x0 + (x + .5) * sx, y0 + (y + .5) * sy);
      out[y * w + x] = sample(im, p[0] * k - .5, p[1] * k - .5);
    }
    return out;
  }

  /* ---------- 1. 나무판 찾기 ---------- */
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = list => {
      const s = [];
      for (const p of list) { while (s.length > 1 && cross(s.at(-2), s.at(-1), p) <= 0) s.pop(); s.push(p); }
      s.pop(); return s;
    };
    return half(pts).concat(half([...pts].reverse()));
  }
  const areaOf = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - p[1] * q[0]; }, 0)) / 2;
  function bigQuad(h) {   // 볼록 다각형 안에서 가장 넓은 사각형
    const step = Math.max(1, h.length / 36), P = [];
    for (let i = 0; i < h.length; i += step) P.push(h[i | 0]);
    let best = null, top = 0;
    for (let i = 0; i < P.length; i++) for (let j = i + 2; j < P.length; j++) {
      let a = 0, b = 0, pa, pb;
      for (let k = i + 1; k < j; k++) { const v = Math.abs(cross(P[i], P[j], P[k])); if (v > a) { a = v; pa = P[k]; } }
      for (let k = j + 1; k < P.length + i; k++) { const p = P[k % P.length], v = Math.abs(cross(P[i], P[j], p)); if (v > b) { b = v; pb = p; } }
      if (pa && pb && a + b > top) { top = a + b; best = [P[i], pa, P[j], pb]; }
    }
    return best;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function quadOf(left, right, y0) {   // 줄마다의 왼쪽 끝·오른쪽 끝 → 사각형. 첫 변이 긴 변이 되게 돌려 놓는다
    const pts = [];
    left.forEach((l, i) => { pts.push([l, y0 + i], [right[i] + 1, y0 + i], [l, y0 + i + 1], [right[i] + 1, y0 + i + 1]); });
    const h = hull(pts), hullArea = areaOf(h);
    let q = bigQuad(h);
    if (!q) return null;
    if (dist(q[0], q[1]) + dist(q[2], q[3]) < dist(q[1], q[2]) + dist(q[3], q[0])) q = [q[1], q[2], q[3], q[0]];
    return { q, hullArea, quadArea: areaOf(q) };
  }
  function components(im, thr, visit) {
    const { g, w, h } = im, seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
    for (let s = 0; s < g.length; s++) {
      if (seen[s] || g[s] < thr) continue;
      let n = 0, top = 0, edge = false, y0 = h, y1 = 0;
      const L = new Map(), R = new Map();
      stack[top++] = s; seen[s] = 1;
      while (top) {
        const i = stack[--top], x = i % w, y = (i / w) | 0;
        n++;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (!(L.get(y) <= x)) L.set(y, x);
        if (!(R.get(y) >= x)) R.set(y, x);
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) { edge = true; }
        if (x > 0 && !seen[i - 1] && g[i - 1] >= thr) { seen[i - 1] = 1; stack[top++] = i - 1; }
        if (x < w - 1 && !seen[i + 1] && g[i + 1] >= thr) { seen[i + 1] = 1; stack[top++] = i + 1; }
        if (y > 0 && !seen[i - w] && g[i - w] >= thr) { seen[i - w] = 1; stack[top++] = i - w; }
        if (y < h - 1 && !seen[i + w] && g[i + w] >= thr) { seen[i + w] = 1; stack[top++] = i + w; }
      }
      visit({ n, edge, y0, left: Array.from({ length: y1 - y0 + 1 }, (_, k) => L.get(y0 + k)), right: Array.from({ length: y1 - y0 + 1 }, (_, k) => R.get(y0 + k)) });
    }
  }
  function findPanels(im) {   // 조명이 고르지 않아도 잡히도록 밝기 기준을 바꿔 가며 찾는다
    const found = [], minArea = im.w * im.h * 0.0012;
    for (let thr = 70; thr <= 240; thr += 10) components(im, thr, c => {
      if (c.edge || c.n < minArea) return;
      const r = quadOf(c.left, c.right, c.y0);
      if (!r || c.n / r.hullArea < 0.6 || r.quadArea / r.hullArea < 0.85) return;
      const q = r.q, a = (dist(q[0], q[1]) + dist(q[2], q[3])) / (dist(q[1], q[2]) + dist(q[3], q[0]));
      if (a > 4) return;
      found.push({ q, area: r.hullArea, cx: (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy: (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4, aspect: a });
    });
    return found;
  }

  /* ---------- 2. 카드 틀 맞추기 ---------- */
  // 나무판은 카드 아래쪽에 치우쳐 있어, 거기서 구한 기울기만으로는 위쪽 이름 자리가 어긋난다.
  // 그래서 카드 전체의 공통 그림과 사진의 차이가 줄어드는 쪽으로 원근 행렬을 조금씩 고친다(inverse compositional Lucas–Kanade).
  const toCard = [CW / 2, 0, CW / 2, 0, CH / 2, CH / 2, 0, 0, 1];   // [-1,1] 좌표 → 카드 좌표
  const CARD_BOX = [0, 0, CW, CH];
  function makeLevel(g, m, w, h, dof) {
    const px = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (m[y * w + x] > .5) px.push(y * w + x);
    let mean = 0; px.forEach(i => { mean += g[i]; }); mean /= px.length;
    let sd = 0; px.forEach(i => { sd += (g[i] - mean) ** 2; }); sd = Math.sqrt(sd / px.length);
    const t = px.map(i => (g[i] - mean) / sd);
    const J = px.map(i => {
      const x = i % w, y = (i / w) | 0, u = (x + .5) / w * 2 - 1, v = (y + .5) / h * 2 - 1;
      const gx = (g[i + 1] - g[i - 1]) / 2 / sd * w / 2, gy = (g[i + w] - g[i - w]) / 2 / sd * h / 2;
      return [gx * u, gx * v, gx, gy * u, gy * v, gy, -u * (gx * u + gy * v), -v * (gx * u + gy * v)].slice(0, dof);
    });
    const A = Array.from({ length: dof }, (_, a) => Array.from({ length: dof }, (_, b) => J.reduce((s, r) => s + r[a] * r[b], 0)));
    for (let a = 0; a < dof; a++) A[a][a] *= 1.001;
    return { w, h, px, t, J, A, dof };
  }
  const C = T.common, cg = bytes(C.luma), cm = bytes(C.mask);
  const coarse = { g: new Float32Array((C.w >> 1) * (C.h >> 1)), m: new Float32Array((C.w >> 1) * (C.h >> 1)), w: C.w >> 1, h: C.h >> 1 };
  for (let y = 0; y < coarse.h; y++) for (let x = 0; x < coarse.w; x++) {
    const i = 2 * y * C.w + 2 * x, k = [i, i + 1, i + C.w, i + C.w + 1];
    coarse.g[y * coarse.w + x] = k.reduce((s, j) => s + cg[j], 0) / 4;
    coarse.m[y * coarse.w + x] = Math.min(...k.map(j => cm[j])) ? 1 : 0;
  }
  const mask1 = Array.from(cm, v => v ? 1 : 0);
  const LEVELS = [
    { ...makeLevel(coarse.g, coarse.m, coarse.w, coarse.h, 6), iters: 14 },
    { ...makeLevel(coarse.g, coarse.m, coarse.w, coarse.h, 8), iters: 14 },
    { ...makeLevel(cg, mask1, C.w, C.h, 8), iters: 14 },
  ];
  function compare(pyr, H, L) {   // 틀과 사진의 상관(-1~1)과 픽셀별 차이
    const s = warp(pyr, H, CARD_BOX, L.w, L.h);
    let n = 0, mean = 0;
    for (const i of L.px) if (s[i] === s[i]) { n++; mean += s[i]; }
    if (n < L.px.length * .7) return null;
    mean /= n;
    let sd = 0;
    for (const i of L.px) if (s[i] === s[i]) sd += (s[i] - mean) ** 2;
    sd = Math.sqrt(sd / n) || 1;
    let ncc = 0;
    const err = L.px.map((i, k) => { if (s[i] !== s[i]) return 0; const v = (s[i] - mean) / sd; ncc += v * L.t[k]; return clamp(v - L.t[k], -1.2, 1.2); });
    return { ncc: ncc / n, err };
  }
  function refine(pyr, H, L) {
    let best = H, top = compare(pyr, H, L), cur = top;
    if (!cur) return null;
    for (let it = 0; it < L.iters; it++) {
      const b = new Array(L.dof).fill(0);
      L.J.forEach((r, k) => { const e = cur.err[k]; if (e) for (let a = 0; a < L.dof; a++) b[a] += r[a] * e; });
      const d = solve(L.A, b);
      if (!d) break;
      const D = [1 + d[0], d[1], d[2], d[3], 1 + d[4], d[5], d[6] || 0, d[7] || 0, 1];
      H = mul(H, mul(toCard, mul(inv(D), inv(toCard))));
      cur = compare(pyr, H, L);
      if (!cur) break;
      if (cur.ncc > top.ncc) { top = cur; best = H; }
      if (Math.hypot(...d) < 2e-4) break;
    }
    return { H: best, ncc: top.ncc };
  }
  // 반사광 때문에 나무판을 못 찾은 카드: 이미 찾은 카드의 옆자리에서 바로 틀을 맞춰 본다
  function alignFrom(pyr, H) {
    let r = { H };
    for (const L of LEVELS) { r = refine(pyr, r.H, L); if (!r || r.ncc < .2) return null; }
    return r.ncc >= MIN_ALIGN ? r : null;
  }
  // 견본 틀에서 같은 방법으로 구한 나무판 사각형(카드 좌표)
  const PANEL = (() => {
    const found = [];
    components({ g: cg, w: C.w, h: C.h }, 200, c => { if (c.n > 2000) found.push(c); });
    const r = quadOf(found[0].left, found[0].right, found[0].y0);
    let q = r.q.map(([x, y]) => [x / C.w * CW, y / C.h * CH]);
    if (q[0][0] > q[1][0]) q = [q[2], q[3], q[0], q[1]];   // 왼쪽 위부터
    return q;
  })();
  function alignCard(pyr, panel) {
    let best = null;
    for (const turn of panel.aspect < 1.25 ? [0, 1, 2, 3] : [0, 2]) {   // 거꾸로 찍힌 카드도 본다
      const q = [0, 1, 2, 3].map(i => panel.q[(i + turn) % 4]);
      let r = { H: affineFrom(PANEL, q) };
      if (!r.H) continue;
      for (const L of LEVELS.slice(0, 2)) { r = refine(pyr, r.H, L); if (!r) break; }
      if (r && (!best || r.ncc > best.ncc)) best = r;
    }
    if (!best || best.ncc < MIN_ALIGN - .1) return null;
    const fine = refine(pyr, best.H, LEVELS[2]);
    return fine && fine.ncc >= MIN_ALIGN ? fine : null;
  }

  /* ---------- 3. 어떤 카드인지 읽기 ---------- */
  // 식별기: (pyr, H) → [{ en, score }] 점수 높은 순. score는 0~1
  const N = T.name, PAD = 5;
  const GLYPHS = Object.entries(N.glyphs).map(([en, b]) => {
    const g = bytes(b); let m = 0; g.forEach(v => { m += v; }); m /= g.length;
    let s = 0; const z = g.map(v => { s += (v - m) ** 2; return v - m; });
    return { en, z, norm: Math.sqrt(s) };
  });
  function nameText(pyr, H) {
    const [x0, y0, x1, y1] = N.box, sx = (x1 - x0) / N.w, sy = (y1 - y0) / N.h;
    const w = N.w + 2 * PAD, h = N.h + 2 * PAD;
    const s = warp(pyr, H, [x0 - PAD * sx, y0 - PAD * sy, x1 + PAD * sx, y1 + PAD * sy], w, h);
    // 글자는 이 자리에서 가장 밝다. 밝은 쪽(글자)과 중간(나무)의 밝기를 기준으로 글자만 남긴다
    const v = Array.from(s).filter(a => a === a).sort((a, b) => a - b);
    if (v.length < s.length * .9) return [];
    const hi = v[(v.length * .97) | 0], lo = v[(v.length * .1) | 0], a = lo + (hi - lo) * .62, b = lo + (hi - lo) * .92;
    const g = s.map(p => p === p ? clamp((p - a) / (b - a), 0, 1) : 0);
    return GLYPHS.map(t => {
      let top = -1;
      for (let dy = 0; dy <= 2 * PAD; dy++) for (let dx = 0; dx <= 2 * PAD; dx++) {
        let sum = 0, sq = 0, dot = 0;
        for (let y = 0; y < N.h; y++) for (let x = 0, i = (y + dy) * w + dx, j = y * N.w; x < N.w; x++, i++, j++) { const p = g[i]; sum += p; sq += p * p; dot += p * t.z[j]; }
        const n = N.w * N.h, r = dot / (t.norm * Math.sqrt(Math.max(sq - sum * sum / n, 1e-6)));
        if (r > top) top = r;
      }
      return { en: t.en, score: top };
    }).sort((p, q) => q.score - p.score);
  }
  const IDENTIFIERS = { nameText };
  const ACTIVE_IDENTIFIER = "nameText";

  // 가구 카드는 종류마다 1장뿐이므로, 점수가 높은 짝부터 정하고 이미 쓴 카드는 건너뛴다
  function assign(found) {
    const pairs = found.flatMap((f, i) => f.ranked.map((r, k) => ({ i, k, ...r }))).sort((a, b) => b.score - a.score);
    const used = new Set();
    for (const p of pairs) {
      const f = found[p.i];
      if (f.en || used.has(p.en) || p.score < MIN_SCORE) continue;
      used.add(p.en);
      const next = f.ranked.find(r => r.en !== p.en);
      f.en = p.en; f.score = p.score;
      f.sure = f.clear && p.k === 0 && p.score >= SURE_SCORE && p.score - (next ? next.score : 0) >= SURE_MARGIN;
    }
  }

  /* ---------- 4. 배치 ---------- */
  // 카드 i의 좌표계에서 본 카드 j의 중심이 몇 칸 떨어져 있는지 잰다. 원근이 있어도 이웃끼리는 잘 맞는다
  function layout(cards) {
    const inverse = cards.map(c => inv(c.H)), center = cards.map(c => apply(c.H, CW / 2, CH / 2));
    const rel = (i, j) => { const p = apply(inverse[i], ...center[j]); return [(p[0] - CW / 2) / CW, (p[1] - CH / 2) / CH]; };
    const links = [];
    cards.forEach((_, i) => cards.forEach((_, j) => {
      if (j <= i) return;
      const a = rel(i, j), b = rel(j, i), d = [(a[0] - b[0]) / 2, (a[1] - b[1]) / 2], r = d.map(Math.round);
      const off = Math.hypot(d[0] - r[0], d[1] - r[1]);
      if (Math.max(Math.abs(r[0]), Math.abs(r[1])) === 1 && off < .42) links.push({ i, j, r, off: off + (r[0] && r[1] ? .15 : 0) });
    }));
    links.sort((a, b) => a.off - b.off);   // 가장 반듯한 이웃부터 이어 붙인다
    const group = cards.map((_, i) => i), at = cards.map(() => [0, 0]);
    for (const { i, j, r } of links) {
      if (group[i] === group[j]) continue;
      const gj = group[j], dx = at[i][0] + r[0] - at[j][0], dy = at[i][1] + r[1] - at[j][1];
      const moved = cards.map((_, k) => k).filter(k => group[k] === gj);
      const taken = new Set(cards.map((_, k) => k).filter(k => group[k] === group[i]).map(k => at[k].join()));
      if (moved.some(k => taken.has([at[k][0] + dx, at[k][1] + dy].join()))) continue;
      const gi = group[i];
      moved.forEach(k => { at[k] = [at[k][0] + dx, at[k][1] + dy]; group[k] = gi; });
    }
    // 떨어져 있는 무리는 한 칸 띄워 옆에 둔다(서로 점수에 영향을 주지 않는다)
    const ids = [...new Set(group)].sort((a, b) => center[a][0] - center[b][0]);
    let x = 0;
    for (const id of ids) {
      const mem = cards.map((_, k) => k).filter(k => group[k] === id);
      const mx = Math.min(...mem.map(k => at[k][0])), my = Math.min(...mem.map(k => at[k][1])), Mx = Math.max(...mem.map(k => at[k][0]));
      mem.forEach(k => { cards[k].x = at[k][0] - mx + x; cards[k].y = at[k][1] - my; });
      x += Mx - mx + 2;
    }
    return ids.length;
  }

  /* ---------- 전체 ---------- */
  // img = { data, width, height }(ImageData 모양) → { cards: [{ en, score, sure, ranked, x, y, corners }], groups }
  function recognize(img, identifier = ACTIVE_IDENTIFIER) {
    const pyr = pyramid(toGray(img));
    let lv = 0;
    while (lv < pyr.length - 1 && Math.max(pyr[lv].w, pyr[lv].h) > 1100) lv++;
    const k = 1 << lv;
    const panels = findPanels(pyr[lv]).map(p => ({ ...p, q: p.q.map(([x, y]) => [x * k, y * k]), cx: p.cx * k, cy: p.cy * k, area: p.area * k * k }));
    // 밝기 기준만 다른 같은 판은 한 묶음으로 모아, 잘 맞을 때까지 차례로 시도한다
    const bins = [];
    for (const p of panels) {
      const b = bins.find(b => Math.hypot(b[0].cx - p.cx, b[0].cy - p.cy) < Math.sqrt(p.area) * .12 && Math.abs(Math.log(b[0].area / p.area)) < .5);
      if (b) b.push(p); else bins.push([p]);
    }
    let found = [];
    for (const b of bins) {
      const mid = b.length >> 1, order = [mid, 0, b.length - 1].filter((v, i, a) => a.indexOf(v) === i);
      let best = null;
      for (const i of order) {
        const r = alignCard(pyr, b[i]);
        if (r && (!best || r.ncc > best.ncc)) best = r;
        if (best && best.ncc > .85) break;
      }
      if (best) found.push(best);
    }
    // 이름까지 읽혀야 카드로 인정한다. 같은 카드를 두 번 찾은 것은 더 잘 맞은 쪽만 남긴다
    const kept = [];
    const admit = f => {
      f.center = apply(f.H, CW / 2, CH / 2);
      f.corners = [[0, 0], [CW, 0], [CW, CH], [0, CH]].map(p => apply(f.H, ...p));
      f.size = Math.sqrt(areaOf(f.corners));
      if (kept.some(o => dist(o.center, f.center) < o.size * .4)) return;
      f.ranked = IDENTIFIERS[identifier](pyr, f.H).slice(0, 6);
      const [a, b] = f.ranked;
      if (!a || a.score < MIN_SCORE) return;
      f.clear = a.score + f.ncc >= MIN_BOTH;
      // 반사광으로 틀이 덜 맞아도 이름 하나가 뚜렷이 앞서면 받아들이고, 확인을 부탁한다
      if (f.clear || (a.score + f.ncc >= MIN_BOTH - .2 && a.score - (b ? b.score : 0) >= SURE_MARGIN + .05)) kept.push(f);
    };
    found.sort((a, b) => b.ncc - a.ncc).forEach(admit);
    for (let i = 0; i < kept.length; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const step of [1.02, 1.1]) {
      const H = mul(kept[i].H, [1, 0, dx * CW * step, 0, 1, dy * CH * step, 0, 0, 1]), c = apply(H, CW / 2, CH / 2);
      if (c[0] < 0 || c[1] < 0 || c[0] > img.width || c[1] > img.height || kept.some(o => dist(o.center, c) < o.size * .4)) continue;
      const f = alignFrom(pyr, H);
      if (f) admit(f);
    }
    found = kept;
    assign(found);
    const cards = found.filter(f => f.en);
    const groups = layout(cards);
    return { cards: cards.map(({ en, score, sure, ranked, x, y, corners, ncc }) => ({ en, score, sure, ranked, x, y, corners, align: ncc })), groups };
  }

  const api = { recognize, IDENTIFIERS, ACTIVE_IDENTIFIER, MAX_SIDE: 2600 };
  if (typeof module !== "undefined") module.exports = api;
  root.CardVision = api;
})(typeof self !== "undefined" ? self : globalThis);

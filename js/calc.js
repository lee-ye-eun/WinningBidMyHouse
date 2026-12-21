/* 계산기 화면: 사진 → CardVision.recognize → placed(배치) → Scoring.score → 그리기.
   placed가 유일한 상태이고, 인식 결과든 손으로 고친 것이든 여기에 들어온 뒤 다시 계산한다. */
(function () {
  "use strict";
  const BY_EN = Object.fromEntries(CARDS.map(([name, en, price, cells]) => [en, { name, en, price, cells }]));
  const $ = id => document.getElementById(id);
  let placed = [];        // [{ en, name, price, cells, x, y, sure, ranked, corners }]
  let photo = null;       // 화면에 그릴 사진 canvas
  let job = 0;

  /* ---------- 사진 읽기 ---------- */
  async function loadPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();   // 휴대폰 사진의 회전 정보(EXIF)는 브라우저가 반영한다
      const k = Math.min(1, CardVision.MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d", { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  function recognize(data) {
    return new Promise((resolve, reject) => {
      const local = () => setTimeout(() => { try { resolve(CardVision.recognize(data)); } catch (e) { reject(e); } }, 60);
      let w;
      try { w = new Worker("js/vision-worker.js"); } catch (e) { return local(); }
      w.onmessage = e => { w.terminate(); e.data.error ? reject(new Error(e.data.error)) : resolve(e.data.result); };
      w.onerror = () => { w.terminate(); local(); };   // 파일로 바로 열었을 때는 Worker를 못 쓴다
      w.postMessage({ data: data.data, width: data.width, height: data.height });
    });
  }
  async function readFile(file) {
    if (!file) return;
    const me = ++job;
    say("카드를 읽는 중이에요…", "busy");
    try {
      const c = await loadPhoto(file);
      const r = await recognize(c.getContext("2d").getImageData(0, 0, c.width, c.height));
      if (me !== job) return;
      photo = c;
      placed = r.cards.map(k => ({ ...BY_EN[k.en], x: k.x, y: k.y, sure: k.sure, ranked: k.ranked, corners: k.corners }));
      $("status").hidden = placed.length > 0;
      if (!placed.length) say("카드를 찾지 못했어요. 카드 전체가 보이도록 위에서 밝게 다시 찍거나, ‘내 카드랑 달라요!’를 눌러 직접 골라 주세요.", "warn");
      $("work").hidden = false;
      render();
      $(placed.length ? "work" : "status").scrollIntoView({ behavior: "smooth", block: "start" });
      // 주아체는 글자 묶음별로 늦게 내려온다. 다 받은 뒤 사진 위 이름표를 다시 그린다
      document.fonts.load("20px Jua", placed.map(p => p.name).join("")).then(() => { if (me === job) drawPhoto(); });
    } catch (e) {
      if (me !== job) return;
      console.error(e);
      say("이 사진은 열 수 없어요. JPG나 PNG 사진으로 다시 올려 주세요.", "warn");
    }
  }
  function say(text, kind) { $("status").textContent = text; $("status").className = "status " + kind; $("status").hidden = false; }

  /* ---------- 그리기 ---------- */
  function drawPhoto() {
    $("photoBox").hidden = !photo;
    $("work").classList.toggle("no-photo", !photo);
    if (!photo) return;
    const cv = $("photo"), k = Math.min(1, 1400 / Math.max(photo.width, photo.height)), g = cv.getContext("2d");
    cv.width = photo.width * k; cv.height = photo.height * k;
    g.drawImage(photo, 0, 0, cv.width, cv.height);
    placed.filter(p => p.corners).forEach(p => {
      const q = p.corners.map(([x, y]) => [x * k, y * k]), size = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]);
      g.beginPath(); q.forEach((a, i) => i ? g.lineTo(...a) : g.moveTo(...a)); g.closePath();
      g.lineWidth = Math.max(3, size * .03); g.strokeStyle = p.sure ? "#c6d62b" : "#ff8a5c"; g.stroke();
      const cx = q.reduce((s, a) => s + a[0], 0) / 4, cy = q.reduce((s, a) => s + a[1], 0) / 4, fs = Math.max(13, size * .17);
      g.font = `${fs}px Jua, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      const w = g.measureText(p.name).width + fs;
      g.fillStyle = "rgba(58,29,18,.86)"; g.fillRect(cx - w / 2, cy - fs * .8, w, fs * 1.6);
      g.fillStyle = "#fde59a"; g.fillText(p.name, cx, cy);
    });
  }
  function drawGrid(perCard) {   // 카드 둘레로 한 칸씩 빈 자리를 두어 바깥으로도 끌어다 놓을 수 있게 한다
    const xs = placed.map(p => p.x), ys = placed.map(p => p.y), m = placed.length ? 1 : 0;
    const x0 = Math.min(...xs, m ? Infinity : 0) - m, x1 = Math.max(...xs, m ? -Infinity : 0) + m;
    const y0 = Math.min(...ys, m ? Infinity : 0) - m, y1 = Math.max(...ys, m ? -Infinity : 0) + m;
    const grid = $("grid"); grid.innerHTML = "";
    grid.style.setProperty("--cols", x1 - x0 + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = placed.findIndex(p => p.x === x && p.y === y), p = placed[i], d = document.createElement("div");
      d.className = "cell"; d.dataset.x = x; d.dataset.y = y;
      if (p) {
        d.classList.add("has"); if (!p.sure) d.classList.add("unsure");
        d.dataset.en = p.en; d.tabIndex = 0; d.setAttribute("role", "group");
        d.setAttribute("aria-label", `${p.name}, 가치 ${p.price}, 얻은 점수 ${perCard[i]}${p.sure ? "" : ", 확인 필요"}. 끌거나 방향키로 옮기기`);
        d.innerHTML = `<img src="img/cards/${p.en}.png" alt="" draggable="false"><span class="net${perCard[i] ? "" : " zero"}">${perCard[i] > 0 ? "+" : ""}${perCard[i]}</span>${p.sure ? "" : '<span class="ask">확인</span>'}`;
      }
      grid.appendChild(d);
    }
    $("editBtn").textContent = photo ? "내 카드랑 달라요!" : "카드 고르기";
  }
  function render() {
    const r = Scoring.score(placed);
    $("total").textContent = r.total;
    $("rows").innerHTML = r.rows.map(w => `<li><b>${w.label}</b><span>${w.detail}</span><em class="${w.points < 0 ? "minus" : ""}">${w.points > 0 ? "+" : ""}${w.points}</em></li>`).join("");
    $("noRows").hidden = r.rows.length > 0;
    drawPhoto(); drawGrid(r.perCard);
  }

  /* ---------- 끌어서 자리 옮기기 (마우스·터치 공통) ---------- */
  function moveTo(p, x, y) {   // 카드가 있는 칸이면 서로 맞바꾼다
    const other = placed.find(o => o !== p && o.x === x && o.y === y);
    if (other) { other.x = p.x; other.y = p.y; }
    p.x = x; p.y = y; render();
  }
  const grid = $("grid");
  let drag = null;
  function dragTo() {
    const { ghost, dx, dy, x, y } = drag;
    ghost.style.left = x - dx + "px"; ghost.style.top = y - dy + "px";
    const under = document.elementFromPoint(x, y), over = under && under.closest("#grid .cell");
    if (over !== drag.over) { drag.over && drag.over.classList.remove("over"); over && over.classList.add("over"); drag.over = over; }
  }
  function edgeScroll() {   // 화면 위아래 끝으로 끌면 판을 따라 스크롤한다
    if (!drag || !drag.ghost) return;
    const v = drag.y < 60 ? -9 : drag.y > innerHeight - 60 ? 9 : 0;
    if (v) { scrollBy(0, v); dragTo(); }
    requestAnimationFrame(edgeScroll);
  }
  grid.addEventListener("pointerdown", e => {
    const el = e.target.closest(".cell.has");
    if (!el || e.button > 0 || drag) return;
    const r = el.getBoundingClientRect();
    drag = { id: e.pointerId, el, card: placed.find(p => p.en === el.dataset.en), x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, ghost: null, over: null };
    el.setPointerCapture(e.pointerId);
  });
  grid.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.ghost) {
      if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < 6) return;
      drag.ghost = Object.assign(new Image(), { src: `img/cards/${drag.card.en}.png`, alt: "", className: "ghost" });
      drag.ghost.style.width = drag.w + "px";
      document.body.appendChild(drag.ghost); drag.el.classList.add("lift");
      requestAnimationFrame(edgeScroll);
    }
    dragTo();
  });
  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.ghost) return;
    d.ghost.remove(); d.el.classList.remove("lift"); d.over && d.over.classList.remove("over");
    if (!cancel && d.over && placed.includes(d.card)) moveTo(d.card, +d.over.dataset.x, +d.over.dataset.y);
  }
  grid.addEventListener("pointerup", e => endDrag(e, false));
  grid.addEventListener("pointercancel", e => endDrag(e, true));
  grid.addEventListener("keydown", e => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], en = e.target.dataset.en;
    if (!step || !en || drag) return;
    e.preventDefault();
    const p = placed.find(o => o.en === en);
    moveTo(p, p.x + step[0], p.y + step[1]);
    grid.querySelector(`[data-en="${en}"]`).focus();
  });

  /* ---------- 내 카드 고르기: 완료를 눌러야 판에 반영된다 ---------- */
  const picker = $("picker"), BY_NAME = Object.values(BY_EN).sort((a, b) => a.name.localeCompare(b.name, "ko"));
  let picked = [];   // 팝업에서 선택한 카드의 영문 이름
  function openPicker() {
    picked = placed.map(p => p.en); $("search").value = ""; listCards();
    picker.showModal(); picker.scrollTop = 0;
  }
  function cardButton(c, on) {
    const b = document.createElement("button");
    b.type = "button"; b.setAttribute("aria-pressed", on);
    b.innerHTML = `<img src="img/cards/${c.en}.png" alt="">${c.name}`;
    b.onclick = () => {
      picked = on ? picked.filter(en => en !== c.en) : [...picked, c.en]; listCards();
      if (!on) $("pickedList").scrollLeft = $("pickedList").scrollWidth;
    };
    return b;
  }
  function listCards() {
    const q = $("search").value.trim(), rest = BY_NAME.filter(c => !picked.includes(c.en) && c.name.includes(q));
    $("pickCount").textContent = `${picked.length}장`;
    $("pickedList").replaceChildren(...picked.map(en => cardButton(BY_EN[en], true)));
    if (!picked.length) $("pickedList").innerHTML = "<p>아직 선택한 카드가 없어요.</p>";
    $("restList").replaceChildren(...rest.map(c => cardButton(c, false)));
    $("noHit").hidden = rest.length > 0;
  }
  function freeSpot() {   // 놓인 카드와 맞닿은 빈 칸 중 판이 가장 덜 커지는 자리
    if (!placed.length) return { x: 0, y: 0 };
    const taken = (x, y) => placed.some(p => p.x === x && p.y === y);
    const size = s => { const xs = [...placed, s].map(p => p.x), ys = [...placed, s].map(p => p.y); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 100 + (Math.max(...xs) - Math.min(...xs) + 1) * (Math.max(...ys) - Math.min(...ys) + 1); };
    return placed.flatMap(p => [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, b]) => ({ x: p.x + a, y: p.y + b })))
      .filter(s => !taken(s.x, s.y)).sort((a, b) => size(a) - size(b))[0];
  }
  function applyPicked() {
    const gone = placed.filter(p => !picked.includes(p.en)), added = picked.filter(en => !placed.some(p => p.en === en));
    placed = placed.filter(p => picked.includes(p.en));
    placed.forEach(p => { p.sure = true; });   // 목록을 보고 완료했으니 이름은 확인된 것으로 본다
    // 잘못 읽은 카드를 빼고 맞는 카드를 고르면 그 자리에 넣는다. 자리가 여럿이면 사진에서 더 비슷하게 읽힌 쪽
    const rank = (p, en) => { const i = (p.ranked || []).findIndex(r => r.en === en); return i < 0 ? 99 : i; };
    const pairs = added.flatMap(en => gone.map(p => ({ en, p, r: rank(p, en) }))).sort((a, b) => a.r - b.r), spot = new Map();
    for (const { en, p } of pairs) if (!spot.has(en) && ![...spot.values()].includes(p)) spot.set(en, p);
    for (const [en, p] of spot) placed.push({ ...p, ...BY_EN[en], sure: true });
    for (const en of added) if (!spot.has(en)) placed.push({ ...BY_EN[en], ...freeSpot(), sure: true });
    $("status").hidden = true;
    picker.close(); render();
  }
  $("editBtn").onclick = openPicker;
  $("search").oninput = listCards;
  $("doneBtn").onclick = applyPicked;
  $("cancelBtn").onclick = () => picker.close();

  /* ---------- 입력 ---------- */
  for (const id of ["camera", "upload"]) $(id).onchange = e => { const f = e.target.files[0]; e.target.value = ""; readFile(f); };
  $("manual").onclick = () => {
    job++; photo = null; placed = []; $("status").hidden = true; $("work").hidden = false; render();
    $("work").scrollIntoView({ behavior: "smooth" }); openPicker();
  };
  addEventListener("dragover", e => { e.preventDefault(); $("drop").classList.add("over"); });
  addEventListener("dragleave", e => { if (!e.relatedTarget) $("drop").classList.remove("over"); });
  addEventListener("drop", e => { e.preventDefault(); $("drop").classList.remove("over"); readFile(e.dataTransfer.files[0]); });
})();

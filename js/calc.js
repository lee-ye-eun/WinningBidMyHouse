/* 계산기 화면: 사진 → CardVision.recognize → placed(배치) → Scoring.score → 그리기.
   placed가 유일한 상태이고, 인식 결과든 손으로 고친 것이든 여기에 들어온 뒤 다시 계산한다. */
(function () {
  "use strict";
  const BY_EN = Object.fromEntries(CARDS.map(([name, en, price, cells]) => [en, { name, en, price, cells }]));
  const HAND_SIZE = 4;    // 한 사람이 배치하는 카드 수(룰북 v3). 다르면 빠뜨린 카드가 없는지 묻는다
  const $ = id => document.getElementById(id);
  let placed = [];        // [{ en, name, price, cells, x, y, sure, ranked, corners }]
  let photo = null;       // 화면에 그릴 사진 canvas
  let moving = null;      // 자리를 옮기는 중인 카드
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
      photo = c; moving = null;
      placed = r.cards.map(k => ({ ...BY_EN[k.en], x: k.x, y: k.y, sure: k.sure, ranked: k.ranked, corners: k.corners }));
      const unsure = placed.filter(p => !p.sure).length;
      if (!placed.length) say("카드를 찾지 못했어요. 카드 전체가 보이도록 위에서 밝게 다시 찍거나, 아래 판에 직접 놓아 주세요.", "warn");
      else if (unsure) say(`카드 ${placed.length}장을 찾았어요. ‘확인’ 표시가 붙은 ${unsure}장은 이름이 맞는지 봐 주세요.`, "warn");
      else if (placed.length < HAND_SIZE) say(`카드를 ${placed.length}장만 찾았어요. 빠진 카드가 있으면 아래 판에서 +를 눌러 놓아 주세요.`, "warn");
      else if (r.groups > 1) say(`카드 ${placed.length}장을 찾았는데, 서로 떨어진 무리가 ${r.groups}개예요. 배치가 맞는지 봐 주세요.`, "warn");
      else say(`카드 ${placed.length}장을 찾았어요. 다르게 읽힌 카드가 있으면 아래 판에서 눌러 고치세요.`, "ok");
      $("work").hidden = false;
      render();
      $("status").scrollIntoView({ behavior: "smooth", block: "start" });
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
  function drawGrid(perCard) {
    const xs = placed.map(p => p.x), ys = placed.map(p => p.y);
    const x0 = placed.length ? Math.min(...xs) - 1 : 0, x1 = placed.length ? Math.max(...xs) + 1 : 0;
    const y0 = placed.length ? Math.min(...ys) - 1 : 0, y1 = placed.length ? Math.max(...ys) + 1 : 0;
    const grid = $("grid"); grid.innerHTML = "";
    grid.style.setProperty("--cols", x1 - x0 + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = placed.findIndex(p => p.x === x && p.y === y), p = placed[i], b = document.createElement("button");
      b.type = "button"; b.className = "cell";
      if (p) {
        b.classList.add("has"); if (!p.sure) b.classList.add("unsure"); if (moving === p) b.classList.add("moving");
        b.setAttribute("aria-label", `${p.name}, 가치 ${p.price}, 얻은 점수 ${perCard[i]}${p.sure ? "" : ", 확인 필요"}. 눌러서 고치기`);
        b.innerHTML = `<img src="img/cards/${p.en}.png" alt="" draggable="false"><span class="net${perCard[i] ? "" : " zero"}">${perCard[i] > 0 ? "+" : ""}${perCard[i]}</span>${p.sure ? "" : '<span class="ask">확인</span>'}`;
      } else {
        b.textContent = "+"; b.setAttribute("aria-label", moving ? "여기로 옮기기" : "여기에 카드 놓기");
      }
      b.onclick = () => {
        if (moving) {   // 카드가 있는 칸이면 서로 맞바꾼다
          if (p && p !== moving) { p.x = moving.x; p.y = moving.y; }
          moving.x = x; moving.y = y; moving = null; render();
        } else openPicker(p, x, y);
      };
      grid.appendChild(b);
    }
    $("gridHint").textContent = moving ? `${moving.name} 카드를 옮길 칸을 누르세요.` : "카드를 누르면 바꾸거나 옮기거나 뺄 수 있고, +를 누르면 카드를 놓을 수 있어요.";
  }
  function render() {
    const r = Scoring.score(placed);
    $("total").textContent = r.total;
    $("rows").innerHTML = r.rows.map(w => `<li><b>${w.label}</b><span>${w.detail}</span><em class="${w.points < 0 ? "minus" : ""}">${w.points > 0 ? "+" : ""}${w.points}</em></li>`).join("");
    $("noRows").hidden = r.rows.length > 0;
    drawPhoto(); drawGrid(r.perCard);
  }

  /* ---------- 카드 고르기 ---------- */
  const picker = $("picker");
  let target = null;
  function openPicker(p, x, y) {
    target = { p, x, y };
    $("pickTitle").textContent = p ? `${p.name} 카드 고치기` : "놓을 카드 고르기";
    $("pickTools").hidden = !p; $("okBtn").hidden = !p || p.sure;
    $("search").value = ""; listCards();
    picker.showModal(); picker.scrollTop = 0;
  }
  function listCards() {
    const q = $("search").value.trim(), { p } = target, list = $("pickList"); list.innerHTML = "";
    // 사진에서 비슷하게 읽힌 카드를 먼저 보여 준다
    const rank = p && p.ranked ? p.ranked.map(r => r.en) : [];
    const order = [...rank.map(en => BY_EN[en]), ...Object.values(BY_EN).filter(c => !rank.includes(c.en)).sort((a, b) => a.name.localeCompare(b.name, "ko"))];
    const hits = order.filter(c => c.name.includes(q));
    hits.forEach(c => {
      const b = document.createElement("button"), now = p && p.en === c.en, used = !now && placed.some(o => o.en === c.en);
      b.type = "button"; b.disabled = used; b.className = now ? "now" : "";
      b.innerHTML = `<img src="img/cards/${c.en}.png" alt="" loading="lazy"><span>${c.name}${used ? " · 놓음" : ""}</span>`;
      b.onclick = () => {
        if (p) Object.assign(p, c, { sure: true }); else placed.push({ ...c, x: target.x, y: target.y, sure: true });
        picker.close(); render();
      };
      list.appendChild(b);
    });
    $("noHit").hidden = hits.length > 0;
  }
  $("search").oninput = listCards;
  $("okBtn").onclick = () => { target.p.sure = true; picker.close(); render(); };
  $("moveBtn").onclick = () => { moving = target.p; picker.close(); render(); };
  $("removeBtn").onclick = () => { placed = placed.filter(o => o !== target.p); picker.close(); render(); };
  $("closeBtn").onclick = () => picker.close();
  picker.addEventListener("click", e => { if (e.target === picker) picker.close(); });

  /* ---------- 입력 ---------- */
  for (const id of ["camera", "upload"]) $(id).onchange = e => { const f = e.target.files[0]; e.target.value = ""; readFile(f); };
  $("manual").onclick = () => {
    job++; photo = null; placed = []; moving = null; $("status").hidden = true; $("work").hidden = false; render();
    $("work").scrollIntoView({ behavior: "smooth" });
  };
  addEventListener("dragover", e => { e.preventDefault(); $("drop").classList.add("over"); });
  addEventListener("dragleave", e => { if (!e.relatedTarget) $("drop").classList.remove("over"); });
  addEventListener("drop", e => { e.preventDefault(); $("drop").classList.remove("over"); readFile(e.dataTransfer.files[0]); });
})();

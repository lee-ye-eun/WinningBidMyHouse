/* 배치 점수 계산. 화면·사진 인식과 무관한 순수 함수만 둔다.
   점수 규칙은 RULES에 하나씩 등록하고, ACTIVE_RULES에 적힌 규칙만 계산에 쓴다.
   규칙 = { id, name, apply(ctx) }. ctx는 배치 전체이고 [{ from, to, slot, label, detail, points }]를 돌려준다.
   to/slot은 이웃 칸과 무관한 규칙(예: 가장 긴 줄 보너스)이면 생략한다. */
(function (root) {
  "use strict";
  const OFFSET = { TL: [-1, -1], T: [0, -1], TR: [1, -1], L2: [-2, 0], L: [-1, 0], R: [1, 0], R2: [2, 0], BL: [-1, 1], B: [0, 1], BR: [1, 1] };
  const SLOT_KO = { TL: "왼쪽 위", T: "위", TR: "오른쪽 위", L2: "왼쪽 두 번째", L: "왼쪽", R: "오른쪽", R2: "오른쪽 두 번째", BL: "왼쪽 아래", B: "아래", BR: "오른쪽 아래" };

  const RULES = {
    // 초록 칸: 그 자리에 놓인 가구의 가치 × 배율
    multiplier: {
      id: "multiplier", name: "초록 칸 배율",
      apply: ctx => ctx.influences()
        .filter(i => i.value > 0)
        .map(i => ({
          from: i.from, to: i.to, slot: i.slot, points: i.target.price * i.value,
          label: `${i.source.name} ${SLOT_KO[i.slot]} 칸 ×${i.value}`,
          detail: `${i.target.name}(${i.target.price}) × ${i.value}`,
        })),
    },
  };
  const ACTIVE_RULES = ["multiplier"];

  function makeContext(placed) {
    const at = new Map(placed.map((c, i) => [c.x + "," + c.y, i]));
    if (at.size !== placed.length) throw new Error("한 칸에 카드가 두 장 있습니다.");
    return {
      placed,
      // 카드가 실제로 놓인 이웃 칸에 닿는 영향판 칸 전부. value의 부호는 거르지 않는다
      influences() {
        const out = [];
        placed.forEach((source, from) => {
          for (const [slot, value] of Object.entries(source.cells)) {
            const [dx, dy] = OFFSET[slot], to = at.get((source.x + dx) + "," + (source.y + dy));
            if (to !== undefined) out.push({ from, to, slot, value, source, target: placed[to] });
          }
        });
        return out;
      },
    };
  }

  // placed: [{ name, price, cells, x, y }] → { total, rows, perCard }
  function score(placed, ruleIds = ACTIVE_RULES, rules = RULES) {
    const ctx = makeContext(placed);
    const rows = ruleIds.flatMap(id => rules[id].apply(ctx).map(r => ({ rule: id, ...r })));
    const perCard = placed.map(() => 0);
    rows.forEach(r => { if (r.from !== undefined) perCard[r.from] += r.points; });
    return { total: rows.reduce((s, r) => s + r.points, 0), rows, perCard };
  }

  const api = { score, RULES, ACTIVE_RULES, OFFSET, SLOT_KO };
  if (typeof module !== "undefined") module.exports = api;
  root.Scoring = api;
})(typeof self !== "undefined" ? self : globalThis);

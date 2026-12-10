// 밀프렙 계산 규칙 (브라우저·node 같이 씀). AI 호출 없음: recipes.json + prices.json 만으로 조합한다.
(function (root) {
  const STAGES = ["prep", "grain", "oven", "boil", "pan", "mix", "pack"];
  const GOALS = ["diet", "muscle", "budget", "easy"];
  // 곁들임(12/11 주열 님 "메인 메뉴가 나오고 그다음에 사이드를 고를 수 있게"): 사 오기만 하면 되거나 삶기만 하는 것. 값은 1끼 양
  const SIDES = { cherrytomato: 100, egg: 1, gim: 1, kimchi: 50, apple: 0.5, banana: 100 };

  // 주재료가 아닌 것(밥·양념): 한 주에 여러 번 써도 괜찮음
  const BASE = new Set(["rice", "brownrice", "barley", "mixgrain", "instantrice", "oats", "oil", "sesameoil", "sugar", "salt", "pepper",
    "garlic", "greenonion", "soysauce", "gochujang", "gochugaru", "doenjang", "oystersauce", "sesame", "curry", "kimchi"]);
  const mainIng = r => r.ing.map(i => i.id).filter(id => !BASE.has(id));
  // 한 주에 같은 꼴(볶음밥+볶음밥)이 둘이면 메뉴가 하나처럼 보인다(12/9 점검: 계획 80개 중 28개). 이름의 꼴, 없으면 type
  const FORMS = /볶음밥|덮밥|비빔밥|유부초밥|김밥|주먹밥|파스타|우동|소면|국수|샐러드|카레|랩|샌드위치|토스트|오트밀/;
  // 맛의 바탕이 같으면(김치+김치) 메뉴가 둘이어도 한 가지 맛으로 느껴진다(12/9 기본 계획 점검)
  const TASTES = ["kimchi", "curry", "gochujang", "doenjang", "oystersauce", "tomato"];
  const tastesOf = r => r.ing.map(i => i.id).filter(id => TASTES.includes(id));
  const formOf = r => ((r.name?.ko || "").match(FORMS) || [r.type || r.id])[0];
  // 밥솥으로 짓는 밥(쌀·현미·보리·잡곡). 즉석밥·리소토·필라프처럼 따로 익히는 것은 메뉴 단계 그대로 둔다
  const GRAINS = ["rice", "brownrice", "barley", "mixgrain"];
  const hasGrain = r => r.ing.some(i => GRAINS.includes(i.id)) && !/리소토|필라프|도리아|죽/.test(r.name?.ko || "")
    && r.steps.some(s => s.stage === "grain");
  // 일요일 한 번에 드는 시간: 레시피 시간을 더하되 밥은 한 솥에 한 번 짓는다(밥 든 메뉴가 둘 이상이면 하나 빼고 30분씩 뺌, check.js 밥 메뉴 최소 30분)
  const cookMinutes = menu => menu.reduce((a, m) => a + m.r.minutes, 0) - 30 * Math.max(0, menu.filter(m => hasGrain(m.r)).length - 1);
  function storeItem(menu) {
    const order = [...menu].sort((a, b) => a.r.keepDays - b.r.keepDays);
    const list = (l, d) => order.map(m => `${m.r.name?.[l] || m.r.id} ${m.r.keepDays}${d}`).join(" → ");
    return { r: { id: "_store", name: { ko: "보관", en: "Storing", ja: "保存" } }, text: {
      ko: `다 담았으면 뚜껑을 연 채 20~30분 식힌 뒤 덮어 냉장한다. 보관일이 짧은 것부터 먹는다: ${list("ko", "일")}.`,
      en: `Once packed, cool 20–30 min with lids open, then cover and refrigerate. Eat the shortest-keeping first: ${list("en", " days")}.`,
      ja: `詰め終えたら蓋を開けたまま20〜30分冷まし、蓋をして冷蔵する。保存期間の短いものから食べる：${list("ja", "日")}。`,
    } };
  }
  function grainItem(gm, pm) {
    const need = {};
    for (const m of gm) for (const i of m.r.ing) if (GRAINS.includes(i.id)) need[i.id] = (need[i.id] || 0) + i.qty * m.servings;
    const n = gm.reduce((s, m) => s + m.servings, 0);
    const mixed = Object.keys(need).some(id => id !== "rice");   // 현미·보리·잡곡이 섞이면 더 불리고 오래
    const list = l => Object.entries(need).map(([id, q]) => `${pm[id].name[l]} ${Math.round(q)}g`).join(" + ");
    const min = mixed ? 50 : 40;
    const text = {
      ko: `${list("ko")}(${n}끼분)을 한꺼번에 물이 맑아질 때까지 씻어 ${mixed ? "1시간" : "30분"} 불린 뒤, 밥솥 눈금까지 물을 붓고 ${mixed ? "잡곡" : "백미"} 모드로 짓는다(약 ${min}분). 다 되면 10분 뜸 들이고 고루 섞어 한 김 식힌다.`,
      en: `Rinse ${list("en")} (${n} meals) together until the water runs clear, soak ${mixed ? "1 hour" : "30 min"}, fill water to the rice-cooker line and cook on ${mixed ? "multigrain" : "white rice"} mode (about ${min} min). Rest 10 min, fluff and let cool.`,
      ja: `${list("ja")}（${n}食分）をまとめて水が澄むまで洗い、${mixed ? "1時間" : "30分"}浸水させ、炊飯器の目盛りまで水を入れて${mixed ? "雑穀" : "白米"}モードで炊く（約${min}分）。炊けたら10分蒸らして混ぜ、粗熱を取る。`,
    };
    // 할 일 이름은 '이번 주 밥' 하나(12/11: 메뉴 이름 5개를 가운뎃점으로 잇던 것)
    return { r: { id: "_grain", name: { ko: "이번 주 밥", en: "Rice for the week", ja: "今週のご飯" } }, text, minutes: min, grain: need };
  }
  const byId = prices => Object.fromEntries(prices.items.map(p => [p.id, p]));
  const unitPrice = p => p.price / p.per;
  const recipeCost = (r, pm) => r.ing.reduce((s, i) => s + i.qty * unitPrice(pm[i.id]), 0);
  const allergensOf = (r, pm) => [...new Set(r.ing.flatMap(i => pm[i.id].allergens))];

  // 같은 seed면 같은 결과. "다른 메뉴" 버튼은 seed만 바꾼다.
  function jitter(id, seed) {
    let h = seed * 2654435761;
    for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return ((h >>> 0) % 1000) / 1000;
  }

  // 요일마다 다른 메뉴(12/10 주열 님 "누가 맨날 똑같은 걸 먹냐"): 끼니 자리(날×하루 끼니) 수만큼, 최대 5개.
  // 살 재료가 늘지 않게 하는 건 pick 의 재료 겹침 점수가 맡는다(같은 재료를 다른 양념·조리법으로)
  function menuCount(slots) {
    return Math.min(slots, 5);
  }

  // 메뉴 목록 → 인분 나누기, 장보기(포장 단위 올림), 쓰는 양 재료비, 장볼 돈
  function shopFor(chosen, meals, pm, opt) {
    const have = opt.have || [];
    // 끼니 자리 단위로 나눈다: 여럿이 먹으면 한 자리에 같은 메뉴를 사람 수만큼
    const people = opt.people || 1, slots = meals / people;
    const base = Math.floor(slots / chosen.length), rem = slots % chosen.length;
    const menu = chosen.map((r, i) => ({ r, servings: (base + (i < rem ? 1 : 0)) * people }));
    const need = {}, uses = {};
    for (const m of menu) for (const i of m.r.ing) {
      need[i.id] = (need[i.id] || 0) + i.qty * m.servings;
      (uses[i.id] = uses[i.id] || []).push(m.r);
    }
    // 곁들임: 요일마다 고른 것 × 사람 수 × 하루 끼니
    for (const [d, ids] of Object.entries(opt.sides || {})) if (d < (opt.days || 0)) for (const id of ids) if (SIDES[id] && pm[id]) {
      need[id] = (need[id] || 0) + SIDES[id] * people * (opt.perDay || 1);
      uses[id] = uses[id] || [];
    }
    const shop = Object.entries(need).map(([id, n]) => {
      const p = pm[id];
      const buy = Math.ceil(n / p.buy - 1e-9) * p.buy; // 흔한 포장 단위로 올림
      return { item: p, need: n, buy, uses: uses[id], have: have.includes(id), usedCost: n * unitPrice(p), buyCost: buy * unitPrice(p) };
    });
    const used = shop.reduce((s, x) => s + x.usedCost, 0);
    const buy = shop.filter(x => !x.have && !(opt.skipPantry && x.item.pantry)).reduce((s, x) => s + x.buyCost, 0);
    return { menu, shop, used, buy };
  }

  // 목표(여러 개)·예산·알레르기·뺄 재료·가진 재료로 메뉴를 고른다.
  // 예산 기준은 '이번에 실제로 사는 돈'(포장 단위, 집에 있는 양념·쌀·가진 재료 빼고) ≤ 1끼 예산 × 끼니 수.
  // pin: 그대로 둘 메뉴 id(순서 유지), skip: 다시 안 고를 메뉴 id, count: 메뉴 수 직접 지정(바꾸기·빼기용)
  function pick(opt, recipes, pm, seed) {
    const goals = opt.goals?.length ? opt.goals : [opt.goal || "budget"];
    const have = opt.have || [], ban = opt.ban || [], skip = opt.skip || [], avoid = opt.avoid || [], recent = opt.recent || [];
    const ok = r => !skip.includes(r.id) && !r.ing.some(i => ban.includes(i.id))
      && !allergensOf(r, pm).some(a => opt.exclude.includes(a));
    const k = opt.count ? Math.max(1, Math.min(opt.count, 6, opt.days * opt.perDay)) : menuCount(opt.days * opt.perDay);
    const limit = opt.budget * opt.meals;
    // pin 의 null 은 "이 자리에 새 메뉴"(바꾸기한 자리를 그대로 지킴)
    const slots = (opt.pin || []).slice(0, k).map(id => recipes.find(r => r.id === id)).map(r => (r && ok(r) ? r : null));
    const fixed = new Set(slots.filter(Boolean));   // 사람이 남겨 둔 메뉴는 아래 예산 맞추기에서도 안 바꿈
    const left = recipes.filter(r => ok(r) && !slots.includes(r));
    const goalHit = r => r.goals.filter(g => goals.includes(g)).length;
    // 메뉴를 하나 더 넣을 때 장볼 돈이 얼마나 느나(이미 산 포장을 같이 쓰면 적게 늘어남)
    const buyOf = list => (list.length ? shopFor(list, opt.meals, pm, opt).buy : 0);
    const next = () => {
      const chosen = slots.filter(Boolean);
      const bought = new Set(chosen.flatMap(c => c.ing.map(x => x.id)));
      const proteins = chosen.map(r => r.protein), forms = chosen.map(formOf), tastes = new Set(chosen.flatMap(tastesOf));
      const nowBuy = buyOf(chosen);
      const share = limit / k;                        // 메뉴 한 자리 몫의 예산
      let best = 0, bestScore = Infinity;
      left.forEach((r, i) => {
        const cost = recipeCost({ ing: r.ing.filter(x => !have.includes(x.id)) }, pm); // 집에 있는 재료 값은 빼고 1인분 값을 본다
        const extra = Math.max(0, buyOf([...chosen, r]) - nowBuy);
        const onTrack = nowBuy + extra <= share * (chosen.length + 1);
        const newFresh = r.ing.filter(x => !pm[x.id].pantry && !have.includes(x.id) && !bought.has(x.id)).length; // 새로 사야 하는 재료 수
        const haveHit = r.ing.filter(x => have.includes(x.id)).length;
        const score = (cost > opt.budget ? 100 + cost / opt.budget : 0)   // 1인분이 예산보다 비싼 메뉴는 억지로 안 넣음
          + 1.5 * extra / share + (onTrack ? 0 : 4)       // 장볼 돈: 예산 몫 안에서 덜 느는 메뉴 먼저
          + (goalHit(r) ? -0.5 * goalHit(r) : 50)         // 목표 맞는 메뉴 먼저
          - 2 * haveHit + (have.length && !haveHit ? 1 : 0) // 가진 재료를 쓰는 메뉴 먼저
          + (avoid.includes(r.id) ? 4 : 0)                // '다시 짜기': 방금 본 메뉴는 뒤로(재료 겹침 점수보다 커야 같은 판이 안 나옴)
          + (recent.includes(r.id) ? 6 : 0)               // 지난 몇 주에 먹은 메뉴는 뒤로(예산 몫 벌점 4보다 크게, 예산 맞추기에서만 되돌아옴)
          + (proteins.filter(p => p === r.protein).length >= 2 ? 8 : 0) + (forms.includes(formOf(r)) ? 6 : 0) + (tastesOf(r).some(t => tastes.has(t)) ? 7 : 0) + newFresh + 1.5 * jitter(r.id, seed); // 이미 사는 재료를 같이 쓰는 메뉴 먼저
        if (score < bestScore) { bestScore = score; best = i; }
      });
      return left.splice(best, 1)[0];
    };
    slots.forEach((r, i) => { if (!r && left.length) slots[i] = next(); });
    while (slots.length < k && left.length) slots.push(next());
    let chosen = slots.filter(Boolean);

    // 예산 맞추기: 장볼 돈이 넘으면 메뉴 하나씩 바꿔 본다(목표가 맞는 메뉴로만). 그래도 넘으면 메뉴 수를 4개까지 줄여 본다.
    let buy = buyOf(chosen);
    // 예산 안으로 들어가는 바꾸기가 여럿이면 안 먹어 본(최근·방금 본 아닌) 메뉴를 고르고, 없으면 가장 많이 줄이는 바꾸기
    const stale = r => (recent.includes(r.id) ? 2.5 : 0) + (avoid.includes(r.id) ? 2 : 0) + jitter(r.id, seed);
    // 목표에 맞는 메뉴로만 바꿔서도 넘으면, 두 번째 차례에는 목표가 다른 싼 메뉴로도 바꾼다(예산이 먼저). 그렇게 섞었으면 relaxed 로 알린다
    let relaxed = false;
    for (const relax of [false, true]) for (let round = 0; round < 12 && buy > limit; round++) {
      let fit = null, fitPref = Infinity, best = null, bestBuy = Infinity;
      const consider = list => {
        const b = buyOf(list);
        if (b <= limit) {
          const pref = list.reduce((x, r) => x + stale(r), 0) + 3 * (list.length - new Set(list.map(formOf)).size) + 3 * (list.flatMap(tastesOf).length - new Set(list.flatMap(tastesOf)).size); // 같은 꼴·같은 맛 둘은 뒤로
          if (pref < fitPref) { fitPref = pref; fit = { list, b }; }
        } else {
          // 어떻게 해도 넘을 때(포장 단위가 끼니에 비해 너무 클 때)도 매주 똑같지 않게: 최근 메뉴엔 한도의 5%씩 벌점
          const sc = b + list.reduce((x, r) => x + stale(r), 0) * 0.05 * limit;
          if (b < buy - 1 && sc < bestBuy) { bestBuy = sc; best = { list, b }; }
        }
      };
      chosen.forEach((r, i) => {
        if (fixed.has(r)) return;
        for (const c of left) {
          if (recipeCost(c, pm) > opt.budget || (!relax && goalHit(r) && !goalHit(c))) continue;
          const list = chosen.slice(); list[i] = c;
          consider(list);
        }
      });
      if (!fit && !best && !opt.count && chosen.length > 4) {
        chosen.forEach((r, i) => { if (!fixed.has(r)) consider(chosen.filter((_, j) => j !== i)); });
      }
      const step = fit || best;
      if (!step) break;
      if (relax && step.list.some(r => !goalHit(r) && !chosen.includes(r))) relaxed = true;
      for (const r of chosen) if (!step.list.includes(r)) left.push(r);
      chosen = step.list; buy = step.b;
      for (const r of chosen) { const at = left.indexOf(r); if (at >= 0) left.splice(at, 1); }
    }
    chosen.relaxed = relaxed; // 배열에 붙여 plan 으로 넘김
    return chosen;
  }

  // opt: {goals:[], people, days, perDay, budget(1끼 원), exclude:[알레르기], ban:[재료], have:[재료], pin, skip, count, skipPantry}
  // 요일 배정: 일요일에 한 번 만들어 월요일부터 먹는다. 보관일 짧은 메뉴(menu 앞쪽)를 앞 요일에.
  // 만든 날부터 d+1일째 요일이 보관일을 넘으면 그 끼니는 만들자마자 얼려 두고 전날 밤 냉장실로(12/9 USDA·FSA·식품안전나라 확인)
  // 메뉴를 돌아가며 놓는다(A B C D A): 같은 메뉴가 이틀 내리 나오지 않게. menu 는 보관일 짧은 것부터라 빨리 상하는 게 앞날에
  function weekOf(menu, opt) {
    const people = opt.people || 1, left = menu.map(m => m.servings / people), order = [];
    for (let n = -1; order.length < opt.days * opt.perDay && n !== order.length;) { n = order.length; menu.forEach((m, i) => { if (left[i] > 0) { left[i]--; order.push(i); } }); }
    return Array.from({ length: opt.days }, (_, d) => ({ day: d, meals: Array.from({ length: opt.perDay }, (_, k) => {
      const i = order[d * opt.perDay + k];
      return { m: i, freeze: d + 1 > menu[i].r.keepDays };
    }) }));
  }

  function plan(opt, recipeData, prices, seed = 0) {
    const pm = byId(prices);
    const meals = opt.people * opt.days * opt.perDay;
    const limit = opt.budget * meals;
    // 입력이 바뀌면 고르는 순서도 바뀌게: seed 에 입력값 해시를 섞는다(같은 입력+같은 seed 면 같은 결과)
    const key = JSON.stringify([opt.goals || opt.goal, opt.budget, opt.people, opt.days, opt.perDay, opt.have, opt.ban, opt.exclude]);
    let h = 0;
    for (const c of key) h = (Math.imul(h, 31) + c.charCodeAt(0)) | 0;
    const chosen = pick({ ...opt, meals }, recipeData.recipes, pm, seed + (h >>> 0) % 100000);
    if (!chosen.length) return { meals, menu: [], shop: [], steps: [], totals: { used: 0, buy: 0, perMeal: 0, limit }, overBudget: false, overBy: 0, empty: true };
    const have = opt.have || [];
    const s = shopFor(chosen, meals, pm, opt);
    // 보관일이 짧은 메뉴가 위(먼저 먹기): 빨리 상하는 재료를 쓴 메뉴를 앞쪽 날에
    const menu = s.menu.map(m => ({ ...m, cost: recipeCost(m.r, pm), allergens: allergensOf(m.r, pm), haveHit: m.r.ing.filter(x => have.includes(x.id)).length }))
      .sort((a, b) => (opt.keepOrder ? 0 : a.r.keepDays - b.r.keepDays)); // 사람이 요일마다 고른 뒤엔 그 순서 그대로(보관일 넘는 날은 냉동 표시가 맡음)
    const shop = s.shop.sort((a, b) => (a.have || a.item.pantry ? 1 : 0) - (b.have || b.item.pantry ? 1 : 0) || b.buyCost - a.buyCost);
    const steps = STAGES.map(stage => ({
      stage,
      items: menu.flatMap(m => {
        const xs = m.r.steps.filter(x => x.stage === stage && !(stage === "grain" && hasGrain(m.r)));
        return xs.length ? [{ r: m.r, text: Object.fromEntries(Object.keys(xs[0].text).map(l => [l, xs.map(x => x.text[l] || x.text.ko).join(" ")])) }] : [];
      }),
    }));
    // 밥은 메뉴마다 따로 짓지 않는다: 이번 주 쌀·잡곡 총량을 한 줄로(12/9 "도시락용 쌀밥을 짓는다"가 메뉴마다 반복되던 것)
    const gm = menu.filter(m => hasGrain(m.r));
    if (gm.length) steps[STAGES.indexOf("grain")].items.unshift(grainItem(gm, pm));
    // 식히기·냉장도 메뉴마다 말하지 않고 맨 끝 한 줄로, 보관일 짧은 것부터 먹는 순서를 붙인다
    const sides = sideCount(opt);
    if (sides.egg) steps[STAGES.indexOf("boil")].items.push({ r: { id: "_egg", name: { ko: "곁들임 달걀", en: "Side eggs", ja: "副菜の卵" } }, text: {
      ko: `달걀 ${sides.egg}개를 끓는 물에 10분 삶아 찬물에 식힌 뒤 껍질째 냉장한다.`,
      en: `Boil ${sides.egg} eggs for 10 min, cool in cold water and refrigerate in the shell.`,
      ja: `卵${sides.egg}個を沸騰した湯で10分ゆで、冷水で冷まして殻付きのまま冷蔵する。` } });
    const packs = Object.keys(sides).filter(id => id !== "egg");
    if (packs.length) steps[STAGES.indexOf("pack")].items.push({ r: { id: "_side", name: { ko: "곁들임", en: "Sides", ja: "副菜" } }, text: {
      ko: `${packs.map(id => pm[id].name.ko).join(", ")}은 도시락 옆 칸이나 작은 용기에 따로 담는다. 과일·채소는 씻어 물기를 닦는다.`,
      en: `Pack ${packs.map(id => pm[id].name.en).join(", ")} in a separate small container. Wash and dry fruit and vegetables.`,
      ja: `${packs.map(id => pm[id].name.ja).join("、")}は小さな容器に別に詰める。果物・野菜は洗って水気を拭く。` } });
    steps[STAGES.indexOf("pack")].items.push(storeItem(menu));
    const overBy = Math.max(0, s.buy - limit);
    return { meals, menu, week: weekOf(menu, opt), shop, steps: steps.filter(x => x.items.length), totals: { used: s.used, buy: s.buy, perMeal: s.used / meals, limit }, overBudget: overBy > 0, overBy,
      haveUsed: shop.filter(x => x.have).length, goalMixed: !!chosen.relaxed };
  }

  // 곁들임을 고른 끼니 수(요일 × 사람 × 하루 끼니). 달걀은 개수
  function sideCount(opt) {
    const n = {};
    for (const [d, ids] of Object.entries(opt.sides || {})) if (d < (opt.days || 0)) for (const id of ids) if (SIDES[id])
      n[id] = (n[id] || 0) + SIDES[id] * (opt.people || 1) * (opt.perDay || 1);
    return n;
  }

  // 요일 화면의 다른 메인 메뉴 후보: 목표·예산·뺄 재료·알레르기를 지키고, 이번 주 다른 메뉴와 재료를 같이 쓰며(장볼 돈 덜 늘게) 단백질은 서로 다르게.
  // ids = 지금 메뉴(순서), i = 바꿀 자리, seen = 이미 보여 준 후보(‘다른 후보’ 누를 때마다 뒤로)
  function alternatives(opt, recipeData, prices, ids, i, seen = [], n = 3, seed = 0) {
    const pm = byId(prices), meals = opt.people * opt.days * opt.perDay;
    const goals = opt.goals?.length ? opt.goals : ["budget"], ban = opt.ban || [], ex = opt.exclude || [];
    const all = recipeData.recipes, find = id => all.find(r => r.id === id);
    const rest = ids.filter((_, j) => j !== i).map(find).filter(Boolean);
    const limit = opt.budget * meals;
    const scored = all.filter(r => !ids.includes(r.id) && !seen.includes(r.id) && !r.ing.some(x => ban.includes(x.id)) && !allergensOf(r, pm).some(a => ex.includes(a)))
      .map(r => {
        const list = ids.map(find); list[i] = r;
        const buy = shopFor(list.filter(Boolean), meals, pm, opt).buy;
        const score = (r.goals.some(g => goals.includes(g)) ? 0 : 3) + (recipeCost(r, pm) > opt.budget ? 3 : 0) + 4 * buy / limit
          + (rest.some(x => x.protein === r.protein) ? 1 : 0) + (rest.some(x => formOf(x) === formOf(r)) ? 1 : 0) + jitter(r.id, seed);
        return { r, score, cost: recipeCost(r, pm) };
      }).sort((a, b) => a.score - b.score);
    const out = [];
    for (const x of scored) { if (out.length >= n) break; if (!out.some(o => o.r.protein === x.r.protein)) out.push(x); }
    for (const x of scored) { if (out.length >= n) break; if (!out.includes(x)) out.push(x); }
    return out;
  }

  function selfTest() {
    const assert = (c, msg) => { if (!c) throw new Error("selfTest 실패: " + msg); };
    const prices = { items: [
      { id: "rice", unit: "g", price: 3000, per: 1000, buy: 1000, allergens: [], pantry: true },
      { id: "pork", unit: "g", price: 2000, per: 100, buy: 500, allergens: ["pork"] },
      { id: "egg", unit: "개", price: 400, per: 1, buy: 10, allergens: ["egg"] },
      { id: "tofu", unit: "g", price: 3000, per: 600, buy: 600, allergens: ["soy"] },
    ] };
    const R = (id, protein, ing, goals = ["diet"]) => ({ id, protein, goals, ing, steps: [{ stage: "pan", text: { ko: id } }] });
    const data = { recipes: [
      R("a", "pork", [{ id: "rice", qty: 100 }, { id: "pork", qty: 120 }]),   // 300 + 2400 = 2700원
      R("b", "egg", [{ id: "rice", qty: 100 }, { id: "egg", qty: 2 }]),      // 300 + 800 = 1100원
      R("c", "tofu", [{ id: "rice", qty: 100 }, { id: "tofu", qty: 150 }]),  // 300 + 750 = 1050원
      R("d", "pork", [{ id: "rice", qty: 90 }, { id: "pork", qty: 200 }], ["muscle"]),
    ] };
    const pm = byId(prices);
    assert(Math.abs(recipeCost(data.recipes[0], pm) - 2700) < 1e-6, "1인분 비용 2700");
    assert(Math.abs(recipeCost(data.recipes[1], pm) - 1100) < 1e-6, "1인분 비용 1100");
    const wk = plan({ goal: "diet", people: 1, days: 5, perDay: 1, budget: 5000, exclude: [] }, { recipes: data.recipes.map(r => ({ ...r, keepDays: 3 })) }, prices);
    assert(wk.week.length === 5 && wk.menu.every((m, i) => wk.week.filter(d => d.meals[0].m === i).length === m.servings), "요일 배정 = 메뉴별 끼니 수");
    assert(wk.week.map(d => d.meals[0].freeze).join() === "false,false,false,true,true", "보관 3일 넘는 목·금은 냉동");
    assert(wk.week.map(d => d.meals[0].m).join() === "0,1,2,3,0", "메뉴 4개로 5끼: 돌아가며(이틀 내리 같은 메뉴 없음)");

    // 1명 × 2일 × 1끼 = 2끼 → 메뉴 2개, 1인분씩
    const o = { goal: "diet", people: 1, days: 2, perDay: 1, budget: 5000, exclude: [], skipPantry: false };
    const p = plan(o, data, prices);
    assert(p.meals === 2 && p.menu.length === 2, "끼니·메뉴 수");
    const sumNeed = id => p.menu.reduce((s, m) => s + m.servings * (m.r.ing.find(i => i.id === id)?.qty || 0), 0);
    for (const x of p.shop) assert(Math.abs(x.need - sumNeed(x.item.id)) < 1e-9, "재료 합산 " + x.item.id);
    assert(p.shop.find(x => x.item.id === "rice").uses.length === 2, "쌀은 메뉴 2개에 쓰임");
    for (const x of p.shop) assert(x.buy >= x.need && x.buy - x.need < x.item.buy && x.buy % x.item.buy === 0, "포장 올림 " + x.item.id);
    const used = p.shop.reduce((s, x) => s + x.need * x.item.price / x.item.per, 0);
    assert(Math.abs(p.totals.used - used) < 1e-6 && Math.abs(p.totals.perMeal - used / 2) < 1e-6, "합계·1끼 비용");
    assert(Math.abs(p.totals.used - p.menu.reduce((s, m) => s + m.cost * m.servings, 0)) < 1e-6, "메뉴 합 = 재료 합");

    // 포장 올림: 돼지 120g → 500g 1팩, 쌀 pantry 빼기
    const one = plan({ ...o, days: 1, budget: 3000 }, { recipes: [data.recipes[0]] }, prices);
    const pork = one.shop.find(x => x.item.id === "pork");
    assert(pork.need === 120 && pork.buy === 500 && Math.abs(pork.buyCost - 10000) < 1e-6, "돼지 120g→500g 10000원");
    const skip = plan({ ...o, people: 1, budget: 3000, skipPantry: true }, { recipes: [data.recipes[0]] }, prices);
    assert(Math.abs(skip.totals.buy - 10000) < 1e-6 && Math.abs(one.totals.buy - 13000) < 1e-6, "양념·쌀 빼기");

    // 예산 1200원이면 비싼 a(2700원)는 안 고른다
    const cheap = plan({ ...o, budget: 1200 }, data, prices);
    assert(cheap.menu.every(m => m.cost <= 1200), "1인분이 예산보다 비싼 메뉴는 안 고름");
    // 예산 기준은 실제로 사는 돈: 한도 = 1끼 예산 × 끼니, 넘으면 넘은 금액
    assert(cheap.totals.limit === 1200 * 2 && Math.abs(cheap.overBy - Math.max(0, cheap.totals.buy - 2400)) < 1e-6
      && cheap.overBudget === cheap.totals.buy > 2400, "장볼 돈 vs 예산 한도·넘은 금액");
    const roomy = plan({ ...o, budget: 9000, skipPantry: true }, data, prices);
    assert(!roomy.overBudget && roomy.totals.buy <= roomy.totals.limit, "넉넉한 예산은 안 넘음");
    // 알레르기 제외
    const noEgg = plan({ ...o, exclude: ["egg"] }, data, prices);
    assert(noEgg.menu.every(m => !m.allergens.includes("egg")), "달걀 제외");
    // 목표 메뉴가 모자라면 다른 메뉴로 채움
    const muscle = plan({ ...o, goal: "muscle", days: 6 }, data, prices);
    assert(muscle.menu[0].r.id === "d" && muscle.menu.length === 4, "목표 먼저, 모자라면 채움");
    // 목표 여러 개: diet 또는 muscle 이면 d 도 후보
    const multi = plan({ ...o, goal: undefined, goals: ["muscle"] }, data, prices);
    assert(multi.menu.some(m => m.r.id === "d"), "목표 여러 개(배열)");
    // 가진 재료: 두부가 있으면 c 가 먼저, 장보기에서 두부는 살 돈 0
    const withTofu = plan({ ...o, have: ["tofu"], days: 1, people: 1, budget: 5000 }, data, prices);
    assert(withTofu.menu[0].r.id === "c", "가진 재료 쓰는 메뉴 먼저");
    const tofu = withTofu.shop.find(x => x.item.id === "tofu");
    assert(tofu.have && Math.abs(withTofu.totals.buy - withTofu.shop.filter(x => !x.have).reduce((s, x) => s + x.buyCost, 0)) < 1e-6, "가진 재료는 장볼 돈에서 빠짐");
    // 뺄 재료: 돼지고기 빼면 a·d 안 나옴
    const noPork = plan({ ...o, ban: ["pork"], days: 3 }, data, prices);
    assert(noPork.menu.every(m => !m.r.ing.some(i => i.id === "pork")) && noPork.menu.length === 2, "뺄 재료");
    // 바꾸기: b 를 skip, c 는 pin → c 그대로 + 다른 하나
    const swap = plan({ ...o, pin: [null, "c"], skip: ["b"], count: 2 }, data, prices);
    assert(swap.menu[1].r.id === "c" && swap.menu.length === 2 && !swap.menu.some(m => m.r.id === "b"), "메뉴 바꾸기(자리 유지)");
    // 빼기: count 1 → 메뉴 1개가 끼니 전부
    const one1 = plan({ ...o, pin: ["c"], count: 1 }, data, prices);
    assert(one1.menu.length === 1 && one1.menu[0].servings === one1.meals, "메뉴 빼기");
    // 지난주에 먹은 메뉴(recent)는 뒤로: 예산 넉넉하면 b·c 대신 다른 것
    for (let sd = 0; sd < 20; sd++) {
      const fresh = plan({ ...o, budget: 20000, recent: ["b", "c"], days: 1, people: 1 }, data, prices, sd);
      assert(fresh.menu[0].r.id === "a", "지난주 메뉴는 뒤로");
    }
    // 아무것도 안 맞으면 빈 결과(0으로 나누기 없음)
    const none = plan({ ...o, ban: ["rice"] }, data, prices);
    assert(none.empty && none.menu.length === 0, "빈 결과");
    // 인분 합 = 끼니 수 (여러 조합)
    for (let people = 1; people <= 4; people++) for (let days = 1; days <= 7; days++) for (const perDay of [1, 2]) {
      const q = plan({ ...o, people, days, perDay }, data, prices, people + days);
      assert(q.menu.reduce((s, m) => s + m.servings, 0) === q.meals, `인분 합 ${people}/${days}/${perDay}`);
      assert(q.menu.length === Math.min(menuCount(days * perDay), 4), "메뉴 수");
      assert(q.menu.every(m => m.servings % people === 0), `한 자리는 같은 메뉴 ${people}인분 ${people}/${days}/${perDay}`);
      const on = i => q.week.filter(d => d.meals.some(x => x.m === i)).map(d => d.day);
      if (q.menu.length >= 2 * perDay) assert(q.menu.every((m, i) => on(i).every((d, j, a) => j === 0 || d - a[j - 1] > 1)), `이틀 내리 같은 메뉴 ${people}/${days}/${perDay}`);
    }
    // 12/11 곁들임·요일 순서·후보
    const eggs = p => (p.shop.find(x => x.item.id === "egg") || { need: 0 }).need;
    const sd = plan({ ...o, pin: ["c"], count: 1, sides: { 0: ["egg"], 1: ["egg"], 5: ["egg"] } }, data, prices);
    assert(eggs(sd) === 2 && sd.steps.some(st => st.items.some(it => it.r.id === "_egg")), "곁들임 달걀 2개(범위 밖 요일은 뺌) + 삶기 단계");
    const ko = plan({ ...o, pin: ["a", "c"], count: 2, keepOrder: true }, { recipes: data.recipes.map((r, i) => ({ ...r, keepDays: 4 - i })) }, prices);
    assert(ko.menu.map(m => m.r.id).join() === "a,c", "사람이 고른 요일 순서 그대로(보관일 순으로 다시 안 섞음)");
    const alt = alternatives(o, data, prices, ["a", "c"], 0, [], 2);
    assert(alt.length === 2 && alt.every(x => !["a", "c"].includes(x.r.id)) && alt[0].r.protein !== alt[1].r.protein, "후보는 지금 메뉴 밖, 단백질 다르게");
    return true;
  }

  // 재료 이름 알아보기: "양파, 냉동 만두" 같은 글 → 재료 id. 값 있는 재료(prices) + 이름만 아는 재료(foods.foods) + 다른 이름(foods.alias)
  // 쉼표로 나눈 덩어리를 띄어쓰기 빼고 통째로 먼저 본다('냉동 만두'), 정확히 같지 않으면 낱말마다('양파 두부 계란').
  // 꾸밈말 낱말은 건너뛴다('냉동 돈까스', '무지방 우유'). 모르는 낱말은 그대로 '못 찾음'으로 알린다('두부 우주식량')
  // 낱말 하나는: 정확히 같은 이름 > 낱말 안에 든 가장 긴 이름(두 글자 이상) > 낱말을 품은 가장 짧은 이름
  function matcher(prices, foods = {}) {
    const norm = s => String(s).toLowerCase().replace(/\(.*?\)/g, "").replace(/\s/g, "");
    const names = new Map();
    const add = (n, id) => { const k = norm(n); if (k && !names.has(k)) names.set(k, id); };
    for (const p of [...prices.items, ...(foods.foods || [])]) {
      for (const l of ["ko", "en", "ja"]) if (p.name?.[l]) add(p.name[l], p.id);
      for (const a of p.alias || []) add(a, p.id);
    }
    for (const [id, as] of Object.entries(foods.alias || {})) for (const a of as) add(a, id);
    const keys = [...names.keys()];
    // 꾸밈말만 따로 쓰면 재료로 보지 않는다('냉동'이 '냉동딸기'로 가지 않게). 꾸밈말이 붙은 덩어리는 아래에서 통째로 본다
    const MOD = new Set(["냉동", "냉장", "국산", "국내산", "수입", "수입산", "생", "다진", "간", "무지방", "저지방", "락토프리", "유기농", "무농약", "플레인",
      "슬라이스", "통", "깐", "손질", "대용량", "소포장", "모둠", "볶음용", "구이용", "찌개용", "국거리용", "국물용", "샌드위치용", "프리미엄", "frozen", "fresh",
      "자른", "염장", "자숙", "필렛", "순살", "햇", "흙", "세척", "제주", "한돈", "노르웨이", "칠레", "호주", "미국", "러시아", "중국", "베트남", "태국", "빨강", "노랑", "초록", "빨간", "노란", "주황",
      // 흔한 식품 회사 이름(앞에 붙여 쓰는 경우)
      "cj", "비비고", "풀무원", "사조", "동원", "오뚜기", "청정원", "대상", "목우촌", "하림", "노브랜드", "피코크", "백설", "해표", "매일", "남양",
      "서울우유", "빙그레", "농심", "삼양", "샘표", "종가", "종가집", "롯데", "코주부", "이마트", "쿠팡",
      "진주햄", "한성", "존쿡", "곰곰", "커클랜드", "하인즈", "헌트", "필라델피아", "갈바니", "폰타나", "이금기", "그린자이언트", "상하", "햄스빌",
      "통조림", "오리지널", "라이트", "샤브용", "얇은피", "델리미트",
      // 양·남은 정도 같은 말(대충 적은 입력: "대파 반개", "스팸 남은거")
      "조금", "쪼금", "쪼끔", "쫌", "좀", "딱", "약간", "많이", "아", "남음", "남은", "먹다남은", "남은거", "유통기한", "냉동실에", "냉장고에", "엄마가준",
      "없고", "있음", "봉지", "병조림", "작은캔", "반", "타이"]);
    // 원산지(호주산), 양(2개·반개·한줌·1/4통), '…한거·…둔거'(얼린거, 임박한거)
    const mod = t => MOD.has(t) || (t.length >= 3 && t.endsWith("산")) || /^\d+([.]\d+)?[가-힣a-z]{0,3}$/.test(t)
      || /^(한|두|세|네|반|몇)(개|알|봉|봉지|통|모|쪽|줌|팩|병|캔|포기|덩이|토막|장|줄|컵|단)$/.test(t) || /^.{1,4}(한|둔|린|된|은|인|난)거$/.test(t);
    const one = t => {
      if (names.has(t)) return names.get(t);
      if (mod(t)) return null;
      if (t.length < 2) return null;
      const inside = keys.filter(k => k.length >= 2 && t.includes(k)).sort((a, b) => b.length - a.length)[0];
      if (inside) return names.get(inside);
      const outside = keys.filter(k => k.startsWith(t)).sort((a, b) => a.length - b.length)[0]; // 덜 쓴 이름('스파게' → 스파게티)
      return outside ? names.get(outside) : null;
    };
    return text => {
      const found = [], miss = [];
      for (const seg of String(text).split(/[,，、·/\n]+/).map(s => s.trim()).filter(Boolean)) {
        const words = seg.split(/\s+/);
        const whole = norm(seg);
        if (words.length > 1 && names.has(whole)) { found.push(names.get(whole)); continue; }
        const real = words.filter(w => !mod(norm(w)));
        for (const w of real.length ? real : words) { const id = one(norm(w)); id ? found.push(id) : miss.push(w); }
      }
      return { found: [...new Set(found)], miss };
    };
  }

  const api = { STAGES, GOALS, SIDES, alternatives, sideCount, mainIng, formOf, tastesOf, plan, shopFor, cookMinutes, recipeCost, allergensOf, byId, unitPrice, menuCount, matcher, selfTest };
  if (typeof module !== "undefined") module.exports = api; else root.Mealprep = api;
})(this);

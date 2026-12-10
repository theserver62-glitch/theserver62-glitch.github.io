// 화면. 계산은 logic.js(Mealprep.plan), 데이터는 data/*.json, 글자는 i18n/*.json.
const $ = s => document.querySelector(s);
const KEY = "mealprep-v1";
// pick: 고른 재료(가진 재료·뺄 재료), adj: 메뉴 바꾸기·빼기 상태
// tab: 마지막으로 본 결과 화면(menu·shop·steps), cook: 만드는 순서 진행(at=지금 단계, done=체크한 할 일)
let T, prices, recipes, foods, match, lang, seed = 0, checks = {}, last = null, tab = "menu", history = [], cook = { at: 0, done: {} };
let pick = { have: [], ban: [] }, adj = { pin: [], skip: [], count: 0 }, more = { have: false, ban: false };
// 처음 연 사람의 첫 주(12/10): 기본 조건에서 115쌍 중 고름 — 단백질·모양·맛이 다르고 가공육 없음, 한 끼 약 2,290원, 장볼 재료 5가지, 일요일 약 60분
// 첫 주: 요일마다 다른 메뉴 5개, 재료는 겹치게(두부·고등어를 두 가지 조리법으로, 당근·보리쌀 같이). 12/10 "누가 맨날 똑같은 걸 먹냐"
const FIRST_WEEK = ["tofu-carrot-barley-salad", "mackerel-pepper-stirfry-rice", "japanese-mackfillet-glaze", "crispy-tofu-mushroom-bowl", "potato-carrot-barley-bowl"];
const SUGGEST = {
  have: ["egg", "tofu", "onion", "chickenbreast", "kimchi", "potato", "sweetpotato", "porkshoulder", "carrot", "tuna", "broccoli", "cabbage"],
  ban: ["onion", "kimchi", "squid", "mackerel", "tofu", "porkshoulder", "beefround", "chickenbreast", "eggplant", "greenonion"],
};

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ lang, seed, checks, cook, tab, pick, adj, history, opt: readForm(), shown: !!last })); } catch {} };
const getJSON = p => window.INLINE?.[p] ? Promise.resolve(window.INLINE[p]) : fetch(p).then(r => { if (!r.ok) throw new Error(p); return r.json(); });
const tr = (key, vars = {}) => key.split(".").reduce((o, k) => o?.[k], T)?.replace(/\{(\w+)\}/g, (_, v) => vars[v]) ?? key;
const L = o => o?.[lang] || o?.ko || "";
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// 재료: 값 있는 것(prices) 먼저, 없으면 이름만 아는 것(foods: 집에 있는 재료·빼는 재료로만 씀)
const item = id => prices.items.find(p => p.id === id) || foods.foods.find(p => p.id === id);

function won(n) {
  const v = Math.round(n / 10) * 10;
  return lang === "ko" ? v.toLocaleString("ko-KR") + "원" : "₩" + v.toLocaleString("en-US");
}
// 오늘에서 n일 뒤 요일 이름('월요일에 만들면 목요일까지')
const dayName = n => tr("days7").split(",")[(new Date().getDay() + n) % 7];
// 먹는 주: 다음 월요일부터 days일(일요일에 한 번 만들어 월요일부터 먹는다). 오늘이 월요일이면 다음 주 월요일
function weekStart() { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return d; }
function weekRange(days) {
  const a = weekStart(), b = new Date(a); b.setDate(a.getDate() + days - 1);
  const f = new Intl.DateTimeFormat(lang, { month: "long", day: "numeric" });
  return f.formatRange ? f.formatRange(a, b) : f.format(a) + " – " + f.format(b);
}
function storeText(s) {
  const z = s.freezer ? tr("storeFreezer", { t: s.freezer >= 60 ? tr("months", { n: Math.round(s.freezer / 30) }) : tr("daysN", { n: s.freezer }) }) : tr("storeNoFreeze");
  return [tr(s.room ? "storeRoom" : "storeFridge", { n: s.fridge }), z, s.opened ? tr("storeOpened", { n: s.opened }) : "", s.src === "general" ? tr("storeApprox") : "", s.packaged ? tr("storePack") : ""].filter(Boolean).join(" · ");
}
function amount(n, unit) {
  if (unit === "g") return n >= 1000 ? +(n / 1000).toFixed(1) + "kg" : Math.ceil(n) + "g";
  return +n.toFixed(1) + tr("unit.개");
}


function buildForm(opt) {
  const goals = opt.goals || [opt.goal || "budget"];
  $("#goals").innerHTML = Mealprep.GOALS.map(g =>
    `<label><input type="checkbox" name="goal" value="${g}" ${goals.includes(g) ? "checked" : ""}><span>${tr("goals." + g)}</span></label>`).join("");
  const used = [...new Set(prices.items.flatMap(p => p.allergens))];
  $("#exclude").innerHTML = used.map(a =>
    `<label class="hit"><input type="checkbox" name="exclude" value="${a}"><span class="m">${tr("allergen." + a)}</span></label>`).join("");
  const f = $("#form");
  for (const s of f.querySelectorAll("select[data-n]"))
    s.innerHTML = Array.from({ length: s.dataset.max - s.dataset.min + 1 }, (_, i) => +s.dataset.min + i)
      .map(n => `<option value="${n}">${tr(s.dataset.n, { n })}</option>`).join("");
  f.people.value = opt.people || 1;
  f.days.value = opt.days || 5;
  f.perDay.value = opt.perDay || 1;
  f.budget.value = Math.min(10000, Math.max(2000, opt.budget || 6000));
  for (const c of f.querySelectorAll("[name=exclude]")) c.checked = (opt.exclude || []).includes(c.value);
  $("#skipPantry").checked = opt.skipPantry !== false;
  renderPickers();
  // 입력칸 자동완성: 재료 이름 전부
  $("#ingList").innerHTML = [...prices.items, ...foods.foods].map(p => `<option value="${esc(L(p.name).replace(/\(.*?\)/g, ""))}">`).join("");
}

// 재료 고르기: 고른 것(✕로 빼기) + '자주 …재료'(+로 넣기)를 선 있는 줄로(칩 나열 대신, GPT 점검 2026-11-11). 가진 재료와 뺄 재료는 서로 겹치지 않게.
function renderPickers() {
  for (const kind of ["have", "ban"]) {
    const other = kind === "have" ? "ban" : "have";
    const row = (id, on) => `<button type="button" class="pk${on ? " on" : ""}" data-kind="${kind}" data-id="${id}" aria-label="${esc(tr(on ? "remove" : "add"))} ${esc(L(item(id).name))}"><span>${esc(L(item(id).name))}</span><span class="pa" aria-hidden="true">${on ? "✕" : "+"}</span></button>`;
    const all = SUGGEST[kind].filter(id => !pick[kind].includes(id) && !pick[other].includes(id));
    const sug = (more[kind] ? all : all.slice(0, 4)).map(id => row(id, false));  // 첫 화면이 길어지지 않게 추천은 4개만, 나머지는 더 보기
    if (all.length > 4) sug.push(`<button type="button" class="pk more${more[kind] ? " open" : ""}" data-more="${kind}">${tr(more[kind] ? "less" : "moreChips")}</button>`);
    $(`#${kind}Chips`).innerHTML = pick[kind].map(id => row(id, true)).join("")
      + (sug.length ? `<p class="label">${tr(kind === "have" ? "sugHave" : "sugBan")}</p>` + sug.join("") : "");
  }
}

function addTyped(kind) {
  const input = $(`#${kind}Input`);
  const { found, miss } = match(input.value);
  const other = kind === "have" ? "ban" : "have";
  for (const id of found) {
    if (!pick[kind].includes(id)) pick[kind].push(id);
    pick[other] = pick[other].filter(x => x !== id);
  }
  $(`#${kind}Miss`).hidden = !miss.length;
  $(`#${kind}Miss`).textContent = tr("notFound", { names: miss.join(", ") });
  input.value = "";
  renderPickers();
  updateForm();
  save();
}

function readForm() {
  const f = $("#form");
  if (!f.budget) return {};
  const clamp = (v, a, b, d) => Math.min(b, Math.max(a, Number(v) || d));
  const goals = [...f.querySelectorAll("[name=goal]:checked")].map(c => c.value);
  return {
    goals: goals.length ? goals : ["budget"],
    people: clamp(f.people.value, 1, 6, 1),
    days: clamp(f.days.value, 1, 7, 5),
    perDay: clamp(f.perDay.value, 1, 3, 1),
    budget: clamp(f.budget.value, 2000, 10000, 6000),
    exclude: [...f.querySelectorAll("[name=exclude]:checked")].map(c => c.value),
    have: pick.have.slice(),
    ban: pick.ban.slice(),
    skipPantry: $("#skipPantry").checked,
  };
}

function translateStatic() {
  document.documentElement.lang = lang;
  document.title = tr("title");
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = tr(el.dataset.t);
  for (const el of document.querySelectorAll("[data-ph]")) el.placeholder = tr(el.dataset.ph);
  for (const el of document.querySelectorAll("[data-al]")) el.setAttribute("aria-label", tr(el.dataset.al));
  $("#budgetMin").textContent = won(2000); $("#budgetMax").textContent = won(10000);
  $("#priceNote").textContent = tr("priceNote", { date: prices.asOf });
  $("#notesShort").textContent = tr("notesShort", { date: prices.asOf });
  showStep(step);
  updateForm();
}

// 예산 슬라이더·접힌 설정 요약을 바로 반영 (첫 화면 궁금증 문장도 예산을 따라 바뀜)
function updateForm() {
  const o = readForm();
  $("#budgetOut").textContent = won(o.budget);
  for (const s of document.querySelectorAll(".pick select")) s.previousElementSibling.textContent = tr(s.dataset.n, { n: o[s.name] });
  $("#mealsNote").textContent = mealsText(o);
  $("#allergySub").textContent = o.exclude.map(a => tr("allergen." + a)).join(" · ") || tr("allergyNone");
}
// '끼'는 한 가지 뜻(먹는 횟수)으로만: 1명이면 "5끼", 여럿이면 "2명 × 5끼 = 10끼"
function mealsText(o) {
  const m = o.days * o.perDay;
  return o.people > 1 ? tr("mealsP", { p: o.people, m, n: m * o.people }) : tr("mealsN1", { n: m });
}

// 조건 바꾸기: 한 화면에 질문 하나(1 목표·예산 → 2 냉장고 재료 → 3 인원·일수 → 4 빼고 싶은 것). 아래 버튼은 '다음', 마지막만 '짜기'
let step = 1;
function showStep(n) {
  const all = document.querySelectorAll("#form .step");
  step = Math.min(all.length, Math.max(1, n));
  for (const el of all) el.hidden = Number(el.dataset.step) !== step;
  $("#stepNum").textContent = tr("stepNum", { n: step, total: all.length });
  $("#stepQ").textContent = tr("stepQ." + step);
  $("#stepPrev").textContent = step === 1 ? "✕" : "‹";
  $("#stepPrev").setAttribute("aria-label", tr(step === 1 ? "close" : "prev"));
  $("#stepNext").hidden = step === all.length;
  $("#make").hidden = step !== all.length;
}

// 화면 이동: 브라우저 기록(pushState)에 남겨서 휴대폰 '뒤로'도 앞 화면으로. prev = 바로 앞 화면, sheet = 아래 시트가 열린 상태
const VIEWS = ["cond", "menu", "shop", "steps"];
let view = "menu";
// 장보기 편집('있어요' 보이기) 켜고 끄기. 다른 화면으로 가면 끈다
function setHaveEdit(on) {
  $("#shop").classList.toggle("editing", on);
  $("#haveEdit").hidden = on;
  $("#haveDone").hidden = !on;
  $("#v-shop [data-go=steps]").hidden = on;
}

function showView(v) {
  $("#toast").hidden = true;
  if (v !== "shop") setHaveEdit(false);
  view = v;
  if (["menu", "shop", "steps"].includes(v)) tab = v;
  $("#form").hidden = v !== "cond";
  $("#result").hidden = !["menu", "shop", "steps"].includes(v);
  for (const t of ["menu", "shop", "steps"]) $("#v-" + t).hidden = t !== v;
  document.body.classList.toggle("tabbed", v !== "cond");
  for (const b of document.querySelectorAll("[data-tab]")) b.dataset.tab === v ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  document.querySelector("footer").hidden = v !== "shop"; // 가격 기준·언어는 장보기 맨 아래 한 곳에만(이번 주 화면은 메뉴만)
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  window.scrollTo(0, 0);
}
function go(v, replace) {
  const st = window.history.state || {};
  replace ? window.history.replaceState({ ...st, v, sheet: false }, "") : window.history.pushState({ v, prev: view }, "");
  if (v === "cond") showStep(1);
  showView(v);
  save();
}
// 머리글 ‹ : 바로 앞이 부모 화면이면 기록을 되돌리고, 아니면(새로고침 뒤 등) 부모 화면으로 바꾼다
function back(parent) {
  if (window.history.state?.prev === parent) window.history.back(); else go(parent, true);
}
// 바깥 '뒤로'(안드로이드·토스판 위 막대): 시트 닫기 → 편집 끄기 → 조건은 앞 단계 → 장보기·만들기 탭은 이번 주로. 이번 주면 false → 부른 쪽이 앱을 닫는다
window.MP_BACK = () => {
  if (document.querySelector("dialog[open]")) { closeSheet(); return true; }
  if ($("#shop").classList.contains("editing")) { setHaveEdit(false); return true; }
  if (view === "menu") return false;
  if (view === "cond") $("#stepPrev").click(); else go("menu", true);
  return true;
};
function openSheet(d) {
  window.history.pushState({ v: view, prev: view, sheet: document.querySelectorAll("dialog[open]").length + 1 }, "");
  d.showModal();
}
// 레시피 화면은 닫을 때도 오른쪽으로 빠진다(이즈 인 0.2초, 컷 전환 금지). 움직임 줄이기 설정이면 바로 닫음
const shut = d => d.classList.contains("page") && !matchMedia("(prefers-reduced-motion: reduce)").matches
  ? d.animate([{ transform: "translateX(0)" }, { transform: "translateX(100%)" }], { duration: 200, easing: "cubic-bezier(.4, 0, 1, 1)" }).finished.then(() => d.close())
  : d.close();
function closeSheet() { if (window.history.state?.sheet) window.history.back(); else for (const d of document.querySelectorAll("dialog[open]")) d.close(); }

function updateProgress() {
  // 셀 것은 '살 것'만: 집에 있는 재료, 빼고 계산하는 양념·쌀은 개수에서 뺀다
  const skip = $("#skipPantry").checked;
  const rows = [...document.querySelectorAll("#shop input[type=checkbox]")].filter(c => !c.closest("li.have") && !(skip && c.closest("li.group")));
  const done = rows.filter(c => c.checked).length;
  // 막대 대신 숫자 글자(GPT 시안 2026-11-10): '장볼 재료 7개 · 0개 샀어요'
  // 양념·쌀 안내는 목록 바로 아래 접힌 줄 제목 한 곳에만(머리에 같은 말을 또 쓰지 않음, 기준서 R7)
  $("#progressText").innerHTML = `<b>${tr("progress", { total: rows.length })}</b> <span>${tr("progressDone", { done })}</span>`;
  $("#allDone").hidden = !rows.length || done < rows.length;
}

// 메뉴 한 장(시트) 안의 재료·만드는 법: 펼친 채로(이 시트가 레시피 화면, 접지 않음). frozen = 얼려 둘 요일
function recipeHtml(m, frozen) {
  const r = m.r;
  const ing = r.ing.map(i => {
    const p = item(i.id);
    return `<li><span>${esc(L(p.name))}${pick.have.includes(i.id) ? ` <span class="tag est">${tr("haveShort")}</span>` : ""}</span>
      <span class="q">${amount(i.qty, p.unit)}${m.servings > 1 ? ` <span class="amt">· ${amount(i.qty * m.servings, p.unit)}</span>` : ""}</span></li>`;
  }).join("");
  // 이번 주에 1인분만 만들면 '150g · 150g'처럼 같은 양을 두 번 쓰지 않는다
  return `<p class="label">${m.servings > 1 ? tr("recipeIng", { n: m.servings }) : tr("recipeIng1")}</p><ul class="ingl">${ing}</ul>
    <p class="label">${tr("recipeSteps", { n: r.minutes })}</p>
    <ol class="rsteps">${r.steps.map(s => `<li>${esc(L(s.text))}</li>`).join("")}<li>${tr("storeLine", { n: r.keepDays })}${frozen.length ? " " + tr("freezeStore", { days: frozen.join("·") }) : ""}</li></ol>
    ${r.tip ? `<p class="label">${tr("recipeTip")}</p><p class="rtip">${esc(L(r.tip))}</p>` : ""}`;
}

function render() {
  const opt = readForm();
  const p = last = Mealprep.plan({ ...opt, ...adj, recent: history.flat() }, recipes, prices, seed);

  $("#summary").className = "summary" + (p.empty || p.overBudget ? " over" : "");
  $("#menuBody").hidden = p.empty;
  if (p.empty) {
    $("#summary").innerHTML = `<p class="lead">${tr("emptyTitle")}</p><p class="note">${tr("emptyHint")}</p>
      <button type="button" class="primary" id="emptyEdit">${tr("edit")}</button>`;
    $("#emptyEdit").onclick = () => go("cond");
    save();
    return;
  }

  // 이번 주: 요일마다 한 줄(A안, 12/10 주열 님 고름). 메뉴는 돌아가며 나와 이틀 내리 같은 게 없다. 보관일을 넘는 날은 '얼려 두기' 한 줄.
  // 줄 전체가 누르는 곳 → 그 메뉴 한 장(재료·만드는 법·바꾸기·빼기). 사진은 메뉴와 맞는 게 없어 뺌(2026-11-10)
  const dn = tr("days7").split(","), d0 = weekStart(), dayNum = new Intl.DateTimeFormat(lang, { day: "numeric" });
  $("#menu").innerHTML = p.week.map(w => {
    const date = new Date(d0); date.setDate(d0.getDate() + w.day);
    return w.meals.map((x, k) => {
      const m = p.menu[x.m];
      return `<li data-id="${m.r.id}"><button type="button" class="row day" data-i="${x.m}">
        <span class="dd">${k ? "" : `<b>${dn[date.getDay()]}</b><i>${dayNum.format(date)}</i>`}</span>
        <span class="m"><b class="mname">${esc(L(m.r.name))}</b>${x.freeze ? `<span class="d">${tr("freezeLine", { day: dn[(date.getDay() + 6) % 7] })}</span>` : ""}</span>
        <span class="go" aria-hidden="true">›</span></button></li>`;
    }).join("");
  }).join("");

  // 장보기: 줄은 체크 하나만. 쿠팡 링크는 '쿠팡에서 찾기' 시트 한 곳에
  const buy = (key, name) => {
    const u = buyLink(key);
    return u ? `<li><a class="buy row" href="${esc(u)}" data-key="${esc(key)}" target="_blank" rel="noopener sponsored"><span class="m">${esc(name)}</span><span class="go" aria-hidden="true">›</span></a></li>` : "";
  };
  const row = x => {
    const id = x.item.id, b = amount(x.buy, x.item.unit), n = amount(x.need, x.item.unit);
    // 줄 = 체크(담았어요) + 이름·사는 양 + 값. '있어요'(집에 있으면 빼기)는 '집에 있는 재료 빼기' 편집 때만 보임. 쓰는 양 줄은 반복이라 뺌
    return `<li class="${checks[id] ? "done" : ""}${x.have ? " have" : ""}">
      <label class="hit">${x.have ? `<span class="nobox" aria-hidden="true"></span>` : `<input type="checkbox" data-id="${id}" ${checks[id] ? "checked" : ""}>`}
      <span class="m"><span class="name">${esc(L(x.item.name))}${x.have ? "" : " " + b}</span>${x.item.src === "est" ? ` <span class="tag est">${tr("est")}</span>` : ""}</span>
      <span class="right">${x.have ? tr("haveShort") : won(x.buyCost)}</span></label>
      <button type="button" class="havebtn" data-have="${id}" aria-pressed="${!!x.have}">${tr(x.have ? "haveUndo" : "haveBtn")}</button></li>`;
  };
  const fresh = p.shop.filter(x => !x.have && !x.item.pantry), pantry = p.shop.filter(x => !x.have && x.item.pantry), have = p.shop.filter(x => x.have);
  const CATS = ["veg", "meat", "seafood", "eggtofu", "grain", "dairy", "sauce"];
  const byCat = CATS.map(c => [c, fresh.filter(x => (x.item.cat || "veg") === c)]).filter(([, xs]) => xs.length);
  // 재료가 적으면 분류 머리글은 줄만 늘린다 → 7개 이상일 때만
  $("#shop").innerHTML = byCat.map(([c, xs]) => (byCat.length > 1 && fresh.length > 6 ? `<li class="cat">${tr("cats." + c)}</li>` : "") + xs.map(row).join("")).join("")
    + (pantry.length ? `<li class="group"><details><summary>${tr("pantryFold", { n: pantry.length })}</summary><ul class="shop">${pantry.map(row).join("")}</ul></details></li>` : "")
    + (have.length ? `<li class="group">${tr("haveGroup")}</li>` + have.map(row).join("") : "");

  // 산 재료 보관 기간: 빨리 상하는 것부터(실온 보관은 뒤로). 공식 수치가 없으면 '대략', 포장 제품은 포장 날짜가 먼저
  const kept = p.shop.filter(x => !x.have && !x.item.pantry).sort((a, b) => (a.item.store.room - b.item.store.room) || (a.item.store.fridge - b.item.store.fridge));
  $("#storeFold").hidden = !kept.length;
  $("#storeSum").textContent = tr("storeFold", { n: kept.length });
  $("#storeList").innerHTML = kept.map(x => `<li><b>${esc(L(x.item.name))}</b><span class="note">${esc(storeText(x.item.store))}</span></li>`).join("");
  const links = p.shop.filter(x => !x.have).map(x => buy(x.item.id, L(x.item.name))).filter(Boolean);
  const gear = ["gear-container", "gear-lunchbox", "gear-scale"].filter(buyLink);
  $("#buyList").innerHTML = links.join("");
  $("#gear").innerHTML = gear.map(k => buy(k, tr("gears." + k))).join("");
  $("#gearCard").hidden = !gear.length;
  $("#buyOpen").hidden = $("#affShop").hidden = !links.length && !gear.length; // 대가 문구는 링크 버튼 바로 아래에도(누르기 전에 보이게)
  $("#buySub").textContent = tr("buySub", { n: links.length }) + (gear.length ? " · " + tr("gear") + " " + tr("unitN", { n: gear.length }) : "");
  $("#ad").hidden = !ADS_ON;

  // 돈은 한 기준(장볼 때 내는 돈, 포장 단위)으로 한 번만(12/10 주열 님 "한 끼 얼마, 예산 얼마 왜 몇 번이나").
  // 맨 위는 무엇을 먹는지, 돈은 아래 버튼 위 한 줄, 계산 풀이는 장보기 화면 맨 아래 접힌 줄
  const t = p.totals, per = n => won(Math.round(n / p.meals));
  const bought = p.shop.filter(x => !x.have && !(opt.skipPantry && x.item.pantry));
  const leftover = bought.reduce((s, x) => s + x.buyCost - x.usedCost, 0);
  $("#summary").innerHTML = `<h1>${tr(opt.perDay > 1 ? "weekTitleN" : "weekTitle", { meals: p.meals, n: p.menu.length })}</h1>
    <p class="sub">${weekRange(opt.days)} · ${tr("peopleN", { n: opt.people })}</p>
    ${p.overBudget ? `<button type="button" class="overline" id="overEdit"><span>${tr("overShort", { won: per(p.overBy) })}</span> · ${tr("edit")} ›</button>` : ""}
    ${p.goalMixed ? `<p class="k">${tr("goalMixed", { goal: opt.goals.map(g => tr("goals." + g)).join("·") })}</p>` : ""}`;
  if (p.overBudget) $("#overEdit").onclick = () => go("cond");
  $("#sumLine").innerHTML = `<span>${tr("buyN", { n: bought.length })}</span><b>${won(t.buy)}</b>`;
  $("#calcSum").textContent = tr("calcSum", { total: won(t.buy) });
  $("#calcBody").innerHTML = `<p>${tr("calcLine", { used: won(t.buy - leftover), left: won(leftover), total: won(t.buy) })}</p>
    ${leftover > 0 ? `<p class="note">${tr("leftNext", { left: won(leftover) })}</p>` : ""}
    ${p.haveUsed ? `<p class="note">${tr("haveSummary", { n: p.haveUsed })}</p>` : ""}
    ${opt.skipPantry ? `<p class="note">${tr("pantryOut")}</p>` : ""}`;
  updateProgress();
  renderSteps();
  save();
}

// 만드는 순서: 지금 단계만 펼치고, 할 일마다 체크. 아래 버튼으로 다음 단계
function renderSteps() {
  const s = last.steps;
  cook.at = Math.min(cook.at, s.length);
  // 첫 줄 결론: 일요일 한 번에 약 몇 분 · 메뉴·도시락 수. 할 일마다 어느 메뉴 몇 끼분인지
  $("#stepsHead").innerHTML = `<h1>${tr("cookTitle", { min: Mealprep.cookMinutes(last.menu) })}</h1>
    <p class="sub">${tr("cookSub2", { n: last.menu.length, meals: last.meals })}</p>`;
  const sv = new Map(last.menu.map(m => [m.r.id, m.servings]));
  $("#steps").innerHTML = s.map((st, i) => `<li class="st${i < cook.at ? " past" : ""}"><details ${i === cook.at ? "open" : ""}>
    <summary><span class="num">${i < cook.at ? "✓" : String(i + 1).padStart(2, "0")}</span><b>${tr("stages." + st.stage)}</b><span class="d" id="cookSub${i}">${cookSub(i)}</span></summary>
    <ul>${st.items.map((it, j) => {
      const who = esc(L(it.r.name)) + (sv.has(it.r.id) ? " · " + tr("mealsN", { n: sv.get(it.r.id) }) : "");
      return `<li class="task"><label class="hit"><input type="checkbox" data-k="${i}-${j}" aria-label="${who}" ${cook.done[i + "-" + j] ? "checked" : ""}></label>
      <details><summary><span class="who">${who}</span></summary><p class="how">${esc(L(it.text))}</p></details></li>`;
    }).join("")}</ul></details></li>`).join("");
  const end = cook.at >= s.length;
  $("#cookAll").hidden = !end;
  // 모두 완료 화면에도 다음에 누를 버튼 하나(사전 5): 다음 주 도시락 짜기
  $("#cookNext").textContent = end ? tr("cookAgain") : cook.at === s.length - 1 ? tr("cookFinish") : tr("cookNext", { n: cook.at + 1, next: tr("stages." + s[cook.at + 1].stage) });
}
function cookSub(i) {
  const n = last.steps[i].items.length, done = last.steps[i].items.filter((_, j) => cook.done[i + "-" + j]).length;
  return done ? tr("cookDone", { done, total: n }) : tr("cookTodo", { n });
}

// 메뉴 시트: 이름·분량·알레르기 → 레시피(접힘) → 바꾸기·빼기
function openMenu(i) {
  const m = last.menu[i], dn = tr("days7").split(","), day = w => dn[(weekStart().getDay() + w.day) % 7];
  const days = last.week.filter(w => w.meals.some(x => x.m === i)).map(day);
  const frozen = last.week.filter(w => w.meals.some(x => x.m === i && x.freeze)).map(day);
  $("#menuSheet").innerHTML = `<header class="hd"><b class="t" id="sheetName">${esc(L(m.r.name))}</b><button type="button" class="ic close" data-close aria-label="${esc(tr("close"))}">✕</button></header>
    <p class="sub">${tr("sheetDays", { days: days.join(" · ") })} · ${tr("minutes", { n: m.r.minutes })}${m.haveHit ? " · " + tr("haveTag", { n: m.haveHit }) : ""}</p>
    ${m.allergens.length ? `<p class="al">${tr("allergyLine", { list: m.allergens.map(x => tr("allergen." + x)).join(" · ") })}</p>` : ""}
    <button type="button" class="row rgo" data-recipe="${i}"><span class="m">${tr("recipe")}<span class="d">${tr("recipeSum", { n: m.r.ing.length, first: L(item(m.r.ing[0].id).name) })}</span></span><span class="go" aria-hidden="true">›</span></button>
    <button type="button" class="act" data-act="swap" data-id="${m.r.id}">${tr("swap")}</button>
    <button type="button" class="act" data-act="drop" data-id="${m.r.id}" ${last.menu.length < 2 ? "disabled" : ""}>${tr("drop")}</button>
    <p class="note">${tr("sheetNote")} ${tr("aiDraft")}</p>`;
  openSheet($("#menuSheet"));
}
// 레시피: 시트 위에 오른쪽에서 밀려 들어오는 한 화면(재료 → 만드는 법 → 팁). '뒤로'는 시트로
function openRecipe(i) {
  const m = last.menu[i], dn = tr("days7").split(","), day = w => dn[(weekStart().getDay() + w.day) % 7];
  const frozen = last.week.filter(w => w.meals.some(x => x.m === i && x.freeze)).map(day);
  $("#recipePage").innerHTML = `<header class="hd"><button type="button" class="ic back" data-close aria-label="${esc(tr("back"))}">‹</button><b class="t" id="recipeName">${esc(L(m.r.name))}</b></header>
    ${recipeHtml(m, frozen)}`;
  openSheet($("#recipePage"));
}

// 메뉴 하나 바꾸기·빼기: 나머지는 그대로 두고(pin) 그 메뉴는 다시 안 고름(skip)
function editMenu(id, act) {
  const undo = { adj, checks, cook };
  const ids = last.menu.map(m => m.r.id);
  const pin = act === "drop" ? ids.filter(x => x !== id) : ids.map(x => (x === id ? null : x));
  adj = { pin, skip: [...new Set([...adj.skip, id])], count: pin.length };
  checks = {}; cook = { at: 0, done: {} };
  render();
  // 빼기는 되돌리기 스낵바(사전 1·2)
  toast(tr(act === "drop" ? "dropped" : "swapped"), tr("undo"), () => { ({ adj, checks, cook } = undo); render(); });
}

// 토스트(버튼 없음, 2초)·스낵바(되돌리기 하나, 5초)
let toastT;
function toast(msg, btn, fn) {
  const t = $("#toast"), b = t.querySelector("button");
  t.querySelector("span").textContent = msg;
  b.hidden = !btn; b.textContent = btn || "";
  b.onclick = () => { t.hidden = true; fn(); };
  t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, btn ? 5000 : 2000);
}

function shareText() {
  const lines = [`${tr("title")} — ${tr("shop")}`];
  for (const x of last.shop) {
    if (x.have || ($("#skipPantry").checked && x.item.pantry)) continue;
    lines.push(`${checks[x.item.id] ? "☑" : "☐"} ${L(x.item.name)} ${amount(x.buy, x.item.unit)} (${won(x.buyCost)})`);
  }
  lines.push(`${tr("costBuy")}: ${won(last.totals.buy)}`, tr("priceNote", { date: prices.asOf }));
  return lines.join("\n");
}

async function share() {
  const text = shareText();
  if (window.MP_SHARE) return window.MP_SHARE(text); // 토스판: Share.sendMessage
  try {
    if (navigator.share) return await navigator.share({ title: tr("shop"), text });
  } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); toast(tr("copied")); } catch { prompt("", text); }
}

async function start() {
  const st = load();
  lang = st.lang || (["en", "ja"].includes(navigator.language.slice(0, 2)) ? navigator.language.slice(0, 2) : "ko");
  seed = st.seed || 0;
  checks = st.checks || {};
  cook = { at: st.cook?.at || 0, done: st.cook?.done || {} };
  tab = ["menu", "shop", "steps"].includes(st.tab) ? st.tab : "menu";
  history = Array.isArray(st.history) ? st.history.slice(-3) : [];
  pick = { have: st.pick?.have || [], ban: st.pick?.ban || [] };
  adj = { pin: [], skip: [], count: 0, ...st.adj };
  [prices, recipes, foods, T] = await Promise.all([getJSON("data/prices.json"), getJSON("data/recipes.json"), getJSON("data/foods.json"), getJSON(`i18n/${lang}.json`)]);
  match = Mealprep.matcher(prices, foods);
  const known = new Set([...prices.items, ...foods.foods].map(p => p.id));
  pick.have = pick.have.filter(id => known.has(id));
  pick.ban = pick.ban.filter(id => known.has(id));
  $("#lang").value = lang;
  buildForm(st.opt || {});
  translateStatic();
  // 처음 열면 설명·조건 화면 없이 기본 조건으로 짠 이번 주가 바로(12/9 설계: 계획까지 6번 누름 → 0번)
  if (!st.shown) adj = { pin: FIRST_WEEK, skip: [], count: FIRST_WEEK.length };
  render();
  go(st.shown ? tab : "menu", true);

  window.addEventListener("popstate", e => {
    const s = e.state || { v: "menu" };
    if (s.sheet) { [...document.querySelectorAll("dialog[open]")].slice(s.sheet).reverse().forEach(shut); return; } // 아래 시트로 돌아옴: 그 위 겹만 닫음(앞으로 가기면 그대로)
    if (s.v !== view) { if (s.v === "cond") showStep(1); showView(VIEWS.includes(s.v) ? s.v : "menu"); save(); }
    else for (const d of document.querySelectorAll("dialog[open]")) d.close();
  });
  for (const d of document.querySelectorAll("dialog")) {
    d.addEventListener("close", () => (window.history.state?.sheet || 0) > document.querySelectorAll("dialog[open]").length && window.history.back()); // Esc 로 닫힘(제 기록이 남았을 때만)
    d.addEventListener("click", e => { if ((e.target === d && !d.classList.contains("page")) || e.target.closest("[data-close]")) closeSheet(); }); // 바깥 어두운 곳·✕·‹
  }

  let making = false;
  $("#form").addEventListener("submit", async e => {
    e.preventDefault();
    // 두 번 빨리 눌러도 한 번만(광고 기다리는 중·이미 결과 화면이면 무시)
    if (making || view !== "cond") return;
    making = true;
    try { await makePlan(); } finally { making = false; }
  });
  async function makePlan() {
    checks = {}; cook = { at: 0, done: {} }; tab = "menu"; adj = { pin: [], skip: [], count: 0 };
    if (last && !last.empty) history = [...history, last.menu.map(m => m.r.id)].slice(-3); // 지난 계획 3번까지 기억해서 다음엔 다른 메뉴
    // 토스판만: 조건을 다 정하고 '짜기'를 누른 뒤 결과 직전에 전면 광고(하루 1번). 버튼 아래 #adNote로 미리 알림. 실패해도 결과로
    const ad = window.MP_FULL?.();
    if (ad) await ad;
    render();
    // 조건 화면은 기록에서 지운다(뒤로 가면 조건 화면이 다시 나오지 않게): 결과에서 왔으면 되돌아가고, 첫 화면에서 왔으면 그 자리를 결과로
    if (view === "cond" && window.history.state?.prev === "menu") window.history.back(); else go("menu", view === "cond");
  }
  $("#form").addEventListener("change", save); // 예산 슬라이더도 바로 저장(새로고침해도 남게)
  $("#form").addEventListener("input", updateForm);
  $("#form").addEventListener("change", updateForm);
  $("#form").addEventListener("click", e => {
    const b = e.target.closest(".pk");
    if (!b) return;
    if (b.dataset.more) { more[b.dataset.more] = !more[b.dataset.more]; renderPickers(); return; }
    const { kind, id } = b.dataset;
    pick[kind] = pick[kind].includes(id) ? pick[kind].filter(x => x !== id) : [...pick[kind], id];
    renderPickers(); updateForm(); save();
  });
  $("#stepPrev").addEventListener("click", () => (step === 1 ? back(window.history.state?.prev || "menu") : showStep(step - 1)));
  $("#stepNext").addEventListener("click", () => { showStep(step + 1); window.scrollTo(0, 0); });
  for (const kind of ["have", "ban"]) {
    $(`#${kind}Add`).addEventListener("click", () => addTyped(kind));
    $(`#${kind}Input`).addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addTyped(kind); } });
  }
  $("#edit").addEventListener("click", () => go("cond"));
  // 탭은 기록에 쌓지 않고 바꾼다(탭을 오간 만큼 '뒤로'를 누르지 않게)
  for (const b of document.querySelectorAll("[data-tab]")) b.addEventListener("click", () => b.dataset.tab !== view && go(b.dataset.tab, true));
  for (const b of document.querySelectorAll("[data-go]")) b.addEventListener("click", e => e.detail < 2 && go(b.dataset.go)); // 앞 화면 버튼을 두 번 연달아 누른 두 번째 누름은 같은 자리 다음 버튼으로 새지 않게
  $("#again").addEventListener("click", () => { seed++; checks = {}; cook = { at: 0, done: {} }; adj = { pin: [], skip: [], count: 0, avoid: [...new Set([...(adj.avoid || []), ...last.menu.map(m => m.r.id)])].slice(-16) }; render(); }); // 누를 때마다 본 메뉴를 쌓아서 뒤로(직전 것만 피하면 두 묶음이 번갈아 나옴). 예산이 먼저라 벌점일 뿐 금지는 아님
  $("#menu").addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) openMenu(Number(b.dataset.i)); });
  $("#menuSheet").addEventListener("click", e => {
    const b = e.target.closest("[data-act]");
    if (b) { closeSheet(); editMenu(b.dataset.id, b.dataset.act); }
    const r = e.target.closest("[data-recipe]");
    if (r) openRecipe(Number(r.dataset.recipe));
  });
  $("#buyOpen").addEventListener("click", () => openSheet($("#buySheet")));
  $("#skipPantry").addEventListener("change", render);
  // 쿠팡 링크 누름 기록: 재료 id·위치만(개인정보 없음). 토스판에서만 Analytics.log 로 보내고 웹판은 아무것도 안 보냄
  $("#result").addEventListener("click", e => {
    const a = e.target.closest("a.buy");
    if (a) window.MP_LOG?.("coupang_click", { item: a.dataset.key, place: a.closest("#gear") ? "gear" : "shop" });
  });
  $("#share").addEventListener("click", share);
  $("#haveEdit").addEventListener("click", () => setHaveEdit(true));
  $("#haveDone").addEventListener("click", () => setHaveEdit(false));
  // 장보기 '있어요': 집에 있는 재료로 옮김(메뉴는 그대로 두고 장보기만 다시 계산), 되돌리기 스낵바
  $("#shop").addEventListener("click", e => {
    const b = e.target.closest("[data-have]");
    if (!b) return;
    const id = b.dataset.have, undo = { have: pick.have.slice(), adj };
    const on = !pick.have.includes(id);
    pick.have = on ? [...pick.have, id] : pick.have.filter(x => x !== id);
    pick.ban = pick.ban.filter(x => x !== id);
    const ids = last.menu.map(m => m.r.id);
    adj = { ...adj, pin: ids, count: ids.length };
    render();
    toast(tr(on ? "movedHave" : "movedBuy", { name: L(item(id).name) }), tr("undo"), () => { pick.have = undo.have; adj = undo.adj; render(); });
  });
  $("#shop").addEventListener("change", e => {
    const id = e.target.dataset.id;
    if (!id) return;
    checks[id] = e.target.checked;
    e.target.closest("li").classList.toggle("done", e.target.checked);
    updateProgress();
    save();
  });
  $("#steps").addEventListener("change", e => {
    const k = e.target.dataset.k;
    if (!k) return;
    cook.done[k] = e.target.checked;
    $("#cookSub" + k.split("-")[0]).textContent = cookSub(Number(k.split("-")[0]));
    save();
  });
  $("#cookNext").addEventListener("click", () => {
    if (cook.at >= last.steps.length) return go("cond");
    cook.at++;
    renderSteps();
    (document.querySelector("#steps details[open]") || $("#cookAll")).scrollIntoView({ block: "center", behavior: "smooth" });
    save();
  });
  $("#lang").addEventListener("change", async e => {
    const opt = readForm();
    lang = e.target.value;
    T = await getJSON(`i18n/${lang}.json`);
    buildForm(opt);
    translateStatic();
    if (last) render(); else save();
  });
}

start().catch(e => {
  console.warn(e);
  // 오류 화면(사전 5): 반쯤 그려진 화면은 숨기고 상황·방법 한 줄 + 버튼 하나만
  const main = document.querySelector("main");
  for (const el of main.children) el.hidden = true;
  main.insertAdjacentHTML("afterbegin", `<section class="hero"><p class="verdict err" role="alert">${T?.loadError || "불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요."}</p></section><div class="cta"><button type="button" class="primary" onclick="location.reload()">${T?.retry || "다시 시도"}</button></div>`);
});
if ("serviceWorker" in navigator && location.protocol !== "file:" && !window.INLINE) navigator.serviceWorker.register("sw.js");

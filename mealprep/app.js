// 화면. 계산은 logic.js(Mealprep.plan), 데이터는 data/*.json, 글자는 i18n/*.json.
const $ = s => document.querySelector(s);
const KEY = "mealprep-v1";
// pick: 고른 재료(가진 재료·뺄 재료), adj: 메뉴 바꾸기·빼기 상태
// tab: 마지막으로 본 결과 화면(menu·shop·steps), cook: 만드는 순서 진행(at=지금 단계, done=체크한 할 일)
let T, prices, recipes, foods, match, lang, seed = 0, checks = {}, last = null, tab = "menu", history = [], cook = { pos: {} };
let pick = { have: [], ban: [] }, adj = { pin: [], skip: [], count: 0 }, more = { have: false, ban: false }, pmap = {};
// condSnap: 식단 설정을 열 때의 값(저장 없이 ‹ 로 나가면 되돌림), dayAlt: 열린 요일 화면 상태
let condSnap = null, dayAlt = null;
// 처음 연 사람의 첫 주: 요일마다 다른 메뉴 5개, 재료는 겹치게(두부·당근·새송이·보리쌀). 12/10 "누가 맨날 똑같은 걸 먹냐"
// 12/11: 고등어가 화·수 이틀 내리 나오던 것을 가지 새송이 덮밥으로(장보기 29,950원 ≤ 예산 30,000원, 일요일 약 95분)
const FIRST_WEEK = ["tofu-carrot-barley-salad", "mackerel-pepper-stirfry-rice", "eggplant-mushroom-deopbap", "crispy-tofu-mushroom-bowl", "potato-carrot-barley-bowl"];
const SUGGEST = {
  have: ["egg", "tofu", "onion", "chickenbreast", "kimchi", "potato", "sweetpotato", "porkshoulder", "carrot", "tuna", "broccoli", "cabbage"],
  ban: ["onion", "kimchi", "squid", "mackerel", "tofu", "porkshoulder", "beefround", "chickenbreast", "eggplant", "greenonion"],
};

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ lang, seed, checks, cook, tab, pick, adj, history, start: planStart, opt: readForm(), shown: !!last })); } catch {} };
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
// 식단의 월요일: 처음 짤 때 다음 월요일로 정하고 그 주 토요일까지 그대로(12/11 밤: 오늘 식단을 보려면 날짜가 밀리면 안 됨). 일요일이 되면 다음 주로
let planStart = null;
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(d.getDate() + n); return x; };
function weekStart() {
  if (planStart) { const s = new Date(planStart + "T00:00:00"); if (addDays(s, 5) >= today0()) return s; }
  const t = today0(), d = addDays(t, (8 - t.getDay()) % 7 || 7);
  planStart = ymd(d);
  return d;
}
function weekRange(days, from) {
  const a = from || weekStart(), b = new Date(a); b.setDate(a.getDate() + days - 1);
  const f = new Intl.DateTimeFormat(lang, { month: "long", day: "numeric" });
  return f.formatRange ? f.formatRange(a, b) : f.format(a) + " – " + f.format(b);
}
function storeText(s) {
  const z = s.freezer ? tr("storeFreezer", { t: s.freezer >= 60 ? tr("months", { n: Math.round(s.freezer / 30) }) : tr("daysN", { n: s.freezer }) }) : tr("storeNoFreeze");
  return [tr(s.room ? "storeRoom" : "storeFridge", { n: s.fridge }), z, s.opened ? tr("storeOpened", { n: s.opened }) : "", s.src === "general" ? tr("storeApprox") : "", s.packaged ? tr("storePack") : ""].filter(Boolean).join(", ");
}
function amount(n, unit) {
  if (unit === "g") return n >= 1000 ? +(n / 1000).toFixed(1) + "kg" : Math.ceil(n) + "g";
  return +n.toFixed(1) + tr("unit.개");
}


// 식단 설정 한 화면: 고르는 값은 모두 드롭다운(줄 전체가 선택 상자, 휴대폰 기본 선택 창)
function buildForm(opt) {
  const f = $("#form"), goals = opt.goals || [opt.goal || "budget"];
  const opts = (name, vals, label) => { f[name].innerHTML = vals.map(v => `<option value="${v}">${esc(label(v))}</option>`).join(""); };
  opts("goal", Mealprep.GOALS, g => tr("goals." + g));
  opts("budget", Array.from({ length: 17 }, (_, i) => 2000 + i * 500), won);
  opts("people", [1, 2, 3, 4, 5, 6], n => tr("peopleN", { n }));
  opts("days", [1, 2, 3, 4, 5, 6, 7], daysLabel);
  opts("perDay", [1, 2, 3], n => tr("perDayN", { n }));
  f.goal.value = Mealprep.GOALS.includes(goals[0]) ? goals[0] : "budget";
  f.budget.value = String(Math.round(Math.min(10000, Math.max(2000, opt.budget || 6000)) / 500) * 500);
  f.people.value = opt.people || 1;
  f.days.value = opt.days || 5;
  f.perDay.value = opt.perDay || 1;
  const used = [...new Set(prices.items.flatMap(p => p.allergens))];
  $("#exclude").innerHTML = used.map(a =>
    `<label class="hit"><input type="checkbox" name="exclude" value="${a}"><span class="m">${tr("allergen." + a)}</span></label>`).join("");
  for (const c of f.querySelectorAll("[name=exclude]")) c.checked = (opt.exclude || []).includes(c.value);
  $("#skipPantry").checked = opt.skipPantry !== false;
  renderPickers();
  // 입력칸 자동완성: 재료 이름 전부
  $("#ingList").innerHTML = [...prices.items, ...foods.foods].map(p => `<option value="${esc(L(p.name).replace(/\(.*?\)/g, ""))}">`).join("");
}
// 도시락 요일: 월요일부터 n일('월~금')
function daysLabel(n) {
  const dn = tr("days7").split(",");
  return n === 1 ? dn[1] : tr("dayRange", { a: dn[1], b: dn[n % 7] });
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
  return {
    goals: [f.goal.value || "budget"],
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
  $("#priceNote").textContent = tr("priceNote", { date: prices.asOf });
  $("#notesShort").textContent = tr("notesShort", { date: prices.asOf });
  updateForm();
}

// 예산 슬라이더·접힌 설정 요약을 바로 반영 (첫 화면 궁금증 문장도 예산을 따라 바뀜)
// 드롭다운 줄의 값 글자, 재료 줄의 요약('달걀 외 2')을 바로 반영
function updateForm() {
  const o = readForm();
  for (const s of document.querySelectorAll(".pick select")) s.previousElementSibling.textContent = s.selectedOptions[0]?.textContent || "";
  const sum = names => !names.length ? tr("none") : names.length > 1 ? tr("andN", { first: names[0], n: names.length - 1 }) : names[0];
  $("#haveSum").textContent = sum(pick.have.map(id => L(item(id).name)));
  $("#banSum").textContent = sum(pick.ban.map(id => L(item(id).name)));
  $("#allergyNow").textContent = sum(o.exclude.map(a => tr("allergen." + a)));
}


// 화면 이동: 브라우저 기록(pushState)에 남겨서 휴대폰 '뒤로'도 앞 화면으로. prev = 바로 앞 화면, sheet = 아래 시트가 열린 상태
const VIEWS = ["cond", "menu", "shop", "steps"];
let view = "menu";
// 장보기 편집('있어요' 보이기) 켜고 끄기. 다른 화면으로 가면 끈다
function setHaveEdit(on) {
  $("#shop").classList.toggle("editing", on);
  $("#haveEdit").hidden = on;
  $("#shopCta").hidden = !on;
}

// 설정을 저장 없이 나가면 열 때 값으로 되돌린다(화면 글자와 짜인 식단이 어긋나지 않게)
function leaveCond() {
  if (!condSnap) return;
  pick = condSnap.pick;
  buildForm(condSnap.opt);
  updateForm();
  condSnap = null;
}
const snapCond = () => ({ opt: readForm(), pick: { have: pick.have.slice(), ban: pick.ban.slice() } });
let pendingToast = null; // 화면을 바꾼 뒤에 띄울 안내(뒤로 가기가 끝나기 전에 띄우면 바로 사라짐)
function showView(v) {
  $("#toast").hidden = true;
  if (pendingToast) { toast(...[].concat(pendingToast)); pendingToast = null; }
  if (view === "cond" && v !== "cond") leaveCond();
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
  if (v === "cond" && view !== "cond") condSnap = snapCond();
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
  if (view === "cond") back(window.history.state?.prev || "menu"); else go("menu", true);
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
  $("#progressText").textContent = tr("boughtOf", { done, total: rows.length });
  $("#allDone").hidden = !rows.length || done < rows.length;
  $("#listTotal").textContent = $("#shopTotal").textContent;
  $("#listSub").textContent = tr("listSub", { n: rows.length }) + (done ? ", " + tr("boughtOf", { done, total: rows.length }) : "");
}

// 메뉴 한 장(시트) 안의 재료·만드는 법: 펼친 채로(이 시트가 레시피 화면, 접지 않음). frozen = 얼려 둘 요일
// 레시피 화면 안: 재료 → 조리법 → 팁(펼친 채). frozen = 얼려 둘 요일
function recipeHtml(m, frozen) {
  const r = m.r;
  const ing = r.ing.map(i => {
    const p = item(i.id);
    return `<li><span>${esc(L(p.name))}${pick.have.includes(i.id) ? ` <span class="tag est">${tr("haveShort")}</span>` : ""}</span>
      <span class="q">${amount(i.qty, p.unit)}${m.servings > 1 ? ` <span class="amt">(${amount(i.qty * m.servings, p.unit)})</span>` : ""}</span></li>`;
  }).join("");
  const al = Mealprep.allergensOf(r, pmap);
  return `${al.length ? `<p class="al">${tr("allergyLine", { list: al.map(x => tr("allergen." + x)).join(", ") })}</p>` : ""}
    <p class="label">${m.servings > 1 ? tr("recipeIng", { n: m.servings }) : tr("recipeIng1")}</p><ul class="ingl">${ing}</ul>
    <p class="label">${tr("recipeSteps", { n: r.minutes })}</p>
    <ol class="rsteps">${r.steps.map(s => `<li>${esc(L(s.text))}</li>`).join("")}<li>${tr("storeLine", { n: r.keepDays })}${frozen.length ? " " + tr("freezeStore", { days: frozen.join(", ") }) : ""}</li></ol>
    ${r.tip ? `<p class="label">${tr("recipeTip")}</p><p class="rtip">${esc(L(r.tip))}</p>` : ""}
    <p class="note">${tr("aiDraft")}</p>`;
}
function render() {
  const opt = readForm();
  const p = last = Mealprep.plan({ ...opt, ...adj, recent: history.flat() }, recipes, prices, seed);

  $("#summary").className = "summary" + (p.empty || p.overBudget ? " over" : "");
  $("#menuBody").hidden = p.empty;
  if (p.empty) {
    $("#summary").innerHTML = `<p class="lead">${tr("emptyTitle")}</p><p class="note">${tr("emptyHint")}</p>
      <button type="button" class="primary" id="emptyEdit">${tr("settings")}</button>`;
    $("#emptyEdit").onclick = () => go("cond");
    save();
    return;
  }

  renderMenu(p);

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
  $("#buySub").textContent = tr("buySub", { n: links.length }) + (gear.length ? ", " + tr("gear") + " " + tr("unitN", { n: gear.length }) : "");
  $("#ad").hidden = !ADS_ON;

  // 돈은 한 기준(장볼 때 내는 돈, 포장 단위)으로 한 번만(12/10 주열 님 "한 끼 얼마, 예산 얼마 왜 몇 번이나").
  // 맨 위는 무엇을 먹는지, 돈은 아래 버튼 위 한 줄, 계산 풀이는 장보기 화면 맨 아래 접힌 줄
  const t = p.totals, per = n => won(Math.round(n / p.meals));
  const bought = p.shop.filter(x => !x.have && !(opt.skipPantry && x.item.pantry));
  const leftover = bought.reduce((s, x) => s + x.buyCost - x.usedCost, 0);
  // 맨 위는 제목 하나(12/11 '점심 5끼, 메뉴 5가지 · 날짜 · 1명' 삭제). 알림은 예산 초과·목표 섞임일 때만 한 줄
  $("#summary").innerHTML = (p.overBudget ? `<button type="button" class="overline" id="overEdit"><span>${tr("overShort", { limit: won(t.limit), won: won(p.overBy) })}</span> ${tr("settings")} ›</button>` : "")
    + (p.goalMixed ? `<p class="k">${tr("goalMixed", { goal: opt.goals.map(g => tr("goals." + g)).join(", ") })}</p>` : "");
  if (p.overBudget) $("#overEdit").onclick = () => go("cond");
  $("#condSub").textContent = tr("condSub", { budget: won(opt.budget), people: opt.people, days: daysLabel(opt.days) });
  $("#shopTotal").textContent = won(t.buy);
  $("#calcSum").textContent = tr("calcSum", { total: won(t.buy) });
  $("#calcBody").innerHTML = `<p>${tr("calcLine", { used: won(t.buy - leftover), left: won(leftover), total: won(t.buy) })}</p>
    ${leftover > 0 ? `<p class="note">${tr("leftNext", { left: won(leftover) })}</p>` : ""}
    ${p.haveUsed ? `<p class="note">${tr("haveSummary", { n: p.haveUsed })}</p>` : ""}
    ${opt.skipPantry ? `<p class="note">${tr("pantryOut")}</p>` : ""}`;
  updateProgress();
  renderCookList();
  save();
}

// 식단: 날짜를 풀어 쓴 카드. 이번 주 = 일요일(조리하는 날) → 월~토, 오늘 = 오늘 도시락(없으면 다가오는 일정), 이번 달 = 이번 주 + 다음 주들 추천안
const fmtDay = d => new Intl.DateTimeFormat(lang, { month: "long", day: "numeric", weekday: "long" }).format(d);
let focusAt = 0; // 이 화면에서 '지금 할 일'로 크게 보일 날(오늘이거나 그 뒤 첫 일정)
const cls = date => (+date === focusAt ? " hero" : date < today0() ? " past" : "");
const flag = date => (+date === focusAt ? `<span class="tag now">${tr(+date === +today0() ? "today" : "next")}</span>` : "");
function lunchCards(p, w, date) {
  const sd = (adj.sides?.[w.day] || []).filter(id => Mealprep.SIDES[id]);
  return w.meals.map((x, k) => `<li><button type="button" class="card day${k ? "" : cls(date)}" data-d="${w.day}" data-k="${k}">
    <span class="m"><span class="k">${fmtDay(date)}${w.meals.length > 1 ? " " + tr("mealK", { k: k + 1 }) : ""}</span><b class="mname">${esc(L(p.menu[x.m].r.name))}</b>${sd.length ? `<span class="d">+ ${sd.map(id => esc(tr("sides." + id))).join(", ")}</span>` : ""}</span>
    ${k ? "" : flag(date)}<span class="go" aria-hidden="true">›</span></button></li>`).join("");
}
function cookCard(p, date) {
  return `<li><button type="button" class="card cookday${cls(date)}" data-cook="1"><span class="m"><span class="k">${fmtDay(date)}</span><b>${tr("cookDay")}</b>
    <span class="d">${tr("cookDaySub", { n: p.menu.length, min: Mealprep.cookMinutes(p.menu) })}</span></span>${flag(date)}<span class="go" aria-hidden="true">›</span></button></li>`;
}
function renderMenu(p) {
  const d0 = weekStart(), t = today0(), range = $("#range").value || "week";
  const byDay = new Map(p.week.map(w => [w.day, w]));
  const lastDay = Math.max(5, ...p.week.map(w => w.day));
  focusAt = +[addDays(d0, -1), ...p.week.map(w => addDays(d0, w.day))].find(d => d >= t) || 0;
  let html = "";
  if (range === "today") {
    const w = p.week.find(o => +addDays(d0, o.day) === +t);
    if (w) html = lunchCards(p, w, t);
    else if (+addDays(d0, -1) === +t) html = cookCard(p, t);
    else {
      html = `<li class="off lead"><span>${tr("noLunchToday")}</span></li><li class="secl"><span>${tr("upcoming")}</span></li>`
        + (addDays(d0, -1) > t ? cookCard(p, addDays(d0, -1)) : "");
      const nx = p.week.find(o => addDays(d0, o.day) > t);
      if (nx) html += lunchCards(p, nx, addDays(d0, nx.day));
    }
  } else {
    html = cookCard(p, addDays(d0, -1));
    for (let i = 0; i <= lastDay; i++) {
      const date = addDays(d0, i), w = byDay.get(i);
      html += w ? lunchCards(p, w, date) : `<li class="off"><span class="k">${fmtDay(date)}</span><span>${tr("noLunch")}</span></li>`;
    }
    if (range === "month") {
      // 같은 달 안의 다음 주들: 지금 조건으로 미리 짠 추천안(누를 수 없음, 그 주가 되면 새로 짬)
      const opt = readForm();
      let recent = [...history.flat(), ...p.menu.map(m => m.r.id)];
      for (let n = 1; n <= 4; n++) {
        const s = addDays(d0, 7 * n);
        if (s.getMonth() !== t.getMonth() && s.getMonth() !== d0.getMonth()) break;
        const q = Mealprep.plan({ ...opt, pin: [], skip: [], count: 0, recent }, recipes, prices, seed + n);
        if (q.empty) break;
        recent = [...recent, ...q.menu.map(m => m.r.id)];
        html += `<li class="secl"><span>${weekRange(opt.days, s)}</span><span class="tag draft">${tr("planDraft")}</span></li>`
          + q.week.map(w => `<li class="off draft"><span class="k">${fmtDay(addDays(s, w.day))}</span><b>${w.meals.map(x => esc(L(q.menu[x.m].r.name))).join(", ")}</b></li>`).join("");
      }
    }
  }
  $("#menu").innerHTML = html;
}

// 조리: 카드(일요일 한 번에 만들기 + 메뉴별) → 한 화면에 한 단계(이전·다음), 체크 없음. 읽어 주기는 일레븐랩스 녹음이 있는 단계만
let clips = new Set(), player = null, audio = null, reading = false;
function renderCookList() {
  const p = last;
  $("#cookList").innerHTML = `<li><button type="button" class="card hero" data-play="batch"><span class="m"><b>${tr("batchTitle")}</b>
      <span class="d">${tr("cookDaySub", { n: p.menu.length, min: Mealprep.cookMinutes(p.menu) })}</span></span><span class="go" aria-hidden="true">›</span></button></li>
    <li class="secl"><span>${tr("byMenu")}</span></li>`
    + p.menu.map(m => `<li><button type="button" class="card" data-play="${m.r.id}"><span class="m"><b>${esc(L(m.r.name))}</b>
      <span class="d">${tr("minutes", { n: m.r.minutes })}, ${tr("mealsN", { n: m.servings })}</span></span><span class="go" aria-hidden="true">›</span></button></li>`).join("");
}
function cookSeq(id) {
  const ok = r => lang === "ko" && clips.has(r.id);
  if (id !== "batch") {
    const r = last.menu.find(m => m.r.id === id).r;
    return { title: L(r.name), seq: r.steps.map((st, i) => ({ label: tr("stages." + st.stage), text: L(st.text), clips: ok(r) ? [`${r.id}-${i}`] : [] })) };
  }
  const seq = [];
  last.steps.forEach((st, si) => st.items.forEach(it => {
    const is = it.r.steps ? it.r.steps.map((x, i) => (x.stage === st.stage && it.text.ko.includes(x.text.ko) ? i : -1)).filter(i => i >= 0) : [];
    seq.push({ label: tr("stageN", { n: si + 1 }) + " " + tr("stages." + st.stage), who: L(it.r.name), text: L(it.text), clips: it.r.steps && ok(it.r) ? is.map(i => `${it.r.id}-${i}`) : [] });
  }));
  return { title: tr("batchTitle"), seq };
}
function stopAudio() { if (audio) { audio.onended = null; audio.pause(); audio = null; } }
function playClips(list) {
  stopAudio();
  if (!list.length) return;
  audio = new Audio(`audio/${list[0]}.mp3`);
  audio.onended = () => { list.length > 1 ? playClips(list.slice(1)) : (audio = null, renderCook()); };
  audio.play().catch(() => { audio = null; reading = false; renderCook(); });
}
function openCook(id) {
  const { title, seq } = cookSeq(id);
  player = { id, title, seq, at: Math.min(cook.pos?.[id] || 0, seq.length - 1) };
  renderCook();
  openSheet($("#cookPage"));
  if (reading) playClips(seq[player.at].clips);
}
function renderCook() {
  if (!player) return;
  const { seq, at } = player, st = seq[at], end = at === seq.length - 1;
  $("#cookPage").innerHTML = `<header class="hd"><button type="button" class="ic back" data-close aria-label="${esc(tr("back"))}">‹</button><b class="t" id="cookT">${esc(player.title)}</b></header>
    <div class="pbar" role="progressbar" aria-valuemin="1" aria-valuemax="${seq.length}" aria-valuenow="${at + 1}"><span style="width:${((at + 1) / seq.length) * 100}%"></span></div>
    <div class="say" id="say"><p class="secl"><span>${esc(st.label)}</span><span>${tr("ofN", { done: at + 1, total: seq.length })}</span></p>
      ${st.who ? `<b class="who">${esc(st.who)}</b>` : ""}<p class="big-text">${esc(st.text)}</p></div>
    ${st.clips.length ? `<button type="button" class="read" id="readBtn" aria-pressed="${reading}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg><span>${tr(reading ? "readStop" : "readAloud")}</span></button>` : ""}
    <div class="cta two"><button type="button" class="ghost" id="cookPrev" ${at ? "" : "disabled"}>${tr("prev")}</button><button type="button" class="primary" id="cookGo">${tr(end ? "cookFinish" : "nextStep")}</button></div>`;
}
function moveCook(n) {
  player.at += n;
  cook.pos = { ...(cook.pos || {}), [player.id]: player.at };
  save();
  renderCook();
  $("#cookPage").scrollTop = 0;
  reading ? playClips(player.seq[player.at].clips) : stopAudio();
}

// 메뉴 시트: 이름·분량·알레르기 → 레시피(접힘) → 바꾸기·빼기
// 요일 화면: 메인 메뉴(지금 메뉴 + 후보 3개, 하나 고르기) → 레시피 줄 → 곁들임(여러 개) → 저장. 후보가 마음에 안 들면 '다른 후보'
function openDay(d, k, fresh = true) {
  const w = last.week[d], x = w.meals[k], i = x.m, m = last.menu[i], ids = last.menu.map(y => y.r.id);
  if (fresh) dayAlt = { d, k, i, seen: [], sel: m.r.id, sides: (adj.sides?.[d] || []).slice() };
  const opt = { ...readForm(), ...adj };
  const alts = Mealprep.alternatives(opt, recipes, prices, ids, i, dayAlt.seen, 3, seed).map(a => a.r);
  const selR = recipes.recipes.find(r => r.id === dayAlt.sel);
  dayAlt.list = [m.r, ...(dayAlt.sel !== m.r.id && !alts.includes(selR) ? [selR] : []), ...alts];
  const dn = tr("days7").split(","), d0 = weekStart(), dateOf = n => { const t = new Date(d0); t.setDate(d0.getDate() + n); return t; };
  const title = new Intl.DateTimeFormat(lang, { month: "long", day: "numeric", weekday: "long" }).format(dateOf(d)) + (w.meals.length > 1 ? " " + tr("mealK", { k: k + 1 }) : "");
  const same = last.week.filter(o => o.day !== d && o.meals.some(y => y.m === i)).map(o => dn[dateOf(o.day).getDay()]);
  const opt2 = readForm(), sideOk = id => item(id) && !item(id).allergens.some(a => opt2.exclude.includes(a)) && !pick.ban.includes(id);
  const mine = (adj.mine || []).includes(m.r.id);
  $("#dayPage").innerHTML = `<header class="hd"><button type="button" class="ic back" data-close aria-label="${esc(tr("back"))}">‹</button><b class="t" id="dayName">${esc(title)}</b></header>
    ${x.freeze ? `<p class="note">${tr("freezeNote", { day: dn[dateOf(d - 1).getDay()] })}</p>` : ""}
    <p class="secl"><span>${tr("mainSec")}</span><span>${tr("perMealCost")}</span></p>
    ${same.length ? `<p class="note">${tr("sameMenu", { days: same.join(", ") })}</p>` : ""}
    <ul class="picks opts">${dayAlt.list.map((r, j) => `<li><label class="opt hit"><input type="radio" name="main" value="${r.id}" ${r.id === dayAlt.sel ? "checked" : ""}>
      <span class="m"><b>${esc(L(r.name))}</b>${j === 0 && !mine ? ` <span class="tag rec">${tr("rec")}</span>` : ""}<span class="d">${tr("minutes", { n: r.minutes })}</span></span>
      <span class="right">${won(Mealprep.recipeCost(r, pmap))}</span></label></li>`).join("")}</ul>
    ${alts.length ? `<button type="button" class="link quiet" id="moreAlt">${tr("moreAlt")}</button>` : ""}
    <ul class="picks"><li><button type="button" class="row sub" id="dayRecipe"><span class="m" id="dayRecipeName">${esc(tr("recipeOf", { name: L(selR.name) }))}</span><span class="go" aria-hidden="true">›</span></button></li></ul>
    <p class="secl"><span>${tr("sideSec")}</span></p>
    <ul class="picks opts">${Object.keys(Mealprep.SIDES).filter(sideOk).map(id => `<li><label class="opt hit"><input type="checkbox" name="side" value="${id}" ${dayAlt.sides.includes(id) ? "checked" : ""}>
      <span class="m">${esc(tr("sides." + id))}</span><span class="right">+${won(item(id).price / item(id).per * Mealprep.SIDES[id])}</span></label></li>`).join("")}</ul>
    <div class="cta"><p class="sumline" id="dayBuy"></p><button type="button" class="primary" id="daySave">${tr("save")}</button></div>`;
  dayBuy();
  if (fresh) openSheet($("#dayPage"));
}
// 요일 저장: 그 자리 메뉴만 바꾸고 나머지·요일 순서는 그대로(keepOrder), 곁들임은 장보기·조리 순서에 들어감. 되돌리기 스낵바
function saveDay() {
  const sel = dayAlt.sel, sides = [...$("#dayPage").querySelectorAll("[name=side]:checked")].map(c => c.value);
  const ids = last.menu.map(m => m.r.id), changed = sel !== ids[dayAlt.i];
  if (!changed && sides.join() === (adj.sides?.[dayAlt.d] || []).join()) return closeSheet();
  const undo = { adj, cook };
  adj = dayAdj(sel, sides);
  if (changed) cook = { pos: {} };
  closeSheet();
  render();
  toast(tr("saved"), tr("undo"), () => { ({ adj, cook } = undo); render(); });
}
// 요일 화면에서 고른 메인·곁들임을 넣은 조건(저장과 미리 보기가 같이 씀)
function dayAdj(sel, sides) {
  const ids = last.menu.map(m => m.r.id), pin = ids.slice(); pin[dayAlt.i] = sel;
  return { ...adj, pin, skip: [], count: pin.length, keepOrder: true, sides: { ...(adj.sides || {}), [dayAlt.d]: sides },
    mine: sel !== ids[dayAlt.i] ? [...new Set([...(adj.mine || []), sel])] : adj.mine || [] };
}
function dayBuy() {
  const p = Mealprep.plan({ ...readForm(), ...dayAdj(dayAlt.sel, dayAlt.sides), recent: history.flat() }, recipes, prices, seed);
  $("#dayBuy").innerHTML = `<span>${tr("sumBuy")}</span><b>${won(p.totals.buy)}</b>`
    + (p.overBudget ? `<span class="over">${tr("overShort", { limit: won(p.totals.limit), won: won(p.overBy) })}</span>` : "");
}
// 레시피: 시트 위에 오른쪽에서 밀려 들어오는 한 화면(재료 → 만드는 법 → 팁). '뒤로'는 시트로
// 레시피: 요일 화면 위에 오른쪽에서 밀려 들어오는 한 화면(재료 → 조리법 → 팁). ‹ 는 요일 화면으로
function openRecipe(r) {
  const i = last.menu.findIndex(m => m.r.id === r.id), dn = tr("days7").split(",");
  const m = i >= 0 ? last.menu[i] : { r, servings: last.menu[dayAlt?.i ?? 0].servings };
  const frozen = i >= 0 ? last.week.filter(w => w.meals.some(x => x.m === i && x.freeze)).map(w => dn[(weekStart().getDay() + w.day) % 7]) : [];
  $("#recipePage").innerHTML = `<header class="hd"><button type="button" class="ic back" data-close aria-label="${esc(tr("back"))}">‹</button><b class="t" id="recipeName">${esc(L(r.name))}</b></header>
    ${recipeHtml(m, frozen)}`;
  openSheet($("#recipePage"));
}

// 토스트(버튼 없음, 2초)·스낵바(되돌리기 하나, 5초)
let toastT;
function toast(msg, btn, fn) {
  const t = $("#toast"), b = t.querySelector("button");
  t.querySelector("span").textContent = msg;
  b.hidden = !btn; b.textContent = btn || "";
  b.onclick = () => { t.hidden = true; fn(); };
  // 지금 화면(시트 밖)의 아래 버튼 묶음 위에. 고정 위치라 offsetParent 는 늘 null 이므로 getClientRects 로 보이는지 봄
  const c = [...document.querySelectorAll(".cta")].filter(e => !e.closest("dialog") && e.getClientRects().length).pop();
  t.style.bottom = c ? innerHeight - c.getBoundingClientRect().top + 8 + "px" : "";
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
  cook = { pos: st.cook?.pos || {} };
  planStart = st.start || null;
  const stale = st.shown && planStart && addDays(new Date(planStart + "T00:00:00"), 5) < today0();
  tab = ["menu", "shop", "steps"].includes(st.tab) ? st.tab : "menu";
  history = Array.isArray(st.history) ? st.history.slice(-3) : [];
  pick = { have: st.pick?.have || [], ban: st.pick?.ban || [] };
  adj = { pin: [], skip: [], count: 0, ...st.adj };
  [prices, recipes, foods, T] = await Promise.all([getJSON("data/prices.json"), getJSON("data/recipes.json"), getJSON("data/foods.json"), getJSON(`i18n/${lang}.json`)]);
  clips = new Set(await getJSON("audio/index.json").catch(() => []));
  match = Mealprep.matcher(prices, foods);
  pmap = Mealprep.byId(prices);
  const known = new Set([...prices.items, ...foods.foods].map(p => p.id));
  pick.have = pick.have.filter(id => known.has(id));
  pick.ban = pick.ban.filter(id => known.has(id));
  $("#lang").value = lang;
  buildForm(st.opt || {});
  translateStatic();
  // 처음 열면 설명·조건 화면 없이 기본 조건으로 짠 이번 주가 바로(12/9 설계: 계획까지 6번 누름 → 0번)
  if (!st.shown) adj = { pin: FIRST_WEEK, skip: [], count: FIRST_WEEK.length };
  render();
  if (stale) { // 지난 주 식단(토요일이 지남): 그 메뉴는 기억해 두고 새 주는 다른 메뉴로(곁들임은 요일마다 그대로, 체크·고른 메뉴는 지난 주 것이라 지움)
    if (!last.empty) history = [...history, last.menu.map(m => m.r.id)].slice(-3);
    planStart = null; seed++; checks = {}; cook = { pos: {} }; adj = { pin: [], skip: [], count: 0, sides: adj.sides || {} };
    render();
  }
  go(st.shown ? tab : "menu", true);

  window.addEventListener("popstate", e => {
    const s = e.state || { v: "menu" };
    if (s.sheet) { [...document.querySelectorAll("dialog[open]")].slice(s.sheet).reverse().forEach(shut); return; } // 아래 시트로 돌아옴: 그 위 겹만 닫음(앞으로 가기면 그대로)
    if (s.v !== view) { if (s.v === "cond" && !condSnap) condSnap = snapCond(); showView(VIEWS.includes(s.v) ? s.v : "menu"); save(); }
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
    // 바꾼 것이 없으면 다시 짜지 않고 그대로 돌아간다(저장만 눌러도 메뉴가 바뀌지 않게)
    if (condSnap && JSON.stringify(readForm()) === JSON.stringify(condSnap.opt)) { condSnap = null; return back(window.history.state?.prev || "menu"); }
    const snap = condSnap, undo = { adj, checks, cook, history, tab };
    condSnap = null;
    // 요일 화면에서 직접 고른 메뉴는 그 요일에 남기고(새 조건에 안 맞으면 그 자리만 새로), 나머지 자리만 새 조건으로 다시 고른다(12/11 공모전 방: 인원만 바꿔도 고른 메뉴가 사라짐)
    const keep = last && !last.empty ? last.menu.map(m => ((adj.mine || []).includes(m.r.id) ? m.r.id : null)) : [];
    checks = {}; cook = { pos: {} }; tab = "menu";
    adj = keep.some(Boolean) ? { pin: keep, skip: [], count: 0, keepOrder: true, mine: adj.mine, sides: adj.sides || {} } : { pin: [], skip: [], count: 0, sides: adj.sides || {} };
    if (last && !last.empty) history = [...history, last.menu.map(m => m.r.id)].slice(-3); // 지난 계획 3번까지 기억해서 다음엔 다른 메뉴
    // 토스판만: 조건을 다 정하고 '짜기'를 누른 뒤 결과 직전에 전면 광고(하루 1번). 버튼 아래 #adNote로 미리 알림. 실패해도 결과로
    const ad = window.MP_FULL?.();
    if (ad) await ad;
    render();
    if (snap) pendingToast = [tr("saved"), tr("undo"), () => {
      pick = snap.pick; buildForm(snap.opt); updateForm();
      ({ adj, checks, cook, history, tab } = undo);
      render();
    }];
    // 조건 화면은 기록에서 지운다(뒤로 가면 조건 화면이 다시 나오지 않게): 결과에서 왔으면 되돌아가고, 첫 화면에서 왔으면 그 자리를 결과로
    if (view === "cond" && window.history.state?.prev === "menu") window.history.back(); else go("menu", view === "cond");
  }
  $("#form").addEventListener("input", updateForm);
  $("#form").addEventListener("change", updateForm);
  $("#form").addEventListener("click", e => {
    const sub = e.target.closest("[data-sub]");
    if (sub) return openSheet($("#" + sub.dataset.sub));
    const b = e.target.closest(".pk");
    if (!b) return;
    if (b.dataset.more) { more[b.dataset.more] = !more[b.dataset.more]; renderPickers(); return; }
    const { kind, id } = b.dataset;
    pick[kind] = pick[kind].includes(id) ? pick[kind].filter(x => x !== id) : [...pick[kind], id];
    renderPickers(); updateForm(); save();
  });
  $("#condBack").addEventListener("click", () => back(window.history.state?.prev || "menu"));
  for (const kind of ["have", "ban"]) {
    $(`#${kind}Add`).addEventListener("click", () => addTyped(kind));
    $(`#${kind}Input`).addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addTyped(kind); } });
  }
  $("#openCond").addEventListener("click", () => go("cond"));
  $("#openList").addEventListener("click", () => openSheet($("#listPage")));
  $("#range").addEventListener("change", () => last && !last.empty && renderMenu(last));
  // 탭은 기록에 쌓지 않고 바꾼다(탭을 오간 만큼 '뒤로'를 누르지 않게)
  for (const b of document.querySelectorAll("[data-tab]")) b.addEventListener("click", () => b.dataset.tab !== view && go(b.dataset.tab, true));
  for (const b of document.querySelectorAll("[data-go]")) b.addEventListener("click", e => e.detail < 2 && go(b.dataset.go)); // 앞 화면 버튼을 두 번 연달아 누른 두 번째 누름은 같은 자리 다음 버튼으로 새지 않게
  // 전체 메뉴 다시 추천(설정 화면 맨 아래 조용한 줄): 지금 설정으로, 본 메뉴는 뒤로(쌓아서 두 묶음이 번갈아 나오지 않게). 곁들임은 요일마다 그대로
  $("#again").addEventListener("click", () => {
    seed++; checks = {}; cook = { pos: {} };
    adj = { pin: [], skip: [], count: 0, sides: adj.sides || {}, avoid: [...new Set([...(adj.avoid || []), ...last.menu.map(m => m.r.id)])].slice(-16) };
    condSnap = null;
    render();
    pendingToast = tr("againDone");
    if (window.history.state?.prev === "menu") window.history.back(); else go("menu", true); // 새 메뉴를 보여 줌(장보기에서 왔어도)
  });
  $("#menu").addEventListener("click", e => {
    if (e.target.closest("[data-cook]")) return go("steps", true);
    const b = e.target.closest("[data-d]"); if (b) openDay(Number(b.dataset.d), Number(b.dataset.k));
  });
  $("#dayPage").addEventListener("change", e => {
    if (e.target.name === "main") { dayAlt.sel = e.target.value; $("#dayRecipeName").textContent = tr("recipeOf", { name: L(recipes.recipes.find(r => r.id === dayAlt.sel).name) }); }
    if (e.target.name === "side") dayAlt.sides = [...$("#dayPage").querySelectorAll("[name=side]:checked")].map(c => c.value);
    dayBuy();
  });
  $("#dayPage").addEventListener("click", e => {
    if (e.target.closest("#moreAlt")) { dayAlt.seen.push(...dayAlt.list.slice(1).map(r => r.id).filter(id => id !== dayAlt.sel)); openDay(dayAlt.d, dayAlt.k, false); }
    if (e.target.closest("#dayRecipe")) openRecipe(recipes.recipes.find(r => r.id === dayAlt.sel));
    if (e.target.closest("#daySave")) saveDay();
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
  $("#cookList").addEventListener("click", e => { const b = e.target.closest("[data-play]"); if (b) openCook(b.dataset.play); });
  $("#cookPage").addEventListener("click", e => {
    if (e.target.closest("#readBtn")) { reading = !reading; reading ? playClips(player.seq[player.at].clips) : stopAudio(); return renderCook(); }
    if (e.target.closest("#cookPrev") && player.at > 0) return moveCook(-1);
    if (e.target.closest("#cookGo")) {
      if (player.at < player.seq.length - 1) return moveCook(1);
      cook.pos = { ...(cook.pos || {}), [player.id]: 0 }; save();
      reading = false; stopAudio(); closeSheet(); toast(tr("cookFinish"));
    }
  });
  $("#cookPage").addEventListener("close", () => { reading = false; stopAudio(); });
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
  main.insertAdjacentHTML("afterbegin", `<section class="hero"><p class="verdict err" role="alert">${T?.loadError || "불러오기 실패. 인터넷 연결 확인 후 다시 시도"}</p></section><div class="cta"><button type="button" class="primary" onclick="location.reload()">${T?.retry || "다시 시도"}</button></div>`);
});
if ("serviceWorker" in navigator && location.protocol !== "file:" && !window.INLINE) navigator.serviceWorker.register("sw.js");

/* CRYPTO NEWS: исправление для Telegram, новые темы, новогоднее оформление, запрет увеличения */
"use strict";
(function () {
  if (typeof SCREENS === "undefined" || typeof render !== "function") return;

  /* 1) Telegram: после # в адресе служебные данные, открывалась старая главная без новых плиток */
  render = function () { (SCREENS[cur()] || SCREENS.home)(); };

  /* 2) запрет увеличения (щипок, двойной тап, зум при вводе) */
  if (document.querySelector) {
    const vp = document.querySelector('meta[name="viewport"]');
    if (vp) vp.setAttribute("content", "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover");
  }
  if (document.addEventListener) ["gesturestart", "gesturechange"].forEach(n => document.addEventListener(n, e => e.preventDefault(), {passive: false}));

  /* 3) темы */
  const NEW_THEMES = {
    ocean: ["#06131f", "#0c2236", "#12304b", "#e8f4ff", "#8fb3cf", "#1f4566", "#1fa2ff"],
    gold: ["#0c0a06", "#19140b", "#261e0f", "#fff6e3", "#bba882", "#3f3217", "#e8850c"],
    neon: ["#0d0620", "#190d36", "#25134d", "#f6ecff", "#b09ad6", "#41217a", "#d6249f"],
    matrix: ["#000700", "#06140a", "#0b2012", "#d8ffe0", "#6fbf82", "#15401f", "#118a3a"],
    sunset: ["#190b14", "#2a1222", "#3c1a30", "#ffeef2", "#cf9fac", "#5a2a45", "#e5533d"],
    sakura: ["#fff3f7", "#ffffff", "#ffe6ef", "#3b1f2b", "#8c6474", "#f5c9d8", "#d6457a"]
  };
  const NAMES = {
    auto: ["🌓 Auto", "🌓 Авто"], dark: ["🌑 Dark", "🌑 Тёмная"], light: ["☀️ Light", "☀️ Светлая"], newyear: ["🎄 New Year", "🎄 Новый год"],
    ocean: ["🌊 Ocean", "🌊 Океан"], gold: ["₿ Gold", "₿ Золото"], neon: ["🌆 Neon", "🌆 Неон"], matrix: ["💻 Matrix", "💻 Матрица"],
    sunset: ["🌇 Sunset", "🌇 Закат"], sakura: ["🌸 Sakura", "🌸 Сакура"]
  };
  const nameOf = k => NAMES[k][ST.lang === "ru" ? 1 : 0];
  let css = Object.entries(NEW_THEMES).map(([k, c]) =>
    `:root[data-theme="${k}"]{--bg:${c[0]};--card:${c[1]};--tile:${c[2]};--text:${c[3]};--muted:${c[4]};--line:${c[5]};--acc:${c[6]}}`).join("\n");
  css += `
  :root[data-theme="sakura"]{--up:#15803d;--down:#c81e4a}
  html{touch-action:pan-x pan-y}
  input,select,textarea{font-size:16px!important}
  .themes{display:grid;grid-template-columns:1fr 1fr;gap:8px}
  .themes button{display:flex;align-items:center;gap:8px;text-align:left;padding:10px}
  .swatch{width:18px;height:18px;border-radius:50%;border:2px solid #ffffff66;flex:none}
  /* новогодняя тема */
  :root[data-theme="newyear"]{--bg:#061225;--card:#0d1f3a;--tile:#132a4a;--text:#f6f9ff;--muted:#a9bdd9;--line:#27477a;--acc:#d62839;--warn:#ffd166}
  :root[data-theme="newyear"] body{background:radial-gradient(900px 420px at 50% -8%,#1c3f73 0%,transparent 65%),var(--bg)}
  :root[data-theme="newyear"] .hero{border:2px solid #ffd16688;box-shadow:0 0 24px #ffd16633}
  :root[data-theme="newyear"] .tile{border-color:#3b6ab0;box-shadow:inset 0 6px 10px -6px #ffffffaa}
  :root[data-theme="newyear"] .card{border-top:3px solid #ffffffcc}
  :root[data-theme="newyear"] .tk,:root[data-theme="newyear"] .brand h1{color:#ffd166}
  .nybanner{font-size:16px;line-height:1.5}
  #lights{position:fixed;top:env(safe-area-inset-top,0px);left:0;right:0;display:flex;justify-content:space-around;pointer-events:none;z-index:49;border-top:1px solid #ffffff55}
  #lights b{width:9px;height:13px;border-radius:50% 50% 60% 60%;margin-top:1px;animation:blink 1.6s infinite alternate}
  @keyframes blink{from{opacity:1;box-shadow:0 0 10px 3px currentColor}to{opacity:.35;box-shadow:none}}
  #snow i{background:none;color:#fff;font-style:normal;line-height:1;border-radius:0}
  @media(prefers-reduced-motion:reduce){#lights b{animation:none}}
  `;
  (document.head || document.documentElement).append(h("style", null, css));

  /* 4) снежинки и гирлянда */
  applySnow = function () {
    const box = $("snow"); box.replaceChildren();
    const ny = ST.theme === "newyear";
    let lights = $("lights-box");
    if (!lights) { lights = h("div", {id: "lights-box"}); (document.body || document.documentElement).append(lights); }
    lights.replaceChildren();
    if (!ny) return;
    const colors = ["#ff4d5e", "#ffd166", "#4ade80", "#4cc9f0", "#c77dff"];
    lights.append(h("div", {id: "lights"}, Array.from({length: 18}, (_, i) =>
      h("b", {style: `background:${colors[i % 5]};color:${colors[i % 5]};animation-delay:${(i % 4) * 0.4}s`}))));
    if (!ST.snow) return;
    const shapes = ["❄", "❅", "❆", "•"];
    for (let i = 0; i < 38; i++) {
      const size = 8 + Math.random() * 14, dx = Math.round((Math.random() - 0.5) * 140);
      box.append(h("i", {style: `left:${(Math.random() * 100).toFixed(1)}%;font-size:${size.toFixed(0)}px;opacity:${(0.45 + Math.random() * 0.5).toFixed(2)};animation-duration:${(8 + Math.random() * 10).toFixed(1)}s;animation-delay:-${(Math.random() * 14).toFixed(1)}s;--dx:${dx}px`}, shapes[i % 4]));
    }
  };

  /* 5) обратный отсчёт до Нового года на главной */
  function countdown() {
    const ru = ST.lang === "ru";
    const left = new Date(2027, 0, 1).getTime() - Date.now();
    if (left <= 0) return t("ny_banner");
    const d = Math.floor(left / 86400000), hr = Math.floor(left / 3600000) % 24, m = Math.floor(left / 60000) % 60;
    return ru ? `🎅 До Нового года: ${d} д ${hr} ч ${m} мин 🎁` : `🎅 New Year in ${d} d ${hr} h ${m} min 🎁`;
  }
  function byClass(node, name) {
    if (!node) return null;
    if (String(node.className || "").split(" ").includes(name)) return node;
    for (const c of Array.from(node.children || [])) { const r = byClass(c, name); if (r) return r; }
    return null;
  }
  const homeBefore = SCREENS.home;
  SCREENS.home = function () {
    homeBefore();
    const banner = ST.theme === "newyear" ? byClass(app, "nybanner") : null;
    if (banner) banner.textContent = countdown();
  };
  setInterval(() => { if (ST.theme === "newyear") { const b = byClass(app, "nybanner"); if (b) b.textContent = countdown(); } }, 60000);

  /* 6) выбор темы в настройках */
  const settingsBefore = SCREENS.settings;
  SCREENS.settings = function () {
    settingsBefore();
    function findGroup(node) {
      const kids = Array.from((node && node.children) || []);
      if (String(node.className || "") === "grp" && kids[0] && kids[0].textContent === t("theme")) return node;
      for (const c of kids) { const r = findGroup(c); if (r) return r; }
      return null;
    }
    const group = findGroup(app);
    if (!group) return;
    const swatch = k => NEW_THEMES[k] ? NEW_THEMES[k][6] : {auto: "#888", dark: "#151821", light: "#fff", newyear: "#d62839"}[k];
    group.replaceChildren(
      h("label", {class: "muted"}, t("theme")),
      h("div", {class: "themes"}, Object.keys(NAMES).map(k =>
        h("button", {class: ST.theme === k ? "on" : "", onclick: () => { ST.theme = k; lsSet(); applyTheme(); render(); }},
          h("span", {class: "swatch", style: `background:${swatch(k)}`}), nameOf(k)))));
  };

  applyTheme();
  render();

  /* будущие модули */
  try {
    const s = document.createElement("script");
    s.src = "stage4.js";
    s.onerror = () => {};
    (document.body || document.documentElement).append(s);
  } catch (e) { /* не критично */ }
})();

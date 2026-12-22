/* CRYPTO NEWS — этап 1: портфель и аналитика. Работает поверх index.html, бот не затрагивает. */
"use strict";
(function () {
  if (typeof SCREENS === "undefined" || typeof h !== "function" || typeof TR === "undefined") return;

  /* ---------- тексты (en, ru; для других языков показывается английский) ---------- */
  Object.assign(TR, {
    tile_portfolio: ["Portfolio", "Портфель"], tile_portfolio_sub: ["Value of your assets", "Стоимость активов"],
    tile_analytics: ["Analytics", "Аналитика"], tile_analytics_sub: ["Market sentiment", "Настроение рынка"],
    pf_total: ["Total value", "Общая стоимость"], pf_24h: ["24h change", "Изменение за 24ч"],
    pf_pl: ["Profit / loss", "Прибыль / убыток"], pf_alloc: ["Allocation", "Структура портфеля"],
    pf_holdings: ["Assets", "Активы"], pf_add: ["Add asset", "Добавить актив"], pf_edit: ["Edit asset", "Изменить актив"],
    pf_ticker: ["Ticker (e.g. BTC)", "Тикер (например, BTC)"], pf_amount: ["Amount", "Количество"],
    pf_buy: ["Buy price, $ (optional)", "Цена покупки, $ (необязательно)"], pf_save: ["Save", "Сохранить"], pf_cancel: ["Cancel", "Отмена"],
    pf_empty: ["No assets yet. Add your first one below.", "Пока нет активов. Добавь первый ниже."],
    pf_err_ticker: ["Enter a ticker: letters and digits, up to 10.", "Введи тикер: буквы и цифры, до 10 символов."],
    pf_err_amount: ["Amount must be a positive number.", "Количество должно быть положительным числом."],
    pf_err_buy: ["Buy price must be a number, 0 or more.", "Цена покупки должна быть числом, 0 или больше."],
    pf_err_limit: ["Limit reached: up to 100 assets.", "Лимит: до 100 активов."],
    pf_no_price: ["no price", "нет цены"],
    pf_privacy: ["Your portfolio is stored only on this device. Use a backup to move it.", "Портфель хранится только на этом устройстве. Для переноса используй резервную копию."],
    pf_backup: ["Backup", "Резервная копия"], pf_export: ["Show backup", "Показать копию"], pf_import: ["Restore from backup", "Восстановить из копии"],
    pf_import_ph: ["Paste backup text here", "Вставь сюда текст копии"],
    pf_import_ok: ["Restored: {0} assets", "Восстановлено активов: {0}"], pf_import_bad: ["Invalid backup", "Неверная копия"],
    an_global: ["Global market", "Весь рынок"], an_btcdom: ["BTC dominance", "Доминирование BTC"], an_ethdom: ["ETH dominance", "Доминирование ETH"],
    an_chg: ["24h change", "За 24ч"], an_sentiment: ["News sentiment", "Настроение новостей"],
    an_bullish: ["Bullish", "Бычье"], an_bearish: ["Bearish", "Медвежье"], an_neutral: ["Neutral", "Нейтральное"],
    an_daily: ["Daily balance, last 7 days", "Баланс по дням, 7 дней"],
    an_top_bull: ["Most bullish coins", "Самые бычьи монеты"], an_top_bear: ["Most bearish coins", "Самые медвежьи монеты"],
    an_most: ["Most mentioned", "Чаще всего упоминаются"], an_news_cnt: ["News analysed: {0}", "Проанализировано новостей: {0}"],
    an_none: ["Not enough data yet.", "Пока недостаточно данных."]
  });

  /* ---------- стили ---------- */
  const css = `
  textarea{width:100%;min-height:90px;background:var(--tile);border:1px solid var(--line);border-radius:12px;padding:10px 12px;font:13px ui-monospace,Menlo,monospace;color:var(--text)}
  .kpi{font-size:30px;font-weight:800;letter-spacing:-.5px}
  .kpis{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
  .kpis div b{display:block;font-size:17px}
  .alloc{display:flex;height:12px;border-radius:99px;overflow:hidden;background:var(--tile);margin:10px 0 6px}
  .legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:13px}
  .dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px}
  .gauge{display:flex;height:14px;border-radius:99px;overflow:hidden;margin:10px 0 6px}
  .dbar{display:flex;align-items:center;gap:8px;margin:5px 0;font-size:13px}
  .dbar span{width:46px;color:var(--muted)}
  .dbar .track{position:relative;flex:1;height:14px;background:var(--tile);border-radius:6px}
  .dbar .track i{position:absolute;top:0;bottom:0;border-radius:6px}
  .dbar .track:after{content:"";position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--line)}
  .err{color:var(--down);font-size:13px;margin:6px 0 0}
  .ok{color:var(--up);font-size:13px;margin:6px 0 0}
  .sm{padding:4px 10px;font-size:14px}
  `;
  (document.head || document.documentElement).append(h("style", null, css));

  /* ---------- помощники ---------- */
  const TICKER_RE = /^[A-Z0-9]{1,10}$/;
  const PALETTE = ["#4f7cff", "#22c55e", "#f59e0b", "#ef4444", "#a855f7", "#14b8a6", "#ec4899", "#8d96ab"];
  const usd = v => "$" + (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString(loc()) : v.toLocaleString(loc(), {minimumFractionDigits: 2, maximumFractionDigits: 2}));
  const sgn = v => (v > 0 ? "+" : v < 0 ? "−" : "") + usd(Math.abs(v));
  const pct = v => (v > 0 ? "+" : "") + v.toFixed(1) + "%";
  const cls = v => v > 0 ? "up" : v < 0 ? "down" : "neu";
  function cleanPortfolio(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.filter(x => x && typeof x.t === "string" && TICKER_RE.test(x.t) && Number.isFinite(x.amt) && x.amt > 0 &&
      (x.buy == null || (Number.isFinite(x.buy) && x.buy >= 0)))
      .slice(0, 100).map(x => ({t: x.t, amt: x.amt, buy: x.buy == null ? null : x.buy}));
  }
  ST.portfolio = cleanPortfolio(ST.portfolio);
  const save = () => lsSet();
  const num = s => { const v = Number(String(s).trim().replace(",", ".")); return String(s).trim() === "" ? NaN : v; };
  async function getJson(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  }

  /* ---------- цены для портфеля ---------- */
  const PF = {map: null, loading: false, err: false};
  async function loadPrices() {
    if (PF.loading) return;
    PF.loading = true;
    try {
      const arr = await getJson("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&price_change_percentage=24h");
      const m = new Map();
      for (const c of arr) {
        const s = String(c.symbol).toUpperCase();
        if (!m.has(s) && c.current_price != null) m.set(s, {p: c.current_price, ch: c.price_change_percentage_24h});
      }
      let extra = 0;
      for (const x of ST.portfolio) {
        if (m.has(x.t) || extra >= 5) continue;
        extra++;
        try {
          const found = (await getJson("https://api.coingecko.com/api/v3/search?query=" + encodeURIComponent(x.t))).coins || [];
          const hit = found.find(c => String(c.symbol).toUpperCase() === x.t);
          if (hit) {
            const d = await getJson("https://api.coingecko.com/api/v3/simple/price?vs_currency=usd&include_24hr_change=true&ids=" + encodeURIComponent(hit.id));
            if (d[hit.id] && d[hit.id].usd != null) m.set(x.t, {p: d[hit.id].usd, ch: d[hit.id].usd_24h_change});
          }
        } catch (e) { /* пропускаем монету без цены */ }
      }
      PF.map = m; PF.err = false;
    } catch (e) { PF.err = true; }
    PF.loading = false;
  }

  function calc() {
    let value = 0, day = 0, cost = 0, plBase = 0, pl = 0;
    const rows = ST.portfolio.map((x, i) => {
      const q = PF.map && PF.map.get(x.t);
      const price = q ? q.p : null, ch = q ? q.ch : null;
      const val = price != null ? price * x.amt : null;
      if (val != null) {
        value += val;
        if (ch != null) day += val - val / (1 + ch / 100);
        if (x.buy != null) { pl += (price - x.buy) * x.amt; plBase += x.buy * x.amt; }
      }
      return {i, ...x, price, ch, val, plv: val != null && x.buy != null ? (price - x.buy) * x.amt : null};
    });
    return {rows, value, day, pl, plBase, hasPL: plBase > 0, dayPct: value - day > 0 ? day / (value - day) * 100 : 0};
  }

  /* ---------- экран: портфель ---------- */
  function renderPortfolio() {
    let editIdx = null;
    const summary = h("div"), list = h("div"), msg = h("div");
    const tIn = h("input", {placeholder: t("pf_ticker"), autocapitalize: "characters", autocomplete: "off", maxlength: "10"});
    const aIn = h("input", {placeholder: t("pf_amount"), inputmode: "decimal", autocomplete: "off"});
    const bIn = h("input", {placeholder: t("pf_buy"), inputmode: "decimal", autocomplete: "off"});
    const formTitle = h("b", null, t("pf_add"));
    const saveBtn = h("button", {class: "on", onclick: submit}, t("pf_save"));
    const cancelBtn = h("button", {onclick: resetForm}, t("pf_cancel"));
    function say(text, ok) { if (text) msg.replaceChildren(h("div", {class: ok ? "ok" : "err"}, text)); else msg.replaceChildren(); }
    function resetForm() { editIdx = null; tIn.value = aIn.value = bIn.value = ""; formTitle.textContent = t("pf_add"); say(""); }
    function submit() {
      const tk = tIn.value.trim().toUpperCase().replace(/^\$/, "");
      const amt = num(aIn.value), buy = bIn.value.trim() === "" ? null : num(bIn.value);
      if (!TICKER_RE.test(tk)) return say(t("pf_err_ticker"));
      if (!Number.isFinite(amt) || amt <= 0) return say(t("pf_err_amount"));
      if (buy != null && (!Number.isFinite(buy) || buy < 0)) return say(t("pf_err_buy"));
      if (editIdx == null) {
        if (ST.portfolio.length >= 100) return say(t("pf_err_limit"));
        ST.portfolio.push({t: tk, amt, buy});
      } else ST.portfolio[editIdx] = {t: tk, amt, buy};
      save(); resetForm(); draw();
      if (!PF.map || !PF.map.has(tk)) loadPrices().then(() => { if (cur() === "portfolio") draw(); });
    }
    function startEdit(i) {
      const x = ST.portfolio[i]; editIdx = i;
      tIn.value = x.t; aIn.value = String(x.amt); bIn.value = x.buy == null ? "" : String(x.buy);
      formTitle.textContent = t("pf_edit"); say("");
    }
    function draw() {
      const c = calc();
      summary.replaceChildren();
      list.replaceChildren();
      if (PF.loading && !PF.map) summary.append(h("div", {class: "empty"}, t("loading_prices")));
      else if (!PF.map && PF.err && ST.portfolio.length) summary.append(h("div", {class: "empty"}, t("prices_err")));
      if (ST.portfolio.length && PF.map) {
        const top = c.rows.filter(r => r.val != null).sort((a, b) => b.val - a.val);
        const segs = [], lead = top.slice(0, 7), rest = top.slice(7).reduce((s, r) => s + r.val, 0);
        lead.forEach((r, k) => segs.push([r.t, r.val, PALETTE[k]]));
        if (rest > 0) segs.push(["…", rest, PALETTE[7]]);
        summary.append(h("div", {class: "card"},
          h("div", {class: "muted"}, t("pf_total")),
          h("div", {class: "kpi"}, usd(c.value)),
          h("div", {class: "kpis"},
            h("div", null, h("span", {class: "muted"}, t("pf_24h")), h("b", {class: cls(c.day)}, sgn(c.day) + " (" + pct(c.dayPct) + ")")),
            c.hasPL ? h("div", null, h("span", {class: "muted"}, t("pf_pl")), h("b", {class: cls(c.pl)}, sgn(c.pl) + " (" + pct(c.pl / c.plBase * 100) + ")")) : null),
          c.value > 0 ? h("div", null,
            h("div", {class: "muted", style: "margin-top:12px"}, t("pf_alloc")),
            h("div", {class: "alloc"}, segs.map(s => h("i", {style: `width:${(s[1] / c.value * 100).toFixed(2)}%;background:${s[2]}`}))),
            h("div", {class: "legend"}, segs.map(s => h("span", null, h("i", {class: "dot", style: `background:${s[2]}`}), `${s[0]} ${(s[1] / c.value * 100).toFixed(1)}%`)))) : null));
      }
      if (!ST.portfolio.length) list.append(h("div", {class: "empty"}, t("pf_empty")));
      else {
        list.append(h("h4", {style: "margin:14px 0 8px"}, t("pf_holdings")));
        for (const r of c.rows) list.append(h("div", {class: "card coin"},
          h("div", null, h("div", null, h("span", {class: "tk"}, r.t)),
            h("div", {class: "muted"}, `${r.amt} × ${r.price != null ? usd(r.price) : t("pf_no_price")}` + (r.buy != null ? ` · ${t("pf_buy").split(",")[0]} ${usd(r.buy)}` : "")),
            h("div", {style: "margin-top:6px"}, h("button", {class: "sm", onclick: () => startEdit(r.i)}, "✎"), " ",
              h("button", {class: "sm", onclick: () => { ST.portfolio.splice(r.i, 1); save(); resetForm(); draw(); }}, "✕"))),
          h("div", {class: "right"}, h("div", null, r.val != null ? usd(r.val) : "—"),
            r.ch != null ? h("div", {class: cls(r.ch)}, pct(r.ch)) : null,
            r.plv != null ? h("div", {class: "muted " + cls(r.plv)}, sgn(r.plv)) : null)));
      }
    }
    /* резервная копия */
    const bk = h("textarea", {placeholder: t("pf_import_ph")});
    const bkMsg = h("div");
    const exportBtn = h("button", {onclick: () => { bk.value = JSON.stringify({v: 1, portfolio: ST.portfolio}); bkMsg.replaceChildren(); }}, t("pf_export"));
    const importBtn = h("button", {onclick: () => {
      try {
        const d = JSON.parse(bk.value);
        const p = cleanPortfolio(d && d.portfolio);
        if (!p.length && !(d && Array.isArray(d.portfolio) && d.portfolio.length === 0)) throw new Error("bad");
        ST.portfolio = p; save(); resetForm(); draw();
        bkMsg.replaceChildren(h("div", {class: "ok"}, t("pf_import_ok", p.length)));
        loadPrices().then(() => { if (cur() === "portfolio") draw(); });
      } catch (e) { bkMsg.replaceChildren(h("div", {class: "err"}, t("pf_import_bad"))); }
    }}, t("pf_import"));
    const refreshBtn = h("button", {onclick: async () => { PF.map = null; draw(); await loadPrices(); draw(); }}, t("refresh_prices"));

    app.replaceChildren(topbar(t("tile_portfolio")),
      summary, h("div", {class: "grp"}, refreshBtn), list,
      h("div", {class: "card"}, formTitle,
        h("div", {class: "grp"}, tIn), h("div", {class: "grp"}, aIn), h("div", {class: "grp"}, bIn),
        h("div", {class: "row", style: "margin-top:10px"}, saveBtn, cancelBtn), msg),
      h("div", {class: "card"}, h("b", null, t("pf_backup")), h("p", {class: "muted"}, t("pf_privacy")),
        h("div", {class: "row"}, exportBtn, importBtn), h("div", {class: "grp"}, bk), bkMsg),
      foot());
    draw();
    if (!PF.map && ST.portfolio.length) loadPrices().then(() => { if (cur() === "portfolio") draw(); });
  }

  /* ---------- экран: аналитика ---------- */
  const AN = {period: ST.period || "7d", glob: null, globErr: false, globLoading: false};
  async function loadGlobal() {
    if (AN.globLoading) return;
    AN.globLoading = true;
    try { AN.glob = (await getJson("https://api.coingecko.com/api/v3/global")).data; AN.globErr = false; }
    catch (e) { AN.globErr = true; }
    AN.globLoading = false;
  }
  function renderAnalytics() {
    const box = h("div");
    const seg = makeSeg(PERIODS.map(p => [p[0], t(p[1])]), () => AN.period, v => { AN.period = v; }, draw);
    function coinRow(a) {
      const sig = a.score > 0 ? "up" : a.score < 0 ? "down" : "neu";
      return h("div", {class: "card coin", onclick: () => { F.ticker = a.t; go("news"); }},
        h("div", null, h("span", {class: "tk"}, a.t), " ", h("span", {class: sig}, (a.score > 0 ? "+" : "") + a.score)),
        h("div", {class: "muted right"}, t("mentions_short", a.n)));
    }
    function draw() {
      box.replaceChildren();
      /* весь рынок */
      const g = AN.glob;
      if (g) {
        const chg = g.market_cap_change_percentage_24h_usd, mc = g.total_market_cap && g.total_market_cap.usd, dom = g.market_cap_percentage || {};
        box.append(h("div", {class: "card"}, h("b", null, t("an_global")),
          h("div", {class: "kpis"},
            h("div", null, h("span", {class: "muted"}, t("m_cap")), h("b", null, mc != null ? "$" + (mc / 1e12).toFixed(2) + "T" : "—")),
            h("div", null, h("span", {class: "muted"}, t("an_chg")), h("b", {class: cls(chg || 0)}, chg != null ? pct(chg) : "—")),
            h("div", null, h("span", {class: "muted"}, t("an_btcdom")), h("b", null, dom.btc != null ? dom.btc.toFixed(1) + "%" : "—")),
            h("div", null, h("span", {class: "muted"}, t("an_ethdom")), h("b", null, dom.eth != null ? dom.eth.toFixed(1) + "%" : "—")))));
      } else if (AN.globErr) box.append(h("div", {class: "empty"}, t("prices_err")));
      else box.append(h("div", {class: "empty"}, t("loading_prices")));
      /* настроение новостей */
      const base = {period: AN.period, dir: "all", conf: 1, q: "", ticker: null, onlyFav: false};
      const ms = mentions(base);
      let up = 0, down = 0;
      for (const m of ms) { const w = CONF[m.c] || 1; if (m.d === "up") up += w; else if (m.d === "down") down += w; }
      if (!ms.length || up + down === 0) { box.append(h("div", {class: "card"}, h("b", null, t("an_sentiment")), h("div", {class: "empty"}, t("an_none")))); return; }
      const bull = up / (up + down) * 100;
      const label = bull >= 55 ? ["up", t("an_bullish")] : bull <= 45 ? ["down", t("an_bearish")] : ["neu", t("an_neutral")];
      const newsCnt = new Set(ms.map(m => m.item.id)).size;
      box.append(h("div", {class: "card"}, h("b", null, t("an_sentiment")),
        h("div", {class: "kpi " + label[0]}, label[1] + " · " + bull.toFixed(0) + "%"),
        h("div", {class: "gauge"}, h("i", {style: `width:${bull}%;background:var(--up)`}), h("i", {style: `width:${100 - bull}%;background:var(--down)`})),
        h("div", {class: "muted"}, t("an_news_cnt", newsCnt))));
      /* баланс по дням */
      const days = [];
      for (let k = 6; k >= 0; k--) days.push(new Date(Date.now() - k * 86400000).toISOString().slice(0, 10));
      const net = Object.fromEntries(days.map(d => [d, 0]));
      for (const m of mentions({...base, period: "all"})) {
        const d = new Date(m.ts * 1000).toISOString().slice(0, 10);
        if (d in net) net[d] += (m.d === "up" ? 1 : m.d === "down" ? -1 : 0) * (CONF[m.c] || 1);
      }
      const mx = Math.max(1, ...days.map(d => Math.abs(net[d])));
      box.append(h("div", {class: "card"}, h("b", null, t("an_daily")),
        days.map(d => { const v = net[d], w = Math.abs(v) / mx * 50; return h("div", {class: "dbar"}, h("span", null, d.slice(5)),
          h("div", {class: "track"}, h("i", {style: `left:${v >= 0 ? 50 : 50 - w}%;width:${w}%;background:${v >= 0 ? "var(--up)" : "var(--down)"}`})),
          h("b", {class: cls(v)}, (v > 0 ? "+" : "") + v)); })));
      /* монеты */
      const coins = aggregate(ms);
      const bulls = coins.filter(a => a.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
      const bears = coins.filter(a => a.score < 0).sort((a, b) => a.score - b.score).slice(0, 5);
      const most = [...coins].sort((a, b) => b.n - a.n).slice(0, 5);
      if (bulls.length) box.append(h("h4", {style: "margin:14px 0 8px"}, t("an_top_bull")), ...bulls.map(coinRow));
      if (bears.length) box.append(h("h4", {style: "margin:14px 0 8px"}, t("an_top_bear")), ...bears.map(coinRow));
      box.append(h("h4", {style: "margin:14px 0 8px"}, t("an_most")), ...most.map(coinRow));
    }
    app.replaceChildren(topbar(t("tile_analytics")), h("div", {class: "grp"}, seg.el), h("div", {class: "grp"}, box), foot());
    draw();
    if (!AN.glob) loadGlobal().then(() => { if (cur() === "analytics") draw(); });
  }

  /* ---------- подключение к приложению ---------- */
  SCREENS.portfolio = renderPortfolio;
  SCREENS.analytics = renderAnalytics;
  const baseHome = SCREENS.home;
  function byClass(node, name) {
    if (!node) return null;
    if (String(node.className || "").split(" ").includes(name)) return node;
    for (const c of Array.from(node.children || [])) { const r = byClass(c, name); if (r) return r; }
    return null;
  }
  SCREENS.home = function () {
    baseHome();
    const tiles = byClass(app, "tiles");
    if (!tiles) return;
    const mk = (ic, k, to) => h("div", {class: "tile", onclick: () => go(to)}, h("div", {class: "ic"}, ic), h("b", null, t("tile_" + k)), h("span", null, t("tile_" + k + "_sub")));
    const anchor = tiles.children[tiles.children.length - 1];
    tiles.insertBefore(mk("💼", "portfolio", "portfolio"), anchor);
    tiles.insertBefore(mk("📊", "analytics", "analytics"), anchor);
  };
  if (cur() === "home") render();
})();

/* ---------- этап 2б: умная лента (категории, важность, главное за сутки) ---------- */
(function () {
  if (typeof SCREENS === "undefined" || typeof h !== "function" || typeof TR === "undefined") return;

  Object.assign(TR, {
    cat_label: ["Category", "Категория"], cat_all: ["All", "Все"],
    cat_regulation: ["Regulation", "Регулирование"], cat_institutional: ["Institutional / ETF", "Институционалы / ETF"],
    cat_markets: ["Markets", "Рынок"], cat_security: ["Security / hacks", "Безопасность / взломы"],
    cat_defi: ["DeFi", "DeFi"], cat_stablecoins: ["Stablecoins", "Стейблкоины"], cat_exchanges: ["Exchanges", "Биржи"],
    cat_tech: ["Technology", "Технологии"], cat_macro: ["Macro / politics", "Макро / политика"], cat_other: ["Other", "Другое"],
    imp_only: ["🔥 Important only", "🔥 Только важные"], top_stories: ["🔥 Top stories, 24h", "🔥 Главное за 24ч"]
  });
  const CATS = ["regulation", "institutional", "markets", "security", "defi", "stablecoins", "exchanges", "tech", "macro", "other"];
  const ICON = {regulation: "🏛", institutional: "🏦", markets: "📈", security: "🛡", defi: "🧩", stablecoins: "💵", exchanges: "🔁", tech: "⚙️", macro: "🌍", other: "📰"};
  F.cat = "all"; F.impOnly = false;
  const catOf = it => CATS.includes(it.cat) ? it.cat : "other";
  const isImp = it => it.imp === "high" || it.imp === "medium";

  function renderNews2() {
    const list = h("div"), chips = h("div"), top = h("div");
    const ab = activeBar(refresh); let fl;
    function card(g) {
      const it = g.item, ts = Date.parse(it.ts) / 1000, sm = sumOf(it), c = catOf(it);
      return h("div", {class: "card news"},
        h("a", {href: it.link, target: "_blank", rel: "noopener"}, it.title),
        h("div", {class: "muted"}, `${ICON[c]} ${t("cat_" + c)}${it.imp === "high" ? " · 🔥" : ""} · ${it.src} · ${ago(ts)}`),
        sm ? h("p", {class: "reason"}, sm) : null,
        h("div", {class: "chips"}, g.coins.map(m => h("span", {class: "chip " + dirCls[m.d], onclick: () => { F.ticker = m.t; refresh(); }},
          `${dirIcon[m.d] || ""} ${m.t} · ${t("conf_" + m.c)}` + (m.p != null ? ` · ${fmtPrice(m.p)}` + (m.ch != null ? ` (${fmtCh(m.ch)})` : "") : "")))),
        g.coins.slice(0, 4).map(m => reasonOf(m) ? h("p", {class: "reason"}, m.t + ": " + reasonOf(m)) : null));
    }
    function refresh() {
      fl.sync(); ab.sync(); list.replaceChildren(); chips.replaceChildren(); top.replaceChildren();
      const byItem = new Map();
      for (const m of mentions()) { if (!byItem.has(m.item.id)) byItem.set(m.item.id, {item: m.item, coins: []}); byItem.get(m.item.id).coins.push(m); }
      const all = [...byItem.values()].sort((a, b) => b.item.ts.localeCompare(a.item.ts));
      if (!ITEMS.length) return list.append(h("div", {class: "empty"}, t("no_data")));
      /* чипы категорий со счётчиками */
      const counts = {};
      for (const g of all) counts[catOf(g.item)] = (counts[catOf(g.item)] || 0) + 1;
      if (F.cat !== "all" && !counts[F.cat]) F.cat = "all";
      const mkChip = (key, label, n) => h("button", {class: F.cat === key ? "on" : "", onclick: () => { F.cat = key; refresh(); }}, `${label} · ${n}`);
      chips.append(h("div", {class: "grp"}, h("label", {class: "muted"}, t("cat_label")),
        h("div", {class: "seg"}, mkChip("all", t("cat_all"), all.length),
          CATS.filter(k => counts[k]).map(k => mkChip(k, `${ICON[k]} ${t("cat_" + k)}`, counts[k])),
          h("button", {class: F.impOnly ? "on" : "", onclick: () => { F.impOnly = !F.impOnly; refresh(); }}, t("imp_only")))));
      /* главное за 24 часа (показываем сверху и не повторяем ниже) */
      let best = [];
      if (F.cat === "all" && !F.impOnly && !F.ticker) {
        const dayAgo = Date.now() / 1000 - 86400;
        best = all.filter(g => g.item.imp === "high" && Date.parse(g.item.ts) / 1000 >= dayAgo).slice(0, 3);
        if (best.length) top.append(h("h4", {style: "margin:14px 0 8px"}, t("top_stories")), ...best.map(card));
      }
      const skip = new Set(best);
      const shown = all.filter(g => !skip.has(g) && (F.cat === "all" || catOf(g.item) === F.cat) && (!F.impOnly || isImp(g.item)));
      if (!shown.length && !best.length) return list.append(h("div", {class: "empty"}, t("no_news")));
      for (const g of shown) list.append(card(g));
    }
    fl = makeFilters(false, refresh);
    app.replaceChildren(topbar(t("tile_news")), fl.el, ab.el, chips, top, list, foot());
    refresh();
  }
  SCREENS.news = renderNews2;

  const homeBefore = SCREENS.home;
  SCREENS.home = function () { F.cat = "all"; F.impOnly = false; homeBefore(); };
  if (cur() === "news") render();
})();

/* ---------- подключение будущих модулей (создаются как отдельные файлы) ---------- */
(function () {
  ["stage3.js"].forEach(src => {
    try {
      const s = document.createElement("script");
      s.src = src;
      s.onerror = () => {};
      (document.body || document.documentElement).append(s);
    } catch (e) { /* модуль не подключился, остальное работает */ }
  });
})();

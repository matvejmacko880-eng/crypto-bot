"""Бесплатная версия: запускается GitHub Actions раз в ~10 минут, сама ничего не хранит.
Анализ новостей делает Groq (бесплатный тариф). Чтобы перейти на платный Claude,
замени только функцию analyze() ниже, остальное менять не нужно."""
import calendar
import html
import json
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path

import feedparser
import requests

TG_TOKEN = os.environ["TELEGRAM_TOKEN"]
CHAT_ID = os.environ["CHAT_ID"]
GROQ_KEY = os.environ["GROQ_API_KEY"]
_model = os.environ.get("GROQ_MODEL", "").strip()  # пусто = выбрать автоматически
MAX_PER_RUN = 8  # чтобы не упереться в лимиты бесплатного тарифа

# ---------- НАСТРОЙКИ ФИЛЬТРОВ (меняй здесь) ----------
WATCHLIST = []  # только эти монеты, например ["BTC", "ETH", "SOL"]. Пусто = любые
IGNORE = {"USDT", "USDC", "DAI", "FDUSD", "TUSD", "USDE", "PYUSD"}  # монеты, которые не показывать
MIN_CONFIDENCE = "medium"  # "low" = всё, "medium" = средняя и высокая, "high" = только высокая
SKIP_NEUTRAL = True  # не показывать монеты со стрелкой «→» (без влияния на цену)
TG_LANG = "ru"  # язык сообщений в Telegram: "ru" или "en"
MIN_IMPORTANCE = "low"  # в Telegram: "low" = все новости, "medium" = важные и выше, "high" = только самые важные
# ------------------------------------------------------

CG = "https://api.coingecko.com/api/v3"
KNOWN_IDS = {
    "BTC": "bitcoin", "ETH": "ethereum", "SOL": "solana", "BNB": "binancecoin",
    "XRP": "ripple", "ADA": "cardano", "DOGE": "dogecoin", "TRX": "tron",
    "AVAX": "avalanche-2", "LINK": "chainlink", "DOT": "polkadot", "LTC": "litecoin",
    "TON": "the-open-network", "SHIB": "shiba-inu", "BCH": "bitcoin-cash",
    "NEAR": "near", "UNI": "uniswap", "ATOM": "cosmos", "XLM": "stellar",
    "ETC": "ethereum-classic", "HBAR": "hedera-hashgraph", "APT": "aptos",
    "ARB": "arbitrum", "OP": "optimism", "SUI": "sui", "PEPE": "pepe",
    "LDO": "lido-dao", "AAVE": "aave", "MKR": "maker", "CRV": "curve-dao-token",
}
CONF = {"low": 1, "medium": 2, "high": 3}
IMP = {"low": 1, "medium": 2, "high": 3}
CATS = {  # категория: (значок, English, Русский)
    "regulation": ("🏛", "Regulation", "Регулирование"),
    "institutional": ("🏦", "Institutional / ETF", "Институционалы / ETF"),
    "markets": ("📈", "Markets", "Рынок"),
    "security": ("🛡", "Security / hacks", "Безопасность / взломы"),
    "defi": ("🧩", "DeFi", "DeFi"),
    "stablecoins": ("💵", "Stablecoins", "Стейблкоины"),
    "exchanges": ("🔁", "Exchanges", "Биржи"),
    "tech": ("⚙️", "Technology", "Технологии"),
    "macro": ("🌍", "Macro / politics", "Макро / политика"),
    "other": ("📰", "Other", "Другое"),
}
_ids = dict(KNOWN_IDS)
LABELS = {
    "ru": {"src": "Источник", "disc": "Это не финансовый совет, прогноз неточный.", "h24": "за 24ч"},
    "en": {"src": "Source", "disc": "Not financial advice. Forecasts are inaccurate.", "h24": "24h"},
}

FEEDS = [
    "https://cointelegraph.com/rss",
    "https://www.coindesk.com/arc/outboundfeeds/rss/",
    "https://decrypt.co/feed",
    "https://news.google.com/rss/search?q=Trump+(bitcoin+OR+crypto)&hl=en-US",
]

STATE = Path("state.json")
NEWS_FILE = Path("docs/news.json")  # история всех новостей для веб-страницы
KEEP_NEWS = 500
UA = "Mozilla/5.0 (compatible; CryptoNewsBot/1.0)"
MANUAL = os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch"

PROMPT = """You are a crypto analyst. Decide which coins this news may move in the next hours or days.
Reply with ONLY JSON, no markdown:
{"relevant": true/false,
 "summary_en": "1 sentence in English",
 "summary_ru": "1 предложение по-русски",
 "category": "regulation|institutional|markets|security|defi|stablecoins|exchanges|tech|macro|other",
 "importance": "low|medium|high",
 "coins": [{"ticker": "BTC", "direction": "up|down|neutral",
            "confidence": "low|medium|high",
            "reason_en": "short, in English",
            "reason_ru": "коротко по-русски"}]}
If the news does not affect the market, set relevant=false.
importance: high = can move the whole market or a top coin right now, medium = notable, low = minor.

Title: %s
Text: %s"""


def pick(d: dict, base: str, lang: str) -> str:
    """Берёт текст нужного языка, если его нет: английский, русский или старое поле."""
    return d.get(f"{base}_{lang}") or d.get(f"{base}_en") or d.get(f"{base}_ru") or d.get(base, "")


def norm_cat(a: dict) -> str:
    c = str(a.get("category", "")).lower().strip()
    return c if c in CATS else "other"


def norm_imp(a: dict) -> str:
    i = str(a.get("importance", "")).lower().strip()
    return i if i in IMP else "low"


def pick_model() -> str:
    """Берёт из списка Groq подходящую рабочую модель, чтобы не зависеть от устаревших названий."""
    global _model
    if _model:
        return _model
    r = requests.get(
        "https://api.groq.com/openai/v1/models",
        headers={"Authorization": f"Bearer {GROQ_KEY}"},
        timeout=30,
    )
    r.raise_for_status()
    ids = [m["id"] for m in r.json().get("data", []) if m.get("active", True)]
    bad = ("whisper", "guard", "tts", "orpheus", "playai", "embed", "safeguard", "distil")
    ids = [i for i in ids if not any(b in i.lower() for b in bad)]
    for key in ("llama-3.3-70b", "llama-3.1-70b", "gpt-oss-120b", "gpt-oss-20b", "llama", "qwen"):
        for i in ids:
            if key in i.lower():
                _model = i
                return _model
    _model = ids[0]
    return _model


def analyze(title: str, text: str) -> dict:
    """Сюда подставляется любая модель. Должна вернуть dict как в PROMPT."""
    url = "https://api.groq.com/openai/v1/chat/completions"
    headers = {"Authorization": f"Bearer {GROQ_KEY}"}
    body = {
        "model": pick_model(),
        "messages": [{"role": "user", "content": PROMPT % (title, text[:1500])}],
        "response_format": {"type": "json_object"},
        "temperature": 0.2,
        "max_tokens": 1200,
    }
    r = requests.post(url, headers=headers, json=body, timeout=60)
    if r.status_code == 400:  # некоторые модели не умеют JSON-режим
        body.pop("response_format")
        r = requests.post(url, headers=headers, json=body, timeout=60)
    if not r.ok:
        raise RuntimeError(f"Groq {r.status_code} (модель {body['model']}): {r.text[:150]}")
    raw = r.json()["choices"][0]["message"]["content"]
    m = re.search(r"\{.*\}", raw, re.S)
    return json.loads(m.group(0))


def filter_coins(coins: list) -> list:
    """Оставляет только монеты, подходящие под настройки фильтров."""
    res = []
    for c in coins:
        t = str(c.get("ticker", "")).upper().strip().lstrip("$")
        if not t:
            continue
        c["ticker"] = t
        if t in IGNORE:
            continue
        if WATCHLIST and t not in WATCHLIST:
            continue
        if SKIP_NEUTRAL and c.get("direction") == "neutral":
            continue
        if CONF.get(str(c.get("confidence", "")).lower(), 1) < CONF[MIN_CONFIDENCE]:
            continue
        res.append(c)
    return res


def coin_id(ticker: str):
    if ticker in _ids:
        return _ids[ticker]
    cid = None
    try:
        r = requests.get(f"{CG}/search", params={"query": ticker}, timeout=15)
        if r.ok:
            for c in r.json().get("coins", []):
                if str(c.get("symbol", "")).upper() == ticker:
                    cid = c["id"]
                    break
    except Exception:
        pass
    _ids[ticker] = cid
    return cid


def get_prices(tickers: list) -> dict:
    """Возвращает {тикер: (цена в $, изменение за 24ч в %)}. При сбое просто пусто."""
    ids = {t: coin_id(t) for t in tickers}
    want = sorted({i for i in ids.values() if i})
    out = {}
    if not want:
        return out
    try:
        r = requests.get(
            f"{CG}/simple/price",
            params={"ids": ",".join(want), "vs_currencies": "usd", "include_24hr_change": "true"},
            timeout=15,
        )
        if r.ok:
            data = r.json()
            for t, i in ids.items():
                if i in data and "usd" in data[i]:
                    out[t] = (data[i]["usd"], data[i].get("usd_24h_change"))
    except Exception:
        pass
    return out


def fmt_price(p: float) -> str:
    if p >= 1000:
        return f"${p:,.0f}"
    if p >= 1:
        return f"${p:,.2f}"
    return f"${p:.4f}"


def clean_coins(coins: list) -> list:
    """Приводит тикеры к единому виду и убирает дубли (без фильтрации)."""
    res, seen_t = [], set()
    for c in coins:
        t = str(c.get("ticker", "")).upper().strip().lstrip("$")
        if not t or t in seen_t:
            continue
        seen_t.add(t)
        c["ticker"] = t
        res.append(c)
    return res


def news_record(uid, e, host, a, coins, prices) -> dict:
    """Запись для веб-страницы: ВСЕ монеты новости, без фильтров."""
    pp = e.get("published_parsed")
    ts = calendar.timegm(pp) if pp else int(time.time())
    out = []
    for c in coins:
        p = prices.get(c["ticker"])
        out.append({
            "t": c["ticker"],
            "d": c.get("direction", "neutral"),
            "c": c.get("confidence", "low"),
            "r": c.get("reason_ru") or c.get("reason", ""),
            "re": c.get("reason_en", ""),
            "p": p[0] if p else None,
            "ch": round(p[1], 2) if p and p[1] is not None else None,
        })
    return {
        "id": uid,
        "ts": datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "title": e.title,
        "link": e.link,
        "src": host,
        "summary": a.get("summary_ru") or a.get("summary", ""),
        "summary_en": a.get("summary_en", ""),
        "cat": norm_cat(a),
        "imp": norm_imp(a),
        "coins": out,
    }


def load_news() -> list:
    try:
        return json.loads(NEWS_FILE.read_text(encoding="utf-8")).get("items", [])
    except Exception:
        return []


def save_news(items: list):
    items = sorted(items, key=lambda x: x["ts"], reverse=True)[:KEEP_NEWS]
    NEWS_FILE.parent.mkdir(exist_ok=True)
    NEWS_FILE.write_text(
        json.dumps({"updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "items": items},
                   ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )


def send(text: str):
    r = requests.post(
        f"https://api.telegram.org/bot{TG_TOKEN}/sendMessage",
        json={
            "chat_id": CHAT_ID,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True,
        },
        timeout=30,
    )
    r.raise_for_status()


def format_msg(entry, a: dict, prices: dict) -> str:
    L = LABELS.get(TG_LANG, LABELS["en"])
    icon = {"up": "🟢 ↑", "down": "🔴 ↓", "neutral": "⚪ →"}
    emoji, cat_en, cat_ru = CATS[norm_cat(a)]
    tag = f"{emoji} {cat_ru if TG_LANG == 'ru' else cat_en}" + (" · 🔥" if norm_imp(a) == "high" else "")
    lines = [f"📰 <b>{html.escape(entry.title)}</b>", tag, html.escape(pick(a, "summary", TG_LANG)), ""]
    for c in a["coins"]:
        t = c["ticker"]
        price = ""
        if t in prices:
            p, ch = prices[t]
            price = f" · {fmt_price(p)}"
            if ch is not None:
                price += f" ({ch:+.1f}% {L['h24']})"
        lines.append(
            f"{icon.get(c['direction'], '⚪')} <b>{html.escape(t)}</b>{price}\n"
            f"   {c['confidence']}: {html.escape(pick(c, 'reason', TG_LANG))}"
        )
    lines += [
        "",
        f'<a href="{html.escape(entry.link)}">{L["src"]}</a>',
        f"<i>{L['disc']}</i>",
    ]
    return "\n".join(lines)


def main():
    state = json.loads(STATE.read_text()) if STATE.exists() else {"init": False, "seen": []}
    seen = set(state["seen"])

    new, ids, stats = [], set(), []
    for url in FEEDS:
        host = url.split("/")[2]
        try:
            feed = feedparser.parse(url, agent=UA)
        except Exception as e:
            stats.append(f"{host}: ошибка {e}")
            continue
        stats.append(f"{host}: HTTP {feed.get('status', '?')}, записей {len(feed.entries)}")
        for e in feed.entries[:15]:
            uid = e.get("id") or e.link
            if uid not in seen and uid not in ids:
                ids.add(uid)
                new.append((uid, e, host))

    if not state["init"]:
        # первый запуск: запоминаем старые новости, чтобы не спамить
        state["seen"] = list(ids)
        state["init"] = True
        STATE.write_text(json.dumps(state))
        send("✅ Бот запущен. Новые крипто-новости будут приходить сюда.")
        return

    sent, relevant_cnt, filtered_cnt, last_err = 0, 0, 0, ""
    db = load_news()
    db_ids = {x["id"] for x in db}
    for uid, e, host in new[:MAX_PER_RUN]:
        try:
            a = analyze(e.title, e.get("summary", ""))
            if a.get("relevant") and a.get("coins"):
                relevant_cnt += 1
                coins = clean_coins(a["coins"])
                prices = get_prices([c["ticker"] for c in coins]) if coins else {}
                if coins and uid not in db_ids:  # в историю идут ВСЕ монеты
                    db.append(news_record(uid, e, host, a, coins, prices))
                shown = filter_coins(list(coins))  # в Telegram только подходящие под фильтры
                if shown and IMP[norm_imp(a)] >= IMP[MIN_IMPORTANCE]:
                    send(format_msg(e, {**a, "coins": shown}, prices))
                    sent += 1
                else:
                    filtered_cnt += 1
        except Exception as ex:
            last_err = str(ex)[:200]
            print("stop, error:", ex)  # например, лимит: попробуем в следующий раз
            break
        state["seen"].append(uid)
        time.sleep(3)  # пауза между запросами к бесплатному API

    # новости, которые не успели обработать, не помечаем: их заберёт следующий запуск
    state["seen"] = state["seen"][-2000:]
    STATE.write_text(json.dumps(state))
    save_news(db)

    if MANUAL:  # при ручном запуске присылаем отчёт, чтобы не лезть в логи
        report = ["🔎 Проверка завершена"] + stats + [
            f"Новых новостей: {len(new)}, разобрано до лимита: {min(len(new), MAX_PER_RUN)}",
            f"Важных для рынка: {relevant_cnt}, отправлено: {sent}, отсеяно фильтрами: {filtered_cnt}",
            f"Модель: {_model or 'не выбрана'}",
        ]
        if last_err:
            report.append(f"⚠️ Ошибка модели: {last_err}")
        send(html.escape("\n".join(report)))


main()

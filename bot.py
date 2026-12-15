"""Бесплатная версия: запускается GitHub Actions раз в ~10 минут, сама ничего не хранит.
Анализ новостей делает Groq (бесплатный тариф). Чтобы перейти на платный Claude,
замени только функцию analyze() ниже, остальное менять не нужно."""
import html
import json
import os
import re
import time
from pathlib import Path

import feedparser
import requests

TG_TOKEN = os.environ["TELEGRAM_TOKEN"]
CHAT_ID = os.environ["CHAT_ID"]
GROQ_KEY = os.environ["GROQ_API_KEY"]
MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")
MAX_PER_RUN = 8  # чтобы не упереться в лимиты бесплатного тарифа

FEEDS = [
    "https://cointelegraph.com/rss",
    "https://www.coindesk.com/arc/outboundfeeds/rss/",
    "https://decrypt.co/feed",
    "https://news.google.com/rss/search?q=Trump+(bitcoin+OR+crypto)&hl=en-US",
]

STATE = Path("state.json")
UA = "Mozilla/5.0 (compatible; CryptoNewsBot/1.0)"
MANUAL = os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch"

PROMPT = """Ты крипто-аналитик. По новости определи, какие монеты она может
сдвинуть в цене в ближайшие часы/дни. Ответь ТОЛЬКО JSON без markdown:
{"relevant": true/false,
 "summary": "1 предложение по-русски",
 "coins": [{"ticker": "BTC", "direction": "up|down|neutral",
            "confidence": "low|medium|high", "reason": "коротко по-русски"}]}
Если новость не влияет на рынок, поставь relevant=false.

Заголовок: %s
Текст: %s"""


def analyze(title: str, text: str) -> dict:
    """Сюда подставляется любая модель. Должна вернуть dict как в PROMPT."""
    r = requests.post(
        "https://api.groq.com/openai/v1/chat/completions",
        headers={"Authorization": f"Bearer {GROQ_KEY}"},
        json={
            "model": MODEL,
            "messages": [{"role": "user", "content": PROMPT % (title, text[:1500])}],
            "response_format": {"type": "json_object"},
            "temperature": 0.2,
        },
        timeout=60,
    )
    r.raise_for_status()
    raw = r.json()["choices"][0]["message"]["content"]
    return json.loads(re.sub(r"```json|```", "", raw).strip())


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


def format_msg(entry, a: dict) -> str:
    icon = {"up": "🟢 ↑", "down": "🔴 ↓", "neutral": "⚪ →"}
    lines = [f"📰 <b>{html.escape(entry.title)}</b>", html.escape(a["summary"]), ""]
    for c in a["coins"]:
        lines.append(
            f"{icon.get(c['direction'], '⚪')} <b>{html.escape(c['ticker'])}</b> "
            f"({c['confidence']}): {html.escape(c['reason'])}"
        )
    lines += [
        "",
        f'<a href="{html.escape(entry.link)}">Источник</a>',
        "<i>Это не финансовый совет, прогноз неточный.</i>",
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
                new.append((uid, e))

    if not state["init"]:
        # первый запуск: запоминаем старые новости, чтобы не спамить
        state["seen"] = list(ids)
        state["init"] = True
        STATE.write_text(json.dumps(state))
        send("✅ Бот запущен. Новые крипто-новости будут приходить сюда.")
        return

    sent, relevant_cnt, last_err = 0, 0, ""
    for uid, e in new[:MAX_PER_RUN]:
        try:
            a = analyze(e.title, e.get("summary", ""))
            if a.get("relevant") and a.get("coins"):
                relevant_cnt += 1
                send(format_msg(e, a))
                sent += 1
        except Exception as ex:
            last_err = str(ex)[:200]
            print("stop, error:", ex)  # например, лимит: попробуем в следующий раз
            break
        state["seen"].append(uid)
        time.sleep(3)  # пауза между запросами к бесплатному API

    # новости, которые не успели обработать, не помечаем: их заберёт следующий запуск
    state["seen"] = state["seen"][-2000:]
    STATE.write_text(json.dumps(state))

    if MANUAL:  # при ручном запуске присылаем отчёт, чтобы не лезть в логи
        report = ["🔎 Проверка завершена"] + stats + [
            f"Новых новостей: {len(new)}, разобрано до лимита: {min(len(new), MAX_PER_RUN)}",
            f"Важных для рынка: {relevant_cnt}, отправлено: {sent}",
        ]
        if last_err:
            report.append(f"⚠️ Ошибка модели: {last_err}")
        send(html.escape("\n".join(report)))


if __name__ == "__main__":
    main()

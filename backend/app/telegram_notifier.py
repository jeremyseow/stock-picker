import hashlib
import html
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

import httpx
from app.reddit_scraper import get_target_subreddits

logger = logging.getLogger(__name__)

MAX_TELEGRAM_MESSAGE_LEN = 4096
DEDUP_COOLDOWN_SECONDS = 300

# Per-alert-type deduplication cache: alert_type -> (sha256_hash, timestamp)
_last_sent_by_type: dict[str, tuple[str, float]] = {}


def reset_dedup_cache() -> None:
    """Clear per-alert-type deduplication state (useful for tests)."""
    _last_sent_by_type.clear()


def _truncate_telegram_html(text: str, max_len: int = MAX_TELEGRAM_MESSAGE_LEN) -> str:
    """Truncate a Telegram HTML message cleanly at a newline boundary within max_len."""
    if len(text) <= max_len:
        return text
    suffix = "\n…<i>(truncated)</i>"
    cutoff = max(0, max_len - len(suffix))
    candidate = text[:cutoff]
    last_nl = candidate.rfind("\n")
    if last_nl > cutoff // 2:
        candidate = candidate[:last_nl]
    return candidate.rstrip() + suffix


def _smart_truncate(text: str, max_len: int) -> str:
    """Truncate text cleanly at a comma or word boundary with trailing ellipsis."""
    cleaned = str(text or "").strip().rstrip(",").strip()
    if len(cleaned) <= max_len:
        return cleaned
    cutoff = max(1, max_len - 3)
    head = cleaned[:cutoff]
    # Prefer cutting at the last closing comma or space to avoid mid-word splits
    last_comma = head.rfind(",")
    last_space = head.rfind(" ")
    if last_comma >= cutoff // 2:
        head = head[:last_comma]
    elif last_space >= cutoff // 2:
        head = head[:last_space]
    return head.rstrip(" ,;:-(").strip() + "..."


def _format_money(val: float | int | None) -> str:
    if val is None:
        return "N/A"
    abs_val = abs(float(val))
    sign = "-" if float(val) < 0 else ""
    if abs_val >= 1e9:
        return f"{sign}${abs_val / 1e9:.2f}B"
    if abs_val >= 1e6:
        return f"{sign}${abs_val / 1e6:.2f}M"
    if abs_val >= 1e3:
        return f"{sign}${abs_val / 1e3:.1f}k"
    return f"{sign}${abs_val:,.2f}"


def _format_signed_pct(val: float | None) -> str:
    if val is None:
        return "N/A"
    sign = "+" if val >= 0 else ""
    return f"{sign}{val:.2f}%"


def _archetype_badge(archetype: str | None) -> str:
    arch = (archetype or "Market Noise").strip()
    if arch == "The Rocket":
        return "🚀 The Rocket"
    if arch == "Silent Accumulation":
        return "🕵️ Silent Accumulation"
    if arch == "The Retail Trap":
        return "⚠️ The Retail Trap"
    return f"📊 {html.escape(arch)}"


def _risk_badge(risk: str | None) -> str:
    r = (risk or "Unknown").strip()
    ru = r.upper()
    if ru == "LOW":
        return "🟢 Low"
    if ru == "MEDIUM":
        return "🟡 Medium"
    if ru == "HIGH":
        return "🔴 High"
    return html.escape(r)


def get_recommendation_badge(rec: str | None) -> str:
    """Return formatted recommendation label with emoji badge."""
    rec_upper = (rec or "").upper()
    if rec_upper == "BUY":
        return "🟢 <b>BUY</b>"
    elif rec_upper == "SELL":
        return "🔴 <b>SELL</b>"
    elif rec_upper == "HOLD":
        return "🟡 <b>HOLD</b>"
    return "⚪ <b>NO REPORT</b>"


def get_smart_money_badge(verdict: str | None) -> str:
    """Return formatted smart money verdict with contextual emoji indicator."""
    if not verdict:
        return "⚖️ Neutral"
    v_clean = html.escape(verdict)
    text = verdict.lower()
    if "no form 4" in text or "no data" in text:
        return f"📋 {v_clean}"
    if "bearish" in text or "selling" in text or "divergence" in text:
        return f"🔴 {v_clean}"
    if "bullish" in text or "accumulation" in text or "buying" in text:
        return f"🟢 {v_clean}"
    return f"⚖️ {v_clean}"


async def _send_telegram_html(
    alert_type: str,
    message_html: str,
    bot_token: str | None = None,
    chat_id: str | None = None,
    timeout: float = 10.0,
) -> bool:
    """Send an HTML message to Telegram with per-alert-type dedup and length safety."""
    token = bot_token or os.getenv("TELEGRAM_BOT_TOKEN")
    chat = chat_id or os.getenv("TELEGRAM_CHAT_ID")

    if not token or not chat:
        logger.info(
            f"Telegram '{alert_type}' alert skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID not configured."
        )
        return False

    safe_html = _truncate_telegram_html(message_html, MAX_TELEGRAM_MESSAGE_LEN)
    msg_hash = hashlib.sha256(safe_html.encode("utf-8")).hexdigest()
    now = time.time()

    prev = _last_sent_by_type.get(alert_type)
    if prev and prev[0] == msg_hash and (now - prev[1]) < DEDUP_COOLDOWN_SECONDS:
        logger.info(
            f"Telegram '{alert_type}' alert already sent within last 5 minutes (suppressing duplicate)."
        )
        return True

    url = f"https://api.telegram.org/bot{token}/sendMessage"
    payload = {
        "chat_id": chat,
        "text": safe_html,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code == 200:
                logger.info(f"Telegram '{alert_type}' alert delivered to chat_id {chat}.")
                _last_sent_by_type[alert_type] = (msg_hash, now)
                return True
            logger.error(
                f"Telegram API error for '{alert_type}' (status {resp.status_code}): {resp.text}"
            )
            return False
    except Exception as exc:
        logger.error(f"Failed to dispatch Telegram '{alert_type}' alert: {exc}")
        return False


def format_cross_engine_briefing(
    picks: list[dict[str, Any]],
    watchlist_snapshot: list[dict[str, Any]] | None = None,
    run_date: datetime | None = None,
) -> str:
    """Format a self-contained, link-free Cross-Engine Daily Briefing for mobile."""
    filtered_picks = [p for p in picks if (p.get("archetype") or "") != "The Retail Trap"][:5]
    dt_str = (run_date or datetime.now(timezone.utc)).strftime("%b %d, %Y")

    lines = [
        f"📊 <b>StockPicker Daily Briefing — {dt_str}</b>",
        f"<i>Top {len(filtered_picks)} picks across all engines (excl. Retail Traps)</i>",
        "──────────────────────────────",
    ]

    if not filtered_picks:
        lines.append("<i>No qualifying non-trap setups in today's run.</i>")
    else:
        for idx, p in enumerate(filtered_picks, 1):
            ticker = html.escape(str(p.get("ticker", "UNKNOWN")).upper())
            arch = _archetype_badge(p.get("archetype"))
            score = p.get("timing_edge_score")
            score_str = f"{float(score):.0f}/100" if score is not None else "N/A"
            company = html.escape(str(p.get("company_name") or "").strip().rstrip(",").strip())

            title_line = f"<b>{idx}. ${ticker}</b>"
            if company and company.upper() != ticker:
                title_line += f" ({company})"
            lines.append(f"{title_line} • {arch} • Edge <b>{score_str}</b>")

            current_price = p.get("current_price")
            target_price = p.get("target_price")
            if current_price is not None:
                price_part = f"${float(current_price):.2f}"
                if target_price is not None and float(current_price) > 0:
                    upside = ((float(target_price) - float(current_price)) / float(current_price)) * 100.0
                    sign = "+" if upside >= 0 else ""
                    price_part += f" → Target ${float(target_price):.2f} ({sign}{upside:.1f}%)"
                elif target_price is not None:
                    price_part += f" → Target ${float(target_price):.2f}"
                lines.append(f"• Price: <code>{price_part}</code>")

            # Cross-engine signals summary
            signals: list[str] = []
            retail_rank = p.get("retail_rank")
            retail_mentions = p.get("retail_mentions") or 0
            if retail_rank is not None or retail_mentions > 0:
                r_txt = f"Retail #{retail_rank}" if retail_rank is not None else "Retail"
                r_txt += f" ({retail_mentions} mentions)"
                signals.append(r_txt)
            else:
                signals.append("Retail: Stealth (0)")

            sm_conv = float(p.get("smart_money_conviction") or 0.0)
            sm_rank = p.get("smart_money_rank")
            sm_flow = p.get("smart_money_flow")
            if sm_rank is not None or sm_conv > 0:
                sm_txt = f"Smart Money"
                if sm_rank is not None:
                    sm_txt += f" #{sm_rank}"
                if sm_conv > 0:
                    sm_txt += f" ({sm_conv:.0f})"
                if sm_flow and sm_flow != "Neutral":
                    sm_txt += f" • {html.escape(_smart_truncate(sm_flow, 68))}"
                signals.append(sm_txt)

            whale_score = float(p.get("whale_options_score") or 0.0)
            pc_ratio = p.get("put_call_ratio")
            if whale_score > 0 or pc_ratio is not None:
                opt_txt = f"Options {whale_score:.0f}"
                if pc_ratio is not None:
                    opt_txt += f" (P/C {float(pc_ratio):.2f})"
                signals.append(opt_txt)

            lines.append(f"• Signals: {' | '.join(signals)}")

            risk_str = _risk_badge(p.get("risk_score"))
            portfolio_status = html.escape(str(p.get("portfolio_status") or "Watching"))
            bracket = p.get("portfolio_bracket")
            port_txt = f"{portfolio_status} ({html.escape(str(bracket))})" if bracket else portfolio_status
            lines.append(f"• Risk: {risk_str} | Portfolio: {port_txt}")

            raw_reason = (p.get("reason") or p.get("synthesis_diagnosis") or p.get("actionable_insight") or "").strip()
            if raw_reason:
                reason = html.escape(raw_reason)
                if len(reason) > 260:
                    reason = reason[:257] + "..."
                lines.append(f"• <b>Reason:</b> <i>{reason}</i>")

            lines.append("")

    if watchlist_snapshot:
        lines.append("──────────────────────────────")
        lines.append(f"★ <b>Watchlist Snapshot</b> ({len(watchlist_snapshot)} tracked)")
        for w in watchlist_snapshot[:10]:
            w_sym = html.escape(str(w.get("ticker", "")).upper())
            w_price = f"${float(w['current_price']):.2f}" if w.get("current_price") is not None else "N/A"
            w_risk = html.escape(str(w.get("risk_score") or "N/A"))
            new_cnt = int(w.get("new_filings_count") or 0)
            filing_txt = f"🔔 {new_cnt} new filing(s)" if new_cnt > 0 else "0 new filings"
            lines.append(f"• <b>${w_sym}</b> {w_price} ({w_risk} Risk) — {filing_txt}")

    return _truncate_telegram_html("\n".join(lines).strip())


async def send_cross_engine_briefing(
    picks: list[dict[str, Any]],
    watchlist_snapshot: list[dict[str, Any]] | None = None,
    run_date: datetime | None = None,
    bot_token: str | None = None,
    chat_id: str | None = None,
    timeout: float = 10.0,
) -> bool:
    """Dispatch the self-contained Cross-Engine Daily Briefing."""
    filtered = [p for p in picks if (p.get("archetype") or "") != "The Retail Trap"]
    if not filtered and not watchlist_snapshot:
        logger.info("Telegram daily briefing skipped: No picks or watchlist items.")
        return False
    msg = format_cross_engine_briefing(filtered, watchlist_snapshot=watchlist_snapshot, run_date=run_date)
    return await _send_telegram_html(
        alert_type="daily_briefing",
        message_html=msg,
        bot_token=bot_token,
        chat_id=chat_id,
        timeout=timeout,
    )


def format_watchlist_filings_alert(filings: list[dict[str, Any]]) -> str:
    """Format a self-contained Telegram alert for newly captured watchlist filings."""
    count = len(filings)
    lines = [
        f"★ <b>Watchlist Filing Alert — {count} new filing{'s' if count != 1 else ''}</b>",
        "──────────────────────────────",
    ]
    for f in filings[:12]:
        sym = html.escape(str(f.get("ticker", "UNKNOWN")).upper())
        source = html.escape(str(f.get("source") or "Filing"))
        tx_type = str(f.get("transaction_type") or "TRADE").upper()
        tx_emoji = "🟢" if tx_type == "BUY" else ("🔴" if tx_type == "SELL" else "⚪")
        filer = html.escape(str(f.get("filer") or "Unknown"))
        role = html.escape(str(f.get("role") or ""))
        role_part = f" ({role})" if role else ""
        filing_date = html.escape(str(f.get("filing_date") or "N/A"))

        lines.append(f"{tx_emoji} <b>${sym}</b> — {source} <b>{html.escape(tx_type)}</b>")
        lines.append(f"• Filer: {filer}{role_part}")

        details: list[str] = []
        if f.get("shares"):
            details.append(f"{float(f['shares']):,.0f} sh")
        if f.get("price"):
            details.append(f"@ {html.escape(str(f['price']))}")
        if f.get("value") is not None:
            details.append(_format_money(f["value"]))
        elif f.get("amount_range"):
            details.append(html.escape(str(f["amount_range"])))
        if details:
            lines.append(f"• Size: {' '.join(details)} • Filed {filing_date}")
        else:
            lines.append(f"• Filed: {filing_date}")
        lines.append("")

    if count > 12:
        lines.append(f"<i>+{count - 12} more filing(s) recorded in database.</i>")
    return _truncate_telegram_html("\n".join(lines).strip())


async def send_watchlist_filings_alert(
    filings: list[dict[str, Any]],
    bot_token: str | None = None,
    chat_id: str | None = None,
    timeout: float = 10.0,
) -> bool:
    """Dispatch Watchlist Filings alert only when at least 1 new filing exists."""
    if not filings:
        logger.info("Telegram watchlist filings alert skipped: No new filings.")
        return False
    msg = format_watchlist_filings_alert(filings)
    return await _send_telegram_html(
        alert_type="watchlist_filings",
        message_html=msg,
        bot_token=bot_token,
        chat_id=chat_id,
        timeout=timeout,
    )


def format_portfolio_open_alert(
    executed: list[dict[str, Any]],
    open_positions_count: int = 0,
    max_positions: int = 10,
    cash_balance: float = 0.0,
    run_date: datetime | None = None,
) -> str:
    """Format a self-contained alert for Paper Portfolio Market Open BUY fills."""
    dt_str = (run_date or datetime.now(timezone.utc)).strftime("%b %d, %Y")
    lines = [
        f"🟢 <b>Paper Portfolio — Market Open Fills ({dt_str})</b>",
        f"<i>{len(executed)} order{'s' if len(executed) != 1 else ''} executed</i>",
        "──────────────────────────────",
    ]
    for e in executed:
        sym = html.escape(str(e.get("ticker", "UNKNOWN")).upper())
        shares = int(e.get("shares") or 0)
        entry = float(e.get("entry_price") or 0.0)
        alloc = shares * entry
        arch = html.escape(str(e.get("archetype") or "Qualified Signal"))
        stop = e.get("stop_loss")
        target = e.get("target_price")

        lines.append(f"• <b>BUY ${sym}</b> — {shares} sh @ ${entry:.2f} (${alloc:,.2f})")
        bracket_parts = [f"Archetype: {arch}"]
        if stop is not None and entry > 0:
            stop_pct = ((float(stop) - entry) / entry) * 100.0
            bracket_parts.append(f"Stop ${float(stop):.2f} ({stop_pct:.1f}%)")
        if target is not None and entry > 0:
            tp_pct = ((float(target) - entry) / entry) * 100.0
            bracket_parts.append(f"TP ${float(target):.2f} (+{tp_pct:.1f}%)")
        lines.append(f"  {' | '.join(bracket_parts)}")
        lines.append("")

    lines.append(f"Slots: <b>{open_positions_count}/{max_positions}</b> • Cash: <b>${cash_balance:,.2f}</b>")
    return _truncate_telegram_html("\n".join(lines).strip())


async def send_portfolio_open_alert(
    executed: list[dict[str, Any]],
    open_positions_count: int = 0,
    max_positions: int = 10,
    cash_balance: float = 0.0,
    run_date: datetime | None = None,
    bot_token: str | None = None,
    chat_id: str | None = None,
    timeout: float = 10.0,
) -> bool:
    """Dispatch Market Open fills alert only when at least 1 order executed."""
    if not executed:
        logger.info("Telegram portfolio open alert skipped: 0 orders executed.")
        return False
    msg = format_portfolio_open_alert(
        executed,
        open_positions_count=open_positions_count,
        max_positions=max_positions,
        cash_balance=cash_balance,
        run_date=run_date,
    )
    return await _send_telegram_html(
        alert_type="portfolio_open",
        message_html=msg,
        bot_token=bot_token,
        chat_id=chat_id,
        timeout=timeout,
    )


def format_portfolio_close_alert(
    closed_positions: list[dict[str, Any]],
    summary: dict[str, Any],
    spy_return_pct: float | None = None,
    run_date: datetime | None = None,
) -> str:
    """Format the always-sent Paper Portfolio Market Close EOD summary."""
    dt_str = (run_date or datetime.now(timezone.utc)).strftime("%b %d, %Y")
    lines = [
        f"🔔 <b>Paper Portfolio — Market Close ({dt_str})</b>",
        "──────────────────────────────",
    ]
    if closed_positions:
        lines.append(f"<b>Exits today ({len(closed_positions)}):</b>")
        for c in closed_positions:
            sym = html.escape(str(c.get("ticker", "UNKNOWN")).upper())
            pnl = float(c.get("realized_pnl") or 0.0)
            ret = float(c.get("return_pct") or 0.0)
            alpha = c.get("excess_alpha_pct")
            reason = html.escape(str(c.get("exit_reason") or "CLOSED"))
            days = c.get("holding_days")
            icon = "✅" if pnl >= 0 else "❌"
            pnl_str = f"+${pnl:,.2f}" if pnl >= 0 else f"-${abs(pnl):,.2f}"
            alpha_str = f" | Alpha {_format_signed_pct(float(alpha))}" if alpha is not None else ""
            days_str = f" ({days}d)" if days is not None else ""
            lines.append(
                f"• {icon} <b>${sym}</b> {pnl_str} ({_format_signed_pct(ret)}) — {reason}{days_str}{alpha_str}"
            )
        lines.append("")
    else:
        lines.append("<i>No exits triggered today.</i>")
        lines.append("")

    equity = float(summary.get("total_equity") or 0.0)
    ret_pct = summary.get("total_return_pct")
    alpha_pct = summary.get("excess_alpha_pct")
    cash = float(summary.get("cash_balance") or 0.0)
    open_cnt = int(summary.get("open_positions_count") or 0)
    max_pos = int(summary.get("max_positions") or 10)

    lines.append(f"Equity: <b>${equity:,.2f}</b> ({_format_signed_pct(ret_pct)})")
    lines.append(
        f"SPY: <b>{_format_signed_pct(spy_return_pct)}</b> | Excess Alpha: <b>{_format_signed_pct(alpha_pct)}</b>"
    )
    lines.append(f"Open: <b>{open_cnt}/{max_pos}</b> slots • Cash: <b>${cash:,.2f}</b>")
    return _truncate_telegram_html("\n".join(lines).strip())


async def send_portfolio_close_alert(
    closed_positions: list[dict[str, Any]],
    summary: dict[str, Any],
    spy_return_pct: float | None = None,
    run_date: datetime | None = None,
    bot_token: str | None = None,
    chat_id: str | None = None,
    timeout: float = 10.0,
) -> bool:
    """Always dispatch the Market Close summary alert."""
    msg = format_portfolio_close_alert(
        closed_positions=closed_positions,
        summary=summary,
        spy_return_pct=spy_return_pct,
        run_date=run_date,
    )
    return await _send_telegram_html(
        alert_type="portfolio_close",
        message_html=msg,
        bot_token=bot_token,
        chat_id=chat_id,
        timeout=timeout,
    )


def format_daily_digest(reports: list[dict], run_date: datetime | None = None) -> str:
    """Legacy retail digest formatter retained for backward compatibility."""
    dt_str = (run_date or datetime.now(timezone.utc)).strftime("%b %d, %Y")
    lines = [
        "📊 <b>Antigravity StockPicker — Daily Digest</b>",
        f"📅 <i>{dt_str} • {len(reports)} Tickers Analyzed</i>",
        "",
    ]

    for item in reports:
        rank = item.get("rank", 1)
        ticker = html.escape(item.get("ticker", "UNKNOWN"))
        rec = item.get("recommendation", "HOLD")
        rec_badge = get_recommendation_badge(rec)

        current_price = item.get("current_price")
        target_price = item.get("target_price")

        price_str = f"${current_price:.2f}" if current_price is not None else "N/A"
        if target_price is not None:
            if current_price and current_price > 0:
                upside = ((target_price - current_price) / current_price) * 100
                upside_sign = "+" if upside >= 0 else ""
                price_str += f" ➔ Target: ${target_price:.2f} ({upside_sign}{upside:.1f}%)"
            else:
                price_str += f" ➔ Target: ${target_price:.2f}"

        smart_money = get_smart_money_badge(item.get("smart_money_verdict"))
        raw_insight = item.get("actionable_insight") or item.get("reconciliation_actionable_insight") or ""
        insight = html.escape(raw_insight.strip())
        if len(insight) > 160:
            insight = insight[:157] + "..."

        lines.append(f"<b>#{rank} ${ticker}</b> — {rec_badge}")
        lines.append(f"• Price: <code>{price_str}</code>")
        lines.append(f"• Smart Money: {smart_money}")
        if insight:
            lines.append(f"• <b>Reason:</b> <i>{insight}</i>")
        lines.append("")

    subreddits = get_target_subreddits()
    sub_str = ", ".join(f"r/{s}" for s in subreddits)
    lines.append(f"⚡ <i>Scraped from {sub_str} • Powered by Gemini</i>")
    return _truncate_telegram_html("\n".join(lines).strip())


async def send_daily_digest(
    reports: list[dict],
    bot_token: str | None = None,
    chat_id: str | None = None,
    timeout: float = 10.0,
) -> bool:
    """Legacy retail digest sender routed through the shared per-alert-type sender."""
    if not reports:
        logger.info("Telegram notification skipped: No reports to send.")
        return False
    message_html = format_daily_digest(reports)
    return await _send_telegram_html(
        alert_type="daily_digest",
        message_html=message_html,
        bot_token=bot_token,
        chat_id=chat_id,
        timeout=timeout,
    )

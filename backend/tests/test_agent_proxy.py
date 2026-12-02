from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.agent_proxy import (
    build_session_id,
    build_ticker_context,
)
from app.database import Base, get_db
from app.main import app
from app.models import (
    CoreEquityRaw,
    CoreEquityReport,
    DailyTicker,
    OptionsWhaleRaw,
    OptionsWhaleReport,
    OptionsWhaleTicker,
    RetailSentimentReport,
    SmartMoneyReport,
    SmartMoneyTicker,
    SynthesisReport,
)

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"


@pytest_asyncio.fixture
async def app_client():
    engine = create_async_engine(TEST_DATABASE_URL, echo=False)
    async_session = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async def override_get_db():
        async with async_session() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client, async_session

    app.dependency_overrides.clear()
    await engine.dispose()


async def _seed_full_ticker(session: AsyncSession, ticker: str = "NVDA", dt: datetime | None = None):
    now = dt or datetime(2026, 11, 15, 12, 0, tzinfo=timezone.utc)
    core_raw = CoreEquityRaw(
        ticker=ticker,
        raw_metrics={
            "pe_ratio": 45.2,
            "forward_pe": 32.1,
            "market_cap": 3_400_000_000_000,
            "fifty_two_week_low": 90.0,
            "fifty_two_week_high": 152.5,
            "recommendation_key": "strong_buy",
        },
        raw_news=[
            {"title": "NVIDIA unveils next-gen Blackwell Ultra rack", "publisher": "Reuters"},
        ],
    )
    session.add(core_raw)
    await session.flush()

    core = CoreEquityReport(
        ticker=ticker,
        date=now,
        core_raw_id=core_raw.id,
        company_name="NVIDIA Corporation",
        sector="Technology",
        industry="Semiconductors",
        current_price=140.0,
        target_price=175.0,
        ground_truth_status="Dominant AI accelerator supplier with expanding gross margins.",
        ground_truth_filings_news="10-Q confirms data center revenue surged 94% YoY.",
        events_happenings="GTC keynote scheduled next month.",
        risk_score="Medium",
        risk_analysis="Valuation sensitive to hyperscaler capex guidance.",
        actionable_insight="Watch hyperscaler capex revisions and Blackwell yield updates.",
    )
    daily_ticker = DailyTicker(
        ticker=ticker, date=now, rank=1, mention_count=220, engagement_score=98.5
    )
    sm_ticker = SmartMoneyTicker(
        ticker=ticker,
        date=now,
        rank=2,
        conviction_score=84.5,
        insider_score=70.0,
        political_score=80.0,
        cluster_count=3,
        total_buy_volume=2_500_000.0,
        top_buyer_summary="Rep. Nancy Pelosi, Director Mark Stevens",
    )
    opt_ticker = OptionsWhaleTicker(
        ticker=ticker,
        date=now,
        rank=1,
        whale_score=88.0,
        unusual_oi_multiplier=4.2,
        put_call_ratio=0.38,
        net_bullish_premium=1_850_000.0,
        top_strike_summary="$150 Calls expiring next month",
    )
    opt_raw = OptionsWhaleRaw(
        ticker=ticker,
        captured_at=now,
        option_type="CALL",
        strike=150.0,
        expiry_date="2026-12-18",
        dte=33,
        volume=12000,
        open_interest=2500,
        volume_oi_ratio=4.8,
        spot_price=140.0,
        premium_spent=950_000.0,
        sentiment="Bullish",
        is_otm=True,
        is_sweep=True,
    )
    session.add_all([core, daily_ticker, sm_ticker, opt_ticker, opt_raw])
    await session.flush()

    retail = RetailSentimentReport(
        ticker=ticker,
        date=now,
        core_intel_id=core.id,
        daily_ticker_id=daily_ticker.id,
        community_sentiment="Bullish",
        community_hype="Heavy call buying chatter ahead of earnings.",
        recommendation="BUY",
        recommendation_rationale="Strong fundamental tailwinds backed by institutional flow.",
        reconciliation_actionable_insight="Scale in on pullbacks.",
    )
    smart_money = SmartMoneyReport(
        ticker=ticker,
        date=now,
        core_intel_id=core.id,
        smart_money_ticker_id=sm_ticker.id,
        conviction_tier="High Conviction Catalyst Buy",
        inflow_ledger=[
            {
                "type": "Congress",
                "name": "Nancy Pelosi",
                "role": "House (Democrat)",
                "price": "$138.50",
                "amount": "$1M - $5M",
                "date": "2026-11-10",
            }
        ],
        political_catalyst_analysis="Bipartisan AI export framework review.",
        corporate_catalyst_analysis="Director open-market accumulation.",
        catalyst_horizon="3-6 Months",
        actionable_thesis="Accumulate alongside institutional cluster inflows.",
    )
    options_rep = OptionsWhaleReport(
        ticker=ticker,
        date=now,
        core_intel_id=core.id,
        options_whale_ticker_id=opt_ticker.id,
        sentiment_bias="Extremely Bullish",
        raw_contracts=[opt_raw],
    )
    session.add_all([retail, smart_money, options_rep])
    await session.flush()

    synthesis = SynthesisReport(
        ticker=ticker,
        date=now,
        core_intel_id=core.id,
        retail_report_id=retail.id,
        smart_money_report_id=smart_money.id,
        options_whale_report_id=options_rep.id,
        archetype="The Rocket",
        retail_awareness_level="Active Expansion",
        timing_edge_score=74.0,
        synthesis_diagnosis="Full cross-engine bullish alignment across retail, smart money, and options.",
        recommended_action="STRONG BUY",
    )
    session.add(synthesis)
    await session.commit()


def test_session_id_helper():
    assert build_session_id("nvda") == "stockpicker-NVDA"
    assert build_session_id("  $aapl ") == "stockpicker-AAPL"


@pytest.mark.asyncio
async def test_build_ticker_context_selective_and_full(app_client):
    _, session_maker = app_client
    async with session_maker() as session:
        await _seed_full_ticker(session, "NVDA")

        # Selective subset: only smart_money and options
        ctx_partial, included_partial = await build_ticker_context(
            session, "NVDA", ["smart_money", "options"]
        )
        assert included_partial == ["smart_money", "options"]
        assert "Institutional, Insider (Form 4) & Congressional Flow" in ctx_partial
        assert "Institutional Whale Options Radar" in ctx_partial
        assert "Retail Momentum & Reddit Sentiment" not in ctx_partial
        assert "Synthesis & Market Archetype" not in ctx_partial
        assert "Snapshot Date: 2026-11-15" in ctx_partial

        # Full sections
        ctx_full, included_full = await build_ticker_context(
            session,
            "NVDA",
            ["synthesis", "core", "smart_money", "retail", "options", "valuation_news"],
        )
        assert included_full == [
            "synthesis",
            "core",
            "smart_money",
            "retail",
            "options",
            "valuation_news",
        ]
        assert "The Rocket" in ctx_full
        assert "NVIDIA unveils next-gen Blackwell Ultra rack" in ctx_full
        assert "45.20" in ctx_full


@pytest.mark.asyncio
async def test_agent_health_online_and_offline(app_client):
    client, _ = app_client

    mock_resp = MagicMock()
    mock_resp.status_code = 200

    with patch("app.agent_proxy.httpx.AsyncClient") as mock_cls:
        mock_instance = AsyncMock()
        mock_instance.get.return_value = mock_resp
        mock_cls.return_value.__aenter__.return_value = mock_instance

        res = await client.get("/api/agent/health")
        assert res.status_code == 200
        assert res.json()["available"] is True

    with patch("app.agent_proxy.httpx.AsyncClient") as mock_cls:
        mock_instance = AsyncMock()
        mock_instance.get.side_effect = httpx.ConnectError("Connection refused")
        mock_cls.return_value.__aenter__.return_value = mock_instance

        res = await client.get("/api/agent/health")
        assert res.status_code == 200
        assert res.json()["available"] is False
        assert "Connection refused" in res.json()["error"]


@pytest.mark.asyncio
async def test_agent_session_history_and_reset(app_client):
    client, _ = app_client

    upstream_messages = [
        {"role": "user", "content": "Summarize insider buys", "created_at": "2026-11-15T12:00:00Z"},
        {"role": "model", "content": "### Insider Buys\n- Nancy Pelosi...", "created_at": "2026-11-15T12:00:10Z"},
    ]

    mock_get_resp = MagicMock()
    mock_get_resp.status_code = 200
    mock_get_resp.json.return_value = upstream_messages

    mock_del_resp = MagicMock()
    mock_del_resp.status_code = 200

    with patch("app.agent_proxy.httpx.AsyncClient") as mock_cls:
        mock_instance = AsyncMock()
        mock_instance.get.return_value = mock_get_resp
        mock_instance.delete.return_value = mock_del_resp
        mock_cls.return_value.__aenter__.return_value = mock_instance

        res = await client.get("/api/agent/sessions/nvda")
        assert res.status_code == 200
        body = res.json()
        assert body["session_id"] == "stockpicker-NVDA"
        assert body["available"] is True
        assert body["messages"][0]["content"] == "Summarize insider buys"
        assert body["messages"][1]["content"].startswith("### Insider Buys")

        del_res = await client.delete("/api/agent/sessions/nvda")
        assert del_res.status_code == 200
        assert del_res.json() == {"status": "ok", "session_id": "stockpicker-NVDA"}


@pytest.mark.asyncio
async def test_agent_chat_proxy_context_toggle_and_errors(app_client):
    client, session_maker = app_client
    async with session_maker() as session:
        await _seed_full_ticker(session, "NVDA")

    mock_post_resp = MagicMock()
    mock_post_resp.status_code = 200
    mock_post_resp.json.return_value = {
        "response": "Based on the Form 4 & options data, conviction is strong.",
        "session_id": "stockpicker-NVDA",
        "agent_used": "router",
    }

    with patch("app.agent_proxy.httpx.AsyncClient") as mock_cls:
        mock_instance = AsyncMock()
        mock_instance.post.return_value = mock_post_resp
        mock_cls.return_value.__aenter__.return_value = mock_instance

        # 1. With include_context=True
        res = await client.post(
            "/api/agent/chat",
            json={
                "ticker": "NVDA",
                "message": "Check recent catalysts",
                "context_sections": ["core", "options"],
                "date": "2026-11-15",
                "include_context": True,
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["context_injected"] is True
        assert data["sections_included"] == ["core", "options"]
        sent_payload = mock_instance.post.call_args.kwargs["json"]
        assert sent_payload["session_id"] == "stockpicker-NVDA"
        assert sent_payload["message"] == "Check recent catalysts"
        assert "context" in sent_payload
        assert "Snapshot Date: 2026-11-15" in sent_payload["context"]
        assert "Institutional Whale Options Radar" in sent_payload["context"]

        # 2. Follow-up with include_context=False
        res2 = await client.post(
            "/api/agent/chat",
            json={
                "ticker": "NVDA",
                "message": "And what about valuation?",
                "context_sections": ["core", "options"],
                "include_context": False,
            },
        )
        assert res2.status_code == 200
        assert res2.json()["context_injected"] is False
        sent_payload2 = mock_instance.post.call_args.kwargs["json"]
        assert sent_payload2["message"] == "And what about valuation?"
        assert "context" not in sent_payload2

    # 3. Upstream unreachable -> 503
    with patch("app.agent_proxy.httpx.AsyncClient") as mock_cls:
        mock_instance = AsyncMock()
        mock_instance.post.side_effect = httpx.ConnectError("Connection refused")
        mock_cls.return_value.__aenter__.return_value = mock_instance

        res_err = await client.post(
            "/api/agent/chat",
            json={"ticker": "NVDA", "message": "Hello", "include_context": False},
        )
        assert res_err.status_code == 503

    # 4. Upstream timeout -> 504
    with patch("app.agent_proxy.httpx.AsyncClient") as mock_cls:
        mock_instance = AsyncMock()
        mock_instance.post.side_effect = httpx.ReadTimeout("Timed out")
        mock_cls.return_value.__aenter__.return_value = mock_instance

        res_timeout = await client.post(
            "/api/agent/chat",
            json={"ticker": "NVDA", "message": "Deep research", "include_context": False},
        )
        assert res_timeout.status_code == 504

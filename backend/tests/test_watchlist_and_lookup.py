"""Tests for personal watchlist CRUD, on-demand lookup, and Option A unbiasedness."""

from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.crud import (
    add_watchlist_item,
    get_watchlist_tickers,
    save_core_equity_report,
    save_insider_trades_raw,
)
from app.database import Base, get_db
from app.lookup_service import lookup_ticker
from app.main import app
from app.models import (
    DailyTicker,
    OptionsWhaleTicker,
    SmartMoneyTicker,
    SynthesisReport,
)


@pytest.fixture
async def test_session_factory():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    try:
        yield factory
    finally:
        await engine.dispose()


@pytest.fixture
async def client(test_session_factory):
    async def override_get_db():
        async with test_session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        yield ac
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_watchlist_crud_and_duplicate_conflict(client, test_session_factory):
    # Create
    res = await client.post(
        "/api/watchlist",
        json={"ticker": "cost", "notes": "Core holding", "tags": ["owned", "retail"]},
    )
    assert res.status_code == 201
    created = res.json()
    assert created["ticker"] == "COST"
    assert created["notes"] == "Core holding"
    assert created["tags"] == ["owned", "retail"]

    # Duplicate returns 409
    dup = await client.post("/api/watchlist", json={"ticker": "COST"})
    assert dup.status_code == 409

    # Enrich with Core Equity Report + Form 4 row
    async with test_session_factory() as db:
        await save_core_equity_report(
            db,
            {
                "ticker": "COST",
                "company_name": "Costco Wholesale",
                "sector": "Consumer Defensive",
                "industry": "Discount Stores",
                "current_price": 910.5,
                "target_price": 980.0,
                "risk_score": "Low",
                "ground_truth_status": "Strong moat.",
                "ground_truth_filings_news": "Healthy membership renewals.",
                "events_happenings": "Q2 earnings.",
                "risk_analysis": "Low leverage.",
                "actionable_insight": "Watch renewal rate.",
            },
        )
        await save_insider_trades_raw(
            db,
            [
                {
                    "ticker": "COST",
                    "insider_name": "Jane Exec",
                    "role": "CFO",
                    "transaction_date": "2026-12-01",
                    "trade_type": "P - Purchase",
                    "shares": 100,
                    "price": 905.0,
                    "value": 90500.0,
                }
            ],
        )

    # List enriched summaries
    listing = await client.get("/api/watchlist")
    assert listing.status_code == 200
    items = listing.json()
    assert len(items) == 1
    assert items[0]["ticker"] == "COST"
    assert items[0]["company_name"] == "Costco Wholesale"
    assert items[0]["risk_score"] == "Low"
    assert items[0]["has_core_intel"] is True
    assert items[0]["form4_count"] == 1
    assert items[0]["congress_count"] == 0

    # Master report reports in_watchlist=True even without SynthesisReport
    master = await client.get("/api/master/report/COST")
    assert master.status_code == 200
    master_data = master.json()
    assert master_data["in_watchlist"] is True
    assert master_data["synthesis"]["has_data"] is False
    assert master_data["smart_money_overlay"]["has_data"] is True

    # Update notes/tags
    patched = await client.patch(
        "/api/watchlist/cost",
        json={"notes": "Updated thesis", "tags": ["owned"]},
    )
    assert patched.status_code == 200
    assert patched.json()["notes"] == "Updated thesis"
    assert patched.json()["tags"] == ["owned"]

    # Delete preserves historical CoreEquityReport
    deleted = await client.delete("/api/watchlist/COST")
    assert deleted.status_code == 200

    master_after = await client.get("/api/master/report/COST")
    assert master_after.status_code == 200
    assert master_after.json()["in_watchlist"] is False


@pytest.mark.asyncio
async def test_lookup_caches_and_does_not_pollute_discovery_tables(test_session_factory):
    async with test_session_factory() as db:
        fake_core = {
            "id": 1,
            "ticker": "MSFT",
            "date": datetime.now(timezone.utc).isoformat(),
            "company_name": "Microsoft",
            "current_price": 430.0,
            "risk_score": "Low",
        }
        with (
            patch("app.lookup_service.validate_ticker_symbol", return_value={"ticker": "MSFT", "price": 430.0}),
            patch("app.lookup_service.research_core_equity_intel", new=AsyncMock(return_value=fake_core)) as mock_core,
            patch("app.lookup_service.fetch_form4_flows_for_tickers", return_value=[]),
            patch("app.lookup_service.fetch_options_data_for_ticker", return_value={"ticker": "MSFT", "put_call_ratio": 0.7}),
        ):
            res = await lookup_ticker("msft", db=db, force_refresh=False)
            assert res["ticker"] == "MSFT"
            assert res["core_intel_cached"] is False
            assert res["has_options_data"] is True
            mock_core.assert_awaited_once()

        # Verify zero writes to discovery / synthesis tables
        assert (await db.execute(select(DailyTicker))).scalars().all() == []
        assert (await db.execute(select(SmartMoneyTicker))).scalars().all() == []
        assert (await db.execute(select(OptionsWhaleTicker))).scalars().all() == []
        assert (await db.execute(select(SynthesisReport))).scalars().all() == []


@pytest.mark.asyncio
async def test_lookup_invalid_ticker_rejected_without_llm(client):
    with (
        patch("app.lookup_service.validate_ticker_symbol", return_value=None),
        patch("app.lookup_service.research_core_equity_intel", new=AsyncMock()) as mock_core,
    ):
        res = await client.post("/api/lookup/INVALIDXYZ123")
        assert res.status_code == 404
        mock_core.assert_not_awaited()


@pytest.mark.asyncio
async def test_lookup_respects_6h_cache_and_force_refresh(test_session_factory):
    async with test_session_factory() as db:
        await save_core_equity_report(
            db,
            {
                "ticker": "AAPL",
                "company_name": "Apple Inc.",
                "current_price": 230.0,
                "risk_score": "Low",
                "ground_truth_status": "Cached",
                "ground_truth_filings_news": "Cached",
                "events_happenings": "Cached",
                "risk_analysis": "Cached",
                "actionable_insight": "Cached",
            },
        )
        with (
            patch("app.lookup_service.validate_ticker_symbol", return_value={"ticker": "AAPL", "price": 230.0}) as mock_val,
            patch("app.lookup_service.research_core_equity_intel", new=AsyncMock(return_value={"id": 1, "ticker": "AAPL"})) as mock_core,
            patch("app.lookup_service.fetch_form4_flows_for_tickers", return_value=[]),
            patch("app.lookup_service.fetch_options_data_for_ticker", return_value=None),
        ):
            cached_res = await lookup_ticker("AAPL", db=db, force_refresh=False)
            assert cached_res["core_intel_cached"] is True
            mock_val.assert_not_called()
            mock_core.assert_awaited_once_with("AAPL", db=db, force_refresh=False)

            refresh_res = await lookup_ticker("AAPL", db=db, force_refresh=True)
            assert refresh_res["core_intel_cached"] is False
            mock_core.assert_awaited_with("AAPL", db=db, force_refresh=True)


@pytest.mark.asyncio
async def test_get_watchlist_tickers_helper(test_session_factory):
    async with test_session_factory() as db:
        await add_watchlist_item(db, "nvda")
        await add_watchlist_item(db, "aapl")
        syms = await get_watchlist_tickers(db)
        assert syms == ["AAPL", "NVDA"]


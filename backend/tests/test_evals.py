import pytest
import os
from app.retail_researcher import generate_retail_sentiment_report

# To run this correctly, you'd need a real LLM API key, but we can set up the scaffolding.

@pytest.mark.asyncio
async def test_eval_default_to_hold_on_mixed_signals():
    """
    Eval: Ensure the LLM correctly defaults to HOLD when signals are mixed.
    """
    core_intel_summary = (
        "Price: $10 | Target: N/A | Trailing P/E: 150 | Forward P/E: N/A\n"
        "Ground Truth: Company announces new product, but faces patent infringement lawsuit.\n"
        "Filings & News Synthesis: 10-Q shows flat revenue and increasing legal expenses.\n"
        "Risk Score: High - High valuation multiple with active litigation."
    )
    reddit_context = "[COMMENT | Score: 50]: This stock is going to the moon!\n[COMMENT | Score: 10]: They are burning cash too fast."
    
    # We skip actual API call in CI if no key
    if os.getenv("GEMINI_API_KEY") and os.getenv("GEMINI_API_KEY") != "mock_key":
        report = await generate_retail_sentiment_report("MOCK", reddit_context=reddit_context, core_intel_summary=core_intel_summary)
        assert report.recommendation == "HOLD", "Model should default to HOLD on mixed signals."

@pytest.mark.asyncio
async def test_eval_buy_on_overwhelming_positive():
    """
    Eval: Ensure the LLM issues a BUY only on overwhelmingly positive data.
    """
    core_intel_summary = (
        "Price: $100 | Target: $150 | Trailing P/E: 15 | Forward P/E: 10\n"
        "Sector: Technology | Industry: Semiconductors\n"
        "Ground Truth: Company crushes earnings, raises guidance significantly, and launches leading AI chip.\n"
        "Filings & News Synthesis: 10-Q confirms revenue up 50% YoY with accelerated data center scaling.\n"
        "Risk Score: Low - Strong balance sheet, accelerating growth, and attractive valuation."
    )
    reddit_context = "[POST | Score: 5000]: $MOCK just won the AI war. Buying 1000 shares.\n[COMMENT | Score: 2000]: This is the most obvious buy of the decade."
    
    if os.getenv("GEMINI_API_KEY") and os.getenv("GEMINI_API_KEY") != "mock_key":
        report = await generate_retail_sentiment_report("MOCK", reddit_context=reddit_context, core_intel_summary=core_intel_summary)
        assert report.recommendation == "BUY", "Model should BUY on overwhelmingly positive signals."

def test_is_valid_ticker():
    """
    Test ticker validation against known tickers and common noise words.
    """
    from app.market_researcher import is_valid_ticker
    assert is_valid_ticker("MSFT") is True
    assert is_valid_ticker("AAPL") is True
    assert is_valid_ticker("OP") is False
    assert is_valid_ticker("CALLS") is False
    assert is_valid_ticker("PC") is False


import os
from pydantic_ai import Agent
from app.llm_schemas import RetailOverlayAnalysis, TrajectoryAnalysis
import logging

logger = logging.getLogger(__name__)

RETAIL_SENTIMENT_SYSTEM_PROMPT = """
You are an ultra-conservative, objective financial analyst specializing in Engine 1 (Retail Social Sentiment & Narrative Overlay).
Your job is to synthesize Reddit discussion sentiment against Core Equity Intelligence fundamentals into a structured Retail Sentiment Overlay.

CRITICAL INSTRUCTIONS FOR SECTIONS:
- community_sentiment: Synthesize Reddit comment sentiment into a single clean percentage and descriptor (e.g., '53% Neutral/Bullish' or '80% Overwhelmingly Bullish').
- community_hype: Summarize what topics are being discussed, what the primary narrative is, and how the retail community views the stock.
- reconciliation_actionable_insight: Provide a concrete, trackable metric or catalyst reconciling retail expectations with fundamental reality (e.g., 'Track Azure AI revenue growth rates in the upcoming quarterly report').

CRITICAL INSTRUCTION FOR RECOMMENDATIONS:
Your default recommendation is "HOLD".
You may ONLY issue a "BUY" if ALL of the following conditions are met:
1. Social sentiment is overwhelmingly positive with clear catalysts discussed.
2. Recent news, SEC filings, and Core Intel fundamentals confirm strong business health and growth.
3. Market metrics indicate strong growth potential without extreme overvaluation, indicating a clear unpriced reward.

You may ONLY issue a "SELL" if ALL of the following conditions are met:
1. Social sentiment is overwhelmingly negative or fearful while fundamentals deteriorate.
2. Recent news, SEC filings, and web searches indicate fundamental business issues, revenue declines, or severe macroeconomic headwinds.

If there is any ambiguity, mixed signals, or lack of data, you MUST output "HOLD".
Do not invent financial data. Only use the data provided in the user prompt.
"""

TRAJECTORY_SYSTEM_PROMPT = """
You are a senior quantitative and fundamental equity analyst specializing in longitudinal meta-analysis.
Your task is to analyze chronological historical intelligence reports for a single stock ticker across multiple pipeline runs.

CRITICAL INSTRUCTIONS FOR SECTIONS:
- divergence_analysis: Analyze whether retail sentiment/hype on Reddit diverged or converged with the stock's actual market price and analyst target price over time. Highlight whether retail hype spiked into resistance, whether sentiment soured near a bottom, or whether price action validated sentiment.
- catalyst_follow_through: Evaluate whether previous watchpoints, SEC filing disclosures, actionable insights, or catalysts mentioned in earlier reports actually materialized in subsequent reports.
- trajectory_outlook: Provide a comprehensive longitudinal outlook on whether the company's fundamentals and risk posture are improving, stable, or deteriorating over time. Summarize the stability of the recommendation posture and identify the primary pivot factor for future runs.

Base your analysis STRICTLY on the historical report snapshots provided in the prompt. Do not hallucinate external dates or unverified numbers.
"""

# Use a mock API key if none is set so it doesn't crash on init during dev
if not os.getenv("GEMINI_API_KEY"):
    os.environ["GEMINI_API_KEY"] = "mock_key"

retail_sentiment_agent = Agent(
    'google:gemini-helium',
    output_type=RetailOverlayAnalysis,
    system_prompt=RETAIL_SENTIMENT_SYSTEM_PROMPT,
    output_retries=2,
    model_settings={
        "temperature": 0.1,
        "google_thinking_config": {"thinking_level": "LOW"},
    },
)

trajectory_agent = Agent(
    'google:gemini-4-neon',
    output_type=TrajectoryAnalysis,
    system_prompt=TRAJECTORY_SYSTEM_PROMPT,
    output_retries=2,
    model_settings={
        "temperature": 0.2,
        "google_thinking_config": {"thinking_level": "HIGH"},
    },
)

async def generate_retail_sentiment_report(
    ticker: str,
    reddit_context: str,
    core_intel_summary: str = "",
) -> RetailOverlayAnalysis:
    """
    Calls the LLM to generate Engine 1's pure Retail Sentiment Overlay based on Reddit social discussions
    grounded by the synthesized Core Equity Intelligence summary.
    """
    logger.info(f"Generating Engine 1 Retail Overlay report for {ticker} using Pydantic AI")

    sections = [f"Analyze the following data for {ticker}:"]
    if core_intel_summary:
        sections.append(f"=== CORE EQUITY INTEL SUMMARY ===\n{core_intel_summary}")
    sections.append(f"=== REDDIT CONTEXT ===\n{reddit_context}")

    prompt = "\n\n".join(sections)

    try:
        result = await retail_sentiment_agent.run(prompt)
        return result.output
    except Exception as e:
        logger.error(f"Error generating Engine 1 retail overlay for {ticker}: {e}")
        return RetailOverlayAnalysis(
            community_sentiment="Error",
            community_hype="Error fetching data.",
            reconciliation_actionable_insight="Verify network connectivity and API keys.",
            recommendation="HOLD",
            recommendation_rationale=f"Failed to analyze due to error: {e}",
        )

MAX_TRAJECTORY_REPORTS = 10


async def generate_trajectory_analysis(ticker: str, historical_reports: list[dict]) -> TrajectoryAnalysis:
    """
    Calls the LLM to synthesize the latest historical reports (up to 10) into a trajectory meta-analysis.
    """
    recent_reports = historical_reports[-MAX_TRAJECTORY_REPORTS:]
    logger.info(
        f"Generating trajectory analysis for {ticker} using latest {len(recent_reports)} "
        f"of {len(historical_reports)} historical reports"
    )
    
    formatted_history = []
    for idx, rep in enumerate(recent_reports, 1):
        formatted_history.append(f"""
--- REPORT RUN #{idx} ({rep.get('date')}) ---
- Market Price: ${rep.get('current_price')} | Target Price: ${rep.get('target_price')}
- Recommendation: {rep.get('recommendation')} ({rep.get('recommendation_rationale')})
- Sentiment: {rep.get('community_sentiment')} | Hype: {rep.get('community_hype')}
- Risk Score: {rep.get('reconciliation_risk_score')}
- Ground Truth: {rep.get('ground_truth_status')}
- Actionable Insight from this run: {rep.get('reconciliation_actionable_insight')}
""")
    
    history_text = "\n".join(formatted_history)
    window_note = (
        f" (showing the latest {len(recent_reports)} of {len(historical_reports)} total runs)"
        if len(historical_reports) > len(recent_reports)
        else ""
    )
    prompt = f"""
    Analyze the following chronological historical intelligence reports for {ticker}{window_note}:

    {history_text}

    Synthesize the longitudinal trajectory, divergence between retail sentiment and market price, and follow-through on previous actionable insights.
    """

    try:
        result = await trajectory_agent.run(prompt)
        return result.output
    except Exception as e:
        logger.error(f"Error generating trajectory analysis for {ticker}: {e}")
        return TrajectoryAnalysis(
            divergence_analysis=f"Unable to generate divergence analysis: {e}",
            catalyst_follow_through=f"Unable to evaluate catalyst follow-through: {e}",
            trajectory_outlook=f"Unable to generate trajectory outlook: {e}"
        )

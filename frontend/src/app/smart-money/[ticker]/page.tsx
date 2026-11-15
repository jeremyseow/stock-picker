"use client";

import { useEffect, useState, Suspense } from "react";
import { useParams, useSearchParams } from "next/navigation";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import { API_BASE } from "@/lib/api";
import { FilingHighlights } from "@/components/FilingHighlights";

interface InflowEntry {
  type: string;
  name: string;
  role: string;
  committee?: string | null;
  price?: string;
  amount: string;
  date: string;
  delta_own?: string | null;
}

interface OutflowEntry {
  type?: string;
  seller: string;
  role: string;
  shares?: number | null;
  price?: string;
  value: string;
  date: string;
  details?: string;
}

interface CoreIntelFacet {
  has_data: boolean;
  company_name: string;
  sector: string;
  industry: string;
  current_price: number | null;
  target_price: number | null;
  ground_truth_status: string;
  ground_truth_filings_news: string;
  events_happenings: string;
  risk_score: string;
  risk_analysis: string;
  actionable_insight: string;
  raw_metrics: Record<string, any>;
  raw_news?: Array<{ title?: string; publisher?: string; link?: string }>;
}

interface SmartMoneyReportDetail {
  id: number;
  ticker: string;
  date: string;
  company_name: string;
  sector: string;
  industry: string;
  current_price: number | null;
  target_price: number | null;
  conviction_score: number;
  conviction_tier: string;
  cluster_count?: number;
  total_buy_volume?: number;
  total_sell_volume?: number;
  top_buyer_summary?: string;
  top_seller_summary?: string;
  has_inflow?: boolean;
  has_outflow?: boolean;
  inflow_ledger: InflowEntry[];
  outflow_ledger?: OutflowEntry[];
  political_catalyst_analysis: string;
  corporate_catalyst_analysis: string;
  catalyst_horizon: string;
  actionable_thesis: string;
  ground_truth_status?: string;
  risk_score?: string;
  raw_metrics: Record<string, any>;
  core_intel?: CoreIntelFacet;
}

function SmartMoneyDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const ticker = (params.ticker as string)?.toUpperCase();
  const reportDate = searchParams.get("date");
  const [report, setReport] = useState<SmartMoneyReportDetail | null>(null);
  const [flowTab, setFlowTab] = useState<"inflow" | "outflow">("inflow");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const formatMarketCap = (num?: number | null) => {
    if (!num) return "N/A";
    if (num >= 1e12) return `$${(num / 1e12).toFixed(2)}T`;
    if (num >= 1e9) return `$${(num / 1e9).toFixed(2)}B`;
    if (num >= 1e6) return `$${(num / 1e6).toFixed(2)}M`;
    return `$${num.toLocaleString()}`;
  };

  const riskBadgeStyles = (score?: string) => {
    switch (score) {
      case "Low":
        return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
      case "High":
        return "bg-rose-500/10 text-rose-400 border-rose-500/20";
      default:
        return "bg-amber-500/10 text-amber-400 border-amber-500/20";
    }
  };

  useEffect(() => {
    if (!ticker) return;
    setLoading(true);
    const queryUrl = reportDate
      ? `${API_BASE}/api/smart-money/report/${ticker}?date=${reportDate}`
      : `${API_BASE}/api/smart-money/report/${ticker}`;
    fetch(queryUrl)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load Smart Money report for ${ticker}${reportDate ? ` on ${reportDate}` : ""}`);
        return res.json();
      })
      .then((data) => {
        setReport(data);
        if (!data.has_inflow && data.has_outflow) {
          setFlowTab("outflow");
        } else {
          setFlowTab("inflow");
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, [ticker, reportDate]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
      {/* Background Glow */}
      <div className="absolute top-0 left-0 right-0 h-[450px] bg-gradient-to-b from-indigo-500/10 via-purple-500/5 to-transparent pointer-events-none blur-[120px]" />

      <Navbar />

      <main className="max-w-5xl mx-auto px-6 py-12 relative">
        {/* Breadcrumb & Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8 text-xs font-semibold">
          {reportDate ? (
            <Link href="/stats" className="text-amber-400 hover:text-amber-300 transition-colors flex items-center gap-1.5 font-bold">
              <span>&larr;</span> Historical Archive ({reportDate}) &bull; Back to Historical Reports
            </Link>
          ) : (
            <Link href="/smart-money" className="text-slate-400 hover:text-white transition-colors flex items-center gap-1.5">
              <span>&larr;</span> Back to Smart Money Scout
            </Link>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/retail/${ticker}${reportDate ? `?date=${reportDate}` : ""}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-slate-900/80 hover:bg-slate-800 text-amber-300 hover:text-white border border-amber-500/30 transition-all"
            >
              <span>💬</span> View Retail Momentum Report &rarr;
            </Link>
            <Link
              href={`/report/${ticker}${reportDate ? `?date=${reportDate}` : ""}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 hover:text-white border border-indigo-500/40 transition-all"
            >
              <span>🎯</span> View Unified Master Report &rarr;
            </Link>
            <Link
              href={`/analytics?ticker=${ticker}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-slate-900/80 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 transition-all"
            >
              <span>📊</span> Trajectory & Analytics &rarr;
            </Link>
          </div>
        </div>

        {loading && (
          <div className="py-24 text-center flex flex-col items-center justify-center gap-3">
            <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-slate-500 text-sm">Synthesizing catalyst disclosures for ${ticker}...</p>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm">
            {error}
          </div>
        )}

        {report && (
          <div className="space-y-8">
            {/* Hero Header */}
            <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 sm:p-8 backdrop-blur-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-slate-800/60">
                <div>
                  <div className="flex flex-wrap items-center gap-3 mb-2">
                    <h1 className="text-4xl font-black text-white">${report.ticker}</h1>
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      🟢 {report.conviction_tier}
                    </span>
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                      ✓ SEC Ground Truth Verified
                    </span>
                    {reportDate && (
                      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                        📅 Historical Run: {reportDate}
                      </span>
                    )}
                  </div>
                  <p className="text-slate-400 text-sm font-medium">
                    {report.company_name} &bull; {report.sector} &bull; {report.industry}
                  </p>
                </div>

                <div className="flex items-center gap-6 shrink-0">
                  {report.current_price !== null && (
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Live Price</span>
                      <span className="text-2xl font-black text-white">${report.current_price.toFixed(2)}</span>
                    </div>
                  )}
                  {report.target_price !== null && (
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Target Price</span>
                      <span className="text-2xl font-black text-indigo-400">${report.target_price.toFixed(2)}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Conviction</span>
                    <span className="text-2xl font-black text-purple-400">{report.conviction_score.toFixed(1)}</span>
                  </div>
                </div>
              </div>

              {/* Ground Truth Moat Description Box - Full Width */}
              {(report.core_intel?.ground_truth_status || report.ground_truth_status) && (
                <div className="mt-6 p-4 rounded-xl bg-slate-950/60 border border-indigo-500/20 text-xs text-slate-300 leading-relaxed">
                  <div className="flex items-center gap-1.5 text-indigo-400 font-bold uppercase tracking-wider text-[10px] mb-1.5">
                    <span>🏢</span> Fundamental Ground Truth & Competitive Moat
                  </div>
                  <p>{report.core_intel?.ground_truth_status || report.ground_truth_status}</p>
                </div>
              )}

              {/* Actionable Thesis Callout - Full Width */}
              <div className="mt-4 p-4 rounded-xl bg-indigo-500/10 border border-indigo-500/20">
                <span className="text-indigo-400 text-[10px] font-extrabold uppercase tracking-wider block mb-1">
                  ⚡ Smart Money Swing Thesis
                </span>
                <p className="text-sm font-medium text-slate-200 leading-relaxed">
                  {report.actionable_thesis}
                </p>
              </div>

              {/* Institutional Inflow Rationale & Scoring Mechanics */}
              <div className="mt-4 p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-purple-400 animate-pulse" />
                  <span className="text-xs font-bold text-purple-300 uppercase tracking-wider">
                    Institutional Inflow Rationale & Scoring Mechanics
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-300 leading-relaxed">
                  <div className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800/60 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <span>🔍</span> 1. What the Market Observation Means
                    </span>
                    <p className="text-slate-300 leading-relaxed">
                      SEC Form 4 Code P disclosures represent discretionary open-market purchases executed with personal out-of-pocket capital—completely separate from routine executive stock compensation or tax grants.
                      {(report.cluster_count ?? (report.inflow_ledger?.length ?? 0)) >= 2
                        ? ` A coordinated cluster of ${report.cluster_count ?? report.inflow_ledger?.length} distinct executives buying within a narrow window filters out isolated individual tax planning and demonstrates united leadership conviction.`
                        : " Open-market insider accumulation provides direct alignment between management incentives and shareholder returns."}
                    </p>
                  </div>

                  <div className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800/60 space-y-1.5">
                    <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                      <span>⚖️</span> 2. Why This Score & Tier Were Awarded
                    </span>
                    <p className="text-slate-300 leading-relaxed">
                      The Conviction Score of <strong>{report.conviction_score.toFixed(1)}</strong> is calculated via: (1) C-Suite/Director Seniority Multipliers (3.5x for CEO/CFO), (2) Cluster Multiplier {((report.cluster_count ?? (report.inflow_ledger?.length ?? 0)) >= 3) ? "(2.8x for ≥3 buyers)" : ((report.cluster_count ?? (report.inflow_ledger?.length ?? 0)) === 2) ? "(1.5x for 2 buyers)" : "(1.0x baseline)"}, and (3) Committed cash volume {(report.total_buy_volume ?? 0) > 0 ? `($${((report.total_buy_volume ?? 0) / 1000).toFixed(0)}k total outlay)` : ""}.
                      {report.conviction_score >= 150
                        ? " Scoring above the 150-point threshold assigns the Tier 1 High Conviction badge."
                        : " Scoring above 75 points qualifies for the Tier 2 Moderate Inflow tier."}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Core Fundamentals & Valuation Grid */}
            {(() => {
              const metrics = report.core_intel?.raw_metrics || report.raw_metrics || {};
              const upsidePct = (report.current_price && report.target_price && report.current_price > 0)
                ? ((report.target_price - report.current_price) / report.current_price) * 100
                : null;
              return (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-3.5 backdrop-blur-sm">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Market Cap</span>
                    <span className="text-base font-black text-white">
                      {formatMarketCap(metrics?.market_cap || metrics?.marketCap)}
                    </span>
                  </div>
                  <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-3.5 backdrop-blur-sm">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Trailing P/E</span>
                    <span className="text-base font-black text-indigo-300">
                      {(metrics?.pe_ratio ?? metrics?.trailingPE) ? `${Number(metrics.pe_ratio ?? metrics.trailingPE).toFixed(1)}x` : "N/A"}
                    </span>
                  </div>
                  <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-3.5 backdrop-blur-sm">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Forward P/E</span>
                    <span className="text-base font-black text-indigo-300">
                      {(metrics?.forward_pe ?? metrics?.forwardPE) ? `${Number(metrics.forward_pe ?? metrics.forwardPE).toFixed(1)}x` : "N/A"}
                    </span>
                  </div>
                  <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-3.5 backdrop-blur-sm">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">52-Week Range</span>
                    <span className="text-xs font-bold text-slate-200">
                      {(metrics?.fifty_two_week_low ?? metrics?.fiftyTwoWeekLow) && (metrics?.fifty_two_week_high ?? metrics?.fiftyTwoWeekHigh)
                        ? `$${Number(metrics.fifty_two_week_low ?? metrics.fiftyTwoWeekLow).toFixed(0)} - $${Number(metrics.fifty_two_week_high ?? metrics.fiftyTwoWeekHigh).toFixed(0)}`
                        : "N/A"}
                    </span>
                  </div>
                  <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-3.5 backdrop-blur-sm">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Beta (Vol)</span>
                    <span className="text-base font-black text-purple-300">
                      {metrics?.beta ? Number(metrics.beta).toFixed(2) : "1.00"}
                    </span>
                  </div>
                  <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-3.5 backdrop-blur-sm">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Target Upside</span>
                    <span className="text-base font-black text-emerald-400">
                      {upsidePct !== null ? `${upsidePct >= 0 ? "+" : ""}${upsidePct.toFixed(1)}%` : "N/A"}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Section 2: Capital Flows (Inflow & Outflow Tabbed) */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold text-white flex items-center gap-2">
                    <span>🏛️</span> Institutional & Congressional Capital Flow
                  </span>
                </div>

                {/* Tab Switcher */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setFlowTab("inflow")}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                      flowTab === "inflow"
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm"
                        : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span>Insider & Congress Inflow (Buys)</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-950 text-emerald-400 font-mono">
                      {report.inflow_ledger?.length || 0}
                    </span>
                  </button>

                  {report.has_outflow && (
                    <button
                      onClick={() => setFlowTab("outflow")}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                        flowTab === "outflow"
                          ? "bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm"
                          : "bg-slate-900 text-slate-400 hover:text-slate-200 border border-slate-800"
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                      <span>Insider & Congress Outflow (Sells)</span>
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-rose-950 text-rose-400 font-mono">
                        {report.outflow_ledger?.length || 0}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* Inflow View */}
              {flowTab === "inflow" && (
                <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 sm:p-8 backdrop-blur-sm space-y-6">
                  {/* Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="bg-slate-950/60 border border-slate-800 p-3.5 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-black block mb-1">Buying Insiders & Lawmakers</span>
                      <span className="text-xs font-semibold text-slate-200">
                        {report.top_buyer_summary || "Multiple corporate insiders & lawmakers"}
                      </span>
                    </div>
                    <div className="bg-slate-950/60 border border-slate-800 p-3.5 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-black block mb-1">Total Disclosed Purchases</span>
                      <span className="text-xs font-bold text-emerald-400 font-mono">
                        {report.total_buy_volume && report.total_buy_volume > 0
                          ? `$${(report.total_buy_volume / 1e6).toFixed(1)}M+ Accumulated`
                          : `${report.inflow_ledger?.length || 0} Disclosed Purchases`}
                      </span>
                    </div>
                    <div className="bg-slate-950/60 border border-slate-800 p-3.5 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-black block mb-1">
                        {report.catalyst_horizon ? "Projected Horizon & Tier" : "Conviction Tier"}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-bold text-purple-300">
                          {report.conviction_tier || "Institutional Inflow"}
                        </span>
                        {report.catalyst_horizon && (
                          <span className="text-xs font-bold text-amber-300 font-mono">
                            &bull; ⏳ {report.catalyst_horizon}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>🟢</span> Smart Money Inflow Ledger
                    </h2>
                    <span className="text-xs text-slate-500">
                      {report.inflow_ledger?.length || 0} recorded filings
                    </span>
                  </div>

                  {report.inflow_ledger && report.inflow_ledger.length > 0 ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800/80 text-slate-400 font-semibold">
                            <th className="py-2.5 px-3 whitespace-nowrap min-w-[100px]">Type</th>
                            <th className="py-2.5 px-3">Buyer / Politician</th>
                            <th className="py-2.5 px-3">Role / Chamber</th>
                            <th className="py-2.5 px-3">Committee</th>
                            <th className="py-2.5 px-3">Price at Trade</th>
                            <th className="py-2.5 px-3">Transaction Value</th>
                            <th className="py-2.5 px-3">Date</th>
                            <th className="py-2.5 px-3">Position Growth</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/40">
                          {report.inflow_ledger.map((row, i) => {
                            const isCongress = row.type?.toLowerCase().includes("congress") || row.role?.toLowerCase().includes("house") || row.role?.toLowerCase().includes("senate");
                            return (
                              <tr key={i} className="hover:bg-slate-800/20 transition-colors">
                                <td className="py-3 px-3 font-semibold text-slate-300 whitespace-nowrap">
                                  {isCongress ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 border border-blue-500/30 font-medium whitespace-nowrap">
                                      🏛️ Congress
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-medium whitespace-nowrap">
                                      👔 Insider
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-3 font-bold text-white">{row.name}</td>
                                <td className="py-3 px-3 text-slate-400">{row.role}</td>
                                <td className="py-3 px-3 text-slate-300">{row.committee || "-"}</td>
                                <td className="py-3 px-3 font-bold text-slate-200">
                                  {row.price && row.price !== "N/A" ? row.price : (report.current_price ? `~$${report.current_price.toFixed(2)}` : "Market")}
                                </td>
                                <td className="py-3 px-3 font-extrabold text-emerald-400">{row.amount}</td>
                                <td className="py-3 px-3 text-slate-400">{row.date}</td>
                                <td className="py-3 px-3 text-indigo-400 font-medium">{row.delta_own || "N/A"}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="py-8 text-center text-xs text-slate-500">
                      No active open-market insider or Congressional purchases recorded.
                    </div>
                  )}
                </div>
              )}

              {/* Outflow View */}
              {flowTab === "outflow" && report.has_outflow && report.outflow_ledger && (
                <div className="bg-slate-900/40 border border-rose-900/40 rounded-2xl p-6 sm:p-8 backdrop-blur-sm space-y-6">
                  {/* Outflow Alert Banner */}
                  <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-800/40 flex items-start gap-3">
                    <span className="text-xl shrink-0 mt-0.5">⚠️</span>
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-rose-300 uppercase tracking-wider block">
                        Insider & Lawmaker Liquidation Warning (Bearish Divergence)
                      </span>
                      <p className="text-xs text-slate-300 leading-relaxed font-sans">
                        Corporate directors, C-suite executives, and members of Congress have executed open-market sales or STOCK Act liquidations. When paired with high retail social euphoria, this institutional distribution strongly indicates that retail dip-buyers are absorbing supply as <strong>exit liquidity</strong>.
                      </p>
                    </div>
                  </div>

                  {/* Summary Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                    <div className="bg-slate-950/60 border border-slate-800 p-3.5 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-black block mb-1">Selling Insiders & Lawmakers</span>
                      <span className="text-xs font-semibold text-rose-200">
                        {report.top_seller_summary || "Multiple corporate insiders & lawmakers"}
                      </span>
                    </div>
                    <div className="bg-slate-950/60 border border-slate-800 p-3.5 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-black block mb-1">Total Disclosed Sales</span>
                      <span className="text-xs font-bold text-rose-400 font-mono">
                        {report.total_sell_volume && report.total_sell_volume > 0
                          ? `$${(report.total_sell_volume / 1e6).toFixed(1)}M+ Liquidated`
                          : `${report.outflow_ledger.length} Sell Filings`}
                      </span>
                    </div>
                    <div className="bg-slate-950/60 border border-slate-800 p-3.5 rounded-xl">
                      <span className="text-[10px] text-slate-500 uppercase font-black block mb-1">Signal Bias</span>
                      <span className="text-xs font-bold text-amber-300">
                        Heavy Institutional Distribution
                      </span>
                    </div>
                  </div>

                  {/* Outflow Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-800/80 text-slate-400 font-semibold">
                          <th className="py-2.5 px-3 whitespace-nowrap min-w-[100px]">Type</th>
                          <th className="py-2.5 px-3">Seller / Politician</th>
                          <th className="py-2.5 px-3">Role / Title</th>
                          <th className="py-2.5 px-3">Sale Price Range</th>
                          <th className="py-2.5 px-3 text-right">Shares Sold</th>
                          <th className="py-2.5 px-3 text-right">Value Liquidated</th>
                          <th className="py-2.5 px-3">Filing Date</th>
                          <th className="py-2.5 px-3">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/40">
                        {report.outflow_ledger.map((row, i) => {
                          const isCongress = row.type?.toLowerCase().includes("congress") || row.role?.toLowerCase().includes("house") || row.role?.toLowerCase().includes("senate");
                          return (
                            <tr key={i} className="hover:bg-slate-800/20 transition-colors">
                              <td className="py-3 px-3 font-semibold text-slate-300 whitespace-nowrap">
                                {isCongress ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-300 border border-blue-500/30 font-medium whitespace-nowrap">
                                    🏛️ Congress
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30 font-medium whitespace-nowrap">
                                    👔 Insider
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 font-bold text-white">{row.seller}</td>
                              <td className="py-3 px-3 text-slate-400">{row.role}</td>
                              <td className="py-3 px-3 font-bold text-slate-200">{row.price || "-"}</td>
                              <td className="py-3 px-3 text-right text-slate-300 font-mono">
                                {row.shares ? row.shares.toLocaleString() : "-"}
                              </td>
                              <td className="py-3 px-3 text-right font-black text-rose-400 font-mono">{row.value}</td>
                              <td className="py-3 px-3 text-slate-400">{row.date}</td>
                              <td className="py-3 px-3 text-slate-400">{row.details || "Sale"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Dual Catalyst Pillars Grid */}
            <div className="grid gap-6 md:grid-cols-2">
              {/* Political & Legislative Catalyst */}
              <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-bold text-white mb-3 flex items-center gap-2">
                    <span>📜</span> Political & Legislative Catalysts
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {report.political_catalyst_analysis}
                  </p>
                </div>
              </div>

              {/* Corporate Turnaround & Fundamental Catalyst */}
              <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm flex flex-col justify-between">
                <div>
                  <h3 className="text-base font-bold text-white mb-3 flex items-center gap-2">
                    <span>💼</span> Corporate Fundamentals & Turnaround
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {report.corporate_catalyst_analysis}
                  </p>
                </div>
              </div>
            </div>

            {/* Ground Truth & Fundamental Risk Profile Grid */}
            <div className="grid gap-6 md:grid-cols-3">
              {/* SEC Ground Truth */}
              <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm flex flex-col justify-start">
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="w-6 h-6 rounded bg-indigo-500/10 text-indigo-400 flex items-center justify-center text-xs font-bold">
                      📄
                    </span>
                    <h3 className="font-extrabold text-slate-200 text-sm">SEC Ground Truth & Disclosures</h3>
                  </div>
                  <FilingHighlights
                    text={report.core_intel?.ground_truth_filings_news}
                    emptyText="Financial metrics cross-referenced with public SEC 10-Q/8-K regulatory filings."
                  />
                </div>
              </div>

              {/* Events & Happenings */}
              <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <span className="w-6 h-6 rounded bg-purple-500/10 text-purple-400 flex items-center justify-center text-xs font-bold">
                      💥
                    </span>
                    <h3 className="font-extrabold text-slate-200 text-sm">Key Events & Macro Happenings</h3>
                  </div>
                  <p className="text-slate-300 text-xs leading-relaxed">
                    {report.core_intel?.events_happenings || "Corporate earnings, executive restructuring, and regulatory developments."}
                  </p>
                </div>
              </div>

              {/* Risk Profile & Analysis */}
              <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded bg-teal-500/10 text-teal-400 flex items-center justify-center text-xs font-bold">
                        ⚖️
                      </span>
                      <h3 className="font-extrabold text-slate-200 text-sm">Risk Assessment</h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-xs font-bold rounded border ${riskBadgeStyles(
                        report.core_intel?.risk_score || report.risk_score
                      )}`}
                    >
                      {report.core_intel?.risk_score || report.risk_score || "Medium"}
                    </span>
                  </div>
                  <p className="text-slate-300 text-xs leading-relaxed">
                    {report.core_intel?.risk_analysis || "Operational and market risk cross-checked against fundamental leverage and valuation."}
                  </p>
                </div>
              </div>
            </div>

            {/* Catalyst Horizon Banner */}
            <div className="p-5 rounded-2xl bg-slate-950/60 border border-slate-800/80 flex items-center justify-between text-xs">
              <div>
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                  Catalyst Time Horizon
                </span>
                <span className="text-sm font-extrabold text-indigo-400">
                  {report.catalyst_horizon}
                </span>
              </div>
              <Link
                href="/synthesis"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              >
                Inspect Synthesis &rarr;
              </Link>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function SmartMoneyDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-4">
          <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-slate-400 text-sm font-medium animate-pulse">
            Loading Smart Money Intelligence...
          </p>
        </div>
      }
    >
      <SmartMoneyDetailContent />
    </Suspense>
  );
}


"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import { RetailTrapIcon } from "@/components/RetailTrapIcon";
import { API_BASE } from "@/lib/api";

interface SynthesisRecord {
  id: number;
  ticker: string;
  date: string;
  archetype: string;
  retail_rank: number | null;
  retail_mentions: number;
  retail_sentiment: string | null;
  smart_money_rank: number | null;
  smart_money_conviction: number;
  smart_money_flow: string | null;
  retail_awareness_level: string;
  timing_edge_score: number;
  synthesis_diagnosis: string;
  recommended_action: string;
  whale_options_flow?: string | null;
  whale_options_score?: number;
  put_call_ratio?: number | null;
}

export default function SynthesisPage() {
  const [records, setRecords] = useState<SynthesisRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [watchedTickers, setWatchedTickers] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetch(`${API_BASE}/api/watchlist`)
      .then((res) => (res.ok ? res.json() : []))
      .then((items: { ticker: string }[]) =>
        setWatchedTickers(new Set(items.map((i) => i.ticker.toUpperCase())))
      )
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    fetch(`${API_BASE}/api/synthesis/today`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed to load Synthesis Matrix data");
        return res.json();
      })
      .then((data) => {
        setRecords(data);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message);
        setLoading(false);
      });
  }, []);

  const getArchetypeBadge = (archetype: string) => {
    switch (archetype) {
      case "The Rocket":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            🚀 The Rocket
          </span>
        );
      case "The Retail Trap":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20">
            <RetailTrapIcon className="w-3.5 h-3.5 text-rose-400 shrink-0" /> The Retail Trap
          </span>
        );
      case "Silent Accumulation":
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-purple-500/10 text-purple-400 border border-purple-500/20">
            🕵️‍♂️ Silent Accumulation
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-bold bg-slate-800 text-slate-400 border border-slate-700">
            😴 Market Noise
          </span>
        );
    }
  };

  const getActionBadge = (action: string) => {
    if (action.includes("BUY")) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black bg-emerald-500 text-slate-950 uppercase tracking-wider">
          {action}
        </span>
      );
    }
    if (action.includes("AVOID") || action.includes("SHORT")) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black bg-rose-500 text-white uppercase tracking-wider">
          {action}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 uppercase tracking-wider">
        {action}
      </span>
    );
  };

  // Backend stores naive UTC timestamps (no "Z"); mark them as UTC so they convert to local time.
  const runDate = records.length > 0 ? new Date(records[0].date.endsWith("Z") ? records[0].date : `${records[0].date}Z`) : null;
  const runAgeDays = runDate ? Math.floor((Date.now() - runDate.getTime()) / 86_400_000) : 0;
  const isStale = runAgeDays >= 1;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
      {/* Background Glow */}
      <div className="absolute top-0 left-0 right-0 h-[450px] bg-gradient-to-b from-purple-500/10 via-indigo-500/5 to-transparent pointer-events-none blur-[120px]" />

      <Navbar />

      <main className="max-w-6xl mx-auto px-6 py-12 relative">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10 pb-6 border-b border-slate-800/80">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20 mb-3">
              <span>🔮</span> Engine 3: Cross-Engine Synthesis Matrix
            </div>
            <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
              Market Divergence & Archetype Matrix
            </h1>
            <p className="text-slate-400 text-sm mt-2 max-w-2xl leading-relaxed">
              Reconciles retail momentum from Reddit with institutional positioning from SEC Form 4 and Congressional filings.
            </p>
            {runDate && (
              <div
                id="latest-run-date"
                className={`inline-flex items-center gap-2 mt-4 px-4 py-1.5 rounded-full text-sm font-medium border ${
                  isStale
                    ? "bg-amber-500/10 text-amber-300 border-amber-500/20"
                    : "bg-emerald-500/10 text-emerald-300 border-emerald-500/20"
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isStale ? "bg-amber-400" : "bg-emerald-400 animate-pulse"}`} />
                Picks from run on{" "}
                <time dateTime={runDate.toISOString()} className="font-bold">
                  {runDate.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
                </time>
                {isStale && <span className="text-amber-400/80">({runAgeDays} day{runAgeDays === 1 ? "" : "s"} ago)</span>}
              </div>
            )}
          </div>

          <div>
            <Link
              href="/stats"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-slate-900/80 hover:bg-slate-800 text-purple-300 hover:text-white border border-purple-500/30 transition-all shadow-lg shadow-purple-500/5"
            >
              <span>📅</span> Historical Synthesis Archive &rarr;
            </Link>
          </div>
        </div>

        {/* 4 Archetype Guide Legend */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800/60">
            <span className="text-base mb-1 block">🚀</span>
            <h3 className="text-xs font-bold text-emerald-400">The Rocket</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">High retail hype + heavy insider cluster buying. Full alignment breakout.</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800/60">
            <span className="text-base mb-1 block">
              <RetailTrapIcon className="w-5 h-5 text-rose-400" />
            </span>
            <h3 className="text-xs font-bold text-rose-400">The Retail Trap</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">High retail hype + insider dumping. Retail acting as exit liquidity.</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800/60">
            <span className="text-base mb-1 block">🕵️‍♂️</span>
            <h3 className="text-xs font-bold text-purple-400">Silent Accumulation</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">Zero retail attention + heavy insider/political buying. Maximum timing edge.</p>
          </div>
          <div className="p-4 rounded-xl bg-slate-900/40 border border-slate-800/60">
            <span className="text-base mb-1 block">😴</span>
            <h3 className="text-xs font-bold text-slate-400">Market Noise</h3>
            <p className="text-[11px] text-slate-400 mt-0.5">Routine activity without institutional edge or sentiment convergence.</p>
          </div>
        </div>

        {/* Loading / Error States */}
        {loading && (
          <div className="py-20 text-center flex flex-col items-center justify-center gap-3">
            <div className="w-6 h-6 border-2 border-purple-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-slate-500 text-sm">Computing cross-engine correlations and timing edges...</p>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 text-sm mb-6">
            Failed to load synthesis matrix: {error}
          </div>
        )}

        {!loading && !error && records.length === 0 && (
          <div className="max-w-md mx-auto bg-slate-900/50 border border-slate-800 rounded-2xl p-8 text-center">
            <span className="text-3xl mb-3 block">⚖️</span>
            <h3 className="text-lg font-bold text-slate-300">No Synthesis records yet</h3>
            <p className="text-slate-500 text-sm mt-1">
              Run both Engine 1 (Retail) and Engine 2 (Smart Money) to generate today&apos;s synthesis matrix.
            </p>
          </div>
        )}

        {/* Synthesis Records Cards */}
        <div className="space-y-6">
          {records.map((r) => (
            <div
              key={r.id}
              className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm hover:border-purple-500/30 transition-all shadow-xl"
            >
              {/* Header Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800/60">
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl font-black text-white">
                    ${r.ticker}
                    {watchedTickers.has(r.ticker.toUpperCase()) && (
                      <span title="On Watchlist" className="ml-1.5 text-amber-400 text-base">
                        ★
                      </span>
                    )}
                  </h2>
                  {getArchetypeBadge(r.archetype)}
                  {getActionBadge(r.recommended_action)}
                </div>

                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">Timing Edge</span>
                    <span className="font-black text-purple-400 text-sm">{r.timing_edge_score.toFixed(0)}%</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px] font-bold uppercase tracking-wider">Retail Awareness</span>
                    <span className="font-bold text-slate-300">{r.retail_awareness_level}</span>
                  </div>
                </div>
              </div>

              {/* Diagnosis & Timing Edge Callout */}
              <div className="my-4 p-4 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs leading-relaxed text-slate-200 space-y-3">
                <div>
                  <span className="text-purple-400 font-bold uppercase tracking-wider text-[10px] block mb-1">
                    🎯 Cross-Engine Synthesis Diagnosis:
                  </span>
                  <p className="text-slate-200 leading-relaxed font-medium">{r.synthesis_diagnosis}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-800/60 text-[11px] text-slate-400">
                  <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/50">
                    <span className="text-slate-300 font-bold block mb-0.5">⏱️ What Timing Edge ({r.timing_edge_score.toFixed(0)}%) Means:</span>
                    <p>
                      {r.timing_edge_score >= 80
                        ? `Maximum Asymmetry: Social hype is near-dormant (${r.retail_mentions} mentions). Entering while awareness is in stealth captures the full magnitude of institutional discovery before public narrative crowding.`
                        : r.timing_edge_score >= 40
                        ? `Active Momentum Expansion: Retail hype is underway (${r.retail_mentions} mentions). The trade is validated by institutional flow, but the earliest stealth entry window has compressed into liquid momentum.`
                        : `Compressed Edge: High retail crowd saturation (${r.retail_mentions} mentions) has largely priced in the immediate narrative. Higher sensitivity to momentum exhaustion.`}
                    </p>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800/50">
                    <span className="text-slate-300 font-bold block mb-0.5">📉 Retail Decay Curve Mechanics:</span>
                    <p>
                      The model initializes a base 96% stealth edge that decays exponentially as Reddit mentions climb (e^(-1.8 × mentions)). Every additional 5 social mentions compresses timing edge, signaling transitions from early stealth accumulation into crowded momentum.
                    </p>
                  </div>
                </div>
              </div>

              {/* Multi-Engine Signal Comparison */}
              <div className={`grid grid-cols-1 ${r.whale_options_flow ? "md:grid-cols-3" : "md:grid-cols-2"} gap-4 text-xs`}>
                {/* Engine 1: Retail View */}
                <div className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/40">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-indigo-400 flex items-center gap-1.5">
                      <span>💬</span> Engine 1: Retail Momentum
                    </span>
                    {r.retail_rank && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-semibold">
                        Rank #{r.retail_rank}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 text-slate-300">
                    <p><span className="text-slate-500">Reddit Mentions:</span> <span className="font-bold">{r.retail_mentions}</span></p>
                    <p><span className="text-slate-500">Community Sentiment:</span> {r.retail_sentiment || "None"}</p>
                  </div>
                </div>

                {/* Engine 2: Smart Money View */}
                <div className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/40">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-bold text-purple-400 flex items-center gap-1.5">
                      <span>🏛️</span> Engine 2: Smart Money Scout
                    </span>
                    {r.smart_money_rank && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-semibold">
                        Rank #{r.smart_money_rank}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 text-slate-300">
                    <p><span className="text-slate-500">Conviction Score:</span> <span className="font-bold text-purple-400">{r.smart_money_conviction.toFixed(1)}</span></p>
                    <p className="truncate"><span className="text-slate-500">Flow:</span> {r.smart_money_flow || "Neutral"}</p>
                  </div>
                </div>

                {/* Engine 3: Whale Options View */}
                {r.whale_options_flow && (
                  <div className="p-3.5 rounded-xl bg-slate-950/40 border border-slate-800/40">
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-bold text-cyan-400 flex items-center gap-1.5">
                        <span>🐳</span> Engine 3: Whale Options
                      </span>
                      {r.whale_options_score !== undefined && r.whale_options_score > 0 && (
                        <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-cyan-400 font-semibold">
                          Score: {r.whale_options_score.toFixed(0)}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1 text-slate-300">
                      <p className="truncate">
                        <span className="text-slate-500">Flow:</span> <span className="font-semibold text-cyan-300">{r.whale_options_flow}</span>
                      </p>
                      {r.put_call_ratio !== undefined && r.put_call_ratio !== null && (
                        <p>
                          <span className="text-slate-500">P/C Ratio:</span> <span className="font-bold text-slate-200">{r.put_call_ratio.toFixed(2)}</span>
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Action Links */}
              <div className="mt-4 pt-3 border-t border-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                <Link href={`/report/${r.ticker}`} className="text-indigo-400 hover:text-indigo-300 transition-colors">
                  View Unified Master Report &rarr;
                </Link>
                <div className="flex items-center gap-3">
                  <Link href={`/retail/${r.ticker}`} className="text-amber-400 hover:text-amber-300 transition-colors font-medium">
                    Retail Report &rarr;
                  </Link>
                  <Link href={`/smart-money/${r.ticker}`} className="text-purple-400 hover:text-purple-300 transition-colors font-medium">
                    Smart Money &rarr;
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}


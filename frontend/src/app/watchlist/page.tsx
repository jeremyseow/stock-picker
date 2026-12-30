"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import { API_BASE } from "@/lib/api";

interface WatchlistItem {
  id: number;
  ticker: string;
  notes: string | null;
  tags: string[];
  added_at: string | null;
  updated_at: string | null;
  company_name: string;
  sector: string | null;
  industry: string | null;
  current_price: number | null;
  target_price: number | null;
  risk_score: string | null;
  last_researched_at: string | null;
  has_core_intel: boolean;
  form4_count: number;
  congress_count: number;
}

export default function WatchlistPage() {
  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tickerInput, setTickerInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [refreshingTicker, setRefreshingTicker] = useState<string | null>(null);
  const [editingTicker, setEditingTicker] = useState<string | null>(null);
  const [editNotes, setEditNotes] = useState("");
  const [editTags, setEditTags] = useState("");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const loadWatchlist = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/watchlist`);
      if (res.ok) {
        setItems(await res.json());
      }
    } catch (err) {
      console.error("Failed to fetch watchlist:", err);
      setBanner({ type: "error", text: "Failed to load watchlist." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWatchlist();
  }, []);

  const parseTags = (raw: string) =>
    raw
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const sym = tickerInput.trim().toUpperCase();
    if (!sym) return;

    setSubmitting(true);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/watchlist`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: sym,
          notes: notesInput.trim() || null,
          tags: parseTags(tagsInput),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.detail || `Could not add $${sym}.` });
        return;
      }
      setTickerInput("");
      setNotesInput("");
      setTagsInput("");
      setBanner({ type: "success", text: `Added $${data.ticker} to your watchlist.` });
      await loadWatchlist();
    } catch {
      setBanner({ type: "error", text: "Network error while adding ticker." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (sym: string) => {
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/watchlist/${sym}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setBanner({ type: "error", text: data.detail || `Failed to remove $${sym}.` });
        return;
      }
      setBanner({ type: "success", text: `Removed $${sym} from watchlist.` });
      setItems((prev) => prev.filter((item) => item.ticker !== sym));
    } catch {
      setBanner({ type: "error", text: `Network error removing $${sym}.` });
    }
  };

  const handleRefresh = async (sym: string) => {
    setRefreshingTicker(sym);
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/lookup/${sym}?force_refresh=true`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.detail || `Refresh failed for $${sym}.` });
        return;
      }
      setBanner({
        type: "success",
        text: `Refreshed $${sym} (Core Intel + ${data.form4_count_fetched ?? 0} Form 4 rows).`,
      });
      await loadWatchlist();
    } catch {
      setBanner({ type: "error", text: `Network error refreshing $${sym}.` });
    } finally {
      setRefreshingTicker(null);
    }
  };

  const startEdit = (item: WatchlistItem) => {
    setEditingTicker(item.ticker);
    setEditNotes(item.notes ?? "");
    setEditTags((item.tags ?? []).join(", "));
  };

  const saveEdit = async (sym: string) => {
    setBanner(null);
    try {
      const res = await fetch(`${API_BASE}/api/watchlist/${sym}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: editNotes.trim() || null,
          tags: parseTags(editTags),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", text: data.detail || `Could not update $${sym}.` });
        return;
      }
      setEditingTicker(null);
      setBanner({ type: "success", text: `Updated notes/tags for $${sym}.` });
      await loadWatchlist();
    } catch {
      setBanner({ type: "error", text: `Network error updating $${sym}.` });
    }
  };

  const riskBadgeClass = (risk: string | null) => {
    switch ((risk || "").toUpperCase()) {
      case "HIGH":
        return "bg-rose-500/15 text-rose-300 border-rose-500/30";
      case "MEDIUM":
        return "bg-amber-500/15 text-amber-300 border-amber-500/30";
      case "LOW":
        return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
      default:
        return "bg-slate-800 text-slate-400 border-slate-700";
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans antialiased">
      <div className="absolute top-0 left-0 right-0 h-[360px] bg-gradient-to-b from-amber-500/5 via-indigo-500/5 to-transparent pointer-events-none blur-[100px]" />
      <Navbar />

      <main className="max-w-7xl mx-auto px-6 py-10 relative">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30 mb-2">
              ★ Personal Monitoring
            </span>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              Watchlist & Quick Research
            </h1>
            <p className="text-slate-400 text-sm mt-1 max-w-2xl">
              Pinned tickers stay refreshed with Core Intel, Form 4 flows, and option scans during daily runs without biasing discovery leaderboards or paper trading.
            </p>
          </div>
          <div className="text-xs text-slate-400 font-semibold">
            {items.length} ticker{items.length === 1 ? "" : "s"} tracked
          </div>
        </div>

        {banner && (
          <div
            className={`mb-6 px-4 py-3 rounded-xl text-sm font-medium border flex items-center justify-between ${
              banner.type === "success"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs opacity-70 hover:opacity-100 cursor-pointer ml-4"
            >
              ✕
            </button>
          </div>
        )}

        {/* Add Ticker Form */}
        <form
          onSubmit={handleAdd}
          className="bg-slate-900/50 border border-slate-800/80 rounded-2xl p-5 mb-8 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
        >
          <div className="md:col-span-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Ticker
            </label>
            <input
              type="text"
              value={tickerInput}
              onChange={(e) => setTickerInput(e.target.value.toUpperCase())}
              placeholder="e.g. COST"
              maxLength={12}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Notes (Optional)
            </label>
            <input
              type="text"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
              placeholder="Thesis, entry level, or catalyst to watch..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-3">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
              Tags (Comma-separated)
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="owned, earnings-watch"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={submitting || !tickerInput.trim()}
              className="w-full px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-sm font-bold transition-colors cursor-pointer"
            >
              {submitting ? "Adding..." : "+ Add Ticker"}
            </button>
          </div>
        </form>

        {/* Watchlist Cards */}
        {loading ? (
          <div className="py-20 text-center text-slate-400 text-sm">Loading watchlist...</div>
        ) : items.length === 0 ? (
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-12 text-center">
            <div className="text-4xl mb-3">★</div>
            <h2 className="text-lg font-bold text-white mb-2">Your watchlist is empty</h2>
            <p className="text-slate-400 text-sm max-w-md mx-auto">
              Add a ticker using the form above, search any symbol in the top navigation bar, or click the <span className="text-amber-300 font-semibold">★ Watch</span> toggle on any Master Report.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {items.map((item) => {
              const isEditing = editingTicker === item.ticker;
              const isRefreshing = refreshingTicker === item.ticker;
              return (
                <div
                  key={item.ticker}
                  className="bg-slate-900/50 border border-slate-800/80 hover:border-slate-700 rounded-2xl p-5 transition-colors flex flex-col gap-4"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          href={`/report/${item.ticker}`}
                          className="text-2xl font-black text-white hover:text-indigo-300 transition-colors"
                        >
                          <span className="text-amber-400 mr-1.5">★</span>${item.ticker}
                        </Link>
                        {item.risk_score && (
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase ${riskBadgeClass(item.risk_score)}`}
                          >
                            {item.risk_score} Risk
                          </span>
                        )}
                        {!item.has_core_intel && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                            Pending Research
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-400 mt-0.5">
                        {item.company_name}
                        {item.sector ? ` • ${item.sector}` : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xl font-black text-white">
                        {item.current_price != null ? `$${item.current_price.toFixed(2)}` : "—"}
                      </div>
                      {item.target_price != null && (
                        <div className="text-xs text-indigo-300 font-semibold">
                          Target ${item.target_price.toFixed(2)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Flow Badges */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-300">
                      Form 4 Filings: <strong className="text-white">{item.form4_count}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-300">
                      Congress Trades: <strong className="text-white">{item.congress_count}</strong>
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-slate-950/70 border border-slate-800 text-slate-400">
                      {item.last_researched_at
                        ? `Researched ${new Date(
                            /[Zz]|[+-]\d{2}:\d{2}$/.test(item.last_researched_at)
                              ? item.last_researched_at
                              : `${item.last_researched_at}Z`
                          ).toLocaleString()}`
                        : "Not researched yet"}
                    </span>
                  </div>

                  {/* Notes & Tags */}
                  {isEditing ? (
                    <div className="space-y-2 pt-2 border-t border-slate-800/80">
                      <input
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Notes..."
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                      <input
                        type="text"
                        value={editTags}
                        onChange={(e) => setEditTags(e.target.value)}
                        placeholder="Tags (comma-separated)..."
                        className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-indigo-500"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => saveEdit(item.ticker)}
                          className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTicker(null)}
                          className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-800/80">
                      {item.notes ? (
                        <p className="text-xs text-slate-300 italic">&ldquo;{item.notes}&rdquo;</p>
                      ) : (
                        <p className="text-xs text-slate-500">No notes yet.</p>
                      )}
                      {item.tags && item.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {item.tags.map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60">
                    <Link
                      href={`/report/${item.ticker}`}
                      className="text-xs font-bold text-indigo-400 hover:text-indigo-300 transition-colors"
                    >
                      Open Master Report &rarr;
                    </Link>
                    <div className="flex items-center gap-2">
                      {!isEditing && (
                        <button
                          type="button"
                          onClick={() => startEdit(item)}
                          className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isRefreshing}
                        onClick={() => handleRefresh(item.ticker)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-600/20 hover:bg-indigo-600/40 text-indigo-300 border border-indigo-500/30 disabled:opacity-50 cursor-pointer"
                      >
                        {isRefreshing ? "Refreshing..." : "Refresh"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(item.ticker)}
                        className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}


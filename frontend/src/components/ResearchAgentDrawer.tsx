"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { API_BASE } from "@/lib/api";

export type ContextSectionKey =
  | "synthesis"
  | "core"
  | "smart_money"
  | "retail"
  | "options"
  | "valuation_news";

export type ContextSectionAvailability = Record<ContextSectionKey, boolean>;

interface ChatMessageItem {
  id: string;
  role: "user" | "model";
  content: string;
  created_at?: string | null;
  sections_included?: string[];
}

interface ResearchAgentDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  ticker: string;
  companyName?: string;
  reportDate?: string | null;
  availability: ContextSectionAvailability;
}

const CONTEXT_OPTIONS: Array<{
  key: ContextSectionKey;
  icon: string;
  label: string;
  shortDesc: string;
}> = [
  { key: "synthesis", icon: "🔮", label: "Synthesis & Archetype", shortDesc: "Archetype, timing edge, diagnosis" },
  { key: "core", icon: "🏢", label: "Core & SEC Filings", shortDesc: "Ground truth, filings, events, risks" },
  { key: "smart_money", icon: "🏛️", label: "Smart Money & Gov", shortDesc: "Form 4 & STOCK Act ledgers" },
  { key: "retail", icon: "💬", label: "Retail Sentiment", shortDesc: "Reddit mentions, hype & verdict" },
  { key: "options", icon: "🐳", label: "Whale Options", shortDesc: "P/C ratio, sweeps & OI spikes" },
  { key: "valuation_news", icon: "📊", label: "Valuation & News", shortDesc: "P/E, 52W range & headlines" },
];

export default function ResearchAgentDrawer({
  isOpen,
  onClose,
  ticker,
  companyName,
  reportDate,
  availability,
}: ResearchAgentDrawerProps) {
  const upperTicker = ticker.toUpperCase();

  const [selectedSections, setSelectedSections] = useState<ContextSectionKey[]>(() =>
    CONTEXT_OPTIONS.filter((opt) => availability[opt.key]).map((opt) => opt.key)
  );
  const [contextExpanded, setContextExpanded] = useState<boolean>(true);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState<string>("");
  const [loadingSession, setLoadingSession] = useState<boolean>(false);
  const [sending, setSending] = useState<boolean>(false);
  const [resetting, setResetting] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  const [agentAvailable, setAgentAvailable] = useState<boolean | null>(null);
  const [agentUrl, setAgentUrl] = useState<string>("http://localhost:8001");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSentSignature, setLastSentSignature] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Sync default checked sections whenever ticker or availability changes
  useEffect(() => {
    const defaults = CONTEXT_OPTIONS.filter((opt) => availability[opt.key]).map((opt) => opt.key);
    setSelectedSections(defaults);
  }, [
    upperTicker,
    availability.synthesis,
    availability.core,
    availability.smart_money,
    availability.retail,
    availability.options,
    availability.valuation_news,
  ]);

  const currentContextSignature = useMemo(() => {
    const sorted = [...selectedSections].sort().join(",");
    return `${upperTicker}|${reportDate || "latest"}|${sorted}`;
  }, [selectedSections, upperTicker, reportDate]);

  const contextWillSync =
    selectedSections.length > 0 && lastSentSignature !== currentContextSignature;

  // Elapsed timer while researching
  useEffect(() => {
    if (!sending) {
      setElapsedSec(0);
      return;
    }
    const interval = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [sending]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, sending, isOpen]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const storageKey = `stockpicker-agent-ctx:${upperTicker}`;

  const readStoredSignature = (): string | null => {
    try {
      return typeof window !== "undefined" ? window.sessionStorage.getItem(storageKey) : null;
    } catch {
      return null;
    }
  };

  const writeStoredSignature = (sig: string | null) => {
    try {
      if (typeof window === "undefined") return;
      if (sig) {
        window.sessionStorage.setItem(storageKey, sig);
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Ignore storage quota / private mode errors
    }
  };

  const checkHealthAndLoadSession = async () => {
    setLoadingSession(true);
    setErrorMsg(null);
    try {
      const [healthRes, sessionRes] = await Promise.all([
        fetch(`${API_BASE}/api/agent/health`),
        fetch(`${API_BASE}/api/agent/sessions/${encodeURIComponent(upperTicker)}`),
      ]);

      if (healthRes.ok) {
        const h = await healthRes.json();
        setAgentAvailable(Boolean(h.available));
        if (h.url) setAgentUrl(h.url);
      } else {
        setAgentAvailable(false);
      }

      if (sessionRes.ok) {
        const s = await sessionRes.json();
        const loaded: ChatMessageItem[] = (s.messages || []).map(
          (m: { role: string; content: string; created_at?: string | null }, idx: number) => ({
            id: `hist-${idx}-${m.created_at || idx}`,
            role: m.role === "user" ? "user" : "model",
            content: m.content,
            created_at: m.created_at,
          })
        );
        setMessages(loaded);
        if (loaded.length > 0) {
          // Compare against last synced context signature in this browser session.
          // If the user switched dates (e.g. latest <-> historical) or started a new tab,
          // storedSig won't match currentContextSignature, so the next turn re-syncs context.
          const storedSig = readStoredSignature();
          setLastSentSignature(storedSig);
          setContextExpanded(false);
        } else {
          writeStoredSignature(null);
          setLastSentSignature(null);
          setContextExpanded(true);
        }
      }
    } catch {
      setAgentAvailable(false);
    } finally {
      setLoadingSession(false);
    }
  };

  // Load health & resumable history when drawer opens, ticker changes, or reportDate changes
  useEffect(() => {
    if (!isOpen) return;
    checkHealthAndLoadSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, upperTicker, reportDate]);

  const toggleSection = (key: ContextSectionKey) => {
    if (!availability[key]) return;
    setSelectedSections((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const selectAllAvailable = () => {
    setSelectedSections(CONTEXT_OPTIONS.filter((opt) => availability[opt.key]).map((opt) => opt.key));
  };

  const clearAllSections = () => {
    setSelectedSections([]);
  };

  const handleResetChat = async () => {
    if (resetting || sending) return;
    setResetting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/agent/sessions/${encodeURIComponent(upperTicker)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || "Failed to reset chat session");
      }
      setMessages([]);
      writeStoredSignature(null);
      setLastSentSignature(null);
      setContextExpanded(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to reset session");
    } finally {
      setResetting(false);
    }
  };

  const handleSend = async (overrideMessage?: string) => {
    const trimmed = (overrideMessage ?? input).trim();
    if (!trimmed || sending) return;

    const shouldIncludeContext =
      selectedSections.length > 0 && lastSentSignature !== currentContextSignature;
    const signatureForTurn = currentContextSignature;

    const userMsg: ChatMessageItem = {
      id: `user-${Date.now()}`,
      role: "user",
      content: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!overrideMessage) setInput("");
    setSending(true);
    setErrorMsg(null);
    setContextExpanded(false);

    try {
      const res = await fetch(`${API_BASE}/api/agent/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker: upperTicker,
          message: trimmed,
          context_sections: selectedSections,
          date: reportDate || null,
          include_context: shouldIncludeContext,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 503) setAgentAvailable(false);
        throw new Error(errBody.detail || `Agent request failed (HTTP ${res.status})`);
      }

      const data = await res.json();
      setAgentAvailable(true);
      if (shouldIncludeContext) {
        writeStoredSignature(signatureForTurn);
        setLastSentSignature(signatureForTurn);
      }

      const botMsg: ChatMessageItem = {
        id: `model-${Date.now()}`,
        role: "model",
        content: data.response || "No response received from agent.",
        sections_included: data.context_injected ? data.sections_included : undefined,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to contact Research Agent");
    } finally {
      setSending(false);
    }
  };

  const starterPrompts = [
    `Verify recent catalysts & latest news for $${upperTicker} via web search`,
    `Stress-test the bull and bear case for $${upperTicker} using the attached intel`,
    `Compare insider, Congressional, and whale options alignment for $${upperTicker}`,
    `What are the biggest upcoming risks or red flags for $${upperTicker}?`,
  ];

  const availableCount = CONTEXT_OPTIONS.filter((opt) => availability[opt.key]).length;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs transition-opacity"
        aria-hidden="true"
      />

      {/* Slide-over Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Research Agent for $${upperTicker}`}
        className="relative z-10 w-full max-w-xl h-full bg-slate-950 border-l border-slate-800/90 shadow-2xl shadow-black/60 flex flex-col"
      >
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-800/80 bg-slate-900/60 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-base text-white shadow-lg shadow-indigo-500/20 shrink-0">
              🤖
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-white truncate">
                  Research Agent &bull; ${upperTicker}
                </h2>
                {agentAvailable === true && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Online
                  </span>
                )}
                {agentAvailable === false && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/10 text-rose-400 border border-rose-500/20 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
                    Offline
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {companyName ? `${companyName} • ` : ""}Powered by Agent Router (Web Search + Financial Analyst)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetChat}
              disabled={resetting || sending || messages.length === 0}
              title="Clear resumable chat session for this ticker"
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-slate-700/80 transition-colors disabled:opacity-40 cursor-pointer"
            >
              {resetting ? "Resetting..." : "Reset Chat"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Research Agent Drawer"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Collapsible Context Selector */}
        <div className="border-b border-slate-800/80 bg-slate-900/40 shrink-0">
          <button
            type="button"
            onClick={() => setContextExpanded((prev) => !prev)}
            className="w-full px-5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-900/60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-300">
                Context Attached ({selectedSections.length}/{availableCount})
              </span>
              {reportDate && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  📅 {reportDate}
                </span>
              )}
              {contextWillSync && messages.length > 0 && (
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                  Updated — syncs next turn
                </span>
              )}
            </div>
            <span className="text-xs text-slate-400 font-bold">
              {contextExpanded ? "Hide ▲" : "Configure ▼"}
            </span>
          </button>

          {contextExpanded && (
            <div className="px-5 pb-3.5 pt-1 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Toggle which Master Report sections are shared with the agent:</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={selectAllAvailable}
                    className="text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer"
                  >
                    All
                  </button>
                  <span className="text-slate-700">|</span>
                  <button
                    type="button"
                    onClick={clearAllSections}
                    className="text-slate-400 hover:text-slate-200 font-semibold cursor-pointer"
                  >
                    None
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CONTEXT_OPTIONS.map((opt) => {
                  const isAvailable = availability[opt.key];
                  const isChecked = isAvailable && selectedSections.includes(opt.key);
                  return (
                    <label
                      key={opt.key}
                      className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs transition-all ${
                        !isAvailable
                          ? "bg-slate-950/30 border-slate-800/40 opacity-45 cursor-not-allowed"
                          : isChecked
                          ? "bg-indigo-500/10 border-indigo-500/40 text-white cursor-pointer"
                          : "bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700 cursor-pointer"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!isAvailable}
                        onChange={() => toggleSection(opt.key)}
                        className="mt-0.5 rounded border-slate-600 bg-slate-900 text-indigo-500 focus:ring-indigo-500 cursor-pointer disabled:cursor-not-allowed"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-xs flex items-center gap-1 truncate">
                            <span>{opt.icon}</span> {opt.label}
                          </span>
                          {!isAvailable && (
                            <span className="text-[9px] uppercase font-bold text-slate-500 shrink-0">
                              No data
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 block truncate">
                          {opt.shortDesc}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Offline / Error Banner */}
        {agentAvailable === false && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-3 shrink-0">
            <div>
              <strong className="block text-rose-200">Agent Router Offline</strong>
              <span className="text-[11px] text-rose-300/80">
                Could not reach {agentUrl}. Start the agent-router service to enable research chat.
              </span>
            </div>
            <button
              type="button"
              onClick={checkHealthAndLoadSession}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/30 shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {errorMsg && agentAvailable !== false && (
          <div className="mx-5 mt-3 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center justify-between gap-3 shrink-0">
            <span className="leading-snug">{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[10px] uppercase font-bold text-rose-200 hover:text-white shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Chat Messages Feed */}
        <div
          style={{ scrollbarWidth: "thin", scrollbarColor: "#334155 #0f172a" }}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-slate-950 [&::-webkit-scrollbar-thumb]:bg-slate-800 hover:[&::-webkit-scrollbar-thumb]:bg-slate-700 [&::-webkit-scrollbar-thumb]:rounded-full"
        >
          {loadingSession ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-slate-400">
              <div className="w-6 h-6 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs">Loading resumable session for ${upperTicker}...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="py-6 space-y-5">
              <div className="p-4 rounded-2xl bg-slate-900/50 border border-slate-800/80 text-center space-y-1.5">
                <span className="text-2xl block">🔍</span>
                <h3 className="text-sm font-bold text-white">
                  Ask anything about ${upperTicker}
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed max-w-sm mx-auto">
                  Your selected report sections will be sent as structured context. The Agent Router can run live web research and financial analysis on top of it.
                </p>
              </div>

              <div className="space-y-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                  Quick Research Prompts
                </span>
                <div className="grid grid-cols-1 gap-2">
                  {starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending || agentAvailable === false}
                      onClick={() => handleSend(prompt)}
                      className="text-left px-3.5 py-2.5 rounded-xl text-xs font-medium text-slate-200 bg-slate-900/60 hover:bg-indigo-500/15 border border-slate-800 hover:border-indigo-500/40 transition-all disabled:opacity-40 cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
              >
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 px-1">
                  {msg.role === "user" ? "You" : "🤖 Research Agent"}
                </span>
                <div
                  className={`max-w-[92%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    msg.role === "user"
                      ? "bg-indigo-600/25 border border-indigo-500/40 text-slate-100 whitespace-pre-wrap"
                      : "bg-slate-900/80 border border-slate-800 text-slate-200"
                  }`}
                >
                  {msg.role === "user" ? (
                    msg.content
                  ) : (
                    <div className="space-y-2 break-words">
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          h1: ({ children }) => (
                            <h1 className="text-sm font-black text-white mt-3 mb-1.5 border-b border-slate-800 pb-1">
                              {children}
                            </h1>
                          ),
                          h2: ({ children }) => (
                            <h2 className="text-xs font-black text-indigo-300 uppercase tracking-wider mt-3 mb-1">
                              {children}
                            </h2>
                          ),
                          h3: ({ children }) => (
                            <h3 className="text-xs font-bold text-white mt-2.5 mb-1">
                              {children}
                            </h3>
                          ),
                          p: ({ children }) => (
                            <p className="text-xs text-slate-200 leading-relaxed mb-2 last:mb-0">
                              {children}
                            </p>
                          ),
                          ul: ({ children }) => (
                            <ul className="list-disc pl-4 space-y-1 my-1.5 text-slate-200">
                              {children}
                            </ul>
                          ),
                          ol: ({ children }) => (
                            <ol className="list-decimal pl-4 space-y-1 my-1.5 text-slate-200">
                              {children}
                            </ol>
                          ),
                          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                          strong: ({ children }) => (
                            <strong className="font-bold text-white">{children}</strong>
                          ),
                          a: ({ href, children }) => (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-indigo-400 hover:text-indigo-300 underline underline-offset-2"
                            >
                              {children}
                            </a>
                          ),
                          blockquote: ({ children }) => (
                            <blockquote className="border-l-2 border-indigo-500/60 pl-3 py-0.5 my-2 text-slate-300 italic bg-slate-950/50 rounded-r-lg">
                              {children}
                            </blockquote>
                          ),
                          code: ({ children, className }) => {
                            const isBlock = Boolean(className);
                            return isBlock ? (
                              <code className="block bg-slate-950 border border-slate-800 rounded-lg p-2.5 font-mono text-[11px] text-indigo-200 overflow-x-auto my-2">
                                {children}
                              </code>
                            ) : (
                              <code className="bg-slate-950 border border-slate-800 rounded px-1 py-0.5 font-mono text-[11px] text-indigo-300">
                                {children}
                              </code>
                            );
                          },
                          table: ({ children }) => (
                            <div className="overflow-x-auto my-2 rounded-lg border border-slate-800">
                              <table className="w-full text-left text-[11px] border-collapse">
                                {children}
                              </table>
                            </div>
                          ),
                          thead: ({ children }) => (
                            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800">
                              {children}
                            </thead>
                          ),
                          th: ({ children }) => (
                            <th className="py-1.5 px-2.5 whitespace-nowrap">{children}</th>
                          ),
                          td: ({ children }) => (
                            <td className="py-1.5 px-2.5 border-t border-slate-800/60 text-slate-300">
                              {children}
                            </td>
                          ),
                        }}
                      >
                        {msg.content}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>

                {msg.sections_included && msg.sections_included.length > 0 && (
                  <span className="text-[10px] text-indigo-400/80 mt-1 px-1">
                    ✓ Grounded with {msg.sections_included.length} report section
                    {msg.sections_included.length === 1 ? "" : "s"}
                  </span>
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex flex-col items-start">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1 px-1">
                🤖 Research Agent
              </span>
              <div className="rounded-2xl px-4 py-3 bg-slate-900/80 border border-indigo-500/30 text-xs text-slate-300 flex items-center gap-3">
                <div className="w-4 h-4 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin shrink-0" />
                <div>
                  <span className="font-semibold text-indigo-300">
                    Researching ${upperTicker}...
                  </span>
                  <span className="text-[11px] text-slate-400 block">
                    Coordinating web search & financial workers ({elapsedSec}s)
                  </span>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Composer */}
        <div className="p-4 border-t border-slate-800/80 bg-slate-900/60 shrink-0">
          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              disabled={sending || agentAvailable === false}
              placeholder={
                agentAvailable === false
                  ? "Start agent-router on :8001 to chat..."
                  : `Ask a research question about $${upperTicker}... (Enter to send)`
              }
              className="flex-1 resize-none bg-slate-950 border border-slate-700/80 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => handleSend()}
              disabled={sending || !input.trim() || agentAvailable === false}
              className="px-4 py-2.5 h-[56px] rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/20 transition-all disabled:opacity-40 cursor-pointer shrink-0 active:scale-95"
            >
              {sending ? "..." : "Send"}
            </button>
          </div>
          <div className="flex items-center justify-between mt-2 text-[10px] text-slate-500">
            <span>Session: stockpicker-{upperTicker} (resumable)</span>
            <span>Shift+Enter for new line</span>
          </div>
        </div>
      </aside>
    </div>
  );
}


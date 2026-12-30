"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const DISCOVERY_ITEMS = [
  { label: "Retail Momentum", href: "/", description: "Trending Reddit chatter & sentiment" },
  { label: "Smart Money & Gov", href: "/smart-money", description: "Form 4 clusters & STOCK Act trades" },
  { label: "Synthesis Matrix", href: "/synthesis", description: "3-way archetype triangulation" },
];

const NAV_ITEMS = [
  { label: "Historical Reports", href: "/stats" },
  { label: "Ticker Analytics", href: "/analytics" },
  { label: "Model Calibration", href: "/calibration" },
  { label: "Paper Portfolio", href: "/portfolio" },
  { label: "★ Watchlist", href: "/watchlist" },
];

export default function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [discoveryOpen, setDiscoveryOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isDiscoveryItemActive = (href: string) =>
    href === "/"
      ? pathname === "/" || pathname?.startsWith("/retail")
      : Boolean(pathname?.startsWith(href));

  const isDiscoveryActive = DISCOVERY_ITEMS.some((item) => isDiscoveryItemActive(item.href));

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDiscoveryOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    setDiscoveryOpen(false);
  }, [pathname]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = searchQuery.trim().toUpperCase().replace(/[^A-Z0-9.\-]/g, "");
    if (!cleaned) return;
    setSearchQuery("");
    router.push(`/report/${cleaned}`);
  };

  return (
    <header className="sticky top-0 z-50 backdrop-blur-md bg-slate-950/80 border-b border-slate-800/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 group shrink-0">
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center font-bold text-white shadow-lg shadow-indigo-500/20 group-hover:scale-105 transition-transform">
            📈
          </span>
          <span className="font-extrabold text-base sm:text-lg bg-clip-text text-transparent bg-gradient-to-r from-indigo-200 via-slate-100 to-indigo-200 hidden lg:inline">
            Antigravity <span className="text-indigo-400">StockPicker</span>
          </span>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-2">
          {/* Discovery Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDiscoveryOpen((open) => !open)}
              aria-expanded={discoveryOpen}
              aria-haspopup="menu"
              className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap px-3 py-1.5 rounded-lg cursor-pointer ${
                isDiscoveryActive || discoveryOpen
                  ? "text-indigo-300 bg-indigo-500/15 font-bold shadow-sm"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/60"
              }`}
            >
              <span>Discovery</span>
              <svg
                className={`w-3.5 h-3.5 transition-transform ${discoveryOpen ? "rotate-180" : ""}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.5}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {discoveryOpen && (
              <div
                role="menu"
                className="absolute left-0 mt-2 w-64 rounded-xl bg-slate-900 border border-slate-700/80 shadow-2xl shadow-black/60 p-1.5 z-50 backdrop-blur-xl"
              >
                {DISCOVERY_ITEMS.map((item) => {
                  const active = isDiscoveryItemActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      onClick={() => setDiscoveryOpen(false)}
                      className={`block rounded-lg px-3 py-2 transition-colors ${
                        active
                          ? "bg-indigo-500/15 text-indigo-300"
                          : "text-slate-200 hover:bg-slate-800/80"
                      }`}
                    >
                      <div className="text-xs font-bold flex items-center justify-between">
                        <span>{item.label}</span>
                        {active && <span className="text-[10px] text-indigo-400">Active</span>}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{item.description}</div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {NAV_ITEMS.map((item) => {
            const isActive = pathname?.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`text-xs sm:text-sm font-semibold transition-all whitespace-nowrap px-3 py-1.5 rounded-lg ${
                  isActive
                    ? "text-indigo-300 bg-indigo-500/15 font-bold shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/60"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <form onSubmit={handleSearch} className="shrink-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value.toUpperCase())}
            placeholder="Lookup ticker..."
            aria-label="Lookup ticker"
            maxLength={12}
            className="w-28 focus:w-40 transition-all px-3 py-1.5 rounded-lg bg-slate-900/80 border border-slate-700/80 text-xs font-semibold text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </form>
      </div>
    </header>
  );
}

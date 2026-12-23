"use client";

import { useEffect, useMemo, useState } from "react";
import { HistoryPoint } from "./PriceTrajectoryChart";
import PaginationControls from "./PaginationControls";

const PAGE_SIZE = 6;

interface ActionableInsightsLogProps {
  data: HistoryPoint[];
}

export default function ActionableInsightsLog({ data }: ActionableInsightsLogProps) {
  const [currentPage, setCurrentPage] = useState<number>(1);
  const ticker = data[0]?.ticker ?? "";

  useEffect(() => {
    setCurrentPage(1);
  }, [ticker, data.length]);

  const sortedItems = useMemo(
    () =>
      data
        .map((item, idx) => ({ item, runNumber: idx + 1 }))
        .sort((a, b) => new Date(b.item.date).getTime() - new Date(a.item.date).getTime()),
    [data]
  );
  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedItems = sortedItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <div className="bg-slate-900/40 border border-slate-800/80 rounded-2xl p-6 backdrop-blur-sm shadow-xl">
      <div className="mb-6">
        <h3 className="text-lg font-black text-white">Actionable Insights & Catalysts Log</h3>
        <p className="text-xs text-slate-400">
          Reverse-chronological record of key watchpoints, earnings metrics, and operational disclosures
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {paginatedItems.map(({ item, runNumber }, idx) => {
          const dateStr = item.date.split("T")[0];
          return (
            <div
              key={`${item.id}-${item.date || idx}-${idx}`}
              className="bg-slate-950/50 border border-slate-800/70 rounded-xl p-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-mono font-bold text-indigo-400">📅 {dateStr}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-400 font-semibold">
                    Run #{runNumber}
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed font-medium mb-3">
                  &ldquo;{item.reconciliation_actionable_insight}&rdquo;
                </p>
              </div>

              <div className="pt-2 border-t border-slate-900 text-[11px] text-slate-500">
                Ground Truth: {item.ground_truth_status}
              </div>
            </div>
          );
        })}
      </div>

      <PaginationControls
        currentPage={safePage}
        totalItems={sortedItems.length}
        pageSize={PAGE_SIZE}
        onPageChange={setCurrentPage}
      />
    </div>
  );
}


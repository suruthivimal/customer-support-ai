"use client";

interface PaginationBarProps {
  page: number;
  pageSize: number;
  itemCount: number;
  hasNext: boolean;
  loading?: boolean;
  label?: string;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

export function PaginationBar({
  page,
  pageSize,
  itemCount,
  hasNext,
  loading = false,
  label = "items",
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const start = itemCount === 0 ? 0 : page * pageSize + 1;
  const end = page * pageSize + itemCount;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/60 px-6 py-3.5 text-xs text-slate-600">
      <div className="flex items-center gap-3">
        <span>
          {itemCount === 0
            ? `Showing 0 ${label}`
            : `Showing ${start}–${end} ${label} (Page ${page + 1})`}
        </span>

        <label className="inline-flex items-center gap-1.5">
          <span className="text-slate-500">Per page</span>
          <select
            value={pageSize}
            disabled={loading}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 outline-none focus:border-indigo-500 disabled:opacity-50"
          >
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
        </label>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={loading || page === 0}
          onClick={() => onPageChange(Math.max(0, page - 1))}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Previous
        </button>

        <button
          type="button"
          disabled={loading || !hasNext}
          onClick={() => onPageChange(page + 1)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Next
        </button>
      </div>
    </div>
  );
}

import React from 'react';

interface BarItem {
  label: string;
  total: number;
  secondary?: number;
}

export const HorizontalBarChart: React.FC<{
  title: string;
  items: BarItem[];
  primaryLabel?: string;
  secondaryLabel?: string;
}> = ({title, items, primaryLabel = 'Total', secondaryLabel = 'Resolved'}) => {
  const max = Math.max(1, ...items.map((i) => i.total));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <div className="flex items-center gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0F2744]" />
            {primaryLabel}
          </span>
          {items.some((i) => typeof i.secondary === 'number') && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#0D9488]" />
              {secondaryLabel}
            </span>
          )}
        </div>
      </div>

      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">No records available yet.</p>
      ) : (
        <div className="mt-4 space-y-3.5">
          {items.map((item) => {
            const pct = Math.round((item.total / max) * 100);
            const secPct =
              typeof item.secondary === 'number' ? Math.round((item.secondary / max) * 100) : 0;
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 truncate pr-3">{item.label}</span>
                  <span className="font-mono tabular-nums text-slate-600 shrink-0">
                    {item.total}
                    {typeof item.secondary === 'number' ? ` · ${item.secondary} resolved` : ''}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-md bg-slate-100 overflow-hidden relative">
                  <div
                    className="h-full bg-[#0F2744] rounded-md transition-all duration-300"
                    style={{width: `${pct}%`}}
                  />
                  {secPct > 0 && (
                    <div
                      className="h-full bg-[#0D9488] rounded-md absolute top-0 left-0 transition-all duration-300"
                      style={{width: `${secPct}%`}}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

interface TrendPoint {
  month: string;
  complaints: number;
  resolved: number;
}

export const MonthlyTrendChart: React.FC<{title: string; points: TrendPoint[]}> = ({title, points}) => {
  const maxVal = Math.max(2, ...points.map((p) => p.complaints));

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <div className="flex items-center gap-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0F2744]" />
            Reported
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#0D9488]" />
            Resolved
          </span>
        </div>
      </div>

      {points.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">Insufficient monthly data.</p>
      ) : (
        <div className="mt-5 flex items-end gap-4 h-44 pt-4">
          {points.map((pt) => {
            const hTotal = Math.max(10, Math.round((pt.complaints / maxVal) * 120));
            const hRes = Math.max(pt.resolved > 0 ? 8 : 0, Math.round((pt.resolved / maxVal) * 120));
            return (
              <div key={pt.month} className="flex-1 flex flex-col items-center gap-2">
                <div className="flex items-end gap-1.5 h-32">
                  <div
                    className="w-5 rounded-t bg-[#0F2744] transition-all duration-300"
                    style={{height: `${hTotal}px`}}
                    title={`Reported: ${pt.complaints}`}
                  />
                  <div
                    className="w-5 rounded-t bg-[#0D9488] transition-all duration-300"
                    style={{height: `${hRes}px`}}
                    title={`Resolved: ${pt.resolved}`}
                  />
                </div>
                <div className="text-center">
                  <div className="text-[11px] font-mono tabular-nums text-slate-700">
                    {pt.complaints}/{pt.resolved}
                  </div>
                  <div className="text-[11px] text-slate-500">{pt.month}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

import {Building2, CalendarCheck, FileText, Search, Users, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {apiFetch} from '../utils/api';

interface SearchResults {
  complaints: Array<{id: string; reference_id: string; title: string; category: string; locality: string; status: string}>;
  issues: Array<{id: string; title: string; category: string; locality: string; priority: string}>;
  organisations: Array<{id: string; name: string; type: string; locality: string; verified_status: string}>;
  activities: Array<{id: string; title: string; locality: string; category: string; status: string}>;
  groups: Array<{id: string; name: string; locality: string; category: string; member_count: number}>;
}

export const GlobalSearchModal: React.FC<{
  open: boolean;
  initialQuery: string;
  onClose: () => void;
  onSelectComplaint: (id: string) => void;
  onNavigate: (tab: string) => void;
}> = ({open, initialQuery, onClose, onSelectComplaint, onNavigate}) => {
  const [query, setQuery] = useState(initialQuery);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(async () => {
      if (!query.trim()) {
        setResults(null);
        return;
      }
      setLoading(true);
      try {
        const res = await apiFetch<SearchResults>(`/api/search?q=${encodeURIComponent(query.trim())}`);
        setResults(res);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 p-4 pt-16">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search complaint ID (CS-2026-...), locality, issue, group, or activity..."
            className="flex-1 text-sm text-slate-900 focus:outline-none"
          />
          <button type="button" onClick={onClose} className="p-1 text-slate-500 hover:text-slate-900">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-4 space-y-4">
          {loading && <p className="text-xs text-slate-500">Searching across CivicSaathi database...</p>}
          {!loading && !results && (
            <p className="text-xs text-slate-500">
              Try searching for <span className="font-mono">CS-2026-1001</span>, <span className="font-mono">Adyar</span>,{' '}
              <span className="font-mono">Water</span>, or <span className="font-mono">Mylapore</span>.
            </p>
          )}
          {results && (
            <>
              {results.complaints.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" /> Complaints
                  </div>
                  {results.complaints.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        onSelectComplaint(c.id);
                        onClose();
                      }}
                      className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50 text-xs"
                    >
                      <span className="font-mono font-semibold text-[#0F2744]">{c.reference_id}</span> · {c.title} ·{' '}
                      <span className="text-slate-500">
                        {c.locality} · {c.status}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.issues.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" /> Community Issues
                  </div>
                  {results.issues.map((i) => (
                    <button
                      key={i.id}
                      type="button"
                      onClick={() => {
                        onNavigate('community');
                        onClose();
                      }}
                      className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50 text-xs"
                    >
                      <strong>{i.title}</strong> · {i.locality} · {i.priority}
                    </button>
                  ))}
                </div>
              )}

              {results.organisations.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5" /> Organisations
                  </div>
                  {results.organisations.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => {
                        onNavigate('volunteers');
                        onClose();
                      }}
                      className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50 text-xs"
                    >
                      <strong>{o.name}</strong> · {o.type} · {o.locality}
                    </button>
                  ))}
                </div>
              )}

              {results.activities.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-slate-500 flex items-center gap-1.5">
                    <CalendarCheck className="h-3.5 w-3.5" /> Volunteer Activities
                  </div>
                  {results.activities.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        onNavigate('volunteers');
                        onClose();
                      }}
                      className="w-full text-left rounded-lg border border-slate-200 px-3 py-2 hover:bg-slate-50 text-xs"
                    >
                      <strong>{a.title}</strong> · {a.locality} · {a.status}
                    </button>
                  ))}
                </div>
              )}

              {results.complaints.length === 0 &&
                results.issues.length === 0 &&
                results.organisations.length === 0 &&
                results.activities.length === 0 &&
                results.groups.length === 0 && (
                  <p className="text-xs text-slate-500 text-center py-6">No matching civic records found.</p>
                )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

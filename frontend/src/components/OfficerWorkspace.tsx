import {Search, Wrench} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {CATEGORIES, DICTIONARY, LOCALITIES, tStatus} from '../i18n/translations';
import type {Complaint, UserProfile} from '../types/civic';
import {apiFetch, formatDateTime} from '../utils/api';

export const OfficerWorkspace: React.FC<{
  user: UserProfile;
  lang: 'en' | 'ta';
  onOpenComplaint: (id: string) => void;
}> = ({user, lang, onOpenComplaint}) => {
  const t = DICTIONARY[lang];
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [q, setQ] = useState('');
  const [locality, setLocality] = useState('All');
  const [status, setStatus] = useState('All');
  const [urgency, setUrgency] = useState('All');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);

  const loadAssigned = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({scope: 'department'});
      if (q.trim()) params.set('q', q.trim());
      if (locality !== 'All') params.set('locality', locality);
      if (status !== 'All') params.set('status', status);
      if (urgency !== 'All') params.set('urgency', urgency);
      if (category !== 'All') params.set('category', category);

      const res = await apiFetch<{complaints: Complaint[]}>(`/api/complaints?${params.toString()}`);
      setComplaints(res.complaints || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAssigned();
  }, [user.id, locality, status, urgency, category]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Wrench className="h-5 w-5 text-teal-700" />
            {t.nav.officer}
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Scoped strictly to <strong>{user.department_name || 'Your Department'}</strong> · Role-based access verified server-side.
          </p>
        </div>
        <div className="font-mono text-xs text-slate-600 tabular-nums border border-slate-200 bg-white px-3 py-1.5 rounded-lg">
          Department Queue: {complaints.length} records
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="lg:col-span-2 flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && loadAssigned()}
            placeholder="Search CS-2026-... or keyword"
            className="w-full text-xs focus:outline-none"
          />
        </div>
        <select value={locality} onChange={(e) => setLocality(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white">
          <option value="All">All Localities</option>
          {LOCALITIES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white">
          <option value="All">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select value={urgency} onChange={(e) => setUrgency(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white">
          <option value="All">All Urgency</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs bg-white">
          <option value="All">All Statuses</option>
          {[
            'Submitted',
            'Under Review',
            'Acknowledged',
            'Assigned to Department',
            'In Progress',
            'Citizen Verification',
            'Resolved',
            'Reopened',
          ].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Department Queue Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">{t.common.loading}</div>
        ) : complaints.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No complaints matching current filters in {user.department_name}.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Ref ID</th>
                  <th className="py-3 px-4 font-semibold">Complaint &amp; AI Insight</th>
                  <th className="py-3 px-4 font-semibold">Locality</th>
                  <th className="py-3 px-4 font-semibold">Impact</th>
                  <th className="py-3 px-4 font-semibold">Urgency</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {complaints.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono font-semibold text-[#0F2744] whitespace-nowrap">
                      {c.reference_id}
                    </td>
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-semibold text-slate-900">{c.title}</div>
                      <div className="text-slate-500 truncate">{c.ai_summary || c.description}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{c.locality}</td>
                    <td className="py-3 px-4 font-mono tabular-nums text-slate-700">
                      {c.community_support_count || 1} citizen(s)
                    </td>
                    <td className="py-3 px-4 font-semibold">
                      <span className={c.urgency === 'Critical' || c.urgency === 'High' ? 'text-red-700' : 'text-slate-700'}>
                        {c.urgency}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{tStatus(lang, c.status)}</span>
                      <div className="text-[11px] font-mono text-slate-400">{formatDateTime(c.updated_at, lang)}</div>
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenComplaint(c.id)}
                        className="rounded-lg bg-[#0F2744] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        Inspect / Upload Proof
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

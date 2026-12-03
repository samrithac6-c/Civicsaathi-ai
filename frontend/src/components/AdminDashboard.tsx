import {Check, Download, ShieldAlert, ShieldCheck, UserPlus, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {DICTIONARY} from '../i18n/translations';
import type {Complaint, Department, Organisation, UserProfile} from '../types/civic';
import {apiFetch, getAuthToken, safeAssetUrl} from '../utils/api';
import {HorizontalBarChart} from './Charts';

interface AdminOverviewData {
  kpis: {
    total_complaints: number;
    pending_complaints: number;
    high_priority_complaints: number;
    assigned_complaints: number;
    resolved_complaints: number;
    reopened_complaints: number;
    active_groups: number;
    registered_organisations: number;
    volunteer_activities: number;
  };
  departmentPerformance: Array<{
    id: string;
    name: string;
    sla_hours: number;
    total: number;
    resolved: number;
    reopened: number;
    active: number;
  }>;
  duplicateQueue: Array<{
    id: string;
    primary_ref: string;
    primary_title: string;
    duplicate_ref: string;
    duplicate_title: string;
    similarity_score: number;
    reason: string;
    status: string;
  }>;
  evidenceQueue: Array<{
    id: string;
    complaint_id: string;
    reference_id: string;
    complaint_title: string;
    file_url: string;
    ai_authenticity_label: string;
    ai_confidence: number;
    ai_explanation: string;
    admin_reviewed: number;
  }>;
  officers: Array<{
    id: string;
    email: string;
    full_name: string;
    department_name: string;
    locality: string;
    is_demo: number;
  }>;
  moderationQueue: Array<{
    id: string;
    target_type: string;
    target_id: string;
    reason: string;
    reporter_name: string;
    status: string;
  }>;
}

export const AdminDashboard: React.FC<{
  user: UserProfile;
  departments: Department[];
  complaints: Complaint[];
  lang: 'en' | 'ta';
  onOpenComplaint: (id: string) => void;
  onRefresh: () => void;
}> = ({departments, complaints, lang, onOpenComplaint, onRefresh}) => {
  const t = DICTIONARY[lang];
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [tab, setTab] = useState<'overview' | 'duplicates' | 'evidence' | 'orgs' | 'officers' | 'moderation'>('overview');

  const [offName, setOffName] = useState('');
  const [offEmail, setOffEmail] = useState('');
  const [offDept, setOffDept] = useState(departments[0]?.id || 'dept-roads');
  const [offLocality, setOffLocality] = useState('Adyar');
  const [offPassword, setOffPassword] = useState('');
  const [msg, setMsg] = useState('');

  const loadAdmin = async () => {
    const [ov, orgRes] = await Promise.all([
      apiFetch<AdminOverviewData>('/api/admin/overview'),
      apiFetch<{organisations: Organisation[]}>('/api/organisations'),
    ]);
    setData(ov);
    setOrganisations(orgRes.organisations || []);
  };

  useEffect(() => {
    loadAdmin();
  }, []);

  const handleDuplicateDecision = async (id: string, decision: 'confirmed' | 'rejected') => {
    await apiFetch(`/api/admin/duplicates/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({decision}),
    });
    setMsg(`Duplicate link ${decision}.`);
    await loadAdmin();
    onRefresh();
  };

  const handleEvidenceReview = async (id: string, label: string) => {
    await apiFetch(`/api/admin/evidence/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({label, note: `Reviewed by Central Admin (${label})`}),
    });
    setMsg('Evidence review status saved.');
    await loadAdmin();
  };

  const handleOrgVerify = async (id: string, status: 'verified' | 'rejected') => {
    await apiFetch(`/api/admin/organisations/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({status, adminNotes: `Updated to ${status} by Central Admin`}),
    });
    setMsg(`Organisation marked ${status}.`);
    await loadAdmin();
  };

  const handleAddOfficer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/officers', {
        method: 'POST',
        body: JSON.stringify({
          fullName: offName,
          email: offEmail,
          departmentId: offDept,
          locality: offLocality,
          password: offPassword,
        }),
      });
      setOffName('');
      setOffEmail('');
      setOffPassword('');
      setMsg('Department Officer account created.');
      await loadAdmin();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to add officer');
    }
  };

  const handleModeration = async (id: string, status: 'resolved' | 'dismissed') => {
    await apiFetch(`/api/admin/moderation/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({status, resolutionNote: `Marked ${status} by Central Admin`}),
    });
    await loadAdmin();
  };

  const handleExportCsv = async () => {
    const token = getAuthToken();
    const res = await fetch('/api/admin/export-csv', {
      headers: token ? {Authorization: `Bearer ${token}`} : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'civicsaathi-analytics.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  if (!data) {
    return <div className="py-12 text-center text-sm text-slate-500">{t.common.loading}</div>;
  }

  const kpiCards = [
    {label: 'Total Complaints', value: data.kpis.total_complaints},
    {label: 'Pending Complaints', value: data.kpis.pending_complaints},
    {label: 'High-Priority Active', value: data.kpis.high_priority_complaints},
    {label: 'Assigned to Dept', value: data.kpis.assigned_complaints},
    {label: 'Citizen Resolved', value: data.kpis.resolved_complaints},
    {label: 'Reopened', value: data.kpis.reopened_complaints},
    {label: 'Community Groups', value: data.kpis.active_groups},
    {label: 'Organisations', value: data.kpis.registered_organisations},
    {label: 'Volunteer Drives', value: data.kpis.volunteer_activities},
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.admin}</h2>
          <p className="text-sm text-slate-600 mt-1">
            Centralized prototype governance across all 7 departments, duplicate triage, evidence verification, and organisation oversight.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" />
          Export Analytics CSV
        </button>
      </div>

      {msg && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
          {msg}
        </div>
      )}

      {/* 9 Overview KPIs */}
      <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-3">
        {kpiCards.map((c) => (
          <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="text-[11px] text-slate-500 leading-tight">{c.label}</div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#0F2744] tabular-nums">{c.value}</div>
          </div>
        ))}
      </div>

      {/* Admin Section Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {[
          {id: 'overview', label: 'Departments & Assignment'},
          {id: 'duplicates', label: `Duplicate Review (${data.duplicateQueue.filter((d) => d.status === 'suggested').length})`},
          {id: 'evidence', label: `Evidence Audit (${data.evidenceQueue.filter((e) => !e.admin_reviewed).length})`},
          {id: 'orgs', label: `Organisations (${organisations.filter((o) => o.verified_status === 'pending').length} pending)`},
          {id: 'officers', label: `Officers (${data.officers.length})`},
          {id: 'moderation', label: `Moderation (${data.moderationQueue.filter((m) => m.status === 'open').length})`},
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
              tab === item.id ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <HorizontalBarChart
              title="Department Workload & Resolution Comparison"
              items={data.departmentPerformance.map((d) => ({
                label: d.name,
                total: d.total,
                secondary: d.resolved,
              }))}
            />
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">Department Performance Matrix</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Department</th>
                      <th className="py-2 px-2 text-right">Total</th>
                      <th className="py-2 px-2 text-right">Active</th>
                      <th className="py-2 px-2 text-right">Resolved</th>
                      <th className="py-2 pl-2 text-right">Reopened</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {data.departmentPerformance.map((dp) => (
                      <tr key={dp.id}>
                        <td className="py-2 pr-3 font-sans font-medium text-slate-900">{dp.name}</td>
                        <td className="py-2 px-2 text-right">{dp.total}</td>
                        <td className="py-2 px-2 text-right text-amber-700">{dp.active}</td>
                        <td className="py-2 px-2 text-right text-teal-700">{dp.resolved}</td>
                        <td className="py-2 pl-2 text-right text-red-700">{dp.reopened}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* All Complaints Quick Assignment */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Central Complaint Dispatch Table</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3">Ref ID</th>
                    <th className="py-2.5 px-3">Title &amp; Locality</th>
                    <th className="py-2.5 px-3">Assigned Department</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {complaints.slice(0, 12).map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#0F2744]">{c.reference_id}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{c.title}</div>
                        <div className="text-slate-500">{c.locality} · {c.urgency}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">{c.department_name || 'Unassigned'}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800">{c.status}</td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onOpenComplaint(c.id)}
                          className="rounded bg-[#0F2744] px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Assign / Review
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'duplicates' && (
        <div className="space-y-3">
          {data.duplicateQueue.map((dup) => (
            <div key={dup.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 text-xs">
                <div className="font-mono font-semibold text-[#0F2744]">
                  {dup.primary_ref} ↔ {dup.duplicate_ref} · {Math.round(dup.similarity_score * 100)}% similarity · Status: {dup.status.toUpperCase()}
                </div>
                <div className="text-slate-900 font-medium">
                  Primary: {dup.primary_title} | Candidate: {dup.duplicate_title}
                </div>
                <div className="text-slate-600">{dup.reason}</div>
              </div>
              {dup.status === 'suggested' && (
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDuplicateDecision(dup.id, 'confirmed')}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <Check className="h-3.5 w-3.5" /> Group into Issue
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDuplicateDecision(dup.id, 'rejected')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" /> Keep Separate
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'evidence' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.evidenceQueue.map((ev) => {
            const url = safeAssetUrl(ev.file_url);
            return (
              <div key={ev.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                {url && <img src={url} alt={ev.reference_id} referrerPolicy="no-referrer" className="w-full h-40 object-cover bg-slate-100" />}
                <div className="p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-[#0F2744]">{ev.reference_id}</span>
                    <span className="font-semibold text-amber-800 inline-flex items-center gap-1">
                      <ShieldAlert className="h-3.5 w-3.5" />
                      {ev.ai_authenticity_label}
                    </span>
                  </div>
                  <div className="font-medium text-slate-900">{ev.complaint_title}</div>
                  <p className="text-slate-600">{ev.ai_explanation}</p>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleEvidenceReview(ev.id, 'No obvious issue detected')}
                      className="rounded bg-[#0D9488] px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Mark Cleared
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEvidenceReview(ev.id, 'Potentially suspicious evidence')}
                      className="rounded border border-red-300 px-2.5 py-1 text-[11px] font-semibold text-red-700"
                    >
                      Flag Suspicious
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenComplaint(ev.complaint_id)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                    >
                      Open Complaint
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'orgs' && (
        <div className="space-y-3">
          {organisations.map((org) => (
            <div key={org.id} className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">{org.name}</span>
                  <span className="font-mono uppercase text-teal-800">{org.verified_status}</span>
                </div>
                <div className="text-slate-600">
                  {org.type} · {org.locality} · Reg: {org.registration_no || 'N/A'} · {org.contact_email}
                </div>
                <p className="text-slate-700">{org.description}</p>
              </div>
              <div className="flex gap-2 shrink-0">
                {org.verified_status !== 'verified' && (
                  <button
                    type="button"
                    onClick={() => handleOrgVerify(org.id, 'verified')}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#0D9488] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Verify
                  </button>
                )}
                {org.verified_status !== 'rejected' && (
                  <button
                    type="button"
                    onClick={() => handleOrgVerify(org.id, 'rejected')}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    Reject
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'officers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAddOfficer} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <UserPlus className="h-4 w-4 text-teal-700" />
              Provision Department Officer
            </h3>
            <input
              type="text"
              required
              value={offName}
              onChange={(e) => setOffName(e.target.value)}
              placeholder="Officer Full Name"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="email"
              required
              value={offEmail}
              onChange={(e) => setOffEmail(e.target.value)}
              placeholder="officer@civicsaathi.org"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <select value={offDept} onChange={(e) => setOffDept(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={offLocality}
              onChange={(e) => setOffLocality(e.target.value)}
              placeholder="Assigned Zone / Locality"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="password"
              required
              value={offPassword}
              onChange={(e) => setOffPassword(e.target.value)}
              placeholder="Initial Password (8+ chars, letter & num)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button type="submit" className="w-full rounded-lg bg-[#0F2744] py-2 text-xs font-semibold text-white">
              Create Officer Account
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Active Department Officers ({data.officers.length})</h3>
            <div className="space-y-2">
              {data.officers.map((o) => (
                <div key={o.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{o.full_name}</div>
                    <div className="text-slate-500">
                      {o.department_name} · {o.locality} · {o.email}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-slate-500">{o.is_demo ? 'DEMO' : 'ADMIN CREATED'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'moderation' && (
        <div className="space-y-3">
          {data.moderationQueue.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              No community moderation reports queued.
            </div>
          ) : (
            data.moderationQueue.map((m) => (
              <div key={m.id} className="rounded-xl border border-slate-200 bg-white p-4 flex items-center justify-between text-xs">
                <div>
                  <div className="font-semibold text-slate-900">
                    {m.target_type} ({m.target_id}) · Status: {m.status.toUpperCase()}
                  </div>
                  <div className="text-slate-600">
                    Reported by {m.reporter_name}: {m.reason}
                  </div>
                </div>
                {m.status === 'open' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleModeration(m.id, 'resolved')}
                      className="rounded bg-[#0D9488] px-3 py-1.5 font-semibold text-white"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleModeration(m.id, 'dismissed')}
                      className="rounded border border-slate-300 px-3 py-1.5 text-slate-700"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  FileUp,
  MapPin,
  RotateCcw,
  ShieldAlert,
  Star,
  ThumbsUp,
  X,
} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {DICTIONARY, tStatus} from '../i18n/translations';
import type {
  CommunityIssue,
  Complaint,
  ComplaintEvidence,
  ComplaintHistoryItem,
  Department,
  UserProfile,
} from '../types/civic';
import {apiFetch, formatDateTime, safeAssetUrl} from '../utils/api';

interface ComplaintDetailModalProps {
  complaintId: string | null;
  user: UserProfile | null;
  departments: Department[];
  lang: 'en' | 'ta';
  onClose: () => void;
  onUpdated: () => void;
}

const TIMELINE_STAGES = [
  'Submitted',
  'Under Review',
  'Acknowledged',
  'Assigned to Department',
  'In Progress',
  'Resolution Evidence Uploaded',
  'Citizen Verification',
  'Resolved',
];

export const ComplaintDetailModal: React.FC<ComplaintDetailModalProps> = ({
  complaintId,
  user,
  departments,
  lang,
  onClose,
  onUpdated,
}) => {
  const t = DICTIONARY[lang];
  const [loading, setLoading] = useState(false);
  const [complaint, setComplaint] = useState<Complaint | null>(null);
  const [history, setHistory] = useState<ComplaintHistoryItem[]>([]);
  const [evidence, setEvidence] = useState<ComplaintEvidence[]>([]);
  const [communityIssue, setCommunityIssue] = useState<CommunityIssue | null>(null);
  const [duplicates, setDuplicates] = useState<
    Array<{
      id: string;
      primary_ref: string;
      duplicate_ref: string;
      similarity_score: number;
      reason: string;
      status: string;
    }>
  >([]);

  // Action states
  const [officerStatus, setOfficerStatus] = useState('');
  const [officerNote, setOfficerNote] = useState('');
  const [forwardDeptId, setForwardDeptId] = useState('');
  const [adminOnlyNote, setAdminOnlyNote] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState('');

  const [verifyComment, setVerifyComment] = useState('');
  const [verifyRating, setVerifyRating] = useState(5);
  const [actionMsg, setActionMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const loadDetail = async () => {
    if (!complaintId) return;
    setLoading(true);
    try {
      const data = await apiFetch<{
        complaint: Complaint;
        history: ComplaintHistoryItem[];
        evidence: ComplaintEvidence[];
        communityIssue: CommunityIssue | null;
        duplicates: typeof duplicates;
      }>(`/api/complaints/${complaintId}`);
      setComplaint(data.complaint);
      setHistory(data.history || []);
      setEvidence(data.evidence || []);
      setCommunityIssue(data.communityIssue || null);
      setDuplicates(data.duplicates || []);
      setOfficerStatus(data.complaint.status);
      setForwardDeptId(data.complaint.department_id || '');
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Unable to load complaint details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActionMsg('');
    if (complaintId) loadDetail();
  }, [complaintId]);

  if (!complaintId) return null;

  const canOfficerAct =
    user &&
    ((user.role === 'department_officer' && user.department_id === complaint?.department_id) ||
      user.role === 'admin');

  const isReportingCitizen = user && complaint && (user.id === complaint.citizen_id || user.role === 'admin');

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complaint) return;
    setBusy(true);
    setActionMsg('');
    try {
      await apiFetch(`/api/complaints/${complaint.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: officerStatus,
          note: officerNote,
          forwardDepartmentId: forwardDeptId !== complaint.department_id ? forwardDeptId : undefined,
          adminOnly: adminOnlyNote,
        }),
      });
      setOfficerNote('');
      setActionMsg('Complaint workflow updated and recorded in timeline.');
      await loadDetail();
      onUpdated();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setBusy(false);
    }
  };

  const handleUploadProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complaint) return;
    setBusy(true);
    setActionMsg('');
    try {
      const fd = new FormData();
      fd.append('officerNote', proofNote || 'Resolution work completed; ready for citizen inspection.');
      if (proofFile) fd.append('file', proofFile);
      await apiFetch(`/api/complaints/${complaint.id}/resolution-proof`, {
        method: 'POST',
        body: fd,
      });
      setProofFile(null);
      setProofNote('');
      setActionMsg('Resolution evidence uploaded. Status moved to Citizen Verification.');
      await loadDetail();
      onUpdated();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Proof upload failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCitizenDecision = async (decision: 'verified' | 'rejected') => {
    if (!complaint) return;
    setBusy(true);
    setActionMsg('');
    try {
      await apiFetch(`/api/complaints/${complaint.id}/verify-resolution`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          comment: verifyComment,
          rating: verifyRating,
        }),
      });
      setActionMsg(
        decision === 'verified'
          ? 'Thank you! Complaint is now marked Citizen-Verified Resolved.'
          : 'Complaint reopened and routed back to the department.'
      );
      await loadDetail();
      onUpdated();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  };

  const currentStageIdx = complaint ? TIMELINE_STAGES.indexOf(complaint.status) : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden my-6 max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 bg-[#0F2744] text-white shrink-0">
          <div className="min-w-0">
            <div className="font-mono text-xs text-teal-300">
              {complaint?.reference_id || '...'} · {complaint?.locality} · {complaint?.category}
              {complaint?.is_demo ? ' · DEMO' : ''}
            </div>
            <h2 className="text-base font-semibold truncate mt-0.5">{complaint?.title || 'Loading complaint...'}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-200 hover:bg-white/10 shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {loading && !complaint ? (
            <div className="py-12 text-center text-sm text-slate-500">{t.common.loading}</div>
          ) : (
            complaint && (
              <>
                {actionMsg && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
                    {actionMsg}
                  </div>
                )}

                {/* Progress Strip */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-semibold text-slate-800">
                      Current Status: {tStatus(lang, complaint.status)}
                    </span>
                    <span className="text-xs text-slate-600">
                      Department: <strong>{complaint.department_name || 'Pending Assignment'}</strong> · Urgency:{' '}
                      <strong>{complaint.urgency}</strong>
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                    {TIMELINE_STAGES.map((st, idx) => {
                      const done =
                        complaint.status === 'Reopened'
                          ? idx <= 5
                          : currentStageIdx >= idx || complaint.status === 'Resolved';
                      return (
                        <div key={st} className="space-y-1">
                          <div className={`h-1.5 rounded-full ${done ? 'bg-[#0D9488]' : 'bg-slate-200'}`} />
                          <div className="text-[10px] leading-tight text-slate-600 truncate" title={st}>
                            {st}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Original Description & AI Explanation */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-500">
                      Original Citizen Report ({complaint.original_language === 'ta' ? 'தமிழ்' : 'English'})
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed">{complaint.description}</p>
                    <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 flex flex-wrap gap-3">
                      <span>Reporter: {complaint.citizen_name || 'Citizen'}</span>
                      <span>Ward: {complaint.ward}</span>
                      {complaint.latitude != null && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <MapPin className="h-3 w-3" />
                          {complaint.latitude.toFixed(4)}, {complaint.longitude?.toFixed(4)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0F2744]">AI Triage &amp; Safety Analysis</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {Math.round((complaint.ai_confidence || 0.8) * 100)}% confidence
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">
                      <strong>Summary:</strong> {complaint.ai_summary}
                    </p>
                    <p className="text-xs text-slate-700">
                      <strong>Safety Concern:</strong> {complaint.safety_concern}
                    </p>
                    <p className="text-xs text-slate-600">
                      <strong>Explainable Routing:</strong> {complaint.ai_explanation}
                    </p>
                  </div>
                </div>

                {/* Community Issue & Duplicate Links */}
                {(communityIssue || duplicates.length > 0) && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
                    {communityIssue && (
                      <div className="text-xs text-slate-800">
                        <span className="font-semibold text-teal-800">Grouped Community Issue:</span>{' '}
                        {communityIssue.title} · {communityIssue.related_complaint_count} linked complaints ·{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {communityIssue.support_count} citizens affected
                        </span>
                      </div>
                    )}
                    {duplicates.length > 0 && (
                      <div className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">Duplicate Links:</span>{' '}
                        {duplicates
                          .map((d) => `${d.primary_ref} ↔ ${d.duplicate_ref} (${Math.round(d.similarity_score * 100)}%, ${d.status})`)
                          .join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {/* Proof-Based Citizen Verification Banner (Module 14) */}
                {complaint.status === 'Citizen Verification' && isReportingCitizen && (
                  <div className="rounded-xl border border-teal-300 bg-teal-50 p-5 space-y-3">
                    <div className="flex items-center gap-2 text-sm font-bold text-teal-950">
                      <CheckCircle2 className="h-5 w-5 text-teal-700" />
                      Resolution Evidence Uploaded — Your Verification Required
                    </div>
                    <p className="text-xs text-teal-900">
                      Officer note: {complaint.resolution_notes || 'Please review the uploaded resolution evidence below and confirm if the issue is resolved.'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <input
                        type="text"
                        value={verifyComment}
                        onChange={(e) => setVerifyComment(e.target.value)}
                        placeholder="Add verification feedback or reason if unresolved..."
                        className="sm:col-span-2 rounded-lg border border-teal-300 bg-white px-3 py-2 text-xs"
                      />
                      <div className="flex items-center gap-1.5 bg-white border border-teal-300 rounded-lg px-3 py-1.5 text-xs">
                        <Star className="h-3.5 w-3.5 text-amber-500" />
                        <span>Rating:</span>
                        <select
                          value={verifyRating}
                          onChange={(e) => setVerifyRating(Number(e.target.value))}
                          className="bg-transparent font-mono font-semibold"
                        >
                          {[5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>
                              {n}/5
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCitizenDecision('verified')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        <ThumbsUp className="h-3.5 w-3.5" />
                        {t.common.verifyResolve}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCitizenDecision('rejected')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t.common.reopenIssue}
                      </button>
                    </div>
                  </div>
                )}

                {/* Citizen Feedback Display */}
                {complaint.status === 'Resolved' && complaint.citizen_feedback && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
                    <strong>Citizen Verified Resolution ({complaint.citizen_rating || 5}/5):</strong>{' '}
                    {complaint.citizen_feedback}
                  </div>
                )}

                {/* Evidence Gallery + AI Authenticity Screening (Module 9) */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Uploaded Evidence &amp; AI Verification Advisory ({evidence.length})
                  </h3>
                  {evidence.length === 0 ? (
                    <p className="text-xs text-slate-500">No photographic or video attachments uploaded for this complaint.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {evidence.map((ev) => {
                        const safeSrc = safeAssetUrl(ev.file_url);
                        let indicators: string[] = [];
                        try {
                          indicators = JSON.parse(ev.ai_suspicion_indicators || '[]');
                        } catch {
                          indicators = [];
                        }
                        const flagged = ev.ai_authenticity_label !== 'No obvious issue detected';
                        return (
                          <div key={ev.id} className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                            {safeSrc && ev.mime_type.startsWith('video/') ? (
                              <video src={safeSrc} controls className="w-full h-44 object-cover bg-slate-900" />
                            ) : safeSrc ? (
                              <img
                                src={safeSrc}
                                alt={ev.original_name}
                                referrerPolicy="no-referrer"
                                className="w-full h-44 object-cover bg-slate-100"
                              />
                            ) : null}
                            <div className="p-3.5 space-y-1.5 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-900">
                                  {ev.evidence_type === 'resolution_proof' ? 'Resolution Proof' : 'Citizen Evidence'}
                                </span>
                                <span className="font-mono text-[11px] text-slate-500">
                                  {Math.round(ev.ai_confidence * 100)}% conf.
                                </span>
                              </div>
                              <div
                                className={`inline-flex items-center gap-1 font-medium ${
                                  flagged ? 'text-amber-800' : 'text-teal-800'
                                }`}
                              >
                                {flagged ? <ShieldAlert className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                                <span>{ev.ai_authenticity_label}</span>
                              </div>
                              <p className="text-slate-600 leading-relaxed">{ev.ai_explanation}</p>
                              {indicators.length > 0 && (
                                <ul className="list-disc list-inside text-amber-800 space-y-0.5">
                                  {indicators.map((ind, i) => (
                                    <li key={i}>{ind}</li>
                                  ))}
                                </ul>
                              )}
                              {ev.admin_reviewed === 1 && ev.admin_review_note && (
                                <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                                  Admin review: {ev.admin_review_note}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Officer / Admin Action Controls (Modules 12, 13, 14) */}
                {canOfficerAct && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                    <form onSubmit={handleStatusUpdate} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <div className="text-xs font-semibold text-[#0F2744] flex items-center gap-1.5">
                        <ArrowRightLeft className="h-4 w-4 text-teal-700" />
                        Update Status / Forward Department
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={officerStatus}
                          onChange={(e) => setOfficerStatus(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          {[
                            'Under Review',
                            'Acknowledged',
                            'Assigned to Department',
                            'In Progress',
                            ...(user?.role === 'admin' ? ['Resolved', 'Reopened'] : []),
                          ].map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <select
                          value={forwardDeptId}
                          onChange={(e) => setForwardDeptId(e.target.value)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="">Select Department</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <input
                        type="text"
                        value={officerNote}
                        onChange={(e) => setOfficerNote(e.target.value)}
                        placeholder="Action update note for complaint timeline..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      {user?.role === 'admin' && (
                        <label className="flex items-center gap-2 text-xs text-slate-600">
                          <input
                            type="checkbox"
                            checked={adminOnlyNote}
                            onChange={(e) => setAdminOnlyNote(e.target.checked)}
                          />
                          Internal Administrator Note (hidden from public citizen timeline)
                        </label>
                      )}
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-lg bg-[#0F2744] py-2 text-xs font-semibold text-white hover:bg-slate-800"
                      >
                        Save Status Update
                      </button>
                    </form>

                    <form onSubmit={handleUploadProof} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <div className="text-xs font-semibold text-[#0F2744] flex items-center gap-1.5">
                        <FileUp className="h-4 w-4 text-teal-700" />
                        Upload Resolution Proof (For Citizen Verification)
                      </div>
                      <input
                        type="text"
                        required
                        value={proofNote}
                        onChange={(e) => setProofNote(e.target.value)}
                        placeholder="Describe repair completed on site..."
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                        className="w-full text-xs text-slate-600"
                      />
                      <button
                        type="submit"
                        disabled={busy}
                        className="w-full rounded-lg bg-[#0D9488] py-2 text-xs font-semibold text-white hover:bg-teal-800"
                      >
                        Submit Proof &amp; Request Citizen Verification
                      </button>
                    </form>
                  </div>
                )}

                {/* Complete Complaint Timeline */}
                <div className="space-y-3 pt-2 border-t border-slate-200">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <Clock className="h-4 w-4 text-slate-500" />
                    Complaint Audit Timeline ({history.length})
                  </h3>
                  <div className="space-y-2.5">
                    {history.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div className="font-semibold text-slate-900">
                            {tStatus(lang, item.status)}
                            <span className="font-normal text-slate-500"> · {item.actor_name}</span>
                            {item.admin_only === 1 && (
                              <span className="ml-2 font-mono text-[10px] text-amber-800">[ADMIN NOTE]</span>
                            )}
                          </div>
                          <div className="text-slate-700">{item.note}</div>
                        </div>
                        <div className="font-mono text-[11px] text-slate-500 shrink-0">
                          {formatDateTime(item.created_at, lang)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
};

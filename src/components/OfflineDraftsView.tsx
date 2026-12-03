import {CheckCircle2, RefreshCw, Trash2, Wifi, WifiOff} from 'lucide-react';
import React, {useState} from 'react';
import {DICTIONARY} from '../i18n/translations';
import type {Complaint, OfflineComplaintDraft, UserProfile} from '../types/civic';
import {apiFetch, formatDateTime} from '../utils/api';
import {deleteOfflineDraft, saveOfflineDraft, useOnlineStatus} from '../utils/offlineDb';

interface OfflineDraftsViewProps {
  drafts: OfflineComplaintDraft[];
  user: UserProfile | null;
  lang: 'en' | 'ta';
  onRefreshDrafts: () => void;
  onSyncedComplaint: (complaint: Complaint) => void;
  onRequireAuth: () => void;
}

export const OfflineDraftsView: React.FC<OfflineDraftsViewProps> = ({
  drafts,
  user,
  lang,
  onRefreshDrafts,
  onSyncedComplaint,
  onRequireAuth,
}) => {
  const t = DICTIONARY[lang];
  const isOnline = useOnlineStatus();
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [banner, setBanner] = useState('');

  const syncSingleDraft = async (draft: OfflineComplaintDraft) => {
    if (!isOnline) {
      setBanner('You are currently offline. Draft stays safely stored in IndexedDB.');
      return;
    }
    if (!user) {
      onRequireAuth();
      return;
    }

    setSyncingId(draft.clientDraftId);
    setBanner('');
    try {
      const res = await apiFetch<{complaint: Complaint; deduplicated: boolean}>('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          title: draft.title,
          description: draft.description,
          category: draft.category,
          locality: draft.locality,
          ward: draft.ward,
          latitude: draft.latitude,
          longitude: draft.longitude,
          originalLanguage: draft.originalLanguage,
          clientDraftId: draft.clientDraftId,
        }),
      });

      if (draft.attachmentBlob) {
        const fd = new FormData();
        fd.append('file', draft.attachmentBlob, draft.attachmentName || 'offline-attachment.jpg');
        fd.append('evidenceType', draft.attachmentType?.startsWith('video/') ? 'citizen_video' : 'citizen_photo');
        await apiFetch(`/api/complaints/${res.complaint.id}/evidence`, {
          method: 'POST',
          body: fd,
        });
      }

      await deleteOfflineDraft(draft.clientDraftId);
      onRefreshDrafts();
      onSyncedComplaint(res.complaint);
      setBanner(
        res.deduplicated
          ? `Draft already synced earlier (${res.complaint.reference_id}); duplicate prevented.`
          : `Draft synced successfully as ${res.complaint.reference_id}.`
      );
    } catch (err) {
      await saveOfflineDraft({
        ...draft,
        syncStatus: 'failed',
        lastError: err instanceof Error ? err.message : 'Sync failed',
      });
      onRefreshDrafts();
      setBanner(`Sync failed for "${draft.title}": ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setSyncingId(null);
    }
  };

  const syncAll = async () => {
    for (const d of drafts) {
      await syncSingleDraft(d);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.offline}</h2>
          <p className="text-sm text-slate-600 mt-1">
            Locally saved IndexedDB drafts remain preserved across page refreshes and never duplicate upon retry.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
              isOnline ? 'border-teal-200 bg-teal-50 text-teal-900' : 'border-amber-300 bg-amber-50 text-amber-900'
            }`}
          >
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            <span>{isOnline ? t.offline.onlineLabel : t.offline.offlineLabel}</span>
          </div>
          {drafts.length > 0 && (
            <button
              type="button"
              disabled={!isOnline || !!syncingId}
              onClick={syncAll}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingId ? 'animate-spin' : ''}`} />
              {t.offline.syncNow} ({drafts.length})
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-medium text-teal-900">
          <CheckCircle2 className="h-4 w-4 text-teal-700 shrink-0" />
          <span>{banner}</span>
        </div>
      )}

      {drafts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800">No pending offline drafts</p>
          <p className="text-xs text-slate-500">
            Use &quot;Save Offline Draft&quot; in Report Issue to store complaints locally in IndexedDB without internet.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {drafts.map((draft) => (
            <div
              key={draft.clientDraftId}
              className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-semibold text-amber-800">LOCAL DRAFT (NOT SUBMITTED)</span>
                  <span>·</span>
                  <span>{draft.locality}</span>
                  <span>·</span>
                  <span>{draft.category}</span>
                  <span>·</span>
                  <span className="font-mono">{formatDateTime(draft.createdAt, lang)}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{draft.title}</h3>
                <p className="text-xs text-slate-600 line-clamp-2">{draft.description}</p>
                {draft.attachmentName && (
                  <p className="text-[11px] text-slate-500">Attachment preserved: {draft.attachmentName}</p>
                )}
                {draft.lastError && <p className="text-xs text-red-700">Last error: {draft.lastError}</p>}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!isOnline || syncingId === draft.clientDraftId}
                  onClick={() => syncSingleDraft(draft)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0D9488] px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingId === draft.clientDraftId ? 'animate-spin' : ''}`} />
                  {syncingId === draft.clientDraftId ? 'Syncing...' : 'Retry Sync'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteOfflineDraft(draft.clientDraftId);
                    onRefreshDrafts();
                  }}
                  className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"
                  title="Delete draft"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

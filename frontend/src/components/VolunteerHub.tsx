import {Award, Calendar, CheckCircle2, Clock, MapPin, ShieldCheck} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {DICTIONARY, LOCALITIES} from '../i18n/translations';
import type {UserProfile, VolunteerActivity} from '../types/civic';
import {apiFetch, safeAssetUrl} from '../utils/api';

interface VolunteerApplication {
  id: string;
  activity_id: string;
  activity_title: string;
  activity_date: string;
  location: string;
  organisation_name: string;
  status: string;
  hours_logged: number;
}

interface LeaderboardEntry {
  id: string;
  full_name: string;
  locality: string;
  volunteer_hours: number;
}

export const VolunteerHub: React.FC<{
  user: UserProfile | null;
  lang: 'en' | 'ta';
  onRequireAuth: () => void;
}> = ({user, lang, onRequireAuth}) => {
  const t = DICTIONARY[lang];
  const [activities, setActivities] = useState<VolunteerActivity[]>([]);
  const [myApps, setMyApps] = useState<VolunteerApplication[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [localityFilter, setLocalityFilter] = useState('All');
  const [motivation, setMotivation] = useState('');
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  const loadData = async () => {
    const actRes = await apiFetch<{activities: VolunteerActivity[]}>('/api/volunteers/activities');
    setActivities(actRes.activities || []);

    if (user) {
      const appRes = await apiFetch<{applications: VolunteerApplication[]; leaderboard: LeaderboardEntry[]}>(
        '/api/volunteers/applications'
      );
      setMyApps(appRes.applications || []);
      setLeaderboard(appRes.leaderboard || []);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id]);

  const handleApply = async (activityId: string) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      await apiFetch(`/api/volunteers/activities/${activityId}/apply`, {
        method: 'POST',
        body: JSON.stringify({motivation}),
      });
      setApplyingId(null);
      setMotivation('');
      setMsg('Volunteer application submitted! Organisation coordinator will review your request.');
      await loadData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to apply');
    }
  };

  const filtered = localityFilter === 'All' ? activities : activities.filter((a) => a.locality === localityFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.volunteers}</h2>
          <p className="text-sm text-slate-600 mt-1">
            Safe community activities (park planting, cleanliness awareness, footpath audits). Volunteers are never assigned to hazardous infrastructure work.
          </p>
        </div>
        <select
          value={localityFilter}
          onChange={(e) => setLocalityFilter(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
        >
          <option value="All">All Localities</option>
          {LOCALITIES.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>

      {msg && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
          {msg}
        </div>
      )}

      {/* Nearby Safe Volunteer Activities */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((act) => {
          const img = safeAssetUrl(act.completion_evidence_url);
          return (
            <div key={act.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between">
              <div>
                {img && (
                  <img
                    src={img}
                    alt={act.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-40 object-cover bg-slate-100"
                  />
                )}
                <div className="p-5 space-y-2.5">
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-[#0F2744]">{act.locality}</span>
                    <span>·</span>
                    <span>{act.category}</span>
                    <span>·</span>
                    <span className="font-mono uppercase">{act.status}</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900 leading-snug">{act.title}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{act.description}</p>
                  <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-teal-700" />
                      <span>{act.activity_date.replace('T', ' ')}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-teal-700" />
                      <span>{act.location}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                      <span>{act.organisation_name}</span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-700">
                    <strong>Safety Note:</strong> {act.safety_instructions}
                  </div>
                </div>
              </div>

              <div className="px-5 pb-5 pt-2">
                <div className="flex items-center justify-between text-xs text-slate-600 mb-3">
                  <span className="font-mono tabular-nums">
                    {act.approved_count}/{act.capacity} seats filled
                  </span>
                  <span>Deadline: {act.registration_deadline.slice(0, 10)}</span>
                </div>

                {act.my_application_status ? (
                  <div className="rounded-lg border border-teal-200 bg-teal-50 py-2 text-center text-xs font-semibold text-teal-900">
                    Application Status: {act.my_application_status.toUpperCase()}
                  </div>
                ) : act.status !== 'open' ? (
                  <div className="rounded-lg bg-slate-100 py-2 text-center text-xs font-medium text-slate-600">
                    Activity {act.status}
                  </div>
                ) : applyingId === act.id ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={motivation}
                      onChange={(e) => setMotivation(e.target.value)}
                      placeholder="Short note (availability or skills)..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleApply(act.id)}
                        className="flex-1 rounded-lg bg-[#0D9488] py-1.5 text-xs font-semibold text-white"
                      >
                        Confirm Apply
                      </button>
                      <button
                        type="button"
                        onClick={() => setApplyingId(null)}
                        className="px-3 py-1.5 text-xs text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => (user ? setApplyingId(act.id) : onRequireAuth())}
                    className="w-full rounded-lg bg-[#0F2744] py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Apply to Volunteer
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Participation History + Leaderboard */}
      {user && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Clock className="h-4 w-4 text-teal-700" />
                My Volunteer Participation History
              </h3>
              <span className="font-mono text-xs font-semibold text-teal-800 tabular-nums">
                Total Hours: {user.volunteer_hours || 0}h
              </span>
            </div>
            {myApps.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">You haven&apos;t applied to any community drives yet.</p>
            ) : (
              <div className="space-y-2">
                {myApps.map((app) => (
                  <div key={app.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-slate-900">{app.activity_title}</div>
                      <div className="text-slate-500">
                        {app.organisation_name} · {app.location}
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="font-semibold text-slate-800 uppercase">{app.status}</div>
                      {app.hours_logged > 0 && <div className="text-teal-700">{app.hours_logged}h</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Award className="h-4 w-4 text-teal-700" />
              Community Contribution Leaderboard
            </h3>
            <div className="space-y-2">
              {leaderboard.map((entry, idx) => (
                <div key={entry.id} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2 last:border-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono font-bold text-slate-500 w-5">{idx + 1}.</span>
                    <div className="truncate">
                      <div className="font-semibold text-slate-900 truncate">{entry.full_name}</div>
                      <div className="text-[11px] text-slate-500">{entry.locality}</div>
                    </div>
                  </div>
                  <span className="font-mono font-semibold text-teal-800 tabular-nums shrink-0">
                    {entry.volunteer_hours}h
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import {Building2, CheckCircle2, Plus, ShieldCheck, Users, XCircle} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {DICTIONARY, LOCALITIES} from '../i18n/translations';
import type {Organisation, UserProfile, VolunteerActivity} from '../types/civic';
import {apiFetch} from '../utils/api';

interface OrgApplicant {
  id: string;
  activity_id: string;
  activity_title: string;
  volunteer_name: string;
  volunteer_locality: string;
  volunteer_email: string;
  motivation: string;
  status: string;
  hours_logged: number;
}

export const OrganisationWorkspace: React.FC<{
  user: UserProfile;
  lang: 'en' | 'ta';
}> = ({user, lang}) => {
  const t = DICTIONARY[lang];
  const [org, setOrg] = useState<Organisation | null>(null);
  const [activities, setActivities] = useState<VolunteerActivity[]>([]);
  const [applicants, setApplicants] = useState<OrgApplicant[]>([]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Tree Planting & Cleanliness');
  const [locality, setLocality] = useState(user.locality || 'Adyar');
  const [location, setLocation] = useState('');
  const [activityDate, setActivityDate] = useState(new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 16));
  const [deadline, setDeadline] = useState(new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 16));
  const [capacity, setCapacity] = useState(25);
  const [safetyInstructions, setSafetyInstructions] = useState(
    'Daylight park/footpath activity only. Wear closed shoes and sun cap. Gloves & water provided.'
  );
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  const loadWorkspace = async () => {
    const [orgRes, actRes, appRes] = await Promise.all([
      apiFetch<{organisations: Organisation[]}>('/api/organisations'),
      apiFetch<{activities: VolunteerActivity[]}>('/api/volunteers/activities'),
      apiFetch<{applications: OrgApplicant[]}>('/api/volunteers/applications'),
    ]);
    const myOrg = (orgRes.organisations || []).find((o) => o.id === user.organisation_id) || null;
    setOrg(myOrg);
    setActivities((actRes.activities || []).filter((a) => a.organisation_id === user.organisation_id));
    setApplicants(appRes.applications || []);
  };

  useEffect(() => {
    loadWorkspace();
  }, [user.organisation_id]);

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    setErrMsg('');
    try {
      await apiFetch('/api/organisations/activities', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          category,
          locality,
          location,
          activityDate,
          registrationDeadline: deadline,
          capacity,
          safetyInstructions,
        }),
      });
      setTitle('');
      setDescription('');
      setLocation('');
      setMsg('Safe community activity published for volunteers.');
      await loadWorkspace();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Unable to create activity');
    }
  };

  const handleApplicantAction = async (appId: string, status: 'approved' | 'rejected' | 'completed') => {
    await apiFetch(`/api/volunteers/applications/${appId}`, {
      method: 'PATCH',
      body: JSON.stringify({status, hoursLogged: status === 'completed' ? 3.0 : 0}),
    });
    setMsg(`Volunteer application marked ${status}.`);
    await loadWorkspace();
  };

  const handleUploadEvidence = async (activityId: string, file: File | null) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('status', 'completed');
    fd.append('evidence', file);
    await apiFetch(`/api/organisations/activities/${activityId}`, {
      method: 'PATCH',
      body: fd,
    });
    setMsg('Activity marked completed with photo evidence.');
    await loadWorkspace();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.organisation}</h2>
          <p className="text-sm text-slate-600 mt-1">
            {org ? `${org.name} · ${org.type} · ${org.locality}` : 'Community Organisation Desk'}
          </p>
        </div>
        {org && (
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              org.verified_status === 'verified'
                ? 'border-teal-200 bg-teal-50 text-teal-900'
                : 'border-amber-200 bg-amber-50 text-amber-900'
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span>Verification: {org.verified_status.toUpperCase()}</span>
          </div>
        )}
      </div>

      {msg && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">{msg}</div>}
      {errMsg && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-900">{errMsg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create Safe Activity Form */}
        <form onSubmit={handleCreateActivity} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <Plus className="h-4 w-4 text-teal-700" />
            Launch Safe Volunteer Activity
          </h3>
          <p className="text-xs text-slate-500">
            Supported: cleanliness drives, tree planting, community meetings, accessibility audits, and civic awareness.
          </p>

          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Activity Title"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <textarea
            required
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe safe community goals & schedule..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <div className="grid grid-cols-2 gap-3">
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              <option value="Tree Planting & Cleanliness">Tree Planting &amp; Cleanliness</option>
              <option value="Civic Awareness">Civic Awareness</option>
              <option value="Accessibility Awareness">Accessibility Awareness</option>
              <option value="Community Meeting">Community Meeting</option>
            </select>
            <select value={locality} onChange={(e) => setLocality(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              {LOCALITIES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Venue / Park / Street"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={5}
              max={200}
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
              placeholder="Capacity"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Activity Date &amp; Time</label>
              <input
                type="datetime-local"
                value={activityDate}
                onChange={(e) => setActivityDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-0.5">Registration Deadline</label>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>
          <input
            type="text"
            required
            value={safetyInstructions}
            onChange={(e) => setSafetyInstructions(e.target.value)}
            placeholder="Mandatory safety instructions..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <button type="submit" className="w-full rounded-lg bg-[#0F2744] py-2.5 text-xs font-semibold text-white hover:bg-slate-800">
            Publish Safe Activity
          </button>
        </form>

        {/* Volunteer Applicant Management */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-teal-700" />
            Volunteer Applications ({applicants.length})
          </h3>
          {applicants.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No volunteer applications yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
              {applicants.map((app) => (
                <div key={app.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{app.volunteer_name}</span>
                    <span className="font-mono font-semibold text-slate-700 uppercase">{app.status}</span>
                  </div>
                  <div className="text-slate-600">
                    {app.activity_title} · {app.volunteer_locality}
                  </div>
                  {app.motivation && <p className="text-slate-500 italic">&ldquo;{app.motivation}&rdquo;</p>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {app.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleApplicantAction(app.id, 'approved')}
                          className="inline-flex items-center gap-1 rounded bg-[#0D9488] px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleApplicantAction(app.id, 'rejected')}
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium text-slate-700"
                        >
                          <XCircle className="h-3 w-3" /> Decline
                        </button>
                      </>
                    )}
                    {app.status === 'approved' && (
                      <button
                        type="button"
                        onClick={() => handleApplicantAction(app.id, 'completed')}
                        className="inline-flex items-center gap-1 rounded bg-[#0F2744] px-2.5 py-1 text-[11px] font-semibold text-white"
                      >
                        Mark Completed (+3.0h)
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* My Organisation Activities */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
          <Building2 className="h-4 w-4 text-teal-700" />
          Organisation Activities ({activities.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {activities.map((a) => (
            <div key={a.id} className="rounded-lg border border-slate-200 p-4 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{a.title}</span>
                <span className="font-mono uppercase text-teal-800">{a.status}</span>
              </div>
              <div className="text-slate-600">
                {a.location} · {a.activity_date.replace('T', ' ')} · {a.approved_count}/{a.capacity} approved
              </div>
              {a.status !== 'completed' && (
                <label className="inline-block cursor-pointer rounded border border-slate-300 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50">
                  Upload Completion Evidence &amp; Close
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleUploadEvidence(a.id, e.target.files?.[0] || null)}
                  />
                </label>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

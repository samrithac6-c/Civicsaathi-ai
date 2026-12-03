import {ArrowRight, CheckCircle2, Clock, MapPin, PlusCircle, ShieldCheck, Users} from 'lucide-react';
import React, {useMemo, useState} from 'react';
import {CATEGORIES, DICTIONARY, LOCALITIES, tStatus} from '../i18n/translations';
import type {CommunityIssue, Complaint, OfflineComplaintDraft, UserProfile} from '../types/civic';
import {formatDateTime, safeAssetUrl} from '../utils/api';
import {LeafletMapView, type MapMarkerItem} from './LeafletMapView';

interface CitizenDashboardProps {
  user: UserProfile | null;
  lang: 'en' | 'ta';
  complaints: Complaint[];
  communityIssues: CommunityIssue[];
  offlineDrafts: OfflineComplaintDraft[];
  onNavigate: (tab: string) => void;
  onOpenComplaint: (id: string) => void;
}

export const CitizenDashboard: React.FC<CitizenDashboardProps> = ({
  user,
  lang,
  complaints,
  communityIssues,
  offlineDrafts,
  onNavigate,
  onOpenComplaint,
}) => {
  const t = DICTIONARY[lang];
  const [scopeFilter, setScopeFilter] = useState<'all' | 'mine' | 'nearby'>('all');
  const [catFilter, setCatFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const resolvedCount = complaints.filter((c) => c.status === 'Resolved').length;
  const pendingCount = complaints.filter((c) => c.status !== 'Resolved').length;
  const awaitingVerification = complaints.filter(
    (c) => c.status === 'Citizen Verification' && (!user || c.citizen_id === user.id)
  );

  const visibleComplaints = useMemo(() => {
    return complaints.filter((c) => {
      if (scopeFilter === 'mine' && user && c.citizen_id !== user.id) return false;
      if (scopeFilter === 'nearby' && user && c.locality !== user.locality) return false;
      if (catFilter !== 'All' && c.category !== catFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      return true;
    });
  }, [complaints, scopeFilter, catFilter, statusFilter, user]);

  const mapMarkers: MapMarkerItem[] = visibleComplaints
    .filter((c) => c.latitude != null && c.longitude != null)
    .map((c) => ({
      id: c.id,
      lat: Number(c.latitude),
      lng: Number(c.longitude),
      title: `${c.reference_id} · ${c.title}`,
      subtitle: `${c.locality} · ${c.category}`,
      statusText: `${tStatus(lang, c.status)} · ${c.urgency}`,
      color:
        c.status === 'Resolved'
          ? '#0D9488'
          : c.urgency === 'Critical' || c.status === 'Reopened'
            ? '#DC2626'
            : '#D97706',
    }));

  return (
    <div className="space-y-8">
      {/* Welcome Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="text-xs font-semibold text-teal-800">{t.hero.kicker}</div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0F2744] tracking-tight leading-tight max-w-2xl [text-wrap:balance]">
              {user ? `Welcome, ${user.full_name}` : t.hero.headline}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-xl">{t.hero.subtext}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('submit')}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0F2744] px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
            >
              <PlusCircle className="h-4 w-4 text-teal-300" />
              {t.hero.primaryCta}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('accessibility')}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors"
            >
              {t.nav.accessibility}
              <ArrowRight className="h-4 w-4 text-slate-500" />
            </button>
            {offlineDrafts.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('offline')}
                className="text-xs font-semibold text-amber-800 underline underline-offset-4"
              >
                {offlineDrafts.length} offline draft(s) ready to sync
              </button>
            )}
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-200 overflow-hidden bg-slate-900 relative min-h-[240px]">
          <img
            src="/src/assets/images/hero_indian_neighbourhood_1796306783940.jpg"
            alt="Tree-lined Indian residential neighbourhood street with accessible footpaths"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:absolute inset-0"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent" />
          <div className="relative z-10 h-full flex flex-col justify-end p-5 text-white">
            <div className="text-xs font-mono text-teal-300">
              {user ? `${user.locality} · ${user.ward}` : 'Chennai Prototype Wards · N-SG-12'}
            </div>
            <div className="text-sm font-semibold mt-1">{t.tagline}</div>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip Below Hero */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">{t.stats.total}</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#0F2744] tabular-nums">{complaints.length}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">{t.stats.pending}</div>
          <div className="mt-2 font-mono text-2xl font-bold text-amber-700 tabular-nums">{pendingCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">{t.stats.verifiedResolved}</div>
          <div className="mt-2 font-mono text-2xl font-bold text-teal-700 tabular-nums">{resolvedCount}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-500">{t.stats.communityIssues}</div>
          <div className="mt-2 font-mono text-2xl font-bold text-[#0F2744] tabular-nums">{communityIssues.length}</div>
        </div>
      </section>

      {/* Action Alert: Complaints Awaiting Citizen Verification */}
      {awaitingVerification.length > 0 && (
        <section className="rounded-xl border border-teal-300 bg-teal-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold text-teal-950">
              <ShieldCheck className="h-5 w-5 text-teal-700" />
              {awaitingVerification.length} Complaint(s) Awaiting Citizen Proof Verification
            </div>
            <p className="text-xs text-teal-900">
              Department officers uploaded repair proof for {awaitingVerification[0].reference_id} ({awaitingVerification[0].title}). Review the photo to verify or reopen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenComplaint(awaitingVerification[0].id)}
            className="rounded-lg bg-[#0D9488] px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
          >
            Inspect Resolution Proof
          </button>
        </section>
      )}

      {/* Live Issue Map + Nearby Community Issues */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-teal-700" />
              Live Civic Issue Map ({mapMarkers.length} mapped)
            </h2>
            <span className="text-xs text-slate-500">Teal: Resolved · Amber: Active · Red: Critical/Reopened</span>
          </div>
          <LeafletMapView heightClass="h-80" markers={mapMarkers} onMarkerSelect={onOpenComplaint} />
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="h-4 w-4 text-teal-700" />
              Top Community Issues
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className="text-xs font-semibold text-teal-800 hover:underline"
            >
              View All
            </button>
          </div>
          <div className="space-y-3">
            {communityIssues.slice(0, 3).map((issue) => (
              <div key={issue.id} className="rounded-xl border border-slate-200 bg-white p-4 space-y-1.5">
                <div className="text-xs text-slate-500">
                  {issue.locality} · {issue.category} · <span className="font-mono">{issue.support_count} affected</span>
                </div>
                <div className="text-sm font-bold text-slate-900 leading-snug">
                  {lang === 'ta' && issue.title_ta ? issue.title_ta : issue.title}
                </div>
                <div className="text-xs text-slate-600 line-clamp-2">{issue.ai_impact_summary}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Filterable Centralized Complaint Feed */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {[
              {id: 'all', label: 'All City Reports'},
              ...(user ? [{id: 'mine', label: 'My Complaints'}, {id: 'nearby', label: `Nearby (${user.locality})`}] : []),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setScopeFilter(tab.id as typeof scopeFilter)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap ${
                  scopeFilter === tab.id ? 'bg-white text-[#0F2744] shadow-sm' : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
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
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleComplaints.map((c) => {
            const thumb = safeAssetUrl(c.primary_image_url);
            return (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between hover:border-slate-300 transition-colors"
              >
                <div>
                  {thumb && (
                    <img
                      src={thumb}
                      alt={c.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-36 object-cover bg-slate-100"
                    />
                  )}
                  <div className="p-4 space-y-2">
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold text-[#0F2744]">{c.reference_id}</span>
                      <span>·</span>
                      <span>{c.locality}</span>
                      <span>·</span>
                      <span>{c.category}</span>
                      {c.is_demo === 1 && (
                        <>
                          <span>·</span>
                          <span className="font-mono">DEMO</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-slate-900 leading-snug">{c.title}</h3>
                    <p className="text-xs text-slate-600 line-clamp-2">{c.description}</p>
                  </div>
                </div>

                <div className="px-4 pb-4 pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                    {c.status === 'Resolved' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
                    ) : (
                      <Clock className="h-3.5 w-3.5 text-amber-600" />
                    )}
                    {tStatus(lang, c.status)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenComplaint(c.id)}
                    className="font-semibold text-[#0F2744] hover:text-teal-700 whitespace-nowrap"
                  >
                    Timeline &amp; Details →
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};

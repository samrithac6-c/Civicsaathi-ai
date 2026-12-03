import {AlertTriangle, Info, Plus, TrafficCone} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {DICTIONARY, LOCALITIES} from '../i18n/translations';
import type {TrafficHotspot, TrafficReport, UserProfile} from '../types/civic';
import {apiFetch, formatDateTime} from '../utils/api';
import {HorizontalBarChart} from './Charts';
import {LeafletMapView, type MapMarkerItem} from './LeafletMapView';

export const TrafficDashboard: React.FC<{
  user: UserProfile | null;
  lang: 'en' | 'ta';
  onRequireAuth: () => void;
}> = ({user, lang, onRequireAuth}) => {
  const t = DICTIONARY[lang];
  const [hotspots, setHotspots] = useState<TrafficHotspot[]>([]);
  const [reports, setReports] = useState<TrafficReport[]>([]);
  const [timeDistribution, setTimeDistribution] = useState<Array<{label: string; count: number}>>([]);
  const [disclaimer, setDisclaimer] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');

  const [showForm, setShowForm] = useState(false);
  const [reportType, setReportType] = useState('Recurring Congestion');
  const [locality, setLocality] = useState(user?.locality || 'Adyar');
  const [intersectionName, setIntersectionName] = useState('');
  const [severity, setSeverity] = useState('High');
  const [timeOfDay, setTimeOfDay] = useState('Evening Peak (5-8 PM)');
  const [description, setDescription] = useState('');
  const [msg, setMsg] = useState('');

  const loadTraffic = async () => {
    const res = await apiFetch<{
      hotspots: TrafficHotspot[];
      reports: TrafficReport[];
      timeDistribution: Array<{label: string; count: number}>;
      disclaimer: string;
    }>('/api/traffic/hotspots');
    setHotspots(res.hotspots || []);
    setReports(res.reports || []);
    setTimeDistribution(res.timeDistribution || []);
    setDisclaimer(res.disclaimer || '');
  };

  useEffect(() => {
    loadTraffic();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    await apiFetch('/api/traffic/reports', {
      method: 'POST',
      body: JSON.stringify({
        reportType,
        locality,
        intersectionName,
        severity,
        timeOfDay,
        description,
      }),
    });
    setIntersectionName('');
    setDescription('');
    setShowForm(false);
    setMsg('Traffic report recorded and grouped into hotspot analytics.');
    await loadTraffic();
  };

  const filteredReports = typeFilter === 'All' ? reports : reports.filter((r) => r.report_type === typeFilter);

  const markers: MapMarkerItem[] = hotspots.map((h) => ({
    id: h.key,
    lat: h.latitude,
    lng: h.longitude,
    title: `${h.intersection} (${h.locality})`,
    subtitle: `${h.types.join(', ')} · ${h.reportCount} citizen report(s)`,
    statusText: `${h.maxSeverity} Severity · ${h.priorityRecommendation}`,
    color: h.maxSeverity === 'Critical' ? '#DC2626' : h.maxSeverity === 'High' ? '#D97706' : '#0D9488',
    radiusMeters: 220 + h.reportCount * 60,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.traffic}</h2>
          <p className="text-sm text-slate-600 mt-1">
            Location-grouped citizen reports for congestion, damaged signals, unsafe crossings, and road obstructions.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (user ? setShowForm(!showForm) : onRequireAuth())}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Report Traffic Hotspot
        </button>
      </div>

      {/* Honest Data Source Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
        <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <strong>Source Transparency:</strong> {disclaimer}
        </div>
      </div>

      {msg && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
          {msg}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <select value={reportType} onChange={(e) => setReportType(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              <option value="Recurring Congestion">Recurring Congestion</option>
              <option value="Damaged Traffic Signal">Damaged Traffic Signal</option>
              <option value="Unsafe Pedestrian Crossing">Unsafe Pedestrian Crossing</option>
              <option value="Road Obstruction">Road Obstruction</option>
            </select>
            <select value={locality} onChange={(e) => setLocality(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              {LOCALITIES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
            <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              <option value="Low">Low Severity</option>
              <option value="Medium">Medium Severity</option>
              <option value="High">High Severity</option>
              <option value="Critical">Critical Severity</option>
            </select>
            <select value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              <option value="Morning Peak (8-11 AM)">Morning Peak (8-11 AM)</option>
              <option value="Midday (11 AM-4 PM)">Midday (11 AM-4 PM)</option>
              <option value="Evening Peak (5-8 PM)">Evening Peak (5-8 PM)</option>
              <option value="Night (After 8 PM)">Night (After 8 PM)</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={intersectionName}
              onChange={(e) => setIntersectionName(e.target.value)}
              placeholder="Intersection / Landmark (e.g. Madhya Kailash Junction)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe signal damage, obstruction, or queue delay..."
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-3 py-1.5 text-xs text-slate-600">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-[#0D9488] px-4 py-1.5 text-xs font-semibold text-white">
              Save Traffic Report
            </button>
          </div>
        </form>
      )}

      {/* Map + Time Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Color-Coded Traffic Hotspot Map (Citizen Reports)</span>
            <span>Red: Critical · Amber: High · Teal: Moderate</span>
          </div>
          <LeafletMapView heightClass="h-96" markers={markers} />
        </div>

        <div className="space-y-4">
          <HorizontalBarChart
            title="Time-of-Day Report Frequency"
            items={timeDistribution.map((d) => ({label: d.label, total: d.count}))}
            primaryLabel="Reports"
          />

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <TrafficCone className="h-4 w-4 text-teal-700" />
              Grouped Hotspot Priorities
            </h3>
            <div className="space-y-2.5">
              {hotspots.map((h) => (
                <div key={h.key} className="border-b border-slate-100 pb-2.5 last:border-0 last:pb-0 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-900">
                    <span className="truncate pr-2">{h.intersection}</span>
                    <span
                      className={`font-mono shrink-0 ${
                        h.maxSeverity === 'Critical' ? 'text-red-700' : h.maxSeverity === 'High' ? 'text-amber-700' : 'text-teal-700'
                      }`}
                    >
                      {h.maxSeverity}
                    </span>
                  </div>
                  <div className="text-slate-600 mt-0.5">
                    {h.locality} · <span className="font-mono tabular-nums">{h.reportCount}</span> report(s) · {h.priorityRecommendation}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Citizen Traffic Reports Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Citizen-Reported Traffic Incidents ({filteredReports.length})</h3>
          <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
            {['All', 'Recurring Congestion', 'Damaged Traffic Signal', 'Unsafe Pedestrian Crossing', 'Road Obstruction'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setTypeFilter(f)}
                className={`px-2.5 py-1 rounded text-xs font-medium ${
                  typeFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Intersection</th>
                <th className="py-2.5 px-4 font-semibold">Category</th>
                <th className="py-2.5 px-4 font-semibold">Peak Time</th>
                <th className="py-2.5 px-4 font-semibold">Severity</th>
                <th className="py-2.5 px-4 font-semibold">Source</th>
                <th className="py-2.5 px-4 font-semibold">Logged</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReports.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{r.intersection_name}</div>
                    <div className="text-slate-500">{r.locality} · {r.description}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-700">{r.report_type}</td>
                  <td className="py-3 px-4 text-slate-600">{r.time_of_day}</td>
                  <td className="py-3 px-4 font-medium">
                    <span className="inline-flex items-center gap-1">
                      <AlertTriangle className={`h-3.5 w-3.5 ${r.severity === 'Critical' ? 'text-red-600' : 'text-amber-600'}`} />
                      {r.severity}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-600">
                    {r.data_source} {r.is_demo ? '(DEMO)' : ''}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-500">{formatDateTime(r.created_at, lang)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

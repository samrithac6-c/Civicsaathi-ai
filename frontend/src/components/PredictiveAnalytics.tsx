import {AlertCircle, TrendingUp} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {DICTIONARY} from '../i18n/translations';
import {apiFetch} from '../utils/api';
import {HorizontalBarChart, MonthlyTrendChart} from './Charts';
import {LeafletMapView, type MapMarkerItem} from './LeafletMapView';

interface PredictivePayload {
  categoryStats: Array<{category: string; total: number; resolved_count: number; high_urgency_count: number}>;
  localityStats: Array<{locality: string; total: number; reopened_count: number; active_count: number}>;
  monthlyTrends: Array<{month: string; complaints: number; resolved: number}>;
  liveHotspots: Array<{
    locality: string;
    topCategory: string;
    latitude: number;
    longitude: number;
    supportingComplaints: number;
    activeOpen: number;
    reopenedCount: number;
    riskLevel: string;
    predictedDelta: string;
    confidence: number;
    rationale: string;
    limitations: string;
  }>;
  engineLabel: string;
}

export const PredictiveAnalytics: React.FC<{lang: 'en' | 'ta'}> = ({lang}) => {
  const t = DICTIONARY[lang];
  const [data, setData] = useState<PredictivePayload | null>(null);

  useEffect(() => {
    apiFetch<PredictivePayload>('/api/analytics/predictive').then(setData);
  }, []);

  if (!data) {
    return <div className="py-12 text-center text-sm text-slate-500">{t.common.loading}</div>;
  }

  const markers: MapMarkerItem[] = data.liveHotspots.map((h) => ({
    id: h.locality,
    lat: h.latitude,
    lng: h.longitude,
    title: `${h.locality} (${h.riskLevel} Risk Projection)`,
    subtitle: `${h.topCategory} · ${h.supportingComplaints} historical reports`,
    statusText: `${Math.round(h.confidence * 100)}% confidence · ${h.predictedDelta}`,
    color: h.riskLevel === 'High' ? '#DC2626' : h.riskLevel === 'Elevated' ? '#D97706' : '#0D9488',
    radiusMeters: 420 + h.supportingComplaints * 110,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.predictive}</h2>
          <p className="text-sm text-slate-600 mt-1">
            Historical trend analysis across complaint frequency, recurrence, reopened tickets, and locality density.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-600 border border-slate-200 bg-white px-3 py-1.5 rounded-lg">
          Engine: {data.engineLabel}
        </span>
      </div>

      {/* Limitations Notice */}
      <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
        <AlertCircle className="h-4 w-4 text-[#0F2744] shrink-0 mt-0.5" />
        <div>
          <strong>Analytical Limitations:</strong> Predictive hotspot indicators are statistical projections derived from historical CivicSaathi database records and seasonal patterns. They highlight areas needing preventive attention and are <strong>not confirmed future events</strong>.
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-slate-900">Predictive Civic Hotspot Map</div>
          <LeafletMapView heightClass="h-80" markers={markers} />
        </div>

        <MonthlyTrendChart title="Monthly Complaint vs. Resolution Trend" points={data.monthlyTrends} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <HorizontalBarChart
          title="Category-Wise Complaint Volume & Resolution"
          items={data.categoryStats.map((c) => ({
            label: c.category,
            total: c.total,
            secondary: c.resolved_count,
          }))}
        />

        <HorizontalBarChart
          title="Locality-Wise Active & Total Distribution"
          items={data.localityStats.map((l) => ({
            label: l.locality,
            total: l.total,
            secondary: l.total - l.active_count,
          }))}
          primaryLabel="Total Reported"
          secondaryLabel="Closed"
        />
      </div>

      {/* Explainable Hotspot Projection Cards */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
          <TrendingUp className="h-4 w-4 text-teal-700" />
          Locality Risk Projections &amp; Supporting Evidence
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.liveHotspots.map((spot) => (
            <div key={spot.locality} className="rounded-lg border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-900">
                  {spot.locality} · {spot.topCategory}
                </span>
                <span
                  className={`font-mono font-semibold ${
                    spot.riskLevel === 'High' ? 'text-red-700' : spot.riskLevel === 'Elevated' ? 'text-amber-700' : 'text-teal-800'
                  }`}
                >
                  {spot.riskLevel} Risk ({Math.round(spot.confidence * 100)}% conf.)
                </span>
              </div>
              <div className="text-slate-700 font-medium">{spot.predictedDelta}</div>
              <p className="text-slate-600">{spot.rationale}</p>
              <p className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">{spot.limitations}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

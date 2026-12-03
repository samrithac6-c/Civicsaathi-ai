import {Accessibility, AlertTriangle, CheckCircle2, Navigation, Plus, ShieldAlert} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {DICTIONARY, LOCALITIES} from '../i18n/translations';
import type {AccessibilityBarrier, AccessibilityEdge, AccessibilityNode, UserProfile} from '../types/civic';
import {apiFetch, formatDateTime} from '../utils/api';
import {LeafletMapView, type MapMarkerItem, type MapPolylineItem} from './LeafletMapView';

interface RouteResult {
  found: boolean;
  totalDistanceM?: number;
  hasCaution?: boolean;
  pathNodes: AccessibilityNode[];
  segments: AccessibilityEdge[];
  disclaimer?: string;
  message?: string;
}

export const AccessibilityMapper: React.FC<{
  user: UserProfile | null;
  lang: 'en' | 'ta';
  onRequireAuth: () => void;
}> = ({user, lang, onRequireAuth}) => {
  const t = DICTIONARY[lang];
  const [nodes, setNodes] = useState<AccessibilityNode[]>([]);
  const [edges, setEdges] = useState<AccessibilityEdge[]>([]);
  const [barriers, setBarriers] = useState<AccessibilityBarrier[]>([]);
  const [disclaimer, setDisclaimer] = useState('');

  const [fromNode, setFromNode] = useState('node-a');
  const [toNode, setToNode] = useState('node-d');
  const [mobilityProfile, setMobilityProfile] = useState<'wheelchair' | 'elderly' | 'visually_impaired'>('wheelchair');
  const [routeResult, setRouteResult] = useState<RouteResult | null>(null);

  const [showBarrierForm, setShowBarrierForm] = useState(false);
  const [barTitle, setBarTitle] = useState('');
  const [barType, setBarType] = useState('Broken Ramp');
  const [barSeverity, setBarSeverity] = useState<'Low' | 'Medium' | 'High'>('High');
  const [barLocality, setBarLocality] = useState(user?.locality || 'Adyar');
  const [barEdgeId, setBarEdgeId] = useState('');
  const [barDesc, setBarDesc] = useState('');
  const [notice, setNotice] = useState('');

  const loadGraph = async () => {
    const res = await apiFetch<{
      nodes: AccessibilityNode[];
      edges: AccessibilityEdge[];
      barriers: AccessibilityBarrier[];
      disclaimer: string;
    }>('/api/accessibility/graph');
    setNodes(res.nodes || []);
    setEdges(res.edges || []);
    setBarriers(res.barriers || []);
    setDisclaimer(res.disclaimer || '');
  };

  const computeRoute = async (start = fromNode, end = toNode, prof = mobilityProfile) => {
    if (!start || !end) return;
    const res = await apiFetch<RouteResult>(
      `/api/accessibility/route?from=${encodeURIComponent(start)}&to=${encodeURIComponent(end)}&profile=${encodeURIComponent(prof)}`
    );
    setRouteResult(res);
  };

  useEffect(() => {
    loadGraph().then(() => computeRoute('node-a', 'node-d', 'wheelchair'));
  }, []);

  const handleFindRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    await computeRoute();
  };

  const handleReportBarrier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    await apiFetch('/api/accessibility/barriers', {
      method: 'POST',
      body: JSON.stringify({
        title: barTitle,
        barrierType: barType,
        severity: barSeverity,
        locality: barLocality,
        edgeId: barEdgeId || undefined,
        description: barDesc,
      }),
    });
    setBarTitle('');
    setBarDesc('');
    setShowBarrierForm(false);
    setNotice('Accessibility barrier logged (marked Unverified until officer/community verification) and graph updated.');
    await loadGraph();
    await computeRoute();
  };

  const handleBarrierStatus = async (barrierId: string, status: 'verified' | 'cleared') => {
    await apiFetch(`/api/accessibility/barriers/${barrierId}`, {
      method: 'PATCH',
      body: JSON.stringify({status}),
    });
    await loadGraph();
    await computeRoute();
  };

  const markers: MapMarkerItem[] = [
    ...nodes.map((n) => ({
      id: n.id,
      lat: n.latitude,
      lng: n.longitude,
      title: `${n.code} · ${n.name}`,
      subtitle: `${n.locality} · ${n.node_type.replace('_', ' ')}`,
      statusText: 'Navigation Graph Node',
      color: '#0F2744',
    })),
    ...barriers
      .filter((b) => b.status !== 'cleared')
      .map((b) => ({
        id: b.id,
        lat: b.latitude,
        lng: b.longitude,
        title: `${b.barrier_type}: ${b.title}`,
        subtitle: b.description,
        statusText: `${b.status === 'verified' ? 'Verified Barrier' : 'Unverified Report'} · ${b.severity}`,
        color: b.severity === 'High' ? '#DC2626' : '#D97706',
      })),
  ];

  const routeSegmentIds = new Set((routeResult?.segments || []).map((s) => s.id));

  const polylines: MapPolylineItem[] = edges.map((edge) => {
    const isSelectedRoute = routeSegmentIds.has(edge.id);
    const color = isSelectedRoute
      ? '#0284C7'
      : edge.accessibility_status === 'blocked'
        ? '#DC2626'
        : edge.accessibility_status === 'caution'
          ? '#D97706'
          : '#0D9488';

    return {
      id: edge.id,
      coords: [
        [edge.from_lat, edge.from_lng],
        [edge.to_lat, edge.to_lng],
      ],
      color,
      weight: isSelectedRoute ? 6 : 3,
      dashArray: edge.accessibility_status === 'blocked' ? '6 6' : undefined,
      label: `${edge.from_name} → ${edge.to_name} (${edge.distance_m}m · ${edge.accessibility_status.toUpperCase()}): ${edge.surface_note}`,
    };
  });

  const canVerify = user?.role === 'department_officer' || user?.role === 'admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{t.nav.accessibility}</h2>
          <p className="text-sm text-slate-600 mt-1">
            Live Accessible Navigation Graph helping wheelchair users, seniors, and visually impaired pedestrians detour around reported obstacles.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (user ? setShowBarrierForm(!showBarrierForm) : onRequireAuth())}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2744] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          Report Accessibility Barrier
        </button>
      </div>

      {/* Explicit Unverified Safety Disclaimer */}
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
        <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <strong>Safety &amp; Verification Notice:</strong> {disclaimer}
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-medium text-teal-900">
          {notice}
        </div>
      )}

      {showBarrierForm && (
        <form onSubmit={handleReportBarrier} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="text-xs font-semibold text-slate-900">Log New Footpath / Ramp Obstacle (Marked Unverified Initially)</div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <input
              type="text"
              required
              value={barTitle}
              onChange={(e) => setBarTitle(e.target.value)}
              placeholder="Obstacle title (e.g. Broken curb ramp)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <select value={barType} onChange={(e) => setBarType(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              <option value="Broken Ramp">Broken Ramp</option>
              <option value="Blocked Footpath">Blocked Footpath</option>
              <option value="Damaged Pathway">Damaged Pathway</option>
              <option value="Unsafe Crossing">Unsafe Crossing</option>
              <option value="Missing Facility">Missing Facility</option>
              <option value="Obstructed Walkway">Obstructed Walkway</option>
            </select>
            <select value={barSeverity} onChange={(e) => setBarSeverity(e.target.value as 'Low' | 'Medium' | 'High')} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              <option value="High">High (Blocks Route)</option>
              <option value="Medium">Medium (Caution)</option>
              <option value="Low">Low (Minor)</option>
            </select>
            <select value={barLocality} onChange={(e) => setBarLocality(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              {LOCALITIES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select value={barEdgeId} onChange={(e) => setBarEdgeId(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white">
              <option value="">Optional: Link to Navigation Segment</option>
              {edges.map((ed) => (
                <option key={ed.id} value={ed.id}>
                  {ed.from_name} → {ed.to_name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={barDesc}
              onChange={(e) => setBarDesc(e.target.value)}
              placeholder="Describe clearance width, curb height, or tactile hazard..."
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowBarrierForm(false)} className="px-3 py-1.5 text-xs text-slate-600">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-[#0D9488] px-4 py-1.5 text-xs font-semibold text-white">
              Submit Barrier Report
            </button>
          </div>
        </form>
      )}

      {/* Route Planner + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="space-y-4">
          <form onSubmit={handleFindRoute} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3.5">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <Navigation className="h-4 w-4 text-teal-700" />
              Barrier-Avoiding Safe Route Finder
            </h3>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mobility Profile</label>
              <select
                value={mobilityProfile}
                onChange={(e) => setMobilityProfile(e.target.value as typeof mobilityProfile)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                <option value="wheelchair">Wheelchair / Mobility Aid</option>
                <option value="elderly">Elderly Pedestrian (Low Curb)</option>
                <option value="visually_impaired">Visually Impaired (Tactile &amp; Crossing)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Node</label>
              <select
                value={fromNode}
                onChange={(e) => setFromNode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.locality}: {n.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Destination Node</label>
              <select
                value={toNode}
                onChange={(e) => setToNode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.locality}: {n.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-[#0F2744] py-2.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Find Accessible Detour
            </button>
          </form>

          {routeResult && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">Recommended Route</span>
                {routeResult.found && (
                  <span className="font-mono font-semibold text-teal-800 tabular-nums">
                    {routeResult.totalDistanceM}m total
                  </span>
                )}
              </div>
              {!routeResult.found ? (
                <p className="text-xs text-amber-800">{routeResult.message}</p>
              ) : (
                <div className="space-y-2">
                  {routeResult.segments.map((seg, i) => (
                    <div key={seg.id} className="rounded-lg border border-slate-200 p-2.5 text-xs space-y-1">
                      <div className="font-semibold text-slate-900">
                        {i + 1}. {seg.from_name} ↔ {seg.to_name} ({seg.distance_m}m)
                      </div>
                      <div className="text-slate-600">{seg.surface_note}</div>
                      <div className="text-[11px] text-slate-500">
                        Status: <strong>{seg.accessibility_status}</strong> · Checked {formatDateTime(seg.last_verified_at, lang)}
                      </div>
                    </div>
                  ))}
                  <p className="text-[11px] text-slate-500">{routeResult.disclaimer}</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="lg:col-span-2 space-y-2">
          <div className="flex flex-wrap items-center justify-between text-xs text-slate-600">
            <span className="font-semibold text-slate-900 flex items-center gap-1.5">
              <Accessibility className="h-4 w-4 text-teal-700" />
              Live Accessible Navigation Graph (OpenStreetMap)
            </span>
            <span>Blue: Recommended Route · Teal: Accessible · Amber: Caution · Red Dashed: Blocked</span>
          </div>
          <LeafletMapView heightClass="h-[440px]" markers={markers} polylines={polylines} />
        </div>
      </div>

      {/* Reported Barriers List */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Reported Accessibility Barriers ({barriers.length})</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {barriers.map((b) => (
            <div key={b.id} className="rounded-lg border border-slate-200 p-3.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{b.title}</span>
                <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                  {b.status === 'cleared' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-teal-700" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  {b.status === 'reported' ? 'Unverified' : b.status}
                </span>
              </div>
              <div className="text-slate-500">
                {b.locality} · {b.barrier_type} · {b.severity} Severity
              </div>
              <p className="text-slate-700">{b.description}</p>
              {canVerify && b.status !== 'cleared' && (
                <div className="flex gap-2 pt-1">
                  {b.status === 'reported' && (
                    <button
                      type="button"
                      onClick={() => handleBarrierStatus(b.id, 'verified')}
                      className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-50"
                    >
                      Verify Barrier
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleBarrierStatus(b.id, 'cleared')}
                    className="rounded bg-[#0D9488] px-2.5 py-1 text-[11px] font-medium text-white"
                  >
                    Mark Cleared &amp; Reopen Path
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

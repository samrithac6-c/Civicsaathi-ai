import L from 'leaflet';
import React, {useEffect, useRef} from 'react';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  statusText: string;
  color: string;
  radiusMeters?: number;
}

export interface MapPolylineItem {
  id: string;
  coords: Array<[number, number]>;
  color: string;
  weight?: number;
  dashArray?: string;
  label: string;
}

interface LeafletMapViewProps {
  center?: [number, number];
  zoom?: number;
  heightClass?: string;
  markers?: MapMarkerItem[];
  polylines?: MapPolylineItem[];
  onMarkerSelect?: (id: string) => void;
}

function buildPopupElement(title: string, subtitle: string, statusText: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'text-xs space-y-1 max-w-[220px]';

  const h = document.createElement('div');
  h.className = 'font-semibold text-slate-900 leading-snug';
  h.textContent = title;

  const sub = document.createElement('div');
  sub.className = 'text-slate-600 leading-snug';
  sub.textContent = subtitle;

  const st = document.createElement('div');
  st.className = 'font-mono text-[11px] font-medium text-teal-700 pt-0.5';
  st.textContent = statusText;

  wrap.appendChild(h);
  wrap.appendChild(sub);
  wrap.appendChild(st);
  return wrap;
}

export const LeafletMapView: React.FC<LeafletMapViewProps> = ({
  center = [13.035, 80.242],
  zoom = 12,
  heightClass = 'h-80',
  markers = [],
  polylines = [],
  onMarkerSelect,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center,
      zoom,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    const bounds: L.LatLngExpression[] = [];

    for (const line of polylines) {
      if (line.coords.length < 2) continue;
      const poly = L.polyline(line.coords, {
        color: line.color,
        weight: line.weight || 4,
        opacity: 0.9,
        dashArray: line.dashArray,
      });
      const tip = document.createElement('div');
      tip.className = 'text-xs font-medium text-slate-800';
      tip.textContent = line.label;
      poly.bindPopup(tip);
      poly.addTo(group);
      for (const c of line.coords) bounds.push(c);
    }

    for (const m of markers) {
      if (typeof m.lat !== 'number' || typeof m.lng !== 'number') continue;
      bounds.push([m.lat, m.lng]);

      if (m.radiusMeters) {
        L.circle([m.lat, m.lng], {
          radius: m.radiusMeters,
          color: m.color,
          fillColor: m.color,
          fillOpacity: 0.18,
          weight: 2,
        })
          .bindPopup(buildPopupElement(m.title, m.subtitle, m.statusText))
          .addTo(group);
      }

      const marker = L.circleMarker([m.lat, m.lng], {
        radius: 8,
        color: '#FFFFFF',
        weight: 2,
        fillColor: m.color,
        fillOpacity: 0.95,
      });

      marker.bindPopup(buildPopupElement(m.title, m.subtitle, m.statusText));
      marker.on('click', () => {
        if (onMarkerSelect) onMarkerSelect(m.id);
      });
      marker.addTo(group);
    }

    if (bounds.length > 1) {
      map.fitBounds(L.latLngBounds(bounds), {padding: [28, 28], maxZoom: 15});
    } else if (bounds.length === 1) {
      map.setView(bounds[0], 14);
    } else {
      map.setView(center, zoom);
    }
  }, [markers, polylines, center, zoom, onMarkerSelect]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-xl border border-slate-200 bg-slate-100 overflow-hidden`}
    />
  );
};

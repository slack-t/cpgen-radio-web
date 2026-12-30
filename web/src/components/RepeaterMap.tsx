import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers, LocateFixed, Search } from 'lucide-react';
import type { MapChannelMarker, MapProviderMeta, MapZoneShape, ViewSnapshot } from '../types';

interface RepeaterMapProps {
  snapshot: ViewSnapshot | null;
  providers: MapProviderMeta[];
  defaultProvider: string;
  pickMode?: boolean;
  onPickPoint?: (lat: number, lon: number) => void;
  heightClass?: string;
}

const MODE_COLORS: Record<string, string> = {
  FM: '#059669',
  DMR: '#0284c7',
  'D-STAR': '#d97706',
  C4FM: '#4f46e5',
  NXDN: '#db2777',
};

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function markerCoords(m: MapChannelMarker): [number, number] | null {
  const lat = m.lat ?? m.latitude;
  const lon = m.lon ?? m.longitude;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }
  return [lat, lon];
}

function zoneColor(zone: MapZoneShape, idx: number): string {
  if (zone.is_roaming || zone.is_gps_roaming) return '#0284c7';
  if (zone.is_dok_voronoi || zone.is_dok_distrikt) return '#0d9488';
  const palette = ['#d97706', '#2563eb', '#059669', '#dc2626', '#7c3aed', '#0891b2'];
  return palette[idx % palette.length];
}

export function RepeaterMap({
  snapshot,
  providers,
  defaultProvider,
  pickMode = false,
  onPickPoint,
  heightClass = 'h-[560px]',
}: RepeaterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const dataLayerRef = useRef<L.LayerGroup | null>(null);

  const [providerKey, setProviderKey] = useState(defaultProvider || 'OpenStreetMap');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeModes, setActiveModes] = useState<Record<string, boolean>>({
    FM: true,
    DMR: true,
    'D-STAR': true,
    C4FM: true,
    NXDN: true,
  });
  const [showZones, setShowZones] = useState(true);

  const channels = useMemo(() => snapshot?.map?.channels || [], [snapshot]);
  const zones = useMemo(() => snapshot?.map?.zones || [], [snapshot]);

  const filteredChannels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return channels.filter((ch) => {
      const modeKey = (ch.mode || 'FM').toUpperCase();
      if (activeModes[modeKey] === false) return false;
      if (!q) return true;
      const hay = `${ch.name || ''} ${ch.callsign || ''} ${ch.city || ''} ${ch.network || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [channels, searchQuery, activeModes]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [51.1657, 10.4515],
      zoom: 6,
      preferCanvas: true,
    });
    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    dataLayerRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      dataLayerRef.current = null;
    };
  }, []);

  // Click handler for coordinate picking
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const handler = (ev: L.LeafletMouseEvent) => {
      if (pickMode && onPickPoint) {
        onPickPoint(Number(ev.latlng.lat.toFixed(5)), Number(ev.latlng.lng.toFixed(5)));
      }
    };
    map.on('click', handler);
    map.getContainer().style.cursor = pickMode ? 'crosshair' : '';
    return () => {
      map.off('click', handler);
      map.getContainer().style.cursor = '';
    };
  }, [pickMode, onPickPoint]);

  // Update tile layer when provider changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const info =
      providers.find((p) => p.key === providerKey) ||
      providers[0] || {
        key: 'OpenStreetMap',
        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '© OpenStreetMap contributors',
        subdomains: ['a', 'b', 'c'],
      };
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const opts: L.TileLayerOptions = {
      attribution: info.attribution,
      maxZoom: 18,
    };
    if (info.subdomains && info.subdomains.length > 0) {
      opts.subdomains = info.subdomains;
    }
    tileLayerRef.current = L.tileLayer(info.url, opts).addTo(map);
  }, [providerKey, providers]);

  // Render markers and zone shapes
  useEffect(() => {
    const map = mapRef.current;
    const layer = dataLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const bounds: [number, number][] = [];

    if (showZones) {
      zones.forEach((zone, idx) => {
        const color = zoneColor(zone, idx);
        const tooltipText = escapeHtml(zone.name) + (zone.note ? ` — ${escapeHtml(zone.note)}` : '');

        if (zone.cells && zone.cells.length > 0) {
          for (const poly of zone.cells) {
            if (poly.length >= 3) {
              L.polygon(poly, {
                color,
                weight: 1.4,
                fillColor: color,
                fillOpacity: 0.1,
              })
                .bindTooltip(tooltipText)
                .addTo(layer);
              poly.forEach((pt) => bounds.push(pt));
            }
          }
        } else if (zone.points && zone.points.length > 0) {
          const validPts = zone.points.filter(
            (pt): pt is [number, number] =>
              Array.isArray(pt) &&
              pt.length >= 2 &&
              typeof pt[0] === 'number' &&
              typeof pt[1] === 'number'
          );
          const radiusM = Math.max(500, (zone.radius_km || 0) * 1000);
          if (zone.mode === 'route' && validPts.length >= 2) {
            L.polyline(validPts, { color, weight: 3, opacity: 0.8 })
              .bindTooltip(tooltipText)
              .addTo(layer);
          }
          for (const pt of validPts) {
            if (zone.radius_km && zone.radius_km > 0) {
              L.circle(pt, {
                radius: radiusM,
                color,
                weight: 1.5,
                fillColor: color,
                fillOpacity: 0.08,
                dashArray: zone.is_roaming ? '5 4' : undefined,
              })
                .bindTooltip(tooltipText)
                .addTo(layer);
            }
            bounds.push(pt);
          }
        }
      });
    }

    for (const ch of filteredChannels) {
      const coords = markerCoords(ch);
      if (!coords) continue;
      bounds.push(coords);
      const modeKey = (ch.mode || 'FM').toUpperCase();
      const fill = MODE_COLORS[modeKey] || '#64748b';
      const rx = ch.rx_frequency ?? ch.rx_mhz;
      const tx = ch.tx_frequency ?? ch.tx_mhz;
      const freqLine =
        typeof rx === 'number'
          ? `RX ${rx.toFixed(4)} MHz${typeof tx === 'number' ? ` · TX ${tx.toFixed(4)} MHz` : ''}`
          : '';
      const extraParts: string[] = [];
      if (ch.color_code != null) extraParts.push(`CC ${escapeHtml(ch.color_code)}`);
      if (ch.ctcss_uplink != null) extraParts.push(`CTCSS ${escapeHtml(ch.ctcss_uplink)} Hz`);
      if (ch.network) extraParts.push(escapeHtml(ch.network));
      const zonesLine =
        ch.zones && ch.zones.length > 0
          ? `<div style="margin-top:4px;font-size:11px;opacity:0.8">Zones: ${escapeHtml(
              ch.zones.slice(0, 6).join(', ')
            )}</div>`
          : '';

      const popupHtml = `
        <div style="min-width:190px;line-height:1.4">
          <div style="font-weight:600;font-family:var(--font-mono);font-size:13px">${escapeHtml(
            ch.callsign || ch.name
          )}</div>
          <div style="font-size:11px;margin-top:2px;font-weight:600;color:${fill}">${escapeHtml(
            modeKey
          )}${extraParts.length ? ` · ${extraParts.join(' · ')}` : ''}</div>
          ${freqLine ? `<div style="font-family:var(--font-mono);font-size:11px;margin-top:3px">${escapeHtml(freqLine)}</div>` : ''}
          ${ch.city ? `<div style="font-size:11px;opacity:0.8;margin-top:2px">${escapeHtml(ch.city)}</div>` : ''}
          ${zonesLine}
        </div>
      `;

      L.circleMarker(coords, {
        radius: 5.5,
        color: '#ffffff',
        weight: 1.2,
        fillColor: fill,
        fillOpacity: 0.9,
      })
        .bindPopup(popupHtml)
        .addTo(layer);
    }

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 11 });
    }
  }, [filteredChannels, zones, showZones]);

  return (
    <div className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              className="input-field w-48 py-1 pl-8 text-xs"
              placeholder="Filter callsign / city…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {Object.entries(MODE_COLORS).map(([mode, color]) => {
              const active = activeModes[mode] !== false;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() =>
                    setActiveModes((prev) => ({ ...prev, [mode]: !active }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-opacity ${
                    active
                      ? 'border-[var(--border-strong)] bg-[var(--surface-panel)] opacity-100'
                      : 'border-transparent opacity-45'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  {mode}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label className="flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={showZones}
              onChange={(e) => setShowZones(e.target.checked)}
              className="accent-amber-600"
            />
            Zones ({zones.length})
          </label>
          <span className="font-mono text-[var(--text-muted)]">
            {filteredChannels.length} markers
          </span>
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <select
              className="input-field w-auto py-1 text-xs"
              value={providerKey}
              onChange={(e) => setProviderKey(e.target.value)}
            >
              {providers.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.key}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {pickMode && (
        <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
          <LocateFixed className="h-3.5 w-3.5" />
          Click anywhere on the map to capture coordinates for your geo-zone.
        </div>
      )}

      <div ref={containerRef} className={`w-full ${heightClass}`} />
    </div>
  );
}

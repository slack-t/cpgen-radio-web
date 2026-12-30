import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Search } from 'lucide-react';
import type { DiagnosisData, SnapshotZoneGroup } from '../types';

interface DiagnosticsPanelProps {
  diagnosis: DiagnosisData | null;
  zoneGroups: SnapshotZoneGroup[];
}

const LIMIT_LABELS: Record<string, string> = {
  channels: 'Total Channels',
  zones: 'Total Zones',
  channels_per_zone: 'Max Channels / Zone',
  contacts: 'Contacts & Talkgroups',
  radio_alias: 'Radio Alias Length',
  roaming_channels: 'Roaming Channels',
  roaming_channels_per_zone: 'Max Roaming Ch / Zone',
  roaming_zones: 'Roaming Zones',
  gps_roaming_zones: 'GPS Roaming Zones',
  channels_per_roaming_zone: 'Channels / Roam List',
  scan_list_channels: 'Max Channels / Scan List',
  scan_lists: 'Scan Lists',
};

export function DiagnosticsPanel({ diagnosis, zoneGroups }: DiagnosticsPanelProps) {
  const [zoneQuery, setZoneQuery] = useState('');
  const [expandedZone, setExpandedZone] = useState<string | null>(null);

  const filteredZones = useMemo(() => {
    const q = zoneQuery.trim().toLowerCase();
    if (!q) return zoneGroups;
    return zoneGroups.filter(
      (z) =>
        z.name.toLowerCase().includes(q) ||
        z.kind.toLowerCase().includes(q) ||
        z.channels.some(
          (ch) =>
            ch.name.toLowerCase().includes(q) ||
            ch.callsign.toLowerCase().includes(q)
        )
    );
  }, [zoneGroups, zoneQuery]);

  if (!diagnosis && zoneGroups.length === 0) {
    return (
      <div className="panel p-8 text-center text-sm text-[var(--text-secondary)]">
        Run a live preview or select a built codeplug snapshot to inspect device capacity limits and
        zone channel tables.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {diagnosis && (
        <>
          <div
            className={`flex items-start gap-3 rounded-xl border p-4 ${
              diagnosis.fits
                ? 'border-emerald-500/30 bg-emerald-500/8 text-emerald-800 dark:text-emerald-300'
                : 'border-red-500/35 bg-red-500/10 text-red-800 dark:text-red-300'
            }`}
          >
            {diagnosis.fits ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            )}
            <div>
              <div className="font-semibold">
                {diagnosis.fits
                  ? `Fits within all ${diagnosis.model} hardware limits`
                  : `${diagnosis.violations.length} hard hardware limit violation(s) on ${diagnosis.model}`}
              </div>
              {!diagnosis.fits && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-xs">
                  {diagnosis.violations.map((v, idx) => (
                    <li key={`${v.key}-${v.scope}-${idx}`}>
                      <span className="font-medium">{LIMIT_LABELS[v.key] || v.key}</span>
                      {v.scope ? ` (${v.scope})` : ''}: {v.used} / {v.maximum} ({v.percent}%)
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {diagnosis.headroom.map((row) => {
              const pct = Math.min(100, row.percent);
              const barColor = row.over
                ? 'bg-red-500'
                : row.percent >= 85
                  ? 'bg-amber-500'
                  : 'bg-emerald-500';
              return (
                <div key={`${row.key}-${row.scope}`} className="panel p-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[var(--text-secondary)]">
                      {LIMIT_LABELS[row.key] || row.key}
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        row.over ? 'text-red-600 dark:text-red-400' : ''
                      }`}
                    >
                      {row.used.toLocaleString()} / {row.maximum.toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
                    <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span className="truncate">{row.scope || 'Codeplug total'}</span>
                    <span className="font-mono">{row.percent.toFixed(1)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {zoneGroups.length > 0 && (
        <div className="panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3">
            <div>
              <h3 className="text-sm font-semibold">
                Generated Zones &amp; Channels ({zoneGroups.length} zones)
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Click any zone row to inspect its exact frequency, mode, tone, and scan/roaming
                membership.
              </p>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                className="input-field w-56 py-1.5 pl-8 text-xs"
                placeholder="Search zone or callsign…"
                value={zoneQuery}
                onChange={(e) => setZoneQuery(e.target.value)}
              />
            </div>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredZones.map((zone) => {
              const isOpen = expandedZone === zone.name;
              return (
                <div key={zone.name}>
                  <button
                    type="button"
                    onClick={() => setExpandedZone(isOpen ? null : zone.name)}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm transition-colors hover:bg-[var(--surface-subtle)]"
                  >
                    <div className="flex items-center gap-2.5">
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
                      )}
                      <span className="font-mono font-medium">{zone.name}</span>
                      <span className="rounded bg-stone-200/70 px-2 py-0.5 text-[11px] text-[var(--text-secondary)] dark:bg-zinc-800">
                        {zone.kind}
                      </span>
                    </div>
                    <span className="font-mono text-xs text-[var(--text-secondary)]">
                      {zone.channels.length} ch
                    </span>
                  </button>

                  {isOpen && (
                    <div className="overflow-x-auto border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)]">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                          <tr>
                            <th className="px-4 py-2">Channel</th>
                            <th className="px-4 py-2">Callsign</th>
                            <th className="px-4 py-2">Mode</th>
                            <th className="px-4 py-2">RX MHz</th>
                            <th className="px-4 py-2">TX MHz</th>
                            <th className="px-4 py-2">Tone / CC</th>
                            <th className="px-4 py-2">Network</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)] font-mono">
                          {zone.channels.map((ch, idx) => (
                            <tr key={`${ch.name}-${idx}`}>
                              <td className="px-4 py-1.5 font-sans font-medium">{ch.name}</td>
                              <td className="px-4 py-1.5">{ch.callsign}</td>
                              <td className="px-4 py-1.5">
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    ch.mode === 'FM'
                                      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                      : ch.mode === 'DMR'
                                        ? 'bg-sky-500/12 text-sky-700 dark:text-sky-400'
                                        : 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {ch.mode}
                                </span>
                              </td>
                              <td className="px-4 py-1.5">{ch.rx_frequency.toFixed(4)}</td>
                              <td className="px-4 py-1.5">{ch.tx_frequency.toFixed(4)}</td>
                              <td className="px-4 py-1.5 text-[var(--text-secondary)]">
                                {ch.mode === 'DMR'
                                  ? ch.color_code != null
                                    ? `CC ${ch.color_code}`
                                    : '—'
                                  : ch.ctcss_uplink != null
                                    ? `${ch.ctcss_uplink} Hz`
                                    : '—'}
                              </td>
                              <td className="px-4 py-1.5 font-sans text-[var(--text-secondary)]">
                                {ch.network || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

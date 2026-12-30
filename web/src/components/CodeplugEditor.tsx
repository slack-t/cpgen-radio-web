import { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  LocateFixed,
  Map as MapIcon,
  Play,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { api, codeplugLabel } from '../api';
import type {
  AppMeta,
  CodeplugEntry,
  CpgenConfigData,
  GeoZoneConfig,
  ManufacturerInfo,
  PreviewResponse,
} from '../types';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { RepeaterMap } from './RepeaterMap';

interface CodeplugEditorProps {
  codeplug: CodeplugEntry;
  configData: CpgenConfigData;
  manufacturers: ManufacturerInfo[];
  meta: AppMeta | null;
  initialTab?: 'settings' | 'map' | 'diagnostics';
  dirty: boolean;
  saving: boolean;
  onUpdateCodeplug: (next: CodeplugEntry) => void;
  onSave: () => Promise<void>;
  onGenerate: (only: string) => void;
  onBack: () => void;
}

const BANDS = ['2m', '70cm', '23cm', '6m', '10m'];
const MODES = ['FM', 'DMR', 'D-STAR', 'C4FM', 'NXDN'];

export function CodeplugEditor({
  codeplug,
  configData,
  manufacturers,
  meta,
  initialTab = 'settings',
  dirty,
  saving,
  onUpdateCodeplug,
  onSave,
  onGenerate,
  onBack,
}: CodeplugEditorProps) {
  const [tab, setTab] = useState<'settings' | 'map' | 'diagnostics'>(initialTab);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [withCoverage, setWithCoverage] = useState(false);
  const [pickForGeoIndex, setPickForGeoIndex] = useState<number | null>(null);
  const [countryInput, setCountryInput] = useState('');

  const label = codeplugLabel(codeplug);
  const expertMode = configData.expert_mode !== false;

  const makerObj = manufacturers.find(
    (m) => m.name.toLowerCase() === (codeplug.manufacturer || '').toLowerCase()
  );
  const modelObj = makerObj?.models.find(
    (mod) => mod.model.toLowerCase() === (codeplug.model || '').toLowerCase()
  );

  // In expert mode edits go to codeplug.zones; otherwise display effective global zones
  const effectiveZones = expertMode ? codeplug.zones || {} : configData.zones || {};
  const geoZones: GeoZoneConfig[] = effectiveZones.geo_zones || [];

  const updateZones = (patch: Partial<NonNullable<CodeplugEntry['zones']>>) => {
    onUpdateCodeplug({
      ...codeplug,
      zones: { ...(codeplug.zones || {}), ...patch },
    });
  };

  const runPreview = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      if (dirty) {
        await onSave();
      }
      const res = await api.previewCodeplug(label, withCoverage);
      setPreview(res);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : String(err));
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="btn-secondary px-2.5 py-2"
            title="Back to Radio Fleet"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="font-mono text-2xl font-semibold tracking-tight">{label}</h1>
              <span className="rounded-md bg-stone-200/70 px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)] dark:bg-zinc-800">
                {codeplug.manufacturer} {codeplug.model}
              </span>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {modelObj
                ? `Capacity: ${modelObj.limits.channels?.toLocaleString() ?? '?'} ch · ${
                    modelObj.limits.zones ?? '?'
                  } zones · ${modelObj.limits.channels_per_zone ?? '?'}/zone`
                : 'Select a valid radio model'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="save-codeplug-btn"
            type="button"
            className="btn-secondary"
            disabled={saving || !dirty}
            onClick={() => void onSave()}
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving…' : dirty ? 'Save' : 'Saved'}
          </button>
          <button
            id="run-preview-btn"
            type="button"
            className="btn-secondary"
            disabled={previewLoading}
            onClick={() => {
              if (tab === 'settings') setTab('map');
              void runPreview();
            }}
          >
            <RefreshCw className={`h-4 w-4 ${previewLoading ? 'animate-spin' : ''}`} />
            {previewLoading ? 'Building Preview…' : 'Live Preview'}
          </button>
          <button
            id="build-codeplug-btn"
            type="button"
            className="btn-primary"
            onClick={() => onGenerate(label)}
          >
            <Play className="h-4 w-4" />
            Generate Codeplug
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-2">
        <div className="flex gap-1">
          {[
            { id: 'settings', label: 'Identity & Zones', icon: Settings2 },
            { id: 'map', label: 'Live Map Preview', icon: MapIcon },
            { id: 'diagnostics', label: 'Limits & Channels', icon: Activity },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                    : 'text-[var(--text-secondary)] hover:bg-stone-200/60 dark:hover:bg-zinc-800/70'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={withCoverage}
            onChange={(e) => setWithCoverage(e.target.checked)}
            className="accent-amber-600"
          />
          Include terrain Radio Horizon in preview (slower)
        </label>
      </div>

      {previewError && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-700 dark:text-red-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {previewError}
        </div>
      )}

      {tab === 'settings' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="panel space-y-4 p-5 lg:col-span-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Radio Identity &amp; Hardware
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Callsign
                </label>
                <input
                  className="input-field font-mono uppercase"
                  value={codeplug.callsign || ''}
                  onChange={(e) =>
                    onUpdateCodeplug({ ...codeplug, callsign: e.target.value.toUpperCase() })
                  }
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Device ID
                </label>
                <input
                  className="input-field font-mono"
                  value={codeplug.device_id || ''}
                  onChange={(e) => onUpdateCodeplug({ ...codeplug, device_id: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Manufacturer
                </label>
                <select
                  className="input-field"
                  value={codeplug.manufacturer || ''}
                  onChange={(e) => {
                    const maker = e.target.value;
                    const first =
                      manufacturers.find((m) => m.name === maker)?.models[0]?.model || '';
                    onUpdateCodeplug({ ...codeplug, manufacturer: maker, model: first });
                  }}
                >
                  {manufacturers.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Model
                </label>
                <select
                  className="input-field"
                  value={codeplug.model || ''}
                  onChange={(e) => onUpdateCodeplug({ ...codeplug, model: e.target.value })}
                >
                  {(makerObj?.models || []).map((mod) => (
                    <option key={mod.model} value={mod.model}>
                      {mod.model}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  DMR ID (optional override)
                </label>
                <input
                  className="input-field font-mono"
                  value={codeplug.dmr_id ?? ''}
                  onChange={(e) =>
                    onUpdateCodeplug({
                      ...codeplug,
                      dmr_id: e.target.value ? Number(e.target.value) || e.target.value : undefined,
                    })
                  }
                  placeholder="Auto from radioid.net"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  APRS SSID
                </label>
                <input
                  className="input-field font-mono"
                  value={codeplug.aprs_ssid ?? ''}
                  onChange={(e) =>
                    onUpdateCodeplug({
                      ...codeplug,
                      aprs_ssid: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  placeholder="e.g. 7"
                />
              </div>
            </div>

            {modelObj && (
              <div className="panel-subtle space-y-2 p-3.5 text-xs">
                <div className="font-semibold text-[var(--text-secondary)]">Hardware Spec</div>
                <div className="grid grid-cols-2 gap-y-1 font-mono text-[11px]">
                  <span>Max Channels:</span>
                  <span className="text-right">{modelObj.limits.channels?.toLocaleString() ?? '—'}</span>
                  <span>Max Zones:</span>
                  <span className="text-right">{modelObj.limits.zones ?? '—'}</span>
                  <span>Channels / Zone:</span>
                  <span className="text-right">{modelObj.limits.channels_per_zone ?? '—'}</span>
                  <span>Scan Lists:</span>
                  <span className="text-right">{modelObj.scan_lists ? 'Supported' : 'None'}</span>
                  <span>DMR Roaming:</span>
                  <span className="text-right">
                    {modelObj.roaming
                      ? modelObj.gps_roaming
                        ? 'Zone + GPS'
                        : 'Zone only'
                      : 'None'}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="panel space-y-4 p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Zones &amp; Geo-Zones {expertMode ? '(Per-Radio Override)' : '(Global — Read Only)'}
              </h2>
              {expertMode && (
                <button
                  type="button"
                  className="btn-secondary py-1 text-xs"
                  onClick={() => {
                    updateZones({
                      geo_zones: [
                        ...geoZones,
                        {
                          name: `Zone ${geoZones.length + 1}`,
                          mode: 'area',
                          radius_km: 35,
                          points: [[51.1657, 10.4515]],
                          enabled: true,
                        },
                      ],
                    });
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Geo-Zone
                </button>
              )}
            </div>

            {!expertMode && (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                Expert Mode is off in Global Settings. All radios share the global zones config.
              </p>
            )}

            {expertMode && (
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                    Countries Override (leave empty to inherit global)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(effectiveZones.countries || []).map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300"
                      >
                        {c}
                        <button
                          type="button"
                          onClick={() =>
                            updateZones({
                              countries: (effectiveZones.countries || []).filter((x) => x !== c),
                            })
                          }
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="mt-2 flex max-w-sm gap-2">
                    <input
                      list="cp-country-options"
                      className="input-field py-1 text-xs"
                      placeholder="Add country…"
                      value={countryInput}
                      onChange={(e) => setCountryInput(e.target.value)}
                    />
                    <datalist id="cp-country-options">
                      {(meta?.countries || []).map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.german}
                        </option>
                      ))}
                    </datalist>
                    <button
                      type="button"
                      className="btn-secondary py-1 text-xs"
                      onClick={() => {
                        const val = countryInput.trim();
                        if (val) {
                          const cur = effectiveZones.countries || [];
                          if (!cur.includes(val)) {
                            updateZones({ countries: [...cur, val] });
                          }
                          setCountryInput('');
                        }
                      }}
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-xs font-medium text-[var(--text-secondary)]">
                      Bands Override
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {BANDS.map((band) => {
                        const active = (effectiveZones.bands || []).includes(band);
                        return (
                          <button
                            key={band}
                            type="button"
                            onClick={() => {
                              const cur = effectiveZones.bands || [];
                              updateZones({
                                bands: active ? cur.filter((b) => b !== band) : [...cur, band],
                              });
                            }}
                            className={`rounded border px-2.5 py-0.5 font-mono text-xs ${
                              active
                                ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {band}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-medium text-[var(--text-secondary)]">
                      Modes Override
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {MODES.map((mode) => {
                        const active = (effectiveZones.modes || []).includes(mode);
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              const cur = effectiveZones.modes || [];
                              updateZones({
                                modes: active ? cur.filter((m) => m !== mode) : [...cur, mode],
                              });
                            }}
                            className={`rounded border px-2.5 py-0.5 font-mono text-xs ${
                              active
                                ? 'border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-300'
                                : 'border-[var(--border-strong)] text-[var(--text-secondary)]'
                            }`}
                          >
                            {mode}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
              {geoZones.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No geo-zones configured at this level.
                </p>
              ) : (
                geoZones.map((gz, idx) => (
                  <div key={`${gz.name}-${idx}`} className="panel-subtle space-y-2.5 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        className="input-field w-44 py-1 text-xs font-medium"
                        value={gz.name}
                        disabled={!expertMode}
                        onChange={(e) => {
                          const next = [...geoZones];
                          next[idx] = { ...gz, name: e.target.value };
                          updateZones({ geo_zones: next });
                        }}
                      />
                      <select
                        className="input-field w-28 py-1 text-xs"
                        value={gz.mode || 'area'}
                        disabled={!expertMode}
                        onChange={(e) => {
                          const next = [...geoZones];
                          next[idx] = { ...gz, mode: e.target.value as 'area' | 'route' };
                          updateZones({ geo_zones: next });
                        }}
                      >
                        <option value="area">Area</option>
                        <option value="route">Route</option>
                      </select>
                      <div className="flex items-center gap-1 text-xs">
                        <input
                          type="number"
                          min={1}
                          max={500}
                          className="input-field w-20 py-1 font-mono text-xs"
                          value={gz.radius_km ?? 35}
                          disabled={!expertMode}
                          onChange={(e) => {
                            const next = [...geoZones];
                            next[idx] = { ...gz, radius_km: Number(e.target.value) || 25 };
                            updateZones({ geo_zones: next });
                          }}
                        />
                        <span className="text-[var(--text-muted)]">km</span>
                      </div>
                      {expertMode && (
                        <>
                          <button
                            type="button"
                            className="btn-secondary ml-auto py-1 text-xs"
                            onClick={() => {
                              setPickForGeoIndex(idx);
                              setTab('map');
                            }}
                          >
                            <LocateFixed className="h-3.5 w-3.5" />
                            Pick on Map
                          </button>
                          <button
                            type="button"
                            className="rounded p-1 text-[var(--text-muted)] hover:text-red-500"
                            onClick={() => {
                              updateZones({
                                geo_zones: geoZones.filter((_, i) => i !== idx),
                              });
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-[var(--text-secondary)]">
                      Points:{' '}
                      {(gz.points || [])
                        .map((pt) => (Array.isArray(pt) ? `[${pt[0]}, ${pt[1]}]` : String(pt)))
                        .join(' → ') || 'None'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'map' && (
        <div className="space-y-3">
          {!preview && !previewLoading && (
            <div className="panel flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="text-sm text-[var(--text-secondary)]">
                Click <span className="font-medium text-[var(--text-primary)]">Live Preview</span> to
                compute exact channels, repeaters, and zone polygons for <span className="font-mono">{label}</span>.
              </div>
              <button type="button" className="btn-primary text-xs" onClick={() => void runPreview()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Run Live Preview
              </button>
            </div>
          )}

          <RepeaterMap
            snapshot={preview?.snapshot || null}
            providers={meta?.map_providers || []}
            defaultProvider={configData.map_provider || meta?.default_map_provider || 'OpenStreetMap'}
            pickMode={pickForGeoIndex !== null}
            onPickPoint={(lat, lon) => {
              if (pickForGeoIndex !== null && expertMode) {
                const next = [...geoZones];
                const target = next[pickForGeoIndex];
                if (target) {
                  next[pickForGeoIndex] = {
                    ...target,
                    points: [...(target.points || []), [lat, lon]],
                  };
                  updateZones({ geo_zones: next });
                }
                setPickForGeoIndex(null);
                setTab('settings');
              }
            }}
          />

          {preview && preview.warnings.length > 0 && (
            <div className="panel space-y-1 p-4 text-xs text-amber-800 dark:text-amber-300">
              <div className="font-semibold">Preview Warnings ({preview.warnings.length})</div>
              {preview.warnings.slice(0, 8).map((w, i) => (
                <div key={i} className="font-mono">
                  • {w}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'diagnostics' && (
        <DiagnosticsPanel
          diagnosis={preview?.diagnosis || null}
          zoneGroups={preview?.snapshot?.documentation?.all_groups || []}
        />
      )}
    </div>
  );
}

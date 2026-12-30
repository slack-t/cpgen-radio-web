import { useEffect, useState } from 'react';
import {
  Code2,
  Database,
  History,
  KeyRound,
  Save,
  Sliders,
  Check,
  AlertCircle,
} from 'lucide-react';
import { api } from '../api';
import type { AppMeta, ChangeLogEntry, CpgenConfigData } from '../types';

interface GlobalSettingsViewProps {
  configData: CpgenConfigData;
  secretStatus: Record<string, boolean>;
  sha256: string;
  meta: AppMeta | null;
  onChange: (next: CpgenConfigData) => void;
  onSave: () => Promise<void>;
  onYamlSaved: (res: { sha256: string; data: CpgenConfigData; secret_status: Record<string, boolean> }) => void;
  dirty: boolean;
  saving: boolean;
}

const ALL_BANDS = ['2m', '70cm', '23cm', '6m', '10m'];
const ALL_MODES = ['FM', 'DMR', 'D-STAR', 'C4FM', 'NXDN'];

export function GlobalSettingsView({
  configData,
  secretStatus,
  sha256,
  meta,
  onChange,
  onSave,
  onYamlSaved,
  dirty,
  saving,
}: GlobalSettingsViewProps) {
  const [subTab, setSubTab] = useState<'general' | 'sources' | 'zones' | 'yaml' | 'history'>('general');
  const [yamlText, setYamlText] = useState('');
  const [yamlSha, setYamlSha] = useState(sha256);
  const [yamlLoading, setYamlLoading] = useState(false);
  const [yamlError, setYamlError] = useState<string | null>(null);
  const [yamlSavedMsg, setYamlSavedMsg] = useState(false);
  const [history, setHistory] = useState<ChangeLogEntry[]>([]);
  const [countryInput, setCountryInput] = useState('');

  useEffect(() => {
    if (subTab === 'yaml') {
      setYamlLoading(true);
      setYamlError(null);
      api
        .getConfigYaml()
        .then((res) => {
          setYamlText(res.yaml_text);
          setYamlSha(res.sha256);
        })
        .catch((err) => setYamlError(err instanceof Error ? err.message : String(err)))
        .finally(() => setYamlLoading(false));
    } else if (subTab === 'history') {
      api
        .getConfigHistory(100)
        .then((res) => setHistory(res.entries))
        .catch(() => setHistory([]));
    }
  }, [subTab]);

  const updateField = <K extends keyof CpgenConfigData>(key: K, value: CpgenConfigData[K]) => {
    onChange({ ...configData, [key]: value });
  };

  const updateNested = (section: string, key: string, value: unknown) => {
    const prev = (configData[section] as Record<string, unknown> | undefined) || {};
    onChange({ ...configData, [section]: { ...prev, [key]: value } });
  };

  const zones = configData.zones || {};
  const countries = zones.countries || [];
  const bands = zones.bands || [];
  const modes = zones.modes || [];

  const toggleZoneList = (field: 'bands' | 'modes', item: string) => {
    const list = (zones[field] || []) as string[];
    const next = list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
    onChange({ ...configData, zones: { ...zones, [field]: next } });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Global Settings</h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Shared defaults, repeater API keys, data sources, and raw YAML configuration.
          </p>
        </div>
        {subTab !== 'yaml' && subTab !== 'history' && (
          <button
            id="save-global-config-btn"
            type="button"
            className="btn-primary"
            disabled={saving || !dirty}
            onClick={() => void onSave()}
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving…' : dirty ? 'Save Changes' : 'Saved'}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[var(--border-subtle)] pb-2">
        {[
          { id: 'general', label: 'General & Tokens', icon: Sliders },
          { id: 'sources', label: 'Repeater Sources', icon: Database },
          { id: 'zones', label: 'Default Zones', icon: KeyRound },
          { id: 'yaml', label: 'Raw YAML', icon: Code2 },
          { id: 'history', label: 'Change Log', icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                  : 'text-[var(--text-secondary)] hover:bg-stone-200/60 dark:hover:bg-zinc-800/70'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {subTab === 'general' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="panel space-y-4 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Station & Paths
            </h2>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Primary Callsign
                </label>
                <input
                  className="input-field font-mono uppercase"
                  value={configData.callsign || ''}
                  onChange={(e) => updateField('callsign', e.target.value.toUpperCase())}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Map Tile Provider
                </label>
                <select
                  className="input-field"
                  value={configData.map_provider || meta?.default_map_provider || 'OpenStreetMap'}
                  onChange={(e) => updateField('map_provider', e.target.value)}
                >
                  {(meta?.map_providers || []).map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.key}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Operator Name
                </label>
                <input
                  className="input-field"
                  value={configData.operator_name || ''}
                  onChange={(e) => updateField('operator_name', e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Operator Email
                </label>
                <input
                  className="input-field"
                  type="email"
                  value={configData.operator_email || ''}
                  onChange={(e) => updateField('operator_email', e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Output Directory
                </label>
                <input
                  className="input-field font-mono text-xs"
                  value={configData.output_dir || ''}
                  onChange={(e) => updateField('output_dir', e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Cache Directory
                </label>
                <input
                  className="input-field font-mono text-xs"
                  value={configData.cache_dir || ''}
                  onChange={(e) => updateField('cache_dir', e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Max Cache Age (days, min 14)
                </label>
                <input
                  className="input-field font-mono"
                  type="number"
                  min={14}
                  value={configData.max_cache_age_days ?? 30}
                  onChange={(e) => updateField('max_cache_age_days', Math.max(14, Number(e.target.value) || 14))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  HTTP Timeout (s)
                </label>
                <input
                  className="input-field font-mono"
                  type="number"
                  min={5}
                  value={configData.request_timeout ?? 30}
                  onChange={(e) => updateField('request_timeout', Number(e.target.value) || 30)}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={configData.expert_mode !== false}
                  onChange={(e) => updateField('expert_mode', e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
                <span>
                  <span className="font-medium">Expert Mode</span>
                  <span className="ml-1.5 text-xs text-[var(--text-secondary)]">
                    Allow per-codeplug zone &amp; device overrides
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(configData.verbose_generation_log)}
                  onChange={(e) => updateField('verbose_generation_log', e.target.checked)}
                  className="h-4 w-4 accent-amber-600"
                />
                <span>
                  <span className="font-medium">Verbose Generation Log</span>
                  <span className="ml-1.5 text-xs text-[var(--text-secondary)]">
                    Include detailed zone &amp; propagation diagnostics
                  </span>
                </span>
              </label>
            </div>
          </div>

          <div className="panel space-y-4 p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              API Tokens &amp; APRS Defaults
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Stored secrets are masked as <code className="font-mono">***</code>. Leave unchanged to
              preserve existing encrypted tokens.
            </p>
            <div className="space-y-3">
              {[
                { section: 'repeaterbook', key: 'api_token', label: 'RepeaterBook API Token' },
                { section: 'repeatermap', key: 'api_token', label: 'RepeaterMap.de API Token' },
                { section: 'openrepeater', key: 'api_token', label: 'OpenRepeater API Token' },
                { section: 'radioid', key: 'api_token', label: 'RadioID.net API Token (optional)' },
                { section: 'geoapi_world', key: 'api_key', label: 'GeoAPI.world API Key (optional)' },
              ].map((item) => {
                const block = (configData[item.section] as Record<string, string> | undefined) || {};
                const isSet = secretStatus[`${item.section}.${item.key}`];
                return (
                  <div key={`${item.section}.${item.key}`}>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="text-xs font-medium text-[var(--text-secondary)]">
                        {item.label}
                      </label>
                      {isSet && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Configured
                        </span>
                      )}
                    </div>
                    <input
                      type="password"
                      className="input-field font-mono text-xs"
                      value={block[item.key] || ''}
                      onChange={(e) => updateNested(item.section, item.key, e.target.value)}
                      placeholder="Not set"
                    />
                  </div>
                );
              })}
            </div>

            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  APRS Digipeater Path
                </label>
                <input
                  className="input-field font-mono text-xs"
                  value={String(configData.generic?.aprs_digipeater_path || 'WIDE1-1WIDE2-1')}
                  onChange={(e) => updateNested('generic', 'aprs_digipeater_path', e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  APRS Beacon Comment
                </label>
                <input
                  className="input-field text-xs"
                  value={String(configData.generic?.aprs_comment || '')}
                  onChange={(e) => updateNested('generic', 'aprs_comment', e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'sources' && (
        <div className="panel overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] text-xs uppercase tracking-wider text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">Enabled</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Coverage</th>
                <th className="px-4 py-3">Auth</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {(meta?.repeater_sources || []).map((src) => {
                const enabled = configData.repeater_sources?.[src.key] !== false;
                return (
                  <tr key={src.key} className="hover:bg-[var(--surface-subtle)]">
                    <td className="px-4 py-2.5">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) =>
                          updateNested('repeater_sources', src.key, e.target.checked)
                        }
                        className="h-4 w-4 accent-amber-600"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium">{src.label || src.key}</div>
                      {src.url && (
                        <div className="font-mono text-xs text-[var(--text-muted)]">{src.url}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-stone-200/70 px-2 py-0.5 font-mono text-xs dark:bg-zinc-800">
                        {src.role}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                      {src.countries ? src.countries.join(', ') : 'Global'}
                    </td>
                    <td className="px-4 py-2.5 text-xs">
                      {src.needs_token ? (
                        <span className="text-amber-600 dark:text-amber-400">API key</span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">Keyless</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'zones' && (
        <div className="panel space-y-5 p-5">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Global Countries
            </h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {countries.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 px-3 py-1 text-xs font-medium text-amber-800 dark:text-amber-300"
                >
                  {c}
                  <button
                    type="button"
                    className="hover:text-red-500"
                    onClick={() =>
                      onChange({
                        ...configData,
                        zones: { ...zones, countries: countries.filter((x) => x !== c) },
                      })
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            <div className="mt-3 flex max-w-md gap-2">
              <input
                list="cpgen-countries-list"
                className="input-field"
                placeholder="Add country (e.g. Germany, Austria)…"
                value={countryInput}
                onChange={(e) => setCountryInput(e.target.value)}
              />
              <datalist id="cpgen-countries-list">
                {(meta?.countries || []).map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.german}
                  </option>
                ))}
              </datalist>
              <button
                type="button"
                className="btn-secondary shrink-0"
                onClick={() => {
                  const val = countryInput.trim();
                  if (val && !countries.includes(val)) {
                    onChange({
                      ...configData,
                      zones: { ...zones, countries: [...countries, val] },
                    });
                    setCountryInput('');
                  }
                }}
              >
                Add
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 border-t border-[var(--border-subtle)] pt-4 md:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Default Bands
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {ALL_BANDS.map((band) => {
                  const active = bands.includes(band);
                  return (
                    <button
                      key={band}
                      type="button"
                      onClick={() => toggleZoneList('bands', band)}
                      className={`rounded-md border px-3 py-1 font-mono text-xs font-medium transition-colors ${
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
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Default Modes
              </h3>
              <div className="mt-2 flex flex-wrap gap-2">
                {ALL_MODES.map((mode) => {
                  const active = modes.includes(mode);
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => toggleZoneList('modes', mode)}
                      className={`rounded-md border px-3 py-1 font-mono text-xs font-medium transition-colors ${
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

      {subTab === 'yaml' && (
        <div className="panel space-y-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">cpgen-config.yaml</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Direct YAML editor backed by atomic <code className="font-mono">config_store</code>{' '}
                writes and backup snapshots.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {yamlSavedMsg && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <Check className="h-3.5 w-3.5" />
                  Saved
                </span>
              )}
              <button
                type="button"
                className="btn-primary"
                disabled={yamlLoading}
                onClick={async () => {
                  setYamlError(null);
                  setYamlSavedMsg(false);
                  try {
                    const res = await api.saveConfigYaml(yamlText, yamlSha);
                    setYamlSha(res.sha256);
                    onYamlSaved(res);
                    setYamlSavedMsg(true);
                  } catch (err) {
                    setYamlError(err instanceof Error ? err.message : String(err));
                  }
                }}
              >
                <Save className="h-4 w-4" />
                Save YAML
              </button>
            </div>
          </div>

          {yamlError && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {yamlError}
            </div>
          )}

          <textarea
            className="input-field min-h-[480px] font-mono text-xs leading-relaxed"
            value={yamlLoading ? 'Loading…' : yamlText}
            onChange={(e) => {
              setYamlText(e.target.value);
              setYamlSavedMsg(false);
            }}
            spellCheck={false}
          />
        </div>
      )}

      {subTab === 'history' && (
        <div className="panel divide-y divide-[var(--border-subtle)]">
          {history.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
              No configuration change history recorded yet.
            </div>
          ) : (
            history.map((entry, idx) => (
              <div key={`${entry.time}-${idx}`} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-stone-200/70 px-2 py-0.5 font-mono text-[11px] dark:bg-zinc-800">
                      {entry.actor}
                    </span>
                    <span className="text-sm font-medium">{entry.summary_text}</span>
                  </div>
                  <span className="font-mono text-xs text-[var(--text-muted)]">{entry.time}</span>
                </div>
                {entry.reason && (
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{entry.reason}</p>
                )}
                {entry.details?.diff && (
                  <pre className="mt-2 max-h-40 overflow-auto rounded bg-[var(--surface-subtle)] p-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                    {entry.details.diff}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

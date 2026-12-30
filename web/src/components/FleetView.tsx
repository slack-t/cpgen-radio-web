import { useState } from 'react';
import {
  Download,
  FileText,
  Map as MapIcon,
  Play,
  Plus,
  Radio,
  Settings2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { api, codeplugLabel } from '../api';
import type {
  CodeplugEntry,
  CpgenConfigData,
  ManufacturerInfo,
  OutputEntry,
} from '../types';

interface FleetViewProps {
  configExists: boolean;
  configData: CpgenConfigData;
  manufacturers: ManufacturerInfo[];
  outputs: OutputEntry[];
  onInitConfig: (callsign: string) => Promise<void>;
  onAddCodeplug: (entry: CodeplugEntry) => void;
  onDeleteCodeplug: (index: number) => void;
  onSelectCodeplug: (index: number, initialTab?: 'settings' | 'map' | 'diagnostics') => void;
  onGenerate: (only: string | null) => void;
}

export function FleetView({
  configExists,
  configData,
  manufacturers,
  outputs,
  onInitConfig,
  onAddCodeplug,
  onDeleteCodeplug,
  onSelectCodeplug,
  onGenerate,
}: FleetViewProps) {
  const [initCallsign, setInitCallsign] = useState('DL1TEST');
  const [initializing, setInitializing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  const defaultMaker = manufacturers[0]?.name || 'Anytone';
  const defaultModel = manufacturers[0]?.models[0]?.model || 'AT-D878UVII';

  const [newCallsign, setNewCallsign] = useState(configData.callsign || 'DL1TEST');
  const [newDeviceId, setNewDeviceId] = useState('HT1');
  const [newMaker, setNewMaker] = useState(defaultMaker);
  const [newModel, setNewModel] = useState(defaultModel);

  const codeplugs = configData.codeplugs || [];

  const outputByFolder = new Map<string, OutputEntry>();
  for (const out of outputs) {
    outputByFolder.set(out.folder.toLowerCase(), out);
  }

  const findModelInfo = (maker: string, model: string) => {
    const m = manufacturers.find((item) => item.name.toLowerCase() === maker.toLowerCase());
    return m?.models.find((item) => item.model.toLowerCase() === model.toLowerCase());
  };

  if (!configExists) {
    return (
      <div className="mx-auto max-w-xl py-12">
        <div className="panel p-8">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <Radio className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Initialize cpgen Configuration</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            No <code className="rounded bg-stone-200/70 px-1.5 py-0.5 text-xs dark:bg-zinc-800">cpgen-config.yaml</code>{' '}
            found yet. Create a starter configuration from the built-in template to manage radios,
            preview repeater maps, and generate codeplugs.
          </p>

          <form
            className="mt-6 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setInitializing(true);
              try {
                await onInitConfig(initCallsign);
              } finally {
                setInitializing(false);
              }
            }}
          >
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                Your Callsign
              </label>
              <input
                id="init-callsign-input"
                className="input-field font-mono uppercase"
                value={initCallsign}
                onChange={(e) => setInitCallsign(e.target.value.toUpperCase())}
                placeholder="DL1TEST"
                required
              />
            </div>
            <button id="init-config-btn" type="submit" className="btn-primary w-full" disabled={initializing}>
              <Plus className="h-4 w-4" />
              {initializing ? 'Creating configuration…' : 'Create Starter Configuration'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const selectedMakerModels =
    manufacturers.find((m) => m.name === newMaker)?.models || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Radio Fleet</h1>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            {codeplugs.length} configured {codeplugs.length === 1 ? 'radio' : 'radios'} ·{' '}
            {configData.expert_mode === false
              ? 'Standard mode (shared global zones)'
              : 'Expert mode (per-radio overrides active)'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            id="add-radio-btn"
            type="button"
            className="btn-secondary"
            onClick={() => {
              setNewCallsign(configData.callsign || 'DL1TEST');
              setNewDeviceId(`HT${codeplugs.length + 1}`);
              setShowAdd(true);
            }}
          >
            <Plus className="h-4 w-4" />
            Add Radio
          </button>
          <button
            id="generate-all-btn"
            type="button"
            className="btn-primary"
            disabled={codeplugs.length === 0}
            onClick={() => onGenerate(null)}
          >
            <Play className="h-4 w-4" />
            Generate All
          </button>
        </div>
      </div>

      {codeplugs.length === 0 ? (
        <div className="panel p-10 text-center">
          <Radio className="mx-auto h-9 w-9 text-[var(--text-muted)]" />
          <h2 className="mt-3 text-base font-semibold">No radios configured yet</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Add your first AnyTone, OpenGD77, Hytera, VGC, or RadioFoundry transceiver.
          </p>
          <button
            type="button"
            className="btn-primary mt-5"
            onClick={() => setShowAdd(true)}
          >
            <Plus className="h-4 w-4" />
            Add First Radio
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {codeplugs.map((cp, index) => {
            const label = codeplugLabel(cp);
            const safeFolder = label.replace(/[/\\:*?"<>|]/g, '-').toLowerCase();
            const out = outputByFolder.get(safeFolder);
            const info = findModelInfo(cp.manufacturer || '', cp.model || '');
            const stats = out?.summary?.stats;
            const chUsed = stats?.channels ?? null;
            const chMax = stats?.max_channels ?? info?.limits?.channels ?? null;
            const chPct = chUsed !== null && chMax ? Math.min(100, (chUsed / chMax) * 100) : null;

            return (
              <div
                key={`${label}-${index}`}
                className="panel flex flex-col justify-between p-5 transition-colors hover:border-[var(--border-strong)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-semibold tracking-tight">
                          {label}
                        </span>
                        {out?.has_zip ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            Built
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-stone-200/70 px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] dark:bg-zinc-800">
                            Not built
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-[var(--text-secondary)]">
                        {cp.manufacturer} · <span className="font-medium text-[var(--text-primary)]">{cp.model}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      title="Delete radio"
                      className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                      onClick={() => {
                        if (window.confirm(`Remove codeplug ${label} from configuration?`)) {
                          onDeleteCodeplug(index);
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {info && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {info.bands.map((band) => (
                        <span
                          key={band}
                          className="rounded bg-stone-100 px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] dark:bg-zinc-800"
                        >
                          {band}
                        </span>
                      ))}
                      {info.modes.map((mode) => (
                        <span
                          key={mode}
                          className={`rounded px-2 py-0.5 font-mono text-[11px] font-medium ${
                            mode === 'FM'
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : mode === 'DMR'
                                ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400'
                                : 'bg-amber-500/10 text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {mode}
                        </span>
                      ))}
                    </div>
                  )}

                  {chPct !== null && chUsed !== null && chMax !== null ? (
                    <div className="mt-4 space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[var(--text-secondary)]">Last build channels</span>
                        <span className="font-mono font-medium">
                          {chUsed.toLocaleString()} / {chMax.toLocaleString()}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
                        <div
                          className={`h-full rounded-full ${
                            chPct >= 95
                              ? 'bg-red-500'
                              : chPct >= 80
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                          style={{ width: `${chPct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 flex items-center gap-2 text-xs text-[var(--text-muted)]">
                      {info ? (
                        <>
                          <span>Max {info.limits.channels?.toLocaleString() ?? '—'} ch</span>
                          <span>·</span>
                          <span>{info.limits.zones ?? '—'} zones</span>
                          <span>·</span>
                          <span>{info.limits.channels_per_zone ?? '—'}/zone</span>
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          Unknown model spec
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                  <button
                    type="button"
                    className="btn-secondary flex-1 py-1.5 text-xs"
                    onClick={() => onSelectCodeplug(index, 'settings')}
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn-secondary flex-1 py-1.5 text-xs"
                    onClick={() => onSelectCodeplug(index, 'map')}
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    Preview
                  </button>
                  <button
                    type="button"
                    className="btn-primary py-1.5 text-xs"
                    onClick={() => onGenerate(label)}
                  >
                    <Play className="h-3.5 w-3.5" />
                    Build
                  </button>
                  {out?.has_zip && (
                    <a
                      href={api.downloadZipUrl(out.folder)}
                      title="Download ZIP"
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {out?.pdf_filename && (
                    <a
                      href={api.downloadFileUrl(out.folder, out.pdf_filename)}
                      title="Download PDF Handbook"
                      className="btn-secondary px-2.5 py-1.5 text-xs"
                    >
                      <FileText className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
          <div className="panel w-full max-w-md p-6 shadow-xl">
            <h2 className="text-lg font-semibold">Add Radio Codeplug</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              Create a new transceiver entry in your configuration.
            </p>
            <form
              className="mt-4 space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                onAddCodeplug({
                  callsign: newCallsign.trim().toUpperCase(),
                  device_id: newDeviceId.trim(),
                  manufacturer: newMaker,
                  model: newModel,
                });
                setShowAdd(false);
              }}
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Callsign
                  </label>
                  <input
                    className="input-field font-mono uppercase"
                    value={newCallsign}
                    onChange={(e) => setNewCallsign(e.target.value.toUpperCase())}
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                    Device ID
                  </label>
                  <input
                    className="input-field font-mono"
                    value={newDeviceId}
                    onChange={(e) => setNewDeviceId(e.target.value)}
                    placeholder="HT1"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Manufacturer
                </label>
                <select
                  className="input-field"
                  value={newMaker}
                  onChange={(e) => {
                    const maker = e.target.value;
                    setNewMaker(maker);
                    const first =
                      manufacturers.find((m) => m.name === maker)?.models[0]?.model || '';
                    setNewModel(first);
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
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                >
                  {selectedMakerModels.map((mod) => (
                    <option key={mod.model} value={mod.model}>
                      {mod.model} ({mod.limits.channels ?? '?'} ch, {mod.modes.join('/')})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowAdd(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary">
                  Add Radio
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

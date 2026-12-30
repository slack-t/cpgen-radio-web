import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Moon,
  Play,
  Radio,
  Save,
  Settings,
  Sun,
  Layers,
} from 'lucide-react';
import { api } from './api';
import { CodeplugEditor } from './components/CodeplugEditor';
import { FleetView } from './components/FleetView';
import { GenerationCenter } from './components/GenerationCenter';
import { GlobalSettingsView } from './components/GlobalSettingsView';
import type {
  AppMeta,
  CodeplugEntry,
  CpgenConfigData,
  GenerationJob,
  HealthInfo,
  ManufacturerInfo,
  OutputEntry,
} from './types';

type NavSection = 'fleet' | 'editor' | 'settings' | 'generate';

export default function App() {
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('cpgen-theme');
    if (saved === 'dark' || saved === 'light') return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [nav, setNav] = useState<NavSection>('fleet');
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [editorTab, setEditorTab] = useState<'settings' | 'map' | 'diagnostics'>('settings');

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [manufacturers, setManufacturers] = useState<ManufacturerInfo[]>([]);
  const [meta, setMeta] = useState<AppMeta | null>(null);

  const [configExists, setConfigExists] = useState(false);
  const [configData, setConfigData] = useState<CpgenConfigData>({});
  const [secretStatus, setSecretStatus] = useState<Record<string, boolean>>({});
  const [sha256, setSha256] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [outputs, setOutputs] = useState<OutputEntry[]>([]);
  const [outputDir, setOutputDir] = useState('');
  const [activeJob, setActiveJob] = useState<GenerationJob | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('cpgen-theme', dark ? 'dark' : 'light');
  }, [dark]);

  const refreshOutputs = useCallback(async () => {
    try {
      const res = await api.listOutputs();
      setOutputs(res.outputs);
      setOutputDir(res.output_dir);
    } catch {
      // ignore
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setBannerError(null);
    try {
      const [h, d, m, cfg, out, jobsRes] = await Promise.all([
        api.health(),
        api.devices(),
        api.meta(),
        api.getConfig(),
        api.listOutputs(),
        api.listJobs(),
      ]);
      setHealth(h);
      setManufacturers(d.manufacturers);
      setMeta(m);
      setConfigExists(cfg.exists);
      setConfigData(cfg.data);
      setSecretStatus(cfg.secret_status);
      setSha256(cfg.sha256);
      setDirty(false);
      setOutputs(out.outputs);
      setOutputDir(out.output_dir);
      if (jobsRes.jobs.length > 0) {
        setActiveJob(jobsRes.jobs[0]);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to connect to cpgen backend');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSave = async () => {
    setSaving(true);
    setBannerError(null);
    try {
      const res = await api.saveConfig(configData, sha256 || null);
      setSha256(res.sha256);
      setConfigData(res.data);
      setSecretStatus(res.secret_status);
      setDirty(false);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleInitConfig = async (callsign: string) => {
    setBannerError(null);
    const res = await api.initConfig(callsign);
    setConfigExists(res.exists);
    setConfigData(res.data);
    setSecretStatus(res.secret_status);
    setSha256(res.sha256);
    setDirty(false);
  };

  const handleStartGeneration = async (only: string | null) => {
    setBannerError(null);
    try {
      if (dirty) {
        await handleSave();
      }
      const job = await api.startGeneration(only);
      setActiveJob(job);
      setNav('generate');
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to start generation');
    }
  };

  const codeplugs = configData.codeplugs || [];
  const selectedCodeplug = codeplugs[selectedIndex] || null;

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border-subtle)] bg-[var(--surface-panel)] md:w-64 md:border-r md:border-b-0">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-white">
              <Radio className="h-4 w-4" />
            </div>
            <div>
              <div className="font-mono text-sm font-bold tracking-tight">cpgen</div>
              <div className="text-[11px] text-[var(--text-muted)]">
                {health?.version || 'Web Studio'}
              </div>
            </div>
          </div>

          <button
            id="theme-toggle-btn"
            type="button"
            title={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="rounded-lg p-2 text-[var(--text-secondary)] hover:bg-stone-200/70 dark:hover:bg-zinc-800"
            onClick={() => setDark((prev) => !prev)}
          >
            {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex flex-row gap-1 overflow-x-auto p-3 md:flex-col">
          {[
            { id: 'fleet', label: 'Radio Fleet', icon: Layers, count: codeplugs.length },
            { id: 'generate', label: 'Generate & Outputs', icon: Play, count: outputs.length },
            { id: 'settings', label: 'Global Settings', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = nav === item.id || (nav === 'editor' && item.id === 'fleet');
            return (
              <button
                key={item.id}
                id={`nav-${item.id}`}
                type="button"
                onClick={() => setNav(item.id as NavSection)}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                    : 'text-[var(--text-secondary)] hover:bg-stone-200/60 dark:hover:bg-zinc-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.count !== undefined && (
                  <span className="ml-2 rounded-full bg-stone-200/80 px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] dark:bg-zinc-800">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto hidden border-t border-[var(--border-subtle)] p-4 text-xs md:block">
          {dirty ? (
            <button
              type="button"
              className="btn-primary w-full text-xs"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Saving…' : 'Save Unsaved Changes'}
            </button>
          ) : (
            <div className="space-y-1 text-[11px] text-[var(--text-muted)]">
              <div className="font-medium text-[var(--text-secondary)]">Config Synced</div>
              <div className="truncate font-mono" title={health?.config_path}>
                {health?.config_path || '~/.config/cpgen/cpgen-config.yaml'}
              </div>
            </div>
          )}
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
        <div className="mx-auto max-w-6xl space-y-5">
          {bannerError && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{bannerError}</span>
              </div>
              <button
                type="button"
                className="text-xs font-medium underline"
                onClick={() => setBannerError(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          {loading ? (
            <div className="panel p-12 text-center text-sm text-[var(--text-secondary)]">
              Connecting to cpgen engine…
            </div>
          ) : (
            <>
              {nav === 'fleet' && (
                <FleetView
                  configExists={configExists}
                  configData={configData}
                  manufacturers={manufacturers}
                  outputs={outputs}
                  onInitConfig={handleInitConfig}
                  onAddCodeplug={(entry: CodeplugEntry) => {
                    const next = [...codeplugs, entry];
                    setConfigData({ ...configData, codeplugs: next });
                    setDirty(true);
                    setSelectedIndex(next.length - 1);
                    setEditorTab('settings');
                    setNav('editor');
                  }}
                  onDeleteCodeplug={(idx: number) => {
                    const next = codeplugs.filter((_, i) => i !== idx);
                    setConfigData({ ...configData, codeplugs: next });
                    setDirty(true);
                  }}
                  onSelectCodeplug={(idx, initialTab = 'settings') => {
                    setSelectedIndex(idx);
                    setEditorTab(initialTab);
                    setNav('editor');
                  }}
                  onGenerate={(only) => void handleStartGeneration(only)}
                />
              )}

              {nav === 'editor' && selectedCodeplug && (
                <CodeplugEditor
                  key={`${selectedIndex}-${editorTab}`}
                  codeplug={selectedCodeplug}
                  configData={configData}
                  manufacturers={manufacturers}
                  meta={meta}
                  initialTab={editorTab}
                  dirty={dirty}
                  saving={saving}
                  onUpdateCodeplug={(updated) => {
                    const next = [...codeplugs];
                    next[selectedIndex] = updated;
                    setConfigData({ ...configData, codeplugs: next });
                    setDirty(true);
                  }}
                  onSave={handleSave}
                  onGenerate={(only) => void handleStartGeneration(only)}
                  onBack={() => setNav('fleet')}
                />
              )}

              {nav === 'settings' && (
                <GlobalSettingsView
                  configData={configData}
                  secretStatus={secretStatus}
                  sha256={sha256}
                  meta={meta}
                  onChange={(next) => {
                    setConfigData(next);
                    setDirty(true);
                  }}
                  onSave={handleSave}
                  onYamlSaved={(res) => {
                    setSha256(res.sha256);
                    setConfigData(res.data);
                    setSecretStatus(res.secret_status);
                    setDirty(false);
                  }}
                  dirty={dirty}
                  saving={saving}
                />
              )}

              {nav === 'generate' && (
                <GenerationCenter
                  activeJob={activeJob}
                  onJobUpdate={setActiveJob}
                  onStartGeneration={handleStartGeneration}
                  outputs={outputs}
                  outputDir={outputDir}
                  onRefreshOutputs={refreshOutputs}
                  meta={meta}
                  mapProvider={
                    configData.map_provider || meta?.default_map_provider || 'OpenStreetMap'
                  }
                />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

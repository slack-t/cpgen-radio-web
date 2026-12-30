import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eye,
  FileArchive,
  FileText,
  FolderOpen,
  Play,
  RefreshCw,
  Square,
  Terminal,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type {
  AppMeta,
  GenerationJob,
  OutputEntry,
  OutputFileItem,
  ProgressPayload,
  ViewSnapshot,
} from '../types';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { RepeaterMap } from './RepeaterMap';

interface GenerationCenterProps {
  activeJob: GenerationJob | null;
  onJobUpdate: (job: GenerationJob) => void;
  onStartGeneration: (only: string | null) => Promise<void>;
  outputs: OutputEntry[];
  outputDir: string;
  onRefreshOutputs: () => Promise<void>;
  meta: AppMeta | null;
  mapProvider: string;
}

function formatBytes(bytes: number | null): string {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function GenerationCenter({
  activeJob,
  onJobUpdate,
  onStartGeneration,
  outputs,
  outputDir,
  onRefreshOutputs,
  meta,
  mapProvider,
}: GenerationCenterProps) {
  const [logs, setLogs] = useState<string[]>(activeJob?.logs || []);
  const [progress, setProgress] = useState<ProgressPayload | null>(activeJob?.progress || null);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<ViewSnapshot | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<OutputFileItem[]>([]);
  const [inspectTab, setInspectTab] = useState<'map' | 'channels' | 'files'>('map');
  const logEndRef = useRef<HTMLDivElement | null>(null);

  // Subscribe to SSE stream whenever activeJob changes and is running
  useEffect(() => {
    if (!activeJob) return;
    setLogs(activeJob.logs || []);
    setProgress(activeJob.progress || null);
    if (activeJob.status !== 'running') return;

    const es = new EventSource(`/api/generate/${encodeURIComponent(activeJob.job_id)}/events`);
    es.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'init' && msg.job) {
          onJobUpdate(msg.job);
          setLogs(msg.job.logs || []);
          setProgress(msg.job.progress || null);
        } else if (msg.type === 'log' && typeof msg.line === 'string') {
          setLogs((prev) => [...prev.slice(-1500), msg.line]);
        } else if (msg.type === 'progress' && msg.progress) {
          setProgress(msg.progress);
        } else if (msg.type === 'done' && msg.job) {
          onJobUpdate(msg.job);
          setProgress(msg.job.progress || null);
          void onRefreshOutputs();
          es.close();
        }
      } catch {
        // ignore malformed keep-alive
      }
    };
    es.onerror = () => {
      es.close();
    };
    return () => {
      es.close();
    };
  }, [activeJob?.job_id, activeJob?.status]);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [logs.length]);

  const inspectOutput = async (folder: string) => {
    setSelectedFolder(folder);
    setSelectedSnapshot(null);
    setSelectedFiles([]);
    try {
      const [snap, filesRes] = await Promise.all([
        api.getOutputSnapshot(folder).catch(() => null),
        api.listOutputFiles(folder).catch(() => ({ files: [] })),
      ]);
      setSelectedSnapshot(snap);
      setSelectedFiles(filesRes.files);
    } catch {
      // ignore
    }
  };

  const zonePct =
    progress && progress.zones_total > 0
      ? Math.min(100, (progress.zones_done / progress.zones_total) * 100)
      : 0;
  const phasePct =
    progress && progress.total > 0 ? Math.min(100, (progress.done / progress.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Generation &amp; Outputs</h1>
          <p className="mt-0.5 font-mono text-xs text-[var(--text-secondary)]">{outputDir}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void onRefreshOutputs()}
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            id="gen-center-run-all-btn"
            type="button"
            className="btn-primary"
            disabled={activeJob?.status === 'running'}
            onClick={() => void onStartGeneration(null)}
          >
            <Play className="h-4 w-4" />
            Generate All Codeplugs
          </button>
        </div>
      </div>

      {activeJob && (
        <div className="panel space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              {activeJob.status === 'running' && (
                <RefreshCw className="h-4 w-4 animate-spin text-amber-500" />
              )}
              {activeJob.status === 'completed' && (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              )}
              {(activeJob.status === 'failed' || activeJob.status === 'cancelled') && (
                <XCircle className="h-4 w-4 text-red-500" />
              )}
              <div>
                <div className="text-sm font-semibold">
                  Job <span className="font-mono">{activeJob.job_id}</span>
                  {activeJob.only ? ` · ${activeJob.only}` : ' · All Codeplugs'}
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  Status: <span className="font-medium capitalize">{activeJob.status}</span>
                  {activeJob.error ? ` — ${activeJob.error}` : ''}
                </div>
              </div>
            </div>

            {activeJob.status === 'running' && (
              <button
                type="button"
                className="btn-secondary border-red-500/40 text-red-600 hover:bg-red-500/10 dark:text-red-400"
                onClick={() => void api.cancelJob(activeJob.job_id)}
              >
                <Square className="h-3.5 w-3.5" />
                Cancel
              </button>
            )}
          </div>

          {progress && (
            <div className="space-y-3 rounded-lg bg-[var(--surface-subtle)] p-3.5">
              {progress.zones_total > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">
                      Zones {progress.codeplug ? `(${progress.codeplug})` : ''}
                    </span>
                    <span className="font-mono text-[var(--text-secondary)]">
                      {progress.zones_done} / {progress.zones_total}
                      {progress.eta_text ? ` · ETA ${progress.eta_text}` : ''}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-amber-500 transition-all duration-200"
                      style={{ width: `${zonePct}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--text-secondary)]">
                    {progress.phase_label}
                    {progress.zone ? ` — ${progress.zone}` : ''}
                  </span>
                  <span className="font-mono text-[var(--text-muted)]">
                    {progress.total > 0 ? `${progress.done} / ${progress.total}` : progress.status}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200 dark:bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      progress.computing ? 'bg-emerald-500' : 'bg-sky-500'
                    }`}
                    style={{ width: progress.total > 0 ? `${phasePct}%` : '100%' }}
                  />
                </div>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-zinc-950 text-zinc-200">
            <div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-1.5 text-xs text-zinc-400">
              <Terminal className="h-3.5 w-3.5" />
              Live Build Log ({logs.length} lines)
            </div>
            <div className="max-h-56 overflow-y-auto p-3 font-mono text-[11px] leading-relaxed">
              {logs.length === 0 ? (
                <span className="text-zinc-500">Waiting for output…</span>
              ) : (
                logs.map((line, i) => (
                  <div key={i} className="whitespace-pre-wrap break-words">
                    {line}
                  </div>
                ))
              )}
              <div ref={logEndRef} />
            </div>
          </div>
        </div>
      )}

      <div className="panel overflow-hidden">
        <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3">
          <h2 className="text-sm font-semibold">Generated Codeplug Outputs ({outputs.length})</h2>
        </div>
        {outputs.length === 0 ? (
          <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
            <FolderOpen className="mx-auto mb-2 h-7 w-7 text-[var(--text-muted)]" />
            No generated codeplugs found in output directory yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-subtle)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5">Codeplug</th>
                  <th className="px-4 py-2.5">Channels / Zones</th>
                  <th className="px-4 py-2.5">Files</th>
                  <th className="px-4 py-2.5">Updated</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {outputs.map((out) => {
                  const stats = out.summary?.stats;
                  const active = selectedFolder === out.folder;
                  return (
                    <tr
                      key={out.folder}
                      className={active ? 'bg-amber-500/6' : 'hover:bg-[var(--surface-subtle)]'}
                    >
                      <td className="px-4 py-3 font-mono font-medium">{out.folder}</td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                        {stats?.channels != null
                          ? `${stats.channels} ch · ${stats.zones ?? 0} zones`
                          : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">
                        {out.csv_count > 0 && `${out.csv_count} CSV`}
                        {out.csv_count > 0 && out.yaml_count > 0 && ' · '}
                        {out.yaml_count > 0 && `${out.yaml_count} YAML`}
                        {out.has_zip && ` · ZIP (${formatBytes(out.zip_size_bytes)})`}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-[var(--text-muted)]">
                        {out.updated_at.replace('T', ' ')}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          {out.has_snapshot && (
                            <button
                              type="button"
                              className="btn-secondary py-1 text-xs"
                              onClick={() => void inspectOutput(out.folder)}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Inspect
                            </button>
                          )}
                          {out.has_zip && (
                            <a
                              href={api.downloadZipUrl(out.folder)}
                              className="btn-primary py-1 text-xs"
                            >
                              <FileArchive className="h-3.5 w-3.5" />
                              ZIP
                            </a>
                          )}
                          {out.pdf_filename && (
                            <a
                              href={api.downloadFileUrl(out.folder, out.pdf_filename)}
                              className="btn-secondary py-1 text-xs"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              PDF
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedFolder && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-mono text-lg font-semibold">Snapshot: {selectedFolder}</h2>
            <div className="flex gap-1">
              {(['map', 'channels', 'files'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setInspectTab(t)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                    inspectTab === t
                      ? 'bg-amber-500/12 text-amber-700 dark:text-amber-400'
                      : 'text-[var(--text-secondary)] hover:bg-stone-200/60 dark:hover:bg-zinc-800'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {inspectTab === 'map' && (
            <RepeaterMap
              snapshot={selectedSnapshot}
              providers={meta?.map_providers || []}
              defaultProvider={mapProvider}
            />
          )}

          {inspectTab === 'channels' && (
            <DiagnosticsPanel
              diagnosis={null}
              zoneGroups={selectedSnapshot?.documentation?.all_groups || []}
            />
          )}

          {inspectTab === 'files' && (
            <div className="panel divide-y divide-[var(--border-subtle)]">
              {selectedFiles.map((f) => (
                <div key={f.path} className="flex items-center justify-between px-4 py-2.5 text-xs">
                  <span className="font-mono">{f.path}</span>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[var(--text-muted)]">
                      {formatBytes(f.size_bytes)}
                    </span>
                    <a
                      href={api.downloadFileUrl(selectedFolder, f.path)}
                      className="btn-secondary py-1 text-xs"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import type {
  AppMeta,
  ChangeLogEntry,
  ConfigResponse,
  CpgenConfigData,
  GenerationJob,
  HealthInfo,
  ManufacturerInfo,
  OutputEntry,
  OutputFileItem,
  PreviewResponse,
  ViewSnapshot,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.detail) {
        detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => request<HealthInfo>('/api/health'),

  devices: () => request<{ manufacturers: ManufacturerInfo[] }>('/api/devices'),

  meta: () => request<AppMeta>('/api/meta'),

  getConfig: () => request<ConfigResponse>('/api/config'),

  initConfig: (callsign: string, overwrite = false) =>
    request<ConfigResponse>('/api/config/init', {
      method: 'POST',
      body: JSON.stringify({ callsign, overwrite }),
    }),

  saveConfig: (data: CpgenConfigData, expected_sha256: string | null, reason = 'Web UI save') =>
    request<{ sha256: string; data: CpgenConfigData; secret_status: Record<string, boolean> }>(
      '/api/config',
      {
        method: 'PUT',
        body: JSON.stringify({ data, expected_sha256, reason }),
      }
    ),

  getConfigYaml: () =>
    request<{ config_path: string; sha256: string; yaml_text: string }>('/api/config/yaml'),

  saveConfigYaml: (yaml_text: string, expected_sha256: string | null) =>
    request<{ sha256: string; data: CpgenConfigData; secret_status: Record<string, boolean> }>(
      '/api/config/yaml',
      {
        method: 'PUT',
        body: JSON.stringify({ yaml_text, expected_sha256 }),
      }
    ),

  getConfigHistory: (limit = 100) =>
    request<{ entries: ChangeLogEntry[] }>(`/api/config/history?limit=${limit}`),

  previewCodeplug: (codeplugName: string, with_coverage = false) =>
    request<PreviewResponse>(`/api/codeplugs/${encodeURIComponent(codeplugName)}/preview`, {
      method: 'POST',
      body: JSON.stringify({ with_coverage }),
    }),

  startGeneration: (only: string | null = null) =>
    request<GenerationJob>('/api/generate', {
      method: 'POST',
      body: JSON.stringify({ only }),
    }),

  listJobs: () => request<{ jobs: GenerationJob[] }>('/api/generate'),

  cancelJob: (jobId: string) =>
    request<{ status: string; job_id: string }>(`/api/generate/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    }),

  listOutputs: () => request<{ output_dir: string; outputs: OutputEntry[] }>('/api/outputs'),

  getOutputSnapshot: (folder: string) =>
    request<ViewSnapshot>(`/api/outputs/${encodeURIComponent(folder)}/snapshot`),

  listOutputFiles: (folder: string) =>
    request<{ folder: string; has_zip: boolean; zip_filename: string | null; files: OutputFileItem[] }>(
      `/api/outputs/${encodeURIComponent(folder)}/files`
    ),

  downloadZipUrl: (folder: string) => `/api/outputs/${encodeURIComponent(folder)}/download-zip`,

  downloadFileUrl: (folder: string, filePath: string) =>
    `/api/outputs/${encodeURIComponent(folder)}/file/${filePath
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`,
};

export function codeplugLabel(cp: { callsign?: string; device_id?: string }): string {
  return `${cp.callsign || '?'}-${cp.device_id || '?'}`;
}

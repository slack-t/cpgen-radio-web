export interface HealthInfo {
  status: string;
  version: string;
  config_path: string;
  config_exists: boolean;
  output_dir: string;
}

export interface DeviceModelInfo {
  manufacturer: string;
  model: string;
  limits: Record<string, number>;
  bands: string[];
  modes: string[];
  scan_lists: boolean;
  roaming: boolean;
  gps_roaming: boolean;
  country_zones: boolean;
  analog_aprs: boolean;
  dmr_aprs: boolean;
  firmware_status?: string;
}

export interface ManufacturerInfo {
  name: string;
  models: DeviceModelInfo[];
  config_fields: string[];
}

export interface RepeaterSourceMeta {
  key: string;
  label: string;
  role: string;
  needs_token: boolean;
  url: string;
  description: string;
  countries: string[] | null;
  modes: string[] | null;
}

export interface MapProviderMeta {
  key: string;
  label: string;
  url: string;
  attribution: string;
  subdomains: string[];
}

export interface AppMeta {
  repeater_sources: RepeaterSourceMeta[];
  countries: { key: string; german: string }[];
  map_providers: MapProviderMeta[];
  default_map_provider: string;
  phase_labels: Record<string, string>;
  step_phases: Record<string, string>;
}

export interface GeoZoneConfig {
  name: string;
  mode?: 'area' | 'route';
  radius_km?: number;
  points: (string | [number, number])[];
  enabled?: boolean;
  scan_list?: boolean;
  roaming?: boolean;
  gps_roaming?: boolean;
  modes?: string[];
  bands?: string[];
}

export interface ZonesConfig {
  countries?: string[];
  bands?: string[];
  modes?: string[];
  networks?: string[];
  geo_zones?: GeoZoneConfig[];
  country_zones?: boolean;
  dok_zones?: string[];
  distrikt_zones?: string[];
  hotspots?: boolean;
  license_free?: string[] | boolean;
  [key: string]: unknown;
}

export interface CodeplugEntry {
  callsign: string;
  device_id: string;
  manufacturer: string;
  model: string;
  dmr_id?: number | string | null;
  aprs_ssid?: number | string | null;
  aprs_symbol_table?: string;
  aprs_symbol_code?: string;
  zones?: ZonesConfig;
  generic?: Record<string, unknown>;
  anytone?: Record<string, unknown>;
  opengd77?: Record<string, unknown>;
  hytera?: Record<string, unknown>;
  vgc?: Record<string, unknown>;
  radiofoundry?: Record<string, unknown>;
  manual_channels?: Record<string, unknown>[];
  [key: string]: unknown;
}

export interface CpgenConfigData {
  callsign?: string;
  operator_name?: string;
  operator_email?: string;
  cache_dir?: string;
  output_dir?: string;
  max_cache_age_days?: number;
  request_timeout?: number;
  map_provider?: string;
  expert_mode?: boolean;
  auto_save?: boolean;
  verbose_generation_log?: boolean;
  repeaterbook?: { api_token?: string; user_agent?: string };
  repeatermap?: { api_token?: string };
  openrepeater?: { api_token?: string };
  radioid?: { api_token?: string };
  geoapi_world?: { api_key?: string };
  repeater_sources?: Record<string, boolean>;
  generic?: Record<string, unknown>;
  anytone?: Record<string, unknown>;
  opengd77?: Record<string, unknown>;
  zones?: ZonesConfig;
  codeplugs?: CodeplugEntry[];
  [key: string]: unknown;
}

export interface ConfigResponse {
  exists: boolean;
  config_path: string;
  sha256: string;
  data: CpgenConfigData;
  secret_status: Record<string, boolean>;
}

export interface ChangeLogEntry {
  time: string;
  actor: string;
  summary: unknown;
  summary_text: string;
  reason: string;
  details?: { diff?: string; [key: string]: unknown };
}

export interface LimitUsage {
  key: string;
  used: number;
  maximum: number;
  scope: string;
  largest: boolean;
  over: boolean;
  percent: number;
}

export interface ZoneContribution {
  name: string;
  kind: string;
  channels: number;
  new_channels: number;
  scan_list: boolean;
  roaming: boolean;
}

export interface DiagnosisData {
  codeplug: string;
  model: string;
  fits: boolean;
  violations: LimitUsage[];
  headroom: LimitUsage[];
  load_by_zone_kind: Record<string, { zones: number; channels: number; new_channels: number }>;
  biggest_zones: ZoneContribution[];
  zone_count: number;
  unzoned_channels: number;
}

export interface MapChannelMarker {
  name: string;
  callsign?: string;
  mode: string;
  network?: string;
  rx_frequency?: number;
  tx_frequency?: number;
  rx_mhz?: number;
  tx_mhz?: number;
  ctcss_uplink?: number | null;
  color_code?: number | null;
  lat?: number;
  lon?: number;
  latitude?: number;
  longitude?: number;
  zones?: string[];
  country?: string;
  city?: string;
}

export interface MapZoneShape {
  name: string;
  mode: string;
  radius_km?: number;
  points?: [number, number][];
  cells?: [number, number][][];
  label_point?: [number, number];
  color_key?: string;
  note?: string;
  is_scan_list?: boolean;
  is_roaming?: boolean;
  is_gps_roaming?: boolean;
  is_dok_voronoi?: boolean;
  is_dok_distrikt?: boolean;
}

export interface SnapshotChannelRow {
  name: string;
  callsign: string;
  rx_frequency: number;
  tx_frequency: number;
  color_code?: number | null;
  ctcss_uplink?: number | null;
  ctcss_downlink?: number | null;
  mode: string;
  network?: string;
  country?: string;
  latitude?: number | null;
  longitude?: number | null;
  roaming_lists?: string[];
  scan_lists?: string[];
  listen_only?: boolean;
}

export interface SnapshotZoneGroup {
  name: string;
  kind: string;
  channels: SnapshotChannelRow[];
}

export interface ViewSnapshot {
  schema_version?: number;
  source_config_sha256?: string;
  identity?: {
    radio_id?: string;
    radio_alias?: string;
    callsign?: string;
  };
  stats?: Record<string, unknown>;
  map?: {
    channels?: MapChannelMarker[];
    zones?: MapZoneShape[];
    geo_zone_channel_names?: string[];
    alphabetical_zone_names?: string[];
  };
  documentation?: {
    channels?: SnapshotChannelRow[];
    all_groups?: SnapshotZoneGroup[];
    map_groups?: SnapshotZoneGroup[];
  };
}

export interface PreviewResponse {
  codeplug: string;
  manufacturer: string;
  model: string;
  total_repeaters: number;
  diagnosis: DiagnosisData;
  zones: {
    index: number;
    name: string;
    kind: string;
    channels: number;
    new_channels: number;
    scan_list: boolean;
    roaming: boolean;
    gps_roaming: boolean;
    countries: string[];
    modes: string[];
  }[];
  snapshot: ViewSnapshot;
  warnings: string[];
}

export interface ProgressPayload {
  phase: string;
  phase_label: string;
  done: number;
  total: number;
  status: string;
  codeplug: string;
  zone: string;
  zones_done: number;
  zones_total: number;
  zones_calculated: number;
  zone_calculation_seconds: number;
  cached_link_count: number;
  calculated_link_count: number;
  computing: boolean;
  eta_seconds: number | null;
  eta_text: string | null;
}

export interface GenerationJob {
  job_id: string;
  only: string | null;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  return_code: number | null;
  error: string | null;
  started_at: string;
  finished_at: string | null;
  progress: ProgressPayload | null;
  log_count: number;
  logs: string[];
}

export interface OutputEntry {
  folder: string;
  has_snapshot: boolean;
  has_log: boolean;
  has_zip: boolean;
  zip_size_bytes: number | null;
  pdf_filename: string | null;
  csv_count: number;
  yaml_count: number;
  updated_at: string;
  summary: {
    identity?: { radio_id?: string; radio_alias?: string; callsign?: string };
    stats?: Record<string, number | null>;
    source_config_sha256?: string;
  } | null;
}

export interface OutputFileItem {
  path: string;
  size_bytes: number;
  kind: string;
}

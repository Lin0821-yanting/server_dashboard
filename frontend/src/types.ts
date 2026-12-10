export type Role = "admin" | "user";
export type GpuMode = "none" | "shared" | "exclusive";

export interface UserSummary {
  id: number;
  username: string;
  display_name: string;
  email: string;
  role: Role;
  is_active: boolean;
  max_cpu_cores: number;
  max_ram_gb: number;
  max_storage_gb: number;
  allocated_cpu_cores?: number;
  allocated_ram_gb?: number;
  allocated_storage_gb?: number;
  storage_used_gb: number;
  allow_gpu: boolean;
  must_change_password?: boolean;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserSummary;
}

export interface ImageTemplate {
  id: number;
  name: string;
  docker_image: string;
  description: string;
  has_ssh: boolean;
  has_jupyter: boolean;
  has_codeserver: boolean;
  is_pulled: boolean;
  size_gb: number | null;
  is_infra: boolean;
  used_by_containers: string[];
  pull_status: "ready" | "idle" | "pulling" | "error";
  pull_progress: string;
  pull_percent: number | null;
  pull_error: string | null;
  created_at: string;
}

export interface ImageHostSummary {
  mode: "real" | "simulation";
  host_image_count: number;
  host_total_size_gb: number;
  managed_count: number;
  ready_count: number;
  in_use_count: number;
}

export interface ImageSyncResult {
  added: number;
  updated: number;
  skipped_infra: number;
  host_image_count: number;
  images: ImageTemplate[];
}

export interface ContainerConnectionInfo {
  ssh_command: string | null;
  ssh_password: string;
  jupyter_url: string | null;
  codeserver_url: string | null;
  tensorboard_url: string | null;
  jupyter_token: string;
  workspace_path: string;
  datasets_path: string | null;
  ssh_ready?: boolean;
  jupyter_ready?: boolean;
  codeserver_ready?: boolean;
  services_ready?: boolean;
}

export interface ContainerItem {
  id: number;
  container_id: string;
  name: string;
  user_id: number;
  owner_username: string;
  owner_display_name: string;
  image_id: number;
  image_name: string;
  docker_image: string;
  mode: "real" | "simulation";
  cpu_limit: number;
  ram_limit_gb: number;
  shm_size_gb: number;
  storage_quota_gb: number;
  storage_used_gb: number;
  gpu_mode: GpuMode;
  mount_datasets: boolean;
  ssh_port: number | null;
  jupyter_port: number | null;
  codeserver_port: number | null;
  extra_port: number | null;
  status: string;
  notes: string;
  gpu_idle_minutes?: number;
  gpu_idle_warning?: boolean;
  gpu_auto_stop_minutes?: number;
  last_started_at: string | null;
  created_at: string;
  connections: ContainerConnectionInfo;
}

export interface CpuStatus {
  model: string;
  physical_cores: number;
  logical_cores: number;
  usage_percent: number;
  per_core_percent: number[];
  temperature_c: number | null;
}

export interface MemoryStatus {
  total_gb: number;
  used_gb: number;
  available_gb: number;
  usage_percent: number;
}

export interface DiskStatus {
  mount_point: string;
  total_gb: number;
  used_gb: number;
  free_gb: number;
  usage_percent: number;
}

export interface GpuProcessInfo {
  pid: number;
  process_name: string;
  used_vram_mb: number;
  container_name: string | null;
  owner_username: string | null;
}

export interface GpuStatus {
  index: number;
  name: string;
  utilization_percent: number;
  vram_used_mb: number;
  vram_total_mb: number;
  vram_percent: number;
  temperature_c: number | null;
  power_draw_w: number | null;
  power_limit_w: number | null;
  processes: GpuProcessInfo[];
}

export interface ActiveContainerBrief {
  id: number;
  name: string;
  owner_username: string;
  owner_display_name: string;
  image_name: string;
  gpu_mode: string;
  cpu_limit: number;
  ram_limit_gb: number;
  estimated_vram_mb: number;
  last_started_at: string | null;
}

export interface WorkstationStatus {
  workstation_name: string;
  mode: "real" | "simulation";
  overall_state: "idle" | "light" | "busy";
  state_label: string;
  uptime_seconds: number;
  cpu: CpuStatus;
  memory: MemoryStatus;
  disk: DiskStatus;
  workspace_disk: DiskStatus;
  gpus: GpuStatus[];
  running_containers_count: number;
  total_containers_count: number;
  active_containers: ActiveContainerBrief[];
  gpu_idle_alerts?: string[];
  storage_over_quota_users?: string[];
  timestamp: string;
}

export interface UserStorageItem {
  user_id: number;
  username: string;
  display_name: string;
  used_gb: number;
  quota_gb: number;
  usage_percent: number;
  is_over_quota: boolean;
  containers_count: number;
  workspace_path: string;
}

export interface StorageSummaryOut {
  workspace_disk: DiskStatus;
  me: UserStorageItem;
  users: UserStorageItem[];
}

export type HistoryRange = "live" | "1h" | "6h" | "24h" | "7d";

export interface MetricPoint {
  timestamp: string;
  cpu_percent: number;
  ram_used_gb: number;
  ram_total_gb: number;
  ram_percent: number;
  gpu_util_percent: number;
  gpu_vram_used_mb: number;
  gpu_vram_free_mb: number;
  gpu_vram_total_mb: number;
  gpu_temp_c: number | null;
}

export interface MetricHistoryOut {
  range: "1h" | "6h" | "24h" | "7d";
  points: MetricPoint[];
}

export interface AuditLogItem {
  id: number;
  actor_id: number | null;
  actor_username: string;
  action: string;
  target: string;
  detail: string;
  created_at: string;
}

export interface AuditLogPage {
  items: AuditLogItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  users: string[];
  actions: string[];
}

export interface ContainerStatsOut {
  container_id: number;
  container_name: string;
  mode: "real" | "simulation";
  status: string;
  cpu_percent: number;
  cpu_limit: number;
  ram_used_gb: number;
  ram_limit_gb: number;
  ram_percent: number;
  gpu_vram_used_mb: number;
  net_rx_mb: number;
  net_tx_mb: number;
  pids: number;
  timestamp: string;
}

export interface NotificationConfigOut {
  webhook_url: string;
  smtp_host: string;
  smtp_port: number;
  smtp_username: string;
  smtp_password_set: boolean;
  smtp_use_tls: boolean;
  email_from: string;
  email_to: string;
  notify_gpu_idle: boolean;
  notify_storage_over: boolean;
}

export interface NotificationChannelResult {
  enabled: boolean;
  ok: boolean;
  detail: string;
}

export interface NotificationTestOut {
  webhook: NotificationChannelResult;
  email: NotificationChannelResult;
}

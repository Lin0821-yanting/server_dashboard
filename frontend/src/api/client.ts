import type {
  AuditLogItem,
  AuditLogPage,
  ContainerItem,
  ContainerStatsOut,
  GpuMode,
  ImageHostSummary,
  ImageSyncResult,
  ImageTemplate,
  MetricHistoryOut,
  NotificationConfigOut,
  NotificationTestOut,
  StorageSummaryOut,
  TokenResponse,
  UserSummary,
  WorkstationStatus,
} from "../types";

const TOKEN_KEY = "lab_ws_token";

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.detail) detail = body.detail;
    } catch {
      // ignore json parse failure
    }
    throw new Error(detail);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  login: (username: string, password: string) =>
    request<TokenResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
  me: () => request<UserSummary>("/api/auth/me"),
  changePassword: (current_password: string, new_password: string) =>
    request<{ message: string }>("/api/auth/password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  getMonitorStatus: () => request<WorkstationStatus>("/api/monitor/status"),
  getMonitorHistory: (range: "1h" | "6h" | "24h" | "7d" = "24h") =>
    request<MetricHistoryOut>(`/api/monitor/history?range=${range}`),
  getStorageSummary: (refresh = false) =>
    request<StorageSummaryOut>(`/api/monitor/storage?refresh=${refresh}`),

  listUsers: () => request<UserSummary[]>("/api/users"),
  createUser: (payload: {
    username: string;
    display_name: string;
    email: string;
    password: string;
    role: "admin" | "user";
    max_cpu_cores: number;
    max_ram_gb: number;
    max_storage_gb: number;
    allow_gpu: boolean;
  }) =>
    request<UserSummary>("/api/users", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateUser: (
    userId: number,
    payload: Partial<{
      display_name: string;
      email: string;
      password: string;
      role: "admin" | "user";
      is_active: boolean;
      max_cpu_cores: number;
      max_ram_gb: number;
      max_storage_gb: number;
      allow_gpu: boolean;
    }>
  ) =>
    request<UserSummary>(`/api/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteUser: (userId: number) =>
    request<void>(`/api/users/${userId}`, { method: "DELETE" }),

  listImages: () => request<ImageTemplate[]>("/api/images"),
  getImageHostSummary: () => request<ImageHostSummary>("/api/images/host-summary"),
  syncImages: (includeInfra = true) =>
    request<ImageSyncResult>(`/api/images/sync?include_infra=${includeInfra}`, {
      method: "POST",
    }),
  createImage: (payload: {
    name: string;
    docker_image: string;
    description: string;
    has_ssh: boolean;
    has_jupyter: boolean;
    has_codeserver: boolean;
  }) =>
    request<ImageTemplate>("/api/images", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  pullImage: (imageId: number) =>
    request<ImageTemplate>(`/api/images/${imageId}/pull`, { method: "POST" }),
  deleteImage: (imageId: number, removeFromHost = false) =>
    request<void>(`/api/images/${imageId}?remove_from_host=${removeFromHost}`, {
      method: "DELETE",
    }),

  listContainers: (allUsers = false) =>
    request<ContainerItem[]>(`/api/containers?all_users=${allUsers}`),
  getContainer: (id: number) => request<ContainerItem>(`/api/containers/${id}`),
  createContainer: (payload: {
    name: string;
    user_id: number;
    image_id: number;
    cpu_limit: number;
    ram_limit_gb: number;
    shm_size_gb: number;
    storage_quota_gb: number;
    gpu_mode: GpuMode;
    mount_datasets: boolean;
    notes: string;
  }) =>
    request<ContainerItem>("/api/containers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateContainer: (
    id: number,
    payload: Partial<{
      cpu_limit: number;
      ram_limit_gb: number;
      storage_quota_gb: number;
      gpu_mode: GpuMode;
      notes: string;
    }>
  ) =>
    request<ContainerItem>(`/api/containers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  startContainer: (id: number) =>
    request<ContainerItem>(`/api/containers/${id}/start`, { method: "POST" }),
  stopContainer: (id: number) =>
    request<ContainerItem>(`/api/containers/${id}/stop`, { method: "POST" }),
  restartContainer: (id: number) =>
    request<ContainerItem>(`/api/containers/${id}/restart`, { method: "POST" }),
  getContainerStats: (id: number) => request<ContainerStatsOut>(`/api/containers/${id}/stats`),
  getContainerLogs: (id: number) =>
    request<{ container_name: string; logs: string }>(`/api/containers/${id}/logs`),
  deleteContainer: (id: number) =>
    request<void>(`/api/containers/${id}`, { method: "DELETE" }),

  getNotifications: () => request<NotificationConfigOut>("/api/monitor/notifications"),
  updateNotifications: (
    payload: Partial<{
      webhook_url: string;
      smtp_host: string;
      smtp_port: number;
      smtp_username: string;
      smtp_password: string;
      smtp_use_tls: boolean;
      email_from: string;
      email_to: string;
      notify_gpu_idle: boolean;
      notify_storage_over: boolean;
    }>
  ) =>
    request<NotificationConfigOut>("/api/monitor/notifications", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
  testNotifications: () =>
    request<NotificationTestOut>("/api/monitor/notifications/test", { method: "POST" }),

  listAuditLogs: (limit = 100) =>
    request<AuditLogItem[]>(`/api/audit?limit=${limit}`),
  listAuditLogsPaged: (params: {
    page?: number;
    pageSize?: number;
    user?: string;
    action?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    qs.set("page", String(params.page ?? 1));
    qs.set("page_size", String(params.pageSize ?? 20));
    if (params.user) qs.set("user", params.user);
    if (params.action) qs.set("action", params.action);
    if (params.q) qs.set("q", params.q);
    return request<AuditLogPage>(`/api/audit/paged?${qs.toString()}`);
  },
};

export function createMonitorWebSocket(
  token: string,
  onData: (status: WorkstationStatus) => void,
  onError?: () => void
): WebSocket {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(`${protocol}//${window.location.host}/api/monitor/ws?token=${encodeURIComponent(token)}`);
  ws.onmessage = (ev) => {
    try {
      onData(JSON.parse(ev.data) as WorkstationStatus);
    } catch {
      // ignore malformed message
    }
  };
  ws.onerror = () => {
    onError?.();
  };
  return ws;
}

export function createContainerLogsWebSocket(
  containerId: number,
  token: string,
  onLines: (mode: "snapshot" | "append", lines: string[]) => void,
  onStateChange?: (connected: boolean) => void
): WebSocket {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  const ws = new WebSocket(
    `${protocol}//${window.location.host}/api/containers/${containerId}/logs/ws?token=${encodeURIComponent(
      token
    )}&tail=150`
  );
  ws.onopen = () => onStateChange?.(true);
  ws.onclose = () => onStateChange?.(false);
  ws.onerror = () => onStateChange?.(false);
  ws.onmessage = (ev) => {
    try {
      const msg = JSON.parse(ev.data) as { type: "snapshot" | "append"; lines?: string[] };
      if (Array.isArray(msg.lines)) {
        onLines(msg.type, msg.lines);
      }
    } catch {
      // ignore malformed log chunk
    }
  };
  return ws;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: PaginationMeta;
  requestId?: string;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: ApiErrorDetail;
  requestId?: string;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export type DependencyStatus = "up" | "down" | "degraded" | "not_configured";

export interface HealthDependencyCheck {
  status: DependencyStatus;
  latencyMs?: number;
  message?: string;
}

export interface HealthWorkerCheck {
  status: DependencyStatus;
  activeFetchRuns?: number;
  lastHeartbeatAt?: string | null;
  notificationWorkerRunning?: boolean;
  message?: string;
}

export interface HealthCheckPayload {
  status: "ok" | "degraded";
  service: "likely-api";
  version: string;
  apiVersion: string;
  environment: string;
  timestamp: string;
  uptimeSeconds: number;
  checks: {
    database: HealthDependencyCheck;
    redis: HealthDependencyCheck;
    ingestionWorker?: HealthWorkerCheck;
  };
  monitoring?: {
    errorTrackingEnabled: boolean;
    rateLimitingEnabled: boolean;
    recentErrorCount: number;
  };
}

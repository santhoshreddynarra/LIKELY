import type {
  AccountDataExport,
  AddCustomQuestionRequest,
  AdminAuditLogSummary,
  AdminFetchRunSummary,
  AdminJobInspectionSummary,
  AdminOverviewStats,
  AdminSourceSummary,
  ApiErrorResponse,
  ApiSuccessResponse,
  ApplicationListResponse,
  ApplicationStatus,
  ApplicationSummary,
  CreateSavedSearchRequest,
  DeleteAccountRequest,
  EligibilityStatus,
  FetchRunStatus,
  HealthCheckPayload,
  JobListQuery,
  JobMatchSummary,
  JobStatus,
  JobSummary,
  LoginRequest,
  NotificationListResponse,
  NotificationSummary,
  OpportunityType,
  PaginationMeta,
  PrepareApplicationRequest,
  PrivacyConsentSummary,
  RecalculateMatchesResponse,
  RecommendedMatchesResponse,
  RegisterRequest,
  ResumeSummary,
  RetrySourceResponse,
  ReviewAdminJobRequest,
  SavedJobSummary,
  SavedSearchSummary,
  StudentAccountPayload,
  UpdateAdminSourceRequest,
  UpdateAlertPreferencesRequest,
  UpdateApplicationAnswersRequest,
  UpdateApplicationRequest,
  UpdatePrivacyConsentRequest,
  UpdateProfileAndOnboardingRequest,
  UpdateResumeReviewRequest,
  UpdateSavedSearchRequest,
  UserPreferenceSummary,
  WorkMode
} from "@likely/shared";
import axios, { AxiosError } from "axios";

export function resolveApiBaseUrl(
  rawUrl: string | undefined,
  isDev = false
): string {
  const trimmed = rawUrl?.trim();
  const isDevLocalTarget =
    isDev &&
    (!trimmed ||
      /^https?:\/\/(localhost|127\.0\.0\.1):4000(\/api)?\/?$/i.test(trimmed));

  if (isDevLocalTarget) {
    return "/api";
  }
  if (!trimmed) {
    return "/api";
  }

  try {
    const parsed = new URL(trimmed);
    const cleanedPath = parsed.pathname.replace(/\/+$/, "");
    if (!cleanedPath) {
      parsed.pathname = "/api";
    } else {
      parsed.pathname = cleanedPath;
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return trimmed.replace(/\/+$/, "") || "/api";
  }
}

const configuredBaseUrl =
  import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL;
const baseURL = resolveApiBaseUrl(configuredBaseUrl, import.meta.env.DEV);

export const apiClient = axios.create({
  baseURL,
  timeout: 10000,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json"
  }
});

export function extractApiErrorMessage(
  err: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  if (err instanceof AxiosError) {
    const data = err.response?.data as ApiErrorResponse | undefined;
    if (data?.error?.message) {
      return data.error.message;
    }
    if (err.response) {
      const statusText = err.response.statusText?.trim();
      return statusText
        ? `Server error (${err.response.status}): ${statusText}.`
        : `Server error (${err.response.status}). Please try again.`;
    }
    if (
      err.code === "ECONNABORTED" ||
      err.message.toLowerCase().includes("timeout")
    ) {
      return "Request timed out while contacting the Likely API server. The server may be starting up—please try again.";
    }
    return `Unable to reach the Likely API server (${baseURL}). Check your internet connection or server CORS/availability.`;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return fallback;
}

export async function fetchHealthStatus(): Promise<HealthCheckPayload> {
  const response = await apiClient.get<ApiSuccessResponse<HealthCheckPayload>>(
    "/health"
  );
  return response.data.data;
}

export async function fetchJobs(
  query: JobListQuery = {}
): Promise<ApiSuccessResponse<JobSummary[]>> {
  const cleanParams = Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== ""
    )
  );
  const response = await apiClient.get<ApiSuccessResponse<JobSummary[]>>(
    "/v1/jobs",
    { params: cleanParams }
  );
  return response.data;
}

export async function fetchJobByIdentifier(
  identifier: string
): Promise<JobSummary> {
  const response = await apiClient.get<ApiSuccessResponse<JobSummary>>(
    `/v1/jobs/${encodeURIComponent(identifier)}`
  );
  return response.data.data;
}

export async function fetchSavedJobs(): Promise<SavedJobSummary[]> {
  const response = await apiClient.get<ApiSuccessResponse<SavedJobSummary[]>>(
    "/v1/saved-jobs"
  );
  return response.data.data;
}

export async function saveJob(
  jobId: string,
  notes?: string
): Promise<{ id: string; jobId: string; saved: true }> {
  const response = await apiClient.post<
    ApiSuccessResponse<{ id: string; jobId: string; saved: true }>
  >(`/v1/saved-jobs/${encodeURIComponent(jobId)}`, notes ? { notes } : {});
  return response.data.data;
}

export async function unsaveJob(
  jobId: string
): Promise<{ jobId: string; saved: false }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ jobId: string; saved: false }>
  >(`/v1/saved-jobs/${encodeURIComponent(jobId)}`);
  return response.data.data;
}

export async function registerAccount(
  payload: RegisterRequest
): Promise<StudentAccountPayload> {
  const response = await apiClient.post<
    ApiSuccessResponse<StudentAccountPayload>
  >("/v1/auth/register", payload);
  return response.data.data;
}

export async function loginAccount(
  payload: LoginRequest
): Promise<StudentAccountPayload> {
  const response = await apiClient.post<
    ApiSuccessResponse<StudentAccountPayload>
  >("/v1/auth/login", payload);
  return response.data.data;
}

export async function logoutAccount(): Promise<void> {
  await apiClient.post("/v1/auth/logout");
}

export async function fetchPrivacyConsent(): Promise<PrivacyConsentSummary> {
  const response = await apiClient.get<
    ApiSuccessResponse<PrivacyConsentSummary>
  >("/v1/auth/privacy");
  return response.data.data;
}

export async function updatePrivacyConsent(
  payload: UpdatePrivacyConsentRequest
): Promise<PrivacyConsentSummary> {
  const response = await apiClient.patch<
    ApiSuccessResponse<PrivacyConsentSummary>
  >("/v1/auth/privacy", payload);
  return response.data.data;
}

export async function exportAccountData(): Promise<AccountDataExport> {
  const response = await apiClient.get<ApiSuccessResponse<AccountDataExport>>(
    "/v1/auth/account/export"
  );
  return response.data.data;
}

export async function deleteAccount(
  payload: DeleteAccountRequest
): Promise<{ deleted: true; deletedResumeObjects: number }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ deleted: true; deletedResumeObjects: number }>
  >("/v1/auth/account", { data: payload });
  return response.data.data;
}

export async function fetchCurrentAccount(): Promise<StudentAccountPayload> {
  const response = await apiClient.get<
    ApiSuccessResponse<StudentAccountPayload>
  >("/v1/auth/me");
  return response.data.data;
}

export async function updateStudentProfile(
  payload: UpdateProfileAndOnboardingRequest
): Promise<StudentAccountPayload> {
  const response = await apiClient.patch<
    ApiSuccessResponse<StudentAccountPayload>
  >("/v1/profile", payload);
  return response.data.data;
}

export async function fetchResumes(): Promise<ResumeSummary[]> {
  const response = await apiClient.get<ApiSuccessResponse<ResumeSummary[]>>(
    "/v1/resumes"
  );
  return response.data.data;
}

export async function uploadResumeFile(
  formData: FormData
): Promise<ResumeSummary> {
  const response = await apiClient.post<ApiSuccessResponse<ResumeSummary>>(
    "/v1/resumes",
    formData,
    {
      headers: {
        "Content-Type": "multipart/form-data"
      },
      timeout: 30000
    }
  );
  return response.data.data;
}

export async function updateResumeReview(
  id: string,
  payload: UpdateResumeReviewRequest
): Promise<ResumeSummary> {
  const response = await apiClient.patch<ApiSuccessResponse<ResumeSummary>>(
    `/v1/resumes/${encodeURIComponent(id)}`,
    payload
  );
  return response.data.data;
}

export async function deleteResumeFile(
  id: string
): Promise<{ id: string; deleted: true }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ id: string; deleted: true }>
  >(`/v1/resumes/${encodeURIComponent(id)}`);
  return response.data.data;
}

export function getResumeDownloadUrl(id: string): string {
  return `${baseURL}/v1/resumes/${encodeURIComponent(id)}/download`;
}

export async function fetchRecommendedMatches(params?: {
  page?: number;
  limit?: number;
  eligibility?: EligibilityStatus;
  includeIneligible?: boolean;
  opportunityType?: OpportunityType;
  workMode?: WorkMode;
}): Promise<ApiSuccessResponse<RecommendedMatchesResponse>> {
  const response = await apiClient.get<
    ApiSuccessResponse<RecommendedMatchesResponse>
  >("/v1/matches/recommended", { params });
  return response.data;
}

export async function fetchJobMatch(
  identifier: string
): Promise<{ job: JobSummary; match: JobMatchSummary }> {
  const response = await apiClient.get<
    ApiSuccessResponse<{ job: JobSummary; match: JobMatchSummary }>
  >(`/v1/matches/jobs/${encodeURIComponent(identifier)}`);
  return response.data.data;
}

export async function recalculateMatches(
  jobIds?: string[]
): Promise<RecalculateMatchesResponse> {
  const response = await apiClient.post<
    ApiSuccessResponse<RecalculateMatchesResponse>
  >("/v1/matches/recalculate", jobIds ? { jobIds } : {});
  return response.data.data;
}

export async function fetchNotifications(params?: {
  page?: number;
  limit?: number;
  unreadOnly?: boolean;
}): Promise<ApiSuccessResponse<NotificationListResponse>> {
  const response = await apiClient.get<
    ApiSuccessResponse<NotificationListResponse>
  >("/v1/alerts/notifications", { params });
  return response.data;
}

export async function markNotificationRead(
  id: string
): Promise<NotificationSummary> {
  const response = await apiClient.patch<ApiSuccessResponse<NotificationSummary>>(
    `/v1/alerts/notifications/${encodeURIComponent(id)}/read`
  );
  return response.data.data;
}

export async function markAllNotificationsRead(): Promise<{
  markedCount: number;
}> {
  const response = await apiClient.post<
    ApiSuccessResponse<{ markedCount: number }>
  >("/v1/alerts/notifications/read-all");
  return response.data.data;
}

export async function fetchAlertPreferences(): Promise<UserPreferenceSummary> {
  const response = await apiClient.get<
    ApiSuccessResponse<UserPreferenceSummary>
  >("/v1/alerts/preferences");
  return response.data.data;
}

export async function updateAlertPreferences(
  payload: UpdateAlertPreferencesRequest
): Promise<UserPreferenceSummary> {
  const response = await apiClient.patch<
    ApiSuccessResponse<UserPreferenceSummary>
  >("/v1/alerts/preferences", payload);
  return response.data.data;
}

export async function fetchSavedSearches(): Promise<SavedSearchSummary[]> {
  const response = await apiClient.get<
    ApiSuccessResponse<SavedSearchSummary[]>
  >("/v1/alerts/saved-searches");
  return response.data.data;
}

export async function createSavedSearch(
  payload: CreateSavedSearchRequest
): Promise<SavedSearchSummary> {
  const response = await apiClient.post<ApiSuccessResponse<SavedSearchSummary>>(
    "/v1/alerts/saved-searches",
    payload
  );
  return response.data.data;
}

export async function updateSavedSearch(
  id: string,
  payload: UpdateSavedSearchRequest
): Promise<SavedSearchSummary> {
  const response = await apiClient.patch<
    ApiSuccessResponse<SavedSearchSummary>
  >(`/v1/alerts/saved-searches/${encodeURIComponent(id)}`, payload);
  return response.data.data;
}

export async function deleteSavedSearch(
  id: string
): Promise<{ id: string; deleted: true }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ id: string; deleted: true }>
  >(`/v1/alerts/saved-searches/${encodeURIComponent(id)}`);
  return response.data.data;
}

export async function fetchApplications(
  status?: ApplicationStatus
): Promise<ApplicationListResponse> {
  const response = await apiClient.get<
    ApiSuccessResponse<ApplicationListResponse>
  >("/v1/applications", {
    params: status ? { status } : undefined
  });
  return response.data.data;
}

export async function prepareApplication(
  payload: PrepareApplicationRequest
): Promise<ApplicationSummary> {
  const response = await apiClient.post<
    ApiSuccessResponse<ApplicationSummary>
  >("/v1/applications/prepare", payload);
  return response.data.data;
}

export async function fetchApplicationById(
  id: string
): Promise<ApplicationSummary> {
  const response = await apiClient.get<ApiSuccessResponse<ApplicationSummary>>(
    `/v1/applications/${encodeURIComponent(id)}`
  );
  return response.data.data;
}

export async function updateApplication(
  id: string,
  payload: UpdateApplicationRequest
): Promise<ApplicationSummary> {
  const response = await apiClient.patch<
    ApiSuccessResponse<ApplicationSummary>
  >(`/v1/applications/${encodeURIComponent(id)}`, payload);
  return response.data.data;
}

export async function updateApplicationAnswers(
  id: string,
  payload: UpdateApplicationAnswersRequest
): Promise<ApplicationSummary> {
  const response = await apiClient.patch<
    ApiSuccessResponse<ApplicationSummary>
  >(`/v1/applications/${encodeURIComponent(id)}/answers`, payload);
  return response.data.data;
}

export async function addCustomApplicationQuestion(
  id: string,
  payload: AddCustomQuestionRequest
): Promise<ApplicationSummary> {
  const response = await apiClient.post<
    ApiSuccessResponse<ApplicationSummary>
  >(`/v1/applications/${encodeURIComponent(id)}/questions`, payload);
  return response.data.data;
}

export async function deleteApplication(
  id: string
): Promise<{ id: string; deleted: true }> {
  const response = await apiClient.delete<
    ApiSuccessResponse<{ id: string; deleted: true }>
  >(`/v1/applications/${encodeURIComponent(id)}`);
  return response.data.data;
}

export async function fetchAdminOverview(): Promise<AdminOverviewStats> {
  const response = await apiClient.get<ApiSuccessResponse<AdminOverviewStats>>(
    "/v1/admin/overview"
  );
  return response.data.data;
}

export async function fetchAdminSources(): Promise<AdminSourceSummary[]> {
  const response = await apiClient.get<
    ApiSuccessResponse<AdminSourceSummary[]>
  >("/v1/admin/sources");
  return response.data.data;
}

export async function updateAdminSource(
  id: string,
  payload: UpdateAdminSourceRequest
): Promise<AdminSourceSummary> {
  const response = await apiClient.patch<ApiSuccessResponse<AdminSourceSummary>>(
    `/v1/admin/sources/${encodeURIComponent(id)}`,
    payload
  );
  return response.data.data;
}

export async function retryAdminSource(
  id: string
): Promise<RetrySourceResponse> {
  const response = await apiClient.post<ApiSuccessResponse<RetrySourceResponse>>(
    `/v1/admin/sources/${encodeURIComponent(id)}/retry`
  );
  return response.data.data;
}

export async function fetchAdminFetchRuns(params?: {
  status?: FetchRunStatus;
  sourceId?: string;
  limit?: number;
}): Promise<AdminFetchRunSummary[]> {
  const response = await apiClient.get<
    ApiSuccessResponse<AdminFetchRunSummary[]>
  >("/v1/admin/fetch-runs", { params });
  return response.data.data;
}

export async function fetchAdminJobs(params?: {
  search?: string;
  status?: JobStatus;
  sourceId?: string;
  needsReview?: boolean;
  page?: number;
  limit?: number;
}): Promise<{
  items: AdminJobInspectionSummary[];
  meta?: PaginationMeta;
}> {
  const response = await apiClient.get<
    ApiSuccessResponse<AdminJobInspectionSummary[]>
  >("/v1/admin/jobs", { params });
  return {
    items: response.data.data,
    meta: response.data.meta
  };
}

export async function fetchAdminJobById(
  id: string
): Promise<AdminJobInspectionSummary> {
  const response = await apiClient.get<
    ApiSuccessResponse<AdminJobInspectionSummary>
  >(`/v1/admin/jobs/${encodeURIComponent(id)}`);
  return response.data.data;
}

export async function reviewAdminJob(
  id: string,
  payload: ReviewAdminJobRequest
): Promise<AdminJobInspectionSummary> {
  const response = await apiClient.patch<
    ApiSuccessResponse<AdminJobInspectionSummary>
  >(`/v1/admin/jobs/${encodeURIComponent(id)}/review`, payload);
  return response.data.data;
}

export async function fetchAdminAuditLogs(params?: {
  page?: number;
  limit?: number;
  action?: string;
  targetType?: string;
}): Promise<{
  items: AdminAuditLogSummary[];
  meta?: PaginationMeta;
}> {
  const response = await apiClient.get<
    ApiSuccessResponse<AdminAuditLogSummary[]>
  >("/v1/admin/audit-logs", { params });
  return {
    items: response.data.data,
    meta: response.data.meta
  };
}

export async function triggerAdminIngestion(): Promise<{
  executed: boolean;
  reason?: string;
}> {
  const response = await apiClient.post<
    ApiSuccessResponse<{ executed: boolean; reason?: string }>
  >("/v1/admin/ingestion/trigger");
  return response.data.data;
}

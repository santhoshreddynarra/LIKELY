import type {
  ApiSuccessResponse,
  HealthCheckPayload,
  JobListQuery,
  JobSummary
} from "@likely/shared";
import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL || "/api";

export const apiClient = axios.create({
  baseURL,
  timeout: 10000,
  headers: {
    "Content-Type": "application/json"
  }
});

export async function fetchHealthStatus(): Promise<HealthCheckPayload> {
  const response = await apiClient.get<ApiSuccessResponse<HealthCheckPayload>>(
    "/health"
  );
  return response.data.data;
}

export async function fetchJobs(
  query: JobListQuery = {}
): Promise<ApiSuccessResponse<JobSummary[]>> {
  const response = await apiClient.get<ApiSuccessResponse<JobSummary[]>>(
    "/v1/jobs",
    { params: query }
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

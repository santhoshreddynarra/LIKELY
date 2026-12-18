import { describe, expect, it } from "vitest";
import { buildErrorResponse, buildSuccessResponse } from "../utils/apiResponse";

describe("API response builders", () => {
  it("formats a standard success response with optional meta and requestId", () => {
    const response = buildSuccessResponse(
      [{ id: "job_1" }],
      {
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
        requestId: "req-123"
      }
    );

    expect(response).toEqual({
      success: true,
      data: [{ id: "job_1" }],
      meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      requestId: "req-123"
    });
  });

  it("formats a standard error response", () => {
    const response = buildErrorResponse("VALIDATION_ERROR", "Invalid query", {
      details: [{ path: "limit", message: "Too large" }],
      requestId: "req-456"
    });

    expect(response).toEqual({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid query",
        details: [{ path: "limit", message: "Too large" }]
      },
      requestId: "req-456"
    });
  });
});

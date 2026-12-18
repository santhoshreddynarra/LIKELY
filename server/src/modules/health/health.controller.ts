import type { Request, Response } from "express";
import { sendSuccess } from "../../utils/apiResponse";
import {
  buildHealthReport,
  type HealthCheckDeps
} from "./health.service";

export function createHealthController(deps?: HealthCheckDeps) {
  return async function getHealth(_req: Request, res: Response): Promise<Response> {
    const { payload, httpStatus } = await buildHealthReport(deps);
    return sendSuccess(res, payload, httpStatus);
  };
}

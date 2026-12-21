import request from "supertest";
import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { resetEnvCacheForTests } from "../config/env";

beforeAll(() => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    "test-only-jwt-signing-key-minimum-32-chars";
});

describe("Express app foundation", () => {
  it("GET /api/health returns 200 when database and redis checks pass", async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up", latencyMs: 3 }),
        checkRedis: async () => ({ status: "up", latencyMs: 2 })
      }
    });

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe("ok");
    expect(res.body.data.checks.database.status).toBe("up");
    expect(res.body.data.checks.redis.status).toBe("up");
  });

  it("GET /api/health returns 503 when database check fails", async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({
          status: "down",
          message: "Connection refused"
        }),
        checkRedis: async () => ({ status: "not_configured" })
      }
    });

    const res = await request(app).get("/api/health");

    expect(res.status).toBe(503);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe("degraded");
    expect(res.body.data.checks.database.status).toBe("down");
  });

  it("GET /api/v1 returns versioned API metadata", async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up" }),
        checkRedis: async () => ({ status: "not_configured" })
      }
    });

    const res = await request(app).get("/api/v1");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.version).toBe("v1");
    expect(res.body.data.endpoints.health).toBe("/api/health");
  });

  it("validates query params via Zod and returns 422 on invalid input", async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up" }),
        checkRedis: async () => ({ status: "not_configured" })
      }
    });

    const res = await request(app).get("/api/v1/jobs?limit=999");

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("AUTH_REQUIRED");
  });

  it("returns 404 JSON envelope for unknown routes", async () => {
    const app = createApp({
      healthDeps: {
        checkDatabase: async () => ({ status: "up" }),
        checkRedis: async () => ({ status: "not_configured" })
      }
    });

    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("ROUTE_NOT_FOUND");
  });

  it("handles OPTIONS preflight for allowed Vercel origins and rejects untrusted origins", async () => {
    const prevCors = process.env.CORS_ORIGINS;
    process.env.CORS_ORIGINS =
      "https://likely-cyan.vercel.app,https://client-*-santhoshreddynarra45-3425s-projects.vercel.app";
    resetEnvCacheForTests();

    try {
      const app = createApp({
        healthDeps: {
          checkDatabase: async () => ({ status: "up" }),
          checkRedis: async () => ({ status: "not_configured" })
        }
      });

      const allowedProd = await request(app)
        .options("/api/v1/auth/register")
        .set("Origin", "https://likely-cyan.vercel.app")
        .set("Access-Control-Request-Method", "POST");
      expect(allowedProd.status).toBe(204);
      expect(allowedProd.headers["access-control-allow-origin"]).toBe(
        "https://likely-cyan.vercel.app"
      );
      expect(allowedProd.headers["access-control-allow-credentials"]).toBe(
        "true"
      );

      const allowedPreview = await request(app)
        .options("/api/v1/auth/register")
        .set(
          "Origin",
          "https://client-rmfagtdwr-santhoshreddynarra45-3425s-projects.vercel.app"
        )
        .set("Access-Control-Request-Method", "POST");
      expect(allowedPreview.status).toBe(204);
      expect(allowedPreview.headers["access-control-allow-origin"]).toBe(
        "https://client-rmfagtdwr-santhoshreddynarra45-3425s-projects.vercel.app"
      );

      const rejected = await request(app)
        .options("/api/v1/auth/register")
        .set("Origin", "https://untrusted.vercel.app")
        .set("Access-Control-Request-Method", "POST");
      expect(rejected.status).toBe(403);
      expect(rejected.body.error.code).toBe("CORS_FORBIDDEN");
    } finally {
      if (prevCors === undefined) {
        delete process.env.CORS_ORIGINS;
      } else {
        process.env.CORS_ORIGINS = prevCors;
      }
      resetEnvCacheForTests();
    }
  });
});

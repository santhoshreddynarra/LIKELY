import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app";
import { disconnectPrisma, getPrismaClient } from "../config/prisma";

const testPrefix = `phase2-${Date.now()}`;
const primaryEmail = `${testPrefix}-student@likely-test.invalid`;
const primaryPassword = "LikelyStudent2027";
const createdEmails = [primaryEmail];

beforeAll(() => {
  process.env.NODE_ENV = "test";
  process.env.DATABASE_URL =
    process.env.DATABASE_URL ||
    "postgresql://likely:likely_dev_password@localhost:5432/likely_dev?schema=public";
  process.env.JWT_SECRET =
    process.env.JWT_SECRET ||
    "test-only-jwt-signing-key-minimum-32-chars";
});

afterAll(async () => {
  const prisma = getPrismaClient();
  await prisma.user.deleteMany({
    where: {
      email: { in: createdEmails }
    }
  });
  await disconnectPrisma();
});

describe("Auth & Student Onboarding API integration", () => {
  const app = createApp({
    healthDeps: {
      checkDatabase: async () => ({ status: "up", latencyMs: 1 }),
      checkRedis: async () => ({ status: "not_configured" })
    }
  });

  it("blocks unauthenticated requests to protected routes", async () => {
    const meRes = await request(app).get("/api/v1/auth/me");
    expect(meRes.status).toBe(401);
    expect(meRes.body.success).toBe(false);
    expect(meRes.body.error.code).toBe("AUTH_REQUIRED");

    const profileRes = await request(app).get("/api/v1/profile");
    expect(profileRes.status).toBe(401);

    const updateRes = await request(app)
      .patch("/api/v1/profile")
      .send({ collegeName: "IIT Bombay" });
    expect(updateRes.status).toBe(401);
  });

  it("registers a student with hashed password, HTTP-only JWT cookie, and rejects duplicate email", async () => {
    const agent = request.agent(app);

    const registerRes = await agent.post("/api/v1/auth/register").send({
      fullName: "Ananya Verma",
      email: primaryEmail,
      password: primaryPassword
    });

    expect(registerRes.status).toBe(201);
    expect(registerRes.body.success).toBe(true);
    expect(registerRes.body.data.user.email).toBe(primaryEmail);
    expect(registerRes.body.data.user.fullName).toBe("Ananya Verma");
    expect(registerRes.body.data.user.onboardingCompleted).toBe(false);
    // Must never expose passwordHash or token in JSON body
    expect(registerRes.body.data.user.passwordHash).toBeUndefined();
    expect(registerRes.body.data.token).toBeUndefined();

    const setCookieHeader = registerRes.headers["set-cookie"] as
      | string[]
      | undefined;
    expect(setCookieHeader).toBeDefined();
    const sessionCookie = setCookieHeader?.find((c) =>
      c.startsWith("likely_session=")
    );
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);

    // Verify PostgreSQL stored bcrypt hash, never plain text
    const prisma = getPrismaClient();
    const dbUser = await prisma.user.findUnique({
      where: { email: primaryEmail }
    });
    expect(dbUser?.passwordHash).toBeTruthy();
    expect(dbUser?.passwordHash).not.toBe(primaryPassword);

    // Duplicate email must fail with 409
    const dupRes = await request(app).post("/api/v1/auth/register").send({
      fullName: "Duplicate User",
      email: primaryEmail.toUpperCase(),
      password: primaryPassword
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.success).toBe(false);
    expect(dupRes.body.error.code).toBe("EMAIL_ALREADY_EXISTS");

    // Authenticated agent can reach /auth/me
    const meRes = await agent.get("/api/v1/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe(primaryEmail);
  });

  it("rejects invalid login credentials and signs in valid users via HTTP-only cookie", async () => {
    const wrongPassRes = await request(app).post("/api/v1/auth/login").send({
      email: primaryEmail,
      password: "WrongPassword99"
    });
    expect(wrongPassRes.status).toBe(401);
    expect(wrongPassRes.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(wrongPassRes.headers["set-cookie"]).toBeUndefined();

    const unknownEmailRes = await request(app).post("/api/v1/auth/login").send({
      email: `unknown-${testPrefix}@likely-test.invalid`,
      password: primaryPassword
    });
    expect(unknownEmailRes.status).toBe(401);
    expect(unknownEmailRes.body.error.code).toBe("INVALID_CREDENTIALS");

    const agent = request.agent(app);
    const loginRes = await agent.post("/api/v1/auth/login").send({
      email: primaryEmail,
      password: primaryPassword
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    expect(loginRes.body.data.token).toBeUndefined();

    const setCookieHeader = loginRes.headers["set-cookie"] as
      | string[]
      | undefined;
    expect(
      setCookieHeader?.some((c) => c.includes("likely_session=") && /HttpOnly/i.test(c))
    ).toBe(true);
  });

  it("supports progressive onboarding, skipping optional fields, full profile editing, and logout", async () => {
    const agent = request.agent(app);
    await agent.post("/api/v1/auth/login").send({
      email: primaryEmail,
      password: primaryPassword
    });

    // Step 1: academic background saved while optional fields remain skipped
    const step1Res = await agent.patch("/api/v1/profile").send({
      collegeName: "VIT Vellore",
      degree: "B.Tech",
      branch: "CSE",
      graduationYear: 2027,
      onboardingStep: 2
    });

    expect(step1Res.status).toBe(200);
    expect(step1Res.body.data.profile.collegeName).toBe("VIT Vellore");
    expect(step1Res.body.data.profile.graduationYear).toBe(2027);
    expect(step1Res.body.data.user.onboardingStep).toBe(2);
    expect(step1Res.body.data.user.onboardingCompleted).toBe(false);

    // Complete onboarding even when optional fields like CGPA or LinkedIn are skipped
    const completeRes = await agent.put("/api/v1/profile").send({
      preferredRoles: ["Backend Engineer", "Software Engineer"],
      preferredLocations: ["Bengaluru", "Remote (India)"],
      preferredWorkModes: ["HYBRID", "REMOTE"],
      preferredTypes: ["INTERNSHIP", "FRESHER_JOB"],
      skills: ["TypeScript", "Node.js", "PostgreSQL"],
      onboardingStep: 4,
      onboardingCompleted: true
    });

    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.user.onboardingCompleted).toBe(true);
    expect(completeRes.body.data.user.onboardingCompletedAt).toBeTruthy();
    expect(completeRes.body.data.preference.preferredRoles).toEqual([
      "Backend Engineer",
      "Software Engineer"
    ]);
    expect(completeRes.body.data.preference.preferredLocations).toEqual([
      "Bengaluru",
      "Remote (India)"
    ]);
    expect(completeRes.body.data.preference.preferredWorkModes).toEqual([
      "HYBRID",
      "REMOTE"
    ]);
    expect(completeRes.body.data.preference.preferredTypes).toEqual([
      "INTERNSHIP",
      "FRESHER_JOB"
    ]);
    expect(completeRes.body.data.profile.skills).toEqual([
      "TypeScript",
      "Node.js",
      "PostgreSQL"
    ]);
    // Skipped optional field stays null
    expect(completeRes.body.data.profile.cgpa).toBeNull();

    // Later profile edit fills optional field & adds skill
    const editRes = await agent.patch("/api/v1/profile").send({
      cgpa: 8.4,
      skills: ["TypeScript", "Node.js", "PostgreSQL", "Redis"]
    });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.profile.cgpa).toBe(8.4);
    expect(editRes.body.data.profile.skills).toContain("Redis");

    // Verify tampered cookie is rejected
    const tamperedRes = await request(app)
      .get("/api/v1/profile")
      .set("Cookie", ["likely_session=invalid.jwt.token"]);
    expect(tamperedRes.status).toBe(401);

    // Logout clears session cookie
    const logoutRes = await agent.post("/api/v1/auth/logout");
    expect(logoutRes.status).toBe(200);

    const afterLogoutRes = await agent.get("/api/v1/auth/me");
    expect(afterLogoutRes.status).toBe(401);
  });
});

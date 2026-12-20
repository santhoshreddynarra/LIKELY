import {
  resolveJobExternalApplicationUrl,
  sanitizeExternalJobUrl,
  type NotificationChannel,
  type NotificationSummary,
  type SavedSearchFilters,
  type StructuredResumeData
} from "@likely/shared";
import type { Prisma } from "@prisma/client";
import { UnrecoverableError } from "bullmq";
import { getLogger } from "../../config/logger";
import { getPrismaClient } from "../../config/prisma";
import { getRedisClient } from "../../config/redis";
import {
  jobInclude,
  type JobWithRelations,
  type SerializableJob
} from "../jobs/jobs.serializer";
import {
  computeJobMatchHash,
  computeStudentMatchHash,
  evaluateStudentJobMatch,
  type MatchJobInput,
  type MatchStudentInput
} from "../matching/matching.engine";
import {
  getAlertTransports,
  PermanentDeliveryError,
  TransientDeliveryError
} from "./alerts.transports";
import { doesJobMatchSavedSearch } from "./savedSearchMatcher";

export const notificationInclude = {
  deliveries: {
    orderBy: { channel: "asc" as const }
  }
} satisfies Prisma.NotificationInclude;

export type NotificationWithDeliveries = Prisma.NotificationGetPayload<{
  include: typeof notificationInclude;
}>;

export function serializeNotification(
  row: NotificationWithDeliveries
): NotificationSummary {
  return {
    id: row.id,
    userId: row.userId,
    jobId: row.jobId,
    savedSearchId: row.savedSearchId,
    type: row.type,
    title: row.title,
    body: row.body,
    matchScore: row.matchScore,
    eligibilityStatus: row.eligibilityStatus,
    isRead: row.isRead,
    readAt: row.readAt ? row.readAt.toISOString() : null,
    metadata:
      (row.metadata as NotificationSummary["metadata"]) ?? null,
    deliveries: row.deliveries.map((d) => ({
      id: d.id,
      channel: d.channel,
      status: d.status,
      attempts: d.attempts,
      lastError: d.lastError,
      sentAt: d.sentAt ? d.sentAt.toISOString() : null
    })),
    createdAt: row.createdAt.toISOString()
  };
}

export interface AlertEvaluationReport {
  jobId: string;
  valid: boolean;
  reason?: string;
  notificationsCreated: number;
  skippedDuplicate: number;
  skippedIneligibleOrBelowThreshold: number;
  rateLimited: number;
  queuedDeliveries: Array<{
    userId: string;
    notificationId: string;
    deliveryId: string;
    channel: NotificationChannel;
  }>;
}

export function step1ValidateJobForAlerts(
  job: SerializableJob,
  now: Date = new Date()
): { valid: true } | { valid: false; reason: string } {
  if (job.status !== "ACTIVE") {
    return { valid: false, reason: `Job status is ${job.status}` };
  }
  const resolvedLink = resolveJobExternalApplicationUrl(job);
  if (!job.title?.trim() || !resolvedLink.url) {
    return { valid: false, reason: "Missing title or valid external application URL" };
  }
  if (job.deadlineAt && job.deadlineAt.getTime() <= now.getTime()) {
    return { valid: false, reason: "Application deadline has already passed" };
  }
  return { valid: true };
}

async function checkUserAntiSpamQuota(
  userId: string,
  maxAlertsPerDay: number,
  now: Date
): Promise<{ allowed: boolean; reason?: string }> {
  const prisma = getPrismaClient();
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const hourlyCap = Math.min(maxAlertsPerDay, 5);

  const [dailyCount, hourlyCount] = await Promise.all([
    prisma.notification.count({
      where: {
        userId,
        type: "JOB_MATCH",
        createdAt: { gte: dayAgo }
      }
    }),
    prisma.notification.count({
      where: {
        userId,
        type: "JOB_MATCH",
        createdAt: { gte: hourAgo }
      }
    })
  ]);

  if (dailyCount >= maxAlertsPerDay) {
    return {
      allowed: false,
      reason: `Daily alert limit reached (${dailyCount}/${maxAlertsPerDay})`
    };
  }

  if (hourlyCount >= hourlyCap) {
    return {
      allowed: false,
      reason: `Hourly anti-spam cap reached (${hourlyCount}/${hourlyCap})`
    };
  }

  // Secondary Redis atomic guard when Redis is active to prevent concurrent worker bursts
  const redis = getRedisClient();
  if (redis) {
    try {
      if (redis.status === "wait") {
        await redis.connect();
      }
      const dayKey = `alerts:quota:day:${userId}:${now.toISOString().slice(0, 10)}`;
      const count = await redis.incr(dayKey);
      if (count === 1) {
        await redis.expire(dayKey, 86400);
      }
      if (count > maxAlertsPerDay) {
        return {
          allowed: false,
          reason: `Redis daily alert quota exceeded (${count}/${maxAlertsPerDay})`
        };
      }
    } catch {
      // PostgreSQL quota check above remains authoritative when Redis is unreachable
    }
  }

  return { allowed: true };
}

function buildDedupeKey(userId: string, jobId: string): string {
  return `job-match:${userId}:${jobId}`;
}

export async function runNewJobAlertPipeline(
  jobId: string,
  options?: {
    deliveryMode?: "inline" | "enqueue";
    candidateUserIds?: string[];
    enqueueDeliveryFn?: (args: {
      notificationId: string;
      deliveryId: string;
      userId: string;
      jobId: string;
      channel: NotificationChannel;
    }) => Promise<void>;
    now?: Date;
  }
): Promise<AlertEvaluationReport> {
  const prisma = getPrismaClient();
  const logger = getLogger();
  const now = options?.now ?? new Date();

  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: jobInclude
  });

  if (!job) {
    return {
      jobId,
      valid: false,
      reason: "Job record no longer exists",
      notificationsCreated: 0,
      skippedDuplicate: 0,
      skippedIneligibleOrBelowThreshold: 0,
      rateLimited: 0,
      queuedDeliveries: []
    };
  }

  // Step 1: Validate the job
  const validation = step1ValidateJobForAlerts(job, now);
  if (!validation.valid) {
    return {
      jobId,
      valid: false,
      reason: validation.reason,
      notificationsCreated: 0,
      skippedDuplicate: 0,
      skippedIneligibleOrBelowThreshold: 0,
      rateLimited: 0,
      queuedDeliveries: []
    };
  }

  const jobInput: MatchJobInput = {
    id: job.id,
    title: job.title,
    opportunityType: job.opportunityType,
    workMode: job.workMode,
    status: job.status,
    location: job.location,
    isIndiaRemote: job.isIndiaRemote,
    minCgpa: job.minCgpa,
    maxActiveBacklogs: job.maxActiveBacklogs,
    eligibleBranches: job.eligibleBranches,
    eligibleDegrees: job.eligibleDegrees,
    eligibleGradYears: job.eligibleGradYears,
    description: job.description,
    eligibilityNotes: job.eligibilityNotes,
    deadlineAt: job.deadlineAt,
    skills: job.skills,
    updatedAt: job.updatedAt
  };
  const jobHash = computeJobMatchHash(jobInput);

  // Step 2: Find matching student candidate accounts
  const candidates = await prisma.user.findMany({
    where: {
      role: "STUDENT",
      ...(options?.candidateUserIds?.length
        ? { id: { in: options.candidateUserIds } }
        : {}),
      OR: [
        { profile: { isNot: null } },
        { preference: { isNot: null } },
        { savedSearches: { some: { alertsEnabled: true } } }
      ]
    },
    select: {
      id: true,
      email: true,
      fullName: true,
      profile: true,
      preference: true,
      resumes: {
        where: { parseStatus: { not: "FAILED" } },
        orderBy: [{ isPrimary: "desc" }, { createdAt: "desc" }],
        take: 1
      },
      savedSearches: {
        where: { alertsEnabled: true }
      }
    }
  });

  let notificationsCreated = 0;
  let skippedDuplicate = 0;
  let skippedIneligibleOrBelowThreshold = 0;
  let rateLimited = 0;
  const queuedDeliveries: AlertEvaluationReport["queuedDeliveries"] = [];

  for (const candidate of candidates) {
    const primaryResume = candidate.resumes[0] ?? null;
    const studentInput: MatchStudentInput = {
      userId: candidate.id,
      profile: candidate.profile
        ? {
            collegeName: candidate.profile.collegeName,
            degree: candidate.profile.degree,
            branch: candidate.profile.branch,
            graduationYear: candidate.profile.graduationYear,
            cgpa: candidate.profile.cgpa,
            activeBacklogs: candidate.profile.activeBacklogs,
            city: candidate.profile.city,
            state: candidate.profile.state,
            skills: candidate.profile.skills,
            updatedAt: candidate.profile.updatedAt
          }
        : null,
      preference: candidate.preference
        ? {
            preferredRoles: candidate.preference.preferredRoles,
            preferredTypes: candidate.preference.preferredTypes,
            preferredWorkModes: candidate.preference.preferredWorkModes,
            preferredLocations: candidate.preference.preferredLocations,
            updatedAt: candidate.preference.updatedAt
          }
        : null,
      primaryResume: primaryResume
        ? {
            id: primaryResume.id,
            title: primaryResume.title,
            parseStatus: primaryResume.parseStatus,
            parsedSkills: primaryResume.parsedSkills,
            parsedData:
              (primaryResume.parsedData as StructuredResumeData | null) ?? null,
            reviewedData:
              (primaryResume.reviewedData as StructuredResumeData | null) ??
              null,
            extractedText: primaryResume.extractedText,
            isReviewed: primaryResume.isReviewed,
            updatedAt: primaryResume.updatedAt
          }
        : null
    };

    // Step 3 & Step 4: Check hard eligibility & calculate transparent relevance
    const match = evaluateStudentJobMatch(studentInput, jobInput, now);
    const studentHash = computeStudentMatchHash(studentInput);

    // Warm/update JobMatch cache safely
    try {
      await prisma.jobMatch.upsert({
        where: {
          userId_jobId: {
            userId: candidate.id,
            jobId: job.id
          }
        },
        create: {
          userId: candidate.id,
          jobId: job.id,
          resumeId: match.resumeId,
          eligibilityStatus: match.eligibilityStatus,
          overallScore: match.overallScore,
          skillScore: match.skillScore,
          educationScore: match.educationScore,
          roleScore: match.roleScore,
          locationScore: match.locationScore,
          semanticSimilarity: match.semanticSimilarity,
          matchedSkills: match.matchedSkills,
          missingRequiredSkills: match.missingRequiredSkills,
          preferredSkills: match.preferredSkills,
          explanation: match.explanation as unknown as Prisma.InputJsonValue,
          studentSnapshotHash: studentHash,
          jobSnapshotHash: jobHash,
          computedAt: now
        },
        update: {
          resumeId: match.resumeId,
          eligibilityStatus: match.eligibilityStatus,
          overallScore: match.overallScore,
          skillScore: match.skillScore,
          educationScore: match.educationScore,
          roleScore: match.roleScore,
          locationScore: match.locationScore,
          semanticSimilarity: match.semanticSimilarity,
          matchedSkills: match.matchedSkills,
          missingRequiredSkills: match.missingRequiredSkills,
          preferredSkills: match.preferredSkills,
          explanation: match.explanation as unknown as Prisma.InputJsonValue,
          studentSnapshotHash: studentHash,
          jobSnapshotHash: jobHash,
          computedAt: now
        }
      });
    } catch {
      // Ignore concurrent cleanup FK issues in isolated test runs
    }

    // Step 5: Apply user preferences, graduation-year filter, score threshold & saved searches
    const pref = {
      emailAlertsEnabled: candidate.preference?.emailAlertsEnabled ?? true,
      realtimeAlertsEnabled:
        candidate.preference?.realtimeAlertsEnabled ?? true,
      digestFrequency: candidate.preference?.digestFrequency ?? "DAILY",
      minMatchScore: candidate.preference?.minMatchScore ?? 65,
      alertGradYears: candidate.preference?.alertGradYears ?? [],
      includePossiblyEligibleAlerts:
        candidate.preference?.includePossiblyEligibleAlerts ?? true,
      telegramAlertsEnabled:
        candidate.preference?.telegramAlertsEnabled ?? false,
      telegramChatId: candidate.preference?.telegramChatId ?? null,
      maxAlertsPerDay: candidate.preference?.maxAlertsPerDay ?? 10
    };

    // Never send an opportunity alert if hard eligibility is violated
    if (match.eligibilityStatus === "INELIGIBLE") {
      skippedIneligibleOrBelowThreshold += 1;
      continue;
    }

    // Evaluate graduation-year-specific alert constraint on preferences
    const gradYearFilterMismatch =
      pref.alertGradYears.length > 0 &&
      (job.eligibleGradYears.length === 0 ||
        !job.eligibleGradYears.some((y) => pref.alertGradYears.includes(y)));

    const meetsProfileMatchThreshold =
      !gradYearFilterMismatch &&
      (match.eligibilityStatus === "ELIGIBLE" ||
        (pref.includePossiblyEligibleAlerts &&
          match.eligibilityStatus === "POSSIBLY_ELIGIBLE")) &&
      match.overallScore >= pref.minMatchScore;

    const matchedSavedSearch = candidate.savedSearches.find((savedSearch) =>
      doesJobMatchSavedSearch(
        {
          ...jobInput,
          companyName: job.company.name,
          stipendMin: job.stipendMin,
          stipendMax: job.stipendMax,
          ctcMinLpa: job.ctcMinLpa,
          ctcMaxLpa: job.ctcMaxLpa
        },
        {
          queryFilters:
            (savedSearch.queryFilters as SavedSearchFilters) ?? {},
          gradYears: savedSearch.gradYears,
          minMatchScore: savedSearch.minMatchScore
        },
        match
      )
    );

    if (!meetsProfileMatchThreshold && !matchedSavedSearch) {
      skippedIneligibleOrBelowThreshold += 1;
      continue;
    }

    const enabledChannels: NotificationChannel[] = [];
    if (pref.realtimeAlertsEnabled) enabledChannels.push("IN_APP");
    if (pref.emailAlertsEnabled) enabledChannels.push("EMAIL");
    if (pref.telegramAlertsEnabled && Boolean(pref.telegramChatId?.trim())) {
      enabledChannels.push("TELEGRAM");
    }

    if (enabledChannels.length === 0) {
      skippedIneligibleOrBelowThreshold += 1;
      continue;
    }

    // Duplicate notification check
    const dedupeKey = buildDedupeKey(candidate.id, job.id);
    const existingNotif = await prisma.notification.findUnique({
      where: { dedupeKey },
      select: { id: true }
    });
    if (existingNotif) {
      skippedDuplicate += 1;
      continue;
    }

    // Per-user anti-spam rate limit check
    const quota = await checkUserAntiSpamQuota(
      candidate.id,
      pref.maxAlertsPerDay,
      now
    );
    if (!quota.allowed) {
      logger.warn(
        { userId: candidate.id, jobId: job.id, reason: quota.reason },
        "Skipped opportunity alert due to user anti-spam rate limit"
      );
      rateLimited += 1;
      continue;
    }

    // Step 6 & Step 7: Store notification history + create delivery rows + dispatch
    const triggerReason = matchedSavedSearch
      ? `Matched saved search "${matchedSavedSearch.name}" (${match.overallScore}% match)`
      : `Matched your profile (${match.overallScore}% match · ${match.eligibilityStatus.replace("_", " ").toLowerCase()})`;

    const title = `${job.title} at ${job.company.name}`;
    const skillNote =
      match.matchedSkills.length > 0
        ? `Matched skills: ${match.matchedSkills.slice(0, 4).join(", ")}.`
        : "Check details to review skill requirements.";
    const body = `${triggerReason}. ${job.location} (${job.workMode}). ${skillNote}`;

    try {
      const created = await prisma.$transaction(async (tx) => {
        const notif = await tx.notification.create({
          data: {
            userId: candidate.id,
            jobId: job.id,
            savedSearchId: matchedSavedSearch?.id ?? null,
            type: "JOB_MATCH",
            title,
            body,
            dedupeKey,
            matchScore: match.overallScore,
            eligibilityStatus: match.eligibilityStatus,
            metadata: {
              jobSlug: job.slug,
              companyName: job.company.name,
              applyUrl: resolveJobExternalApplicationUrl(job).url ?? undefined,
              matchedSkills: match.matchedSkills,
              missingRequiredSkills: match.missingRequiredSkills,
              matchedSavedSearchName: matchedSavedSearch?.name,
              reason: triggerReason
            },
            deliveries: {
              create: enabledChannels.map((channel) => ({
                channel,
                status: "PENDING"
              }))
            }
          },
          include: notificationInclude
        });

        if (matchedSavedSearch) {
          await tx.savedSearch.update({
            where: { id: matchedSavedSearch.id },
            data: { lastTriggeredAt: now }
          });
        }

        return notif;
      });

      notificationsCreated += 1;

      for (const delivery of created.deliveries) {
        queuedDeliveries.push({
          userId: candidate.id,
          notificationId: created.id,
          deliveryId: delivery.id,
          channel: delivery.channel
        });

        if (options?.enqueueDeliveryFn) {
          await options.enqueueDeliveryFn({
            notificationId: created.id,
            deliveryId: delivery.id,
            userId: candidate.id,
            jobId: job.id,
            channel: delivery.channel
          });
        } else if (options?.deliveryMode !== "enqueue") {
          await deliverNotificationChannelById(delivery.id);
        }
      }
    } catch (err) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code: unknown }).code)
          : "";
      if (code === "P2002") {
        skippedDuplicate += 1;
        continue;
      }
      if (code === "P2003" || code === "P2025") {
        continue;
      }
      throw err;
    }
  }

  return {
    jobId,
    valid: true,
    notificationsCreated,
    skippedDuplicate,
    skippedIneligibleOrBelowThreshold,
    rateLimited,
    queuedDeliveries
  };
}

export async function deliverNotificationChannelById(
  deliveryId: string,
  options?: {
    isFinalAttempt?: boolean;
  }
): Promise<{ status: string; attempts: number }> {
  const prisma = getPrismaClient();
  const transports = getAlertTransports();

  const delivery = await prisma.notificationDelivery.findUnique({
    where: { id: deliveryId },
    include: {
      notification: {
        include: {
          ...notificationInclude,
          user: {
            select: {
              id: true,
              email: true,
              fullName: true,
              preference: true
            }
          },
          job: {
            include: {
              company: {
                select: { name: true }
              }
            }
          }
        }
      }
    }
  });

  if (!delivery) {
    throw new UnrecoverableError(`NotificationDelivery '${deliveryId}' not found`);
  }

  // Idempotent guard on already finalized channels
  if (delivery.status === "SENT" || delivery.status === "SKIPPED") {
    return { status: delivery.status, attempts: delivery.attempts };
  }

  const nextAttempts = delivery.attempts + 1;
  const notif = delivery.notification;
  const serialized = serializeNotification(notif);
  const jobTitle = notif.job?.title ?? notif.title;
  const meta = (notif.metadata as {
    companyName?: string;
    applyUrl?: string;
  } | null) ?? {};
  const companyName = notif.job?.company.name ?? meta.companyName ?? "Company";
  const applyUrl =
    (notif.job ? resolveJobExternalApplicationUrl(notif.job).url : null) ??
    sanitizeExternalJobUrl(meta.applyUrl) ??
    "";

  try {
    if (delivery.channel === "IN_APP") {
      if (notif.user.preference && !notif.user.preference.realtimeAlertsEnabled) {
        await prisma.notificationDelivery.update({
          where: { id: deliveryId },
          data: {
            status: "SKIPPED",
            attempts: nextAttempts,
            lastError: "Realtime notifications disabled by user"
          }
        });
        return { status: "SKIPPED", attempts: nextAttempts };
      }

      const unreadCount = await prisma.notification.count({
        where: { userId: notif.userId, isRead: false }
      });

      await transports.sendInApp(notif.userId, serialized, unreadCount);
      await prisma.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: "SENT",
          attempts: nextAttempts,
          sentAt: new Date(),
          lastError: null,
          providerMessageId: `socket-${notif.id}`
        }
      });
      return { status: "SENT", attempts: nextAttempts };
    }

    if (delivery.channel === "EMAIL") {
      if (notif.user.preference && !notif.user.preference.emailAlertsEnabled) {
        await prisma.notificationDelivery.update({
          where: { id: deliveryId },
          data: {
            status: "SKIPPED",
            attempts: nextAttempts,
            lastError: "Email alerts disabled by user"
          }
        });
        return { status: "SKIPPED", attempts: nextAttempts };
      }

      const res = await transports.sendEmail({
        toEmail: notif.user.email,
        studentName: notif.user.fullName,
        jobTitle,
        companyName,
        location: notif.job?.location ?? "India",
        workMode: notif.job?.workMode ?? "HYBRID",
        applyUrl,
        notification: serialized
      });

      await prisma.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: "SENT",
          attempts: nextAttempts,
          sentAt: new Date(),
          lastError: null,
          providerMessageId: res.messageId
        }
      });
      return { status: "SENT", attempts: nextAttempts };
    }

    // TELEGRAM requires explicit opt-in & valid chat ID
    const telegramOptedIn =
      notif.user.preference?.telegramAlertsEnabled === true &&
      Boolean(notif.user.preference.telegramChatId?.trim());

    if (!telegramOptedIn || !notif.user.preference?.telegramChatId) {
      await prisma.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: "SKIPPED",
          attempts: nextAttempts,
          lastError: "Telegram opt-in not enabled or chat ID missing"
        }
      });
      return { status: "SKIPPED", attempts: nextAttempts };
    }

    const res = await transports.sendTelegram({
      chatId: notif.user.preference.telegramChatId,
      studentName: notif.user.fullName,
      jobTitle,
      companyName,
      location: notif.job?.location ?? "India",
      workMode: notif.job?.workMode ?? "HYBRID",
      applyUrl,
      notification: serialized
    });

    await prisma.notificationDelivery.update({
      where: { id: deliveryId },
      data: {
        status: "SENT",
        attempts: nextAttempts,
        sentAt: new Date(),
        lastError: null,
        providerMessageId: res.messageId
      }
    });
    return { status: "SENT", attempts: nextAttempts };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);

    if (err instanceof PermanentDeliveryError || err instanceof UnrecoverableError) {
      await prisma.notificationDelivery.update({
        where: { id: deliveryId },
        data: {
          status: "FAILED",
          attempts: nextAttempts,
          lastError: message
        }
      });
      throw new UnrecoverableError(message);
    }

    // Transient failure: update attempt count cleanly and rethrow so BullMQ retries with backoff
    await prisma.notificationDelivery.update({
      where: { id: deliveryId },
      data: {
        status: options?.isFinalAttempt ? "FAILED" : "PENDING",
        attempts: nextAttempts,
        lastError: message
      }
    });

    if (err instanceof TransientDeliveryError) {
      throw err;
    }
    throw new TransientDeliveryError(message);
  }
}

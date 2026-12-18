import type {
  NotificationListResponse,
  NotificationSummary,
  PaginationMeta,
  SavedSearchFilters,
  SavedSearchSummary,
  UserPreferenceSummary
} from "@likely/shared";
import type { Prisma, SavedSearch } from "@prisma/client";
import { getPrismaClient } from "../../config/prisma";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError
} from "../../utils/appError";
import { notificationInclude, serializeNotification } from "./alerts.pipeline";
import type {
  CreateSavedSearchBody,
  ListNotificationsQuery,
  UpdateAlertPreferencesBody,
  UpdateSavedSearchBody
} from "./alerts.schema";

function serializeSavedSearch(row: SavedSearch): SavedSearchSummary {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    queryFilters: (row.queryFilters as SavedSearchFilters) ?? {},
    alertsEnabled: row.alertsEnabled,
    minMatchScore: row.minMatchScore,
    gradYears: row.gradYears,
    lastTriggeredAt: row.lastTriggeredAt
      ? row.lastTriggeredAt.toISOString()
      : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}

function serializePreference(pref: {
  id: string;
  userId: string;
  preferredRoles: string[];
  preferredTypes: Array<"INTERNSHIP" | "FRESHER_JOB">;
  preferredWorkModes: Array<"ONSITE" | "HYBRID" | "REMOTE">;
  preferredLocations: string[];
  minStipendInr: number | null;
  minCtcLpa: number | null;
  emailAlertsEnabled: boolean;
  realtimeAlertsEnabled: boolean;
  digestFrequency: string;
  minMatchScore: number;
  alertGradYears: number[];
  includePossiblyEligibleAlerts: boolean;
  telegramAlertsEnabled: boolean;
  telegramChatId: string | null;
  telegramOptedInAt: Date | null;
  maxAlertsPerDay: number;
  createdAt: Date;
  updatedAt: Date;
}): UserPreferenceSummary {
  return {
    id: pref.id,
    userId: pref.userId,
    preferredRoles: pref.preferredRoles,
    preferredTypes: pref.preferredTypes,
    preferredWorkModes: pref.preferredWorkModes,
    preferredLocations: pref.preferredLocations,
    minStipendInr: pref.minStipendInr,
    minCtcLpa: pref.minCtcLpa,
    emailAlertsEnabled: pref.emailAlertsEnabled,
    realtimeAlertsEnabled: pref.realtimeAlertsEnabled,
    digestFrequency: pref.digestFrequency,
    minMatchScore: pref.minMatchScore,
    alertGradYears: pref.alertGradYears,
    includePossiblyEligibleAlerts: pref.includePossiblyEligibleAlerts,
    telegramAlertsEnabled: pref.telegramAlertsEnabled,
    telegramChatId: pref.telegramChatId,
    telegramOptedInAt: pref.telegramOptedInAt
      ? pref.telegramOptedInAt.toISOString()
      : null,
    maxAlertsPerDay: pref.maxAlertsPerDay,
    createdAt: pref.createdAt.toISOString(),
    updatedAt: pref.updatedAt.toISOString()
  };
}

export async function listNotificationsForUser(
  userId: string,
  query: ListNotificationsQuery
): Promise<{
  payload: NotificationListResponse;
  meta: PaginationMeta;
}> {
  const prisma = getPrismaClient();
  const skip = (query.page - 1) * query.limit;

  const where: Prisma.NotificationWhereInput = {
    userId,
    ...(query.unreadOnly ? { isRead: false } : {})
  };

  const [rows, total, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where,
      include: notificationInclude,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, isRead: false } })
  ]);

  return {
    payload: {
      notifications: rows.map(serializeNotification),
      unreadCount
    },
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function markNotificationReadForUser(
  userId: string,
  notificationId: string
): Promise<NotificationSummary> {
  const prisma = getPrismaClient();

  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
    include: notificationInclude
  });

  if (!existing) {
    throw new NotFoundError(`Notification '${notificationId}' was not found`);
  }

  if (existing.userId !== userId) {
    throw new ForbiddenError("You do not have access to this notification");
  }

  if (existing.isRead) {
    return serializeNotification(existing);
  }

  const updated = await prisma.notification.update({
    where: { id: notificationId },
    data: {
      isRead: true,
      readAt: new Date()
    },
    include: notificationInclude
  });

  return serializeNotification(updated);
}

export async function markAllNotificationsReadForUser(
  userId: string
): Promise<{ markedCount: number }> {
  const prisma = getPrismaClient();
  const result = await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: {
      isRead: true,
      readAt: new Date()
    }
  });

  return { markedCount: result.count };
}

export async function getAlertPreferencesForUser(
  userId: string
): Promise<UserPreferenceSummary> {
  const prisma = getPrismaClient();
  const pref = await prisma.userPreference.upsert({
    where: { userId },
    create: { userId },
    update: {}
  });
  return serializePreference(pref);
}

export async function updateAlertPreferencesForUser(
  userId: string,
  input: UpdateAlertPreferencesBody
): Promise<UserPreferenceSummary> {
  const prisma = getPrismaClient();
  const current = await prisma.userPreference.upsert({
    where: { userId },
    create: { userId },
    update: {}
  });

  const nextChatId =
    input.telegramChatId !== undefined
      ? input.telegramChatId
      : current.telegramChatId;
  const nextTelegramEnabled =
    input.telegramAlertsEnabled !== undefined
      ? input.telegramAlertsEnabled
      : current.telegramAlertsEnabled;

  if (nextTelegramEnabled && !nextChatId?.trim()) {
    throw new BadRequestError(
      "Provide your Telegram Chat ID before enabling Telegram alerts",
      "TELEGRAM_CHAT_ID_REQUIRED"
    );
  }

  const shouldUpdateOptInTime =
    input.telegramAlertsEnabled !== undefined &&
    input.telegramAlertsEnabled !== current.telegramAlertsEnabled;

  const updated = await prisma.userPreference.update({
    where: { userId },
    data: {
      ...(input.emailAlertsEnabled !== undefined
        ? { emailAlertsEnabled: input.emailAlertsEnabled }
        : {}),
      ...(input.realtimeAlertsEnabled !== undefined
        ? { realtimeAlertsEnabled: input.realtimeAlertsEnabled }
        : {}),
      ...(input.digestFrequency !== undefined
        ? { digestFrequency: input.digestFrequency }
        : {}),
      ...(input.minMatchScore !== undefined
        ? { minMatchScore: input.minMatchScore }
        : {}),
      ...(input.alertGradYears !== undefined
        ? { alertGradYears: input.alertGradYears }
        : {}),
      ...(input.includePossiblyEligibleAlerts !== undefined
        ? { includePossiblyEligibleAlerts: input.includePossiblyEligibleAlerts }
        : {}),
      ...(input.telegramAlertsEnabled !== undefined
        ? { telegramAlertsEnabled: input.telegramAlertsEnabled }
        : {}),
      ...(input.telegramChatId !== undefined
        ? { telegramChatId: input.telegramChatId }
        : {}),
      ...(shouldUpdateOptInTime
        ? {
            telegramOptedInAt: input.telegramAlertsEnabled ? new Date() : null
          }
        : {}),
      ...(input.maxAlertsPerDay !== undefined
        ? { maxAlertsPerDay: input.maxAlertsPerDay }
        : {})
    }
  });

  return serializePreference(updated);
}

export async function listSavedSearchesForUser(
  userId: string
): Promise<SavedSearchSummary[]> {
  const prisma = getPrismaClient();
  const rows = await prisma.savedSearch.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" }
  });
  return rows.map(serializeSavedSearch);
}

export async function createSavedSearchForUser(
  userId: string,
  input: CreateSavedSearchBody
): Promise<SavedSearchSummary> {
  const prisma = getPrismaClient();
  const created = await prisma.savedSearch.create({
    data: {
      userId,
      name: input.name,
      queryFilters: input.queryFilters as unknown as Prisma.InputJsonValue,
      alertsEnabled: input.alertsEnabled,
      minMatchScore: input.minMatchScore ?? null,
      gradYears: input.gradYears
    }
  });
  return serializeSavedSearch(created);
}

export async function updateSavedSearchForUser(
  userId: string,
  searchId: string,
  input: UpdateSavedSearchBody
): Promise<SavedSearchSummary> {
  const prisma = getPrismaClient();
  const existing = await prisma.savedSearch.findUnique({
    where: { id: searchId }
  });

  if (!existing) {
    throw new NotFoundError(`Saved search '${searchId}' was not found`);
  }
  if (existing.userId !== userId) {
    throw new ForbiddenError("You do not have access to this saved search");
  }

  const updated = await prisma.savedSearch.update({
    where: { id: searchId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.queryFilters !== undefined
        ? {
            queryFilters:
              input.queryFilters as unknown as Prisma.InputJsonValue
          }
        : {}),
      ...(input.alertsEnabled !== undefined
        ? { alertsEnabled: input.alertsEnabled }
        : {}),
      ...(input.minMatchScore !== undefined
        ? { minMatchScore: input.minMatchScore }
        : {}),
      ...(input.gradYears !== undefined ? { gradYears: input.gradYears } : {})
    }
  });

  return serializeSavedSearch(updated);
}

export async function deleteSavedSearchForUser(
  userId: string,
  searchId: string
): Promise<{ id: string; deleted: true }> {
  const prisma = getPrismaClient();
  const existing = await prisma.savedSearch.findUnique({
    where: { id: searchId }
  });

  if (!existing) {
    throw new NotFoundError(`Saved search '${searchId}' was not found`);
  }
  if (existing.userId !== userId) {
    throw new ForbiddenError("You do not have access to this saved search");
  }

  await prisma.savedSearch.delete({ where: { id: searchId } });
  return { id: searchId, deleted: true };
}

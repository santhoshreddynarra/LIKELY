import http from "node:http";
import { createApp } from "./app";
import { getEnv } from "./config/env";
import { getLogger } from "./config/logger";
import { disconnectPrisma, getPrismaClient } from "./config/prisma";
import { disconnectRedis } from "./config/redis";
import {
  closeNotificationWorker,
  startNotificationWorker
} from "./modules/alerts/alerts.queue";
import {
  startNativeIngestionWorker,
  stopNativeIngestionWorker
} from "./modules/ingestion/ingestion.worker";
import { closeAllQueues } from "./services/queue";
import { closeSocketServer, initializeSocketServer } from "./services/socket";

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const logger = getLogger();
  const app = createApp();
  const httpServer = http.createServer(app);

  initializeSocketServer(httpServer);
  startNotificationWorker();
  startNativeIngestionWorker();

  const prisma = getPrismaClient();
  try {
    await prisma.$connect();
    logger.info("Connected to PostgreSQL via Prisma");
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err) },
      "Initial PostgreSQL connection attempt failed; server will still start and report status via /api/health"
    );
  }

  httpServer.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        apiVersion: env.API_VERSION,
        environment: env.NODE_ENV
      },
      `Likely API listening on http://localhost:${env.PORT}`
    );
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down Likely API gracefully");
    stopNativeIngestionWorker();
    httpServer.close(async () => {
      await Promise.all([
        closeSocketServer(),
        closeNotificationWorker(),
        closeAllQueues(),
        disconnectRedis(),
        disconnectPrisma()
      ]);
      logger.info("Shutdown complete");
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("Failed to start Likely server:", err);
  process.exit(1);
});

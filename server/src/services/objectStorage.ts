import fs from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client
} from "@aws-sdk/client-s3";
import { getEnv } from "../config/env";
import { AppError } from "../utils/appError";

export interface PrivateObjectStorage {
  readonly providerName: "local" | "s3";
  putObject(key: string, body: Buffer, contentType: string): Promise<void>;
  getObject(key: string): Promise<Buffer>;
  deleteObject(key: string): Promise<void>;
}

function assertSafeStorageKey(key: string): string {
  const cleanedKey = key.replace(/^\/+/, "").trim();
  if (
    !cleanedKey ||
    cleanedKey.includes("\0") ||
    cleanedKey.split(/[\\/]+/).some((seg) => seg === "..")
  ) {
    throw new AppError("Invalid storage object key", {
      statusCode: 400,
      code: "INVALID_STORAGE_KEY"
    });
  }
  return cleanedKey;
}

export class LocalPrivateObjectStorage implements PrivateObjectStorage {
  public readonly providerName = "local" as const;
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(key: string): string {
    const cleanedKey = assertSafeStorageKey(key);
    const resolved = path.resolve(this.rootDir, cleanedKey);
    const rootWithSep = this.rootDir.endsWith(path.sep)
      ? this.rootDir
      : `${this.rootDir}${path.sep}`;

    if (resolved !== this.rootDir && !resolved.startsWith(rootWithSep)) {
      throw new AppError("Invalid storage object key", {
        statusCode: 400,
        code: "INVALID_STORAGE_KEY"
      });
    }
    return resolved;
  }

  async putObject(
    key: string,
    body: Buffer,
    _contentType: string
  ): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, body);
  }

  async getObject(key: string): Promise<Buffer> {
    const targetPath = this.resolveSafePath(key);
    try {
      return await fs.readFile(targetPath);
    } catch {
      throw new AppError("Stored resume object could not be found", {
        statusCode: 404,
        code: "STORAGE_OBJECT_NOT_FOUND"
      });
    }
  }

  async deleteObject(key: string): Promise<void> {
    const targetPath = this.resolveSafePath(key);
    try {
      await fs.unlink(targetPath);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }
    }
  }
}

export class S3PrivateObjectStorage implements PrivateObjectStorage {
  public readonly providerName = "s3" as const;
  private readonly bucket: string;
  private readonly client: S3Client;

  constructor(options: {
    bucket: string;
    region: string;
    endpoint?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
    client?: S3Client;
  }) {
    this.bucket = options.bucket;
    this.client =
      options.client ??
      new S3Client({
        region: options.region,
        ...(options.endpoint
          ? { endpoint: options.endpoint, forcePathStyle: true }
          : {}),
        ...(options.accessKeyId && options.secretAccessKey
          ? {
              credentials: {
                accessKeyId: options.accessKeyId,
                secretAccessKey: options.secretAccessKey
              }
            }
          : {})
      });
  }

  async putObject(
    key: string,
    body: Buffer,
    contentType: string
  ): Promise<void> {
    const safeKey = assertSafeStorageKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: safeKey,
        Body: body,
        ContentType: contentType,
        CacheControl: "private, no-store",
        Metadata: {
          visibility: "private"
        }
      })
    );
  }

  async getObject(key: string): Promise<Buffer> {
    const safeKey = assertSafeStorageKey(key);
    try {
      const resp = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: safeKey
        })
      );
      if (!resp.Body) {
        throw new AppError("Stored resume object was empty", {
          statusCode: 404,
          code: "STORAGE_OBJECT_NOT_FOUND"
        });
      }
      const bytes = await resp.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      const errName = (err as { name?: string })?.name;
      if (errName === "NoSuchKey" || errName === "NotFound") {
        throw new AppError("Stored resume object could not be found", {
          statusCode: 404,
          code: "STORAGE_OBJECT_NOT_FOUND"
        });
      }
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const safeKey = assertSafeStorageKey(key);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: safeKey
      })
    );
  }
}

export function getPrivateObjectStorageForProvider(
  provider?: string
): PrivateObjectStorage {
  const env = getEnv();
  const targetProvider =
    provider === "s3" || provider === "local" ? provider : env.STORAGE_PROVIDER;

  if (targetProvider === "s3") {
    if (!env.S3_BUCKET) {
      throw new AppError("S3_BUCKET is required when STORAGE_PROVIDER=s3", {
        statusCode: 500,
        code: "STORAGE_CONFIGURATION_ERROR"
      });
    }
    return new S3PrivateObjectStorage({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY
    });
  }

  const rootDir = path.isAbsolute(env.STORAGE_LOCAL_ROOT)
    ? env.STORAGE_LOCAL_ROOT
    : path.resolve(process.cwd(), env.STORAGE_LOCAL_ROOT);

  return new LocalPrivateObjectStorage(rootDir);
}

export function getPrivateObjectStorage(): PrivateObjectStorage {
  return getPrivateObjectStorageForProvider();
}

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

export class LocalPrivateObjectStorage implements PrivateObjectStorage {
  public readonly providerName = "local" as const;
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  private resolveSafePath(key: string): string {
    const cleanedKey = key.replace(/^\/+/, "");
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
  }) {
    this.bucket = options.bucket;
    this.client = new S3Client({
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
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType
      })
    );
  }

  async getObject(key: string): Promise<Buffer> {
    const resp = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key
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
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key
      })
    );
  }
}

export function getPrivateObjectStorage(): PrivateObjectStorage {
  const env = getEnv();

  if (env.STORAGE_PROVIDER === "s3") {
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

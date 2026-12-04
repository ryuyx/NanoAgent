import "server-only";

/**
 * S3 (rustfs) storage backend for workspace/sandbox artifacts.
 *
 * Driven by environment variables:
 *   STORAGE_DRIVER          — "local" | "s3", default "local"
 *   S3_ENDPOINT             — e.g. "http://localhost:9000"
 *   S3_REGION               — default "us-east-1"
 *   S3_BUCKET               — bucket name, e.g. "agent-artifact"
 *   S3_ACCESS_KEY_ID        — access key
 *   S3_SECRET_ACCESS_KEY    — secret key
 *   S3_FORCE_PATH_STYLE     — default "true" (needed for rustfs / MinIO-style)
 */

export type StorageDriver = "local" | "s3";

export interface StorageConfig {
  driver: StorageDriver;
  /** root key prefix inside the bucket when driver === "s3" */
  prefix: string;
}

export function storageDriver(): StorageDriver {
  const v = process.env.STORAGE_DRIVER?.trim().toLowerCase();
  return v === "s3" ? "s3" : "local";
}

export function isS3StorageEnabled(): boolean {
  return storageDriver() === "s3";
}

let config: StorageConfig | null = null;

export function getStorageConfig(): StorageConfig {
  if (config) {
    return config;
  }
  config = {
    driver: storageDriver(),
    prefix: process.env.S3_PREFIX?.trim() ?? "workspace",
  };
  return config;
}
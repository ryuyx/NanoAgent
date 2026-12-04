import "server-only";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const s3Client: S3Client = new S3Client({
  endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9000",
  region: process.env.S3_REGION ?? "us-east-1",
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
  },
  forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "true") !== "false",
});

const bucket = process.env.S3_BUCKET ?? "agent-artifact";

export function objectKey(prefix: string, chatId: string, rel: string): string {
  const safeRel = rel.replace(/^\/+/, "");
  return `${prefix}/${chatId}/${safeRel}`;
}

export async function s3PutObject(
  key: string,
  body: Uint8Array,
  contentType?: string
): Promise<void> {
  await s3Client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
    })
  );
}

export async function s3GetObject(
  key: string
): Promise<{ body: Uint8Array; contentType?: string } | null> {
  try {
    const res = await s3Client.send(
      new GetObjectCommand({ Bucket: bucket, Key: key })
    );
    const bytes = new Uint8Array(await res.Body!.transformToByteArray());
    return { body: bytes, contentType: res.ContentType };
  } catch {
    return null;
  }
}

export async function s3HeadObject(key: string): Promise<{
  size: number;
  contentType?: string;
} | null> {
  try {
    const res = await s3Client.send(
      new HeadObjectCommand({ Bucket: bucket, Key: key })
    );
    return { size: res.ContentLength ?? 0, contentType: res.ContentType };
  } catch {
    return null;
  }
}

export async function s3ListObjects(
  prefix: string
): Promise<{ key: string; size: number; lastModified?: Date }[]> {
  const out: { key: string; size: number; lastModified?: Date }[] = [];
  let continuation: string | undefined;
  do {
    const res = await s3Client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuation,
      })
    );
    for (const obj of res.Contents ?? []) {
      if (obj.Key) {
        out.push({
          key: obj.Key,
          size: obj.Size ?? 0,
          lastModified: obj.LastModified,
        });
      }
    }
    continuation = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuation);
  return out;
}

export async function s3DeleteObject(key: string): Promise<void> {
  await s3Client.send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
}

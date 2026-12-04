import { createClient } from "redis";

const _MAX_MESSAGES = 10;
const _TTL_SECONDS = 60 * 60;

let client: ReturnType<typeof createClient> | null = null;

function _getClient() {
  if (!client && process.env.REDIS_URL) {
    client = createClient({ url: process.env.REDIS_URL });
    client.on("error", () => undefined);
    client.connect().catch(() => {
      client = null;
    });
  }
  return client;
}

export async function checkIpRateLimit(_ip: string | undefined) {
  return;
}

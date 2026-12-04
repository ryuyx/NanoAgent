import "server-only";

import { ChatbotError } from "@/lib/errors";

export type IamUserInfo = {
  id: number;
  loginName: string;
  realName: string;
  email: string;
  phone: string;
  workNumber: string;
  currentRoleCodes: string[];
  appCode: string;
};

const IAM_SELF_ENDPOINT = process.env.SSO_IAM_BASE_URL ?? "";

export async function updateIamUser(accessToken: string): Promise<IamUserInfo> {
  if (!IAM_SELF_ENDPOINT) {
    throw new ChatbotError(
      "bad_request:auth",
      "SSO_IAM_BASE_URL is not configured"
    );
  }

  if (!accessToken.trim()) {
    throw new ChatbotError(
      "bad_request:auth",
      "Missing access_token for SSO identity fetch"
    );
  }

  let response: Response;
  try {
    response = await fetch(IAM_SELF_ENDPOINT, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });
  } catch (_error) {
    throw new ChatbotError("offline:auth", "Failed to reach SSO IAM service");
  }

  if (!response.ok) {
    // IAM HTTP 401/403 表示 token 已失效，调用方可据此降级（不中断登录）。
    // 其余非 2xx 状态作为一次性上游故障处理。
    throw new ChatbotError(
      response.status === 401 || response.status === 403
        ? "unauthorized:auth"
        : "offline:auth",
      `SSO IAM returned ${response.status}`
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch (_error) {
    throw new ChatbotError("bad_request:auth", "SSO IAM returned invalid JSON");
  }

  const user = readIamUserInfo(payload);
  if (!user) {
    throw new ChatbotError(
      "bad_request:auth",
      "SSO IAM payload missing user info"
    );
  }

  return user;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function readIamUserInfo(payload: unknown): IamUserInfo | null {
  if (typeof payload !== "object" || payload === null) {
    return null;
  }
  const record = payload as Record<string, unknown>;
  const loginName = asString(record.loginName);
  if (!loginName.trim()) {
    return null;
  }

  let currentRoleCodes: string[] = [];
  if (Array.isArray(record.currentRoleCodes)) {
    currentRoleCodes = record.currentRoleCodes
      .map((code) => asString(code))
      .filter((code) => code.trim().length > 0);
  }

  return {
    id: typeof record.id === "number" ? record.id : -1,
    loginName,
    realName: asString(record.realName),
    email: asString(record.email),
    phone: asString(record.phone),
    workNumber: loginName,
    currentRoleCodes,
    appCode: asString(record.appCode),
  };
}

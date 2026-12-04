import { cookies } from "next/headers";
import { signIn } from "@/app/(auth)/auth";
import {
  createSsoUser,
  ensureRolesFromCodes,
  getRolesByCodes,
  getRolesForUser,
  setRolesForUser,
} from "@/lib/db/queries";
import { ChatbotError } from "@/lib/errors";
import { type IamUserInfo, updateIamUser } from "@/lib/sso/iam";

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const DEFAULT_REDIRECT_PATH = `${APP_BASE_PATH}/`;

function getSearchParam(url: URL, key: string): string {
  return url.searchParams.get(key) ?? "";
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Unknown error";
}

function isPrerenderInterruption(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    (error as { digest?: string }).digest === "NEXT_PRERENDER_INTERRUPTED"
  );
}

function isIamUnauthorized(error: unknown): boolean {
  return error instanceof ChatbotError && error.type === "unauthorized";
}

export async function GET(request: Request): Promise<Response> {
  try {
    const url = new URL(request.url);

    const loginName = getSearchParam(url, "loginName");
    const accessToken =
      getSearchParam(url, "access_token") || (await readCookie("access_token"));

    // 当携带 access_token 时，以 IAM 返回的用户信息和权限信息为准，
    // 而不是信任可伪造的查询参数。
    let iamUser: IamUserInfo | null = null;
    let tokenExpired = false;
    if (accessToken) {
      try {
        iamUser = await updateIamUser(accessToken);
      } catch (iamError) {
        // IAM token 失效（401/403）时降级：认证仍靠本地 workNumber 完成，
        // 本次放弃刷新权限，并清除过期的 token cookie。
        if (isIamUnauthorized(iamError)) {
          iamUser = null;
          tokenExpired = true;
        } else {
          throw iamError;
        }
      }
    }

    const realName = iamUser?.realName ?? getSearchParam(url, "realName");
    const email = iamUser?.email ?? getSearchParam(url, "email");
    const phone = iamUser?.phone ?? getSearchParam(url, "phone");
    const workNumber =
      iamUser?.workNumber ?? (loginName.trim() ? loginName : "");

    if (workNumber.trim().length === 0) {
      throw new ChatbotError("bad_request:auth", "Missing loginName");
    }

    const created = await createSsoUser({
      email,
      name: realName,
      workNumber,
      phone,
    });

    // 同步 IAM 权限（角色集合）到本地 join 表。若该用户的角色被管理员
    // 锁定（rolesLocked=true），则跳过覆写，保留本地手动分配的角色。
    if (iamUser && iamUser.currentRoleCodes.length > 0) {
      if (created[0].rolesLocked) {
        console.log("SSO: skip role sync, user rolesLocked", {
          userId: created[0].id,
          workNumber,
        });
      } else {
        // 确保 IAM 返回的角色码在角色目录中都有行：未知的新角色码会自动
        // 以 type="osw_ie" 创建（权限快照拷贝自 user 角色）。
        const ensuredCodes = await ensureRolesFromCodes(
          iamUser.currentRoleCodes,
          "user"
        );

        // IAM 只负责覆盖 type="osw_ie" 的角色（由 IAM 登录自动创建的）。
        // builtin（user/admin）和 custom（管理员手动分配）角色一律保留，
        // 不被 IAM 清除。
        const currentRoles = await getRolesForUser(created[0].id);
        const preservedCodes = currentRoles.length
          ? (await getRolesByCodes(currentRoles))
              .filter((r) => r.type !== "osw_ie")
              .map((r) => r.roleCode)
          : [];

        // 始终并入基础 user 角色，保证每个用户至少有基础权限。
        await setRolesForUser(created[0].id, [
          ...new Set([...ensuredCodes, ...preservedCodes, "user"]),
        ]);
      }
    }

    const result = await signIn("sso", {
      workNumber,
      redirect: false,
    });

    if (result?.error) {
      return Response.json(
        { ok: false, step: "signIn", error: result.error },
        { status: 401 }
      );
    }

    const cookieStore = await cookies();
    if (tokenExpired) {
      // 清除过期的 IAM token cookie，避免下次带着失效 token 进来再次命中 401。
      cookieStore.delete("access_token");
    }
    if (accessToken && !tokenExpired) {
      cookieStore.set("access_token", accessToken, {
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
    }

    return new Response(null, {
      status: 302,
      headers: { Location: DEFAULT_REDIRECT_PATH },
    });
  } catch (error) {
    // Let Next.js handle prerender bailout for dynamic request data access.
    if (isPrerenderInterruption(error)) {
      throw error;
    }

    console.error("SSO failed", {
      message: getErrorMessage(error),
      error,
    });

    return Response.json(
      { ok: false, error: getErrorMessage(error) },
      { status: 400 }
    );
  }
}

async function readCookie(name: string): Promise<string> {
  const cookieStore = await cookies();
  return cookieStore.get(name)?.value ?? "";
}

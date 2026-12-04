import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import mysql from "mysql2/promise";
import { type NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { GUEST_COOKIE_NAME } from "@/lib/auth/guest-identity";
import { isTestEnvironment } from "@/lib/constants";
import { user } from "@/lib/db/schema";

// Test environments need a deterministic signed-in user. Only the IAM backend
// can seed one from a query string, so this path is used when it is configured.
const TEST_SSO_URL =
  "/sso?loginName=playwright-test&realName=Playwright+Test&email=playwright%40test.com&phone=000";

// Public routes reachable without any session: the case library, the quick
// start guide, and the admin login page (which must not itself require a
// session, or it could never be reached).
const PUBLIC_PATH_PREFIXES = ["/cases", "/quick-start", "/login"];

function isPublicPath(pathname: string, base: string): boolean {
  return PUBLIC_PATH_PREFIXES.some(
    (p) =>
      pathname === `${base}${p}` ||
      pathname === p ||
      pathname.startsWith(`${base}${p}/`) ||
      pathname.startsWith(`${p}/`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const isSecureRequest = forwardedProto
    ? forwardedProto.includes("https")
    : request.nextUrl.protocol === "https:";

  if (pathname.startsWith("/ping")) {
    return new Response("pong", { status: 200 });
  }

  if (pathname.startsWith("/api/auth")) {
    return NextResponse.next();
  }

  // The guest-session endpoint is where unauthenticated traffic is sent, so it
  // must never be guarded itself — that would be an infinite redirect.
  if (pathname === `${base}/api/guest/session` || pathname === "/api/guest/session") {
    return NextResponse.next();
  }

  // The external IAM callback entry point, only reachable when that backend is
  // configured. Without it there is no SSO provider, so the route is dark.
  if (pathname === `${base}/sso` || pathname === "/sso") {
    return process.env.SSO_IAM_BASE_URL
      ? NextResponse.next()
      : new Response("Not Found", { status: 404 });
  }

  if (isPublicPath(pathname, base)) {
    return NextResponse.next();
  }

  const secret = process.env.AUTH_SECRET;

  // Without AUTH_SECRET no next-auth JWT can be parsed; treat as logged out.
  const token = secret
    ? await getToken({
        req: request,
        secret,
        secureCookie: isSecureRequest,
      })
    : null;

  if (!token) {
    // Test environments need a deterministic signed-in user for the e2e suite,
    // which navigates straight to `/` expecting a working session. The IAM
    // backend is optional, so when it is configured we reuse the SSO flow;
    // otherwise fall through to the guest bootstrap like any real visitor.
    if (isTestEnvironment && process.env.SSO_IAM_BASE_URL) {
      return NextResponse.redirect(new URL(TEST_SSO_URL, request.url));
    }

    // Nobody has to log in to use the app: send them through the guest flow,
    // which mints an anonymous identity and signs it in.
    const url = request.nextUrl.clone();
    url.pathname = `${base}/api/guest/session`;
    url.search = "";
    url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(url);
  }

  // The session may outlive the user row (deleted by an admin). Fall back to
  // the guest flow in that case rather than serving a broken session.
  if (!process.env.MYSQL_URL) {
    return NextResponse.next();
  }

  const connection = await mysql.createConnection(process.env.MYSQL_URL);
  const db = drizzle(connection);
  const [dbUser] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, token.id as number))
    .limit(1);

  await connection.end();

  if (!dbUser) {
    const url = request.nextUrl.clone();
    url.pathname = `${base}/api/guest/session`;
    url.search = "";
    url.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
    const response = NextResponse.redirect(url);
    response.cookies.delete(GUEST_COOKIE_NAME);
    return response;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/chat/:id",
    "/api/:path*",

    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};

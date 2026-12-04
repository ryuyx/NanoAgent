import { cookies } from "next/headers";
import { signIn } from "@/app/(auth)/auth";
import {
  GUEST_COOKIE_MAX_AGE,
  GUEST_COOKIE_NAME,
  createGuestToken,
  provisionGuestUser,
} from "@/lib/auth/guest";
import { isSafeInternalPath } from "@/lib/auth/safe-redirect";
import { renderLoginRequired } from "@/lib/auth/login-required";
import { ChatbotError } from "@/lib/errors";
import { getClientIp } from "@/lib/request-ip";

// Reached via middleware for every unauthenticated request. It resolves (or
// creates) the anonymous identity behind the `guest_id` cookie, signs that
// guest in, then bounces the visitor back to where they were going.
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const rawNext = url.searchParams.get("next") ?? "/";
  const dest = isSafeInternalPath(rawNext) ? rawNext : "/";

  const cookieStore = await cookies();
  const token = cookieStore.get(GUEST_COOKIE_NAME)?.value || createGuestToken();

  try {
    await provisionGuestUser(token, getClientIp(request.headers));
  } catch (error) {
    // The per-IP identity cap was hit. Show the "too many guests" page rather
    // than minting another identity.
    if (error instanceof ChatbotError && error.type === "rate_limit") {
      return renderLoginRequired();
    }
    throw error;
  }

  const result = await signIn("guest", { token, redirect: false });
  if (result?.error) {
    return renderLoginRequired();
  }

  cookieStore.set(GUEST_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: GUEST_COOKIE_MAX_AGE,
    secure: process.env.NODE_ENV === "production",
  });

  return new Response(null, {
    status: 302,
    headers: { Location: `${base}${dest}` },
  });
}

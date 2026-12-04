import type { NextAuthConfig } from "next-auth";

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export const authConfig = {
  basePath: "/api/auth",
  trustHost: true,
  pages: {
    newUser: `${base}/`,
  },
  providers: [],
  callbacks: {
    // Used by middleware. An unauthenticated visitor is routed through the
    // guest-session endpoint, which mints an anonymous identity and signs them
    // in, so nothing in the app has to special-case "not logged in".
    authorized({ auth, request }) {
      if (auth?.user) {
        return true;
      }
      const { pathname, search } = request.nextUrl;
      const url = request.nextUrl.clone();
      url.pathname = `${base}/api/guest/session`;
      url.search = "";
      url.searchParams.set("next", `${pathname}${search}`);
      return Response.redirect(url);
    },
    // 确保 next-auth 内部的重定向（如登录后 callbackUrl）不会被强制到某个固定 origin
    redirect({ url, baseUrl }) {
      // 允许站内相对路径
      if (url.startsWith("/")) {
        return `${baseUrl}${url}`;
      }
      // 允许与当前 baseUrl 同源的绝对地址
      if (new URL(url).origin === baseUrl) {
        return url;
      }
      // 其他情况回到站点根
      return `${baseUrl}${base}/`;
    },
  },
} satisfies NextAuthConfig;

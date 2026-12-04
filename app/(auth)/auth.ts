import NextAuth, { type DefaultSession } from "next-auth";
import type { DefaultJWT } from "next-auth/jwt";
import type { NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import {
  ensureLocalAdminUser,
  getRolesForUser,
  getUserByWorkNumber,
} from "@/lib/db/queries";
import { resolveGuestUser } from "@/lib/auth/guest";
import {
  isAdminEmail,
  isLocalAdminEnabled,
  verifyAdminPassword,
} from "@/lib/auth/local-admin";
import { authConfig } from "./auth.config";

// Role codes are free-form strings (configured in idp_ai_role and/or synced
// from IAM). There is no longer a fixed enum — any string stored on
// idp_ai_user_role.roleCode is a valid role code. Entitlements are resolved
// against the idp_ai_role directory at runtime.
export type UserType = string;

// Custom user type that we use internally
type CustomUser = {
  id: number;
  email: string;
  workNumber: string | null;
  roles: UserType[];
  isGuest?: boolean;
};

declare module "next-auth" {
  interface Session extends DefaultSession {
    user: {
      id: number;
      roles: UserType[];
      workNumber?: string | null;
      isGuest?: boolean;
    } & DefaultSession["user"];
  }

  // We don't override User interface because next-auth expects id: string
  // Instead we use type assertions in authorize callbacks
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    id: number;
    roles: UserType[];
    workNumber?: string | null;
    isGuest?: boolean;
  }
}

// Providers are registered conditionally so an open-source deployment carries
// no IAM dependency:
//   - `guest`  always on; anonymous identity resolved from its DB token
//   - `local`  only when ADMIN_EMAIL + a password are configured
//   - `sso`    only when an external IAM backend is configured
const providers: NextAuthConfig["providers"] = [];

if (process.env.SSO_IAM_BASE_URL) {
  providers.push(
    Credentials({
      id: "sso",
      credentials: {
        workNumber: { label: "Work Number", type: "text" },
      },
      async authorize(credentials) {
        const workNumber = String(credentials.workNumber ?? "");
        const users = await getUserByWorkNumber(workNumber);

        if (users.length === 0) {
          return null;
        }

        const [dbUser] = users;

        // Fetch the user's role codes from the join table. If none are
        // assigned, default to the basic "user" role so every session has a
        // valid role set.
        const roleCodes = await getRolesForUser(dbUser.id);
        const roles: UserType[] = roleCodes.length > 0 ? roleCodes : ["user"];
        return { ...dbUser, roles } as CustomUser as any;
      },
    })
  );
}

if (isLocalAdminEnabled()) {
  providers.push(
    Credentials({
      id: "local",
      credentials: {
        email: { label: "Email", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = String(credentials.email ?? "");
        const password = String(credentials.password ?? "");

        if (!(isAdminEmail(email) && verifyAdminPassword(password))) {
          return null;
        }

        // Ensure the admin has a real user row and the `admin` grant so
        // session entitlements resolve like any other account.
        const dbUser = await ensureLocalAdminUser(email);
        const roleCodes = await getRolesForUser(dbUser.id);
        const roles: UserType[] =
          roleCodes.length > 0 ? roleCodes : ["admin"];
        return { ...dbUser, roles } as CustomUser as any;
      },
    })
  );
}

providers.push(
  Credentials({
    id: "guest",
    credentials: {
      token: { label: "Token", type: "text" },
    },
    async authorize(credentials) {
      const token = String(credentials.token ?? "");
      const guest = await resolveGuestUser(token);

      if (!guest) {
        return null;
      }

      const roleCodes = await getRolesForUser(guest.id);
      const roles: UserType[] = roleCodes.length > 0 ? roleCodes : ["guest"];
      return { ...guest, roles, isGuest: true } as CustomUser as any;
    },
  })
);

export const {
  handlers: { GET, POST },
  auth,
  signIn,
  signOut,
} = NextAuth({
  ...authConfig,
  providers,
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        const customUser = user as unknown as CustomUser;
        token.id = customUser.id;
        token.roles = customUser.roles;
        token.workNumber = customUser.workNumber ?? null;
        if (customUser.isGuest) {
          token.isGuest = true;
        } else {
          delete token.isGuest;
        }
      }

      return token;
    },
    session({ session, token }) {
      if (session.user) {
        (session.user as any).id = token.id;
        (session.user as any).roles = token.roles;
        (session.user as any).workNumber = token.workNumber;
        (session.user as any).isGuest = token.isGuest === true;
      }

      return session;
    },
  },
});

import { config } from "dotenv";
import { drizzle } from "drizzle-orm/mysql2";
import {
  type Connection,
  createConnection,
  type RowDataPacket,
} from "mysql2/promise";
import { BUILTIN_ROLE_CODES, role } from "./schema";

config({
  path: ".env.local",
});

const ALLOW_ALL = "*";

type SeedRole = {
  roleCode: string;
  label: string;
  description: string | null;
  type: "builtin" | "osw_ie";
  allowedTools: string[];
  allowedSkills: string[];
  maxMessagesPerHour: number;
  isAdmin: boolean;
};

// Baseline role directory. `user` is the default grant for normal logins and
// the permission snapshot base for auto-created osw_ie roles; `admin` grants
// full access and platform admin. Both are `builtin` and cannot be deleted.
const BUILTIN_ROLES: SeedRole[] = [
  {
    roleCode: "user",
    label: "User",
    description: "Base role for regular users",
    type: "builtin",
    allowedTools: [ALLOW_ALL],
    allowedSkills: [ALLOW_ALL],
    maxMessagesPerHour: Number.MAX_SAFE_INTEGER,
    isAdmin: false,
  },
  {
    roleCode: "admin",
    label: "Administrator",
    description: "Full access and platform administration",
    type: "builtin",
    allowedTools: [ALLOW_ALL],
    allowedSkills: [ALLOW_ALL],
    maxMessagesPerHour: Number.MAX_SAFE_INTEGER,
    isAdmin: true,
  },
  {
    roleCode: "guest",
    label: "Guest",
    description: "Anonymous visitor granted on first visit",
    type: "builtin",
    allowedTools: [ALLOW_ALL],
    allowedSkills: [ALLOW_ALL],
    // A guest's lifetime message cap is enforced in the chat route from
    // GUEST_MESSAGE_LIMIT, not here, so an admin editing this role cannot
    // widen it.
    maxMessagesPerHour: Number.MAX_SAFE_INTEGER,
    isAdmin: false,
  },
];

/**
 * Ensure the builtin `user`/`admin` roles exist. Only inserts roles that are
 * missing; existing builtin roles are never overwritten, so administrator
 * customizations (permissions, rate limit, etc.) survive re-runs. Throws if a
 * builtin role cannot be created or is missing afterwards, so callers fail
 * loudly rather than leaving the platform locked out.
 */
/** Insert roles that are not already present, keyed by roleCode. Always skips existing rows. */
async function insertRoles(
  connection: Connection,
  roles: SeedRole[]
): Promise<Set<string>> {
  const db = drizzle(connection);

  const present = new Set<string>();
  const codes = roles.map((r) => r.roleCode);
  if (codes.length > 0) {
    const [rows] = await connection.execute<RowDataPacket[]>(
      `SELECT roleCode FROM idp_ai_role WHERE roleCode IN (${codes
        .map(() => "?")
        .join(",")})`,
      codes
    );
    for (const row of rows) {
      present.add(row.roleCode as string);
    }
  }

  for (const r of roles) {
    if (present.has(r.roleCode)) {
      continue;
    }
    await db.insert(role).values({
      roleCode: r.roleCode,
      label: r.label,
      description: r.description,
      type: r.type,
      allowedTools: r.allowedTools,
      allowedSkills: r.allowedSkills,
      maxMessagesPerHour: r.maxMessagesPerHour,
      isAdmin: r.isAdmin,
    });
    present.add(r.roleCode);
  }

  return present;
}

export async function seedBuiltinRoles(connection: Connection): Promise<void> {
  await insertRoles(connection, BUILTIN_ROLES);

  const [rows] = await connection.execute<RowDataPacket[]>(
    "SELECT roleCode FROM idp_ai_role WHERE type = 'builtin'"
  );
  const present = new Set(rows.map((row) => row.roleCode as string));
  const expected = [...BUILTIN_ROLE_CODES];
  const missing = expected.filter((code) => !present.has(code));
  if (missing.length > 0) {
    throw new Error(`Missing builtin roles after seed: ${missing.join(", ")}`);
  }
}

async function runSeed(): Promise<void> {
  if (!process.env.MYSQL_URL) {
    console.log("MYSQL_URL not defined, skipping seed");
    return;
  }

  const connection = await createConnection(process.env.MYSQL_URL);

  try {
    console.log("Seeding builtin roles...");
    await seedBuiltinRoles(connection);
    console.log("Builtin role seed complete.");
  } finally {
    await connection.end();
  }
}

// CLI entry point (pnpm db:seed). Keep it separate from the library export so
// migrate.ts can import `seedBuiltinRoles` without triggering process.exit.
if (typeof require !== "undefined" && require.main === module) {
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("Seed failed");
      console.error(err);
      process.exit(1);
    });
}

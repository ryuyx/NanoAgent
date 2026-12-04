import { config } from "dotenv";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { createConnection } from "mysql2/promise";
import { seedBuiltinRoles } from "./seed";

config({
  path: ".env.local",
});

const runMigrate = async () => {
  if (!process.env.MYSQL_URL) {
    console.log("MYSQL_URL not defined, skipping migrations");
    process.exit(0);
  }

  const connection = await createConnection(process.env.MYSQL_URL);
  const db = drizzle(connection);

  console.log("Running migrations...");

  try {
    const start = Date.now();
    await migrate(db, { migrationsFolder: "./lib/db/migrations" });
    const end = Date.now();
    console.log("Migrations completed in", end - start, "ms");
  } catch (err: unknown) {
    if (
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "ER_TABLE_EXISTS_ERROR"
    ) {
      console.log("Tables already exist, skipping migration");
    } else {
      throw err;
    }
  }

  // Ensure the builtin role directory exists so the platform is not locked out
  // on a fresh deploy (empty idp_ai_role zeroes out every user's entitlements).
  await seedBuiltinRoles(connection);

  await connection.end();
  process.exit(0);
};

runMigrate().catch((err) => {
  console.error("Migration failed");
  console.error(err);
  process.exit(1);
});

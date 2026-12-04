import { execSync } from "node:child_process";
import fs from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { TEST_DATABASE_URL, TEST_UPLOAD_DIR } from "./env";

/** Creates the test database if needed, applies migrations, and empties it. */
export async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const dbName = url.pathname.slice(1);
  if (!/^[\w]+$/.test(dbName) || !dbName.includes("test")) {
    throw new Error(`Refusing to run tests against "${dbName}": the test database name must contain "test".`);
  }

  const adminUrl = new URL(TEST_DATABASE_URL);
  adminUrl.pathname = "/postgres";
  const admin = new PrismaClient({ datasourceUrl: adminUrl.toString() });
  try {
    const exists = await admin.$queryRawUnsafe<unknown[]>(`SELECT 1 FROM pg_database WHERE datname = '${dbName}'`);
    if (!exists.length) await admin.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.$disconnect();
  }

  execSync("npx prisma migrate deploy", {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "pipe",
  });

  const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
  try {
    await db.$executeRawUnsafe(`TRUNCATE "User" CASCADE`);
  } finally {
    await db.$disconnect();
  }
  await fs.mkdir(TEST_UPLOAD_DIR, { recursive: true });
}

export async function teardown() {
  await fs.rm(TEST_UPLOAD_DIR, { recursive: true, force: true });
}

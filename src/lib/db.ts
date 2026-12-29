import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { hideDeletedOrders } from "@/lib/hide-deleted-orders";

declare global {
  var __prisma: PrismaClient | undefined;
  var __pgPool: Pool | undefined;
}

// UTC for every connection, so a date the database fills in itself (now(), a default) agrees with what Prisma writes (see __tests__/db-timezone.test.ts).
const pool =
  globalThis.__pgPool ?? new Pool({ connectionString: process.env.DATABASE_URL, options: "-c timezone=UTC" });

/** Sees deleted orders too. Only for the Deleted Orders pages and for "is this still in use?" checks before a delete. */
export const prismaWithDeleted =
  globalThis.__prisma ?? new PrismaClient({ adapter: new PrismaPg(pool) });

/** The client for everything else: deleted orders do not exist for it. The extension only adds conditions, so the type stays the plain client's. */
export const prisma = prismaWithDeleted.$extends(hideDeletedOrders) as unknown as PrismaClient;

if (process.env.NODE_ENV !== "production") {
  globalThis.__pgPool = pool;
  globalThis.__prisma = prismaWithDeleted;
}

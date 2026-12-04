import { PrismaClient } from "@prisma/client";
import { isProd } from "../config/env.js";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

// Query errors are not logged here: errorHandler logs unexpected ones, and logging
// them at this level would also print errors we handle on purpose (e.g. duplicate email).
export const prisma = globalForPrisma.prisma ?? new PrismaClient({ log: ["warn"] });

// Reuse one client across tsx watch reloads
if (!isProd) globalForPrisma.prisma = prisma;

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.js";
import { config } from "../config/config.js";

const adapter = new PrismaPg({
  connectionString: config.databaseUrl,
  // Remote PostgreSQL may need time to establish TLS or resume after being idle.
  connectionTimeoutMillis: 30000,
});

export const prisma = new PrismaClient({ adapter });

import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

export type DB = NeonHttpDatabase<typeof schema>;

/**
 * Crea una instancia de Drizzle sobre el driver HTTP de Neon.
 *
 * IMPORTANTE: el driver HTTP (`neon-http`) no abre sockets TCP, por lo que
 * funciona dentro de Cloudflare Workers sin `nodejs_compat` extra. Úsalo para
 * queries individuales y transacciones no interactivas.
 */
export function createDb(databaseUrl: string): DB {
  const sql = neon(databaseUrl);
  return drizzle(sql, { schema });
}

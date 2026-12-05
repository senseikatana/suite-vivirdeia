/**
 * Config SOLO para el CLI de Better Auth (`bun run auth:generate`).
 *
 * Se ejecuta en Node (no en el Worker), por eso lee `process.env` desde el
 * `.env` de la raíz. El CLI genera las tablas de auth en `src/db/schema.ts`.
 *
 * Nota: NO se importa `src/db/schema` aquí a propósito — el CLI genera ese
 * archivo, y el import provocaría una dependencia circular en la primera
 * ejecución. El runtime (`src/auth/index.ts`) sí pasa el schema al adaptador.
 */
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const { DATABASE_URL, BETTER_AUTH_URL, BETTER_AUTH_SECRET } = process.env;

const sql = neon(DATABASE_URL!);
const db = drizzle(sql);

export const auth = betterAuth({
  appName: "Mi Suite",
  database: drizzleAdapter(db, { provider: "pg" }),
  baseURL: BETTER_AUTH_URL,
  secret: BETTER_AUTH_SECRET,
  emailAndPassword: { enabled: true },
});

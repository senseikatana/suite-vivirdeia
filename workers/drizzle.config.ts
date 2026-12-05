import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Todos los comandos se ejecutan desde la raíz del repo (`bun run db:*`).
config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

export default defineConfig({
  // Rutas relativas a la raíz (dónde se lanza drizzle-kit).
  out: "workers/drizzle",
  schema: "workers/src/db/schema.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});

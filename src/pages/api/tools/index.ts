import type { APIRoute } from "astro";
import { listToolDefinitions } from "@/lib/server/tools";

/**
 * Catálogo público para el cliente (`src/lib/catalog.ts`).
 * Devuelve metadata + preguntas, nunca `run` ni prompts.
 */
export const GET: APIRoute = () =>
  Response.json({ tools: listToolDefinitions() });

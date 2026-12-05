import type { APIRoute } from "astro";
import { getEnv } from "@/lib/server/env";
import { toolCount } from "@/lib/server/tools";

/** Health check público (útil para saber si el catálogo cargó). */
export const GET: APIRoute = ({ locals }) => {
  const env = getEnv(locals);
  return Response.json({
    ok: true,
    service: "suite-vivirdeia",
    tools: toolCount(),
    ai: env.AI_PROVIDER,
    model: env.OLLAMA_MODEL,
    ts: Date.now(),
  });
};

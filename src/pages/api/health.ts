import type { APIRoute } from "astro";
import { describeAI, getEnv } from "@/lib/server/env";
import { toolCount } from "@/lib/server/tools";

/** Health check público (útil para saber si el catálogo cargó). */
export const GET: APIRoute = ({ locals }) => {
  const env = getEnv(locals);
  const ai = describeAI(env);
  return Response.json({
    ok: true,
    service: "suite-vivirdeia",
    tools: toolCount(),
    ai: ai.provider,
    model: ai.model,
    ts: Date.now(),
  });
};

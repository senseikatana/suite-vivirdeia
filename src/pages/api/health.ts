import type { APIRoute } from "astro";
import { describeAI, getEnv } from "@/Platform/Env/Env";
import { tools } from "@/Features/Tools";

/** Health check público (útil para saber si el catálogo cargó). */
export const GET: APIRoute = ({ locals }) => {
  const env = getEnv(locals);
  const ai = describeAI(env);
  return Response.json({
    ok: true,
    service: "suite-vivirdeia",
    tools: tools.count(),
    ai: ai.provider,
    model: ai.model,
    ts: Date.now(),
  });
};

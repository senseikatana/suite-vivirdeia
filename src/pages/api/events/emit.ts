import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import { SIGNATURE_HEADER, sign } from "@/Features/Webhooks/Adapters/Hmac";
import {
  activeWebhooksWithSecrets,
  markWebhookStatus,
} from "@/Features/Webhooks/Adapters/WebhookStore";

const BodySchema = z.object({
  event: z.string().min(1).max(100),
  payload: z.unknown().optional(),
});

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.post("/api/events/emit", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: "Body JSON inválido" }, 400);
    }

    const parsed = BodySchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: "Datos inválidos", issues: parsed.error.issues },
        400,
      );
    }

    try {
      const hooks = await activeWebhooksWithSecrets(c.env, userId);
      if (hooks.length === 0) {
        return c.json({ delivered: 0, failed: 0, results: [] });
      }

      const envelope = {
        event: parsed.data.event,
        payload: parsed.data.payload ?? null,
        sentAt: new Date().toISOString(),
      };
      const body = JSON.stringify(envelope);

      // Resiliencia: un receptor caído no impide entregar al resto.
      const settled = await Promise.allSettled(
        hooks.map(async (hook) => {
          const signature = await sign(body, hook.secret);
          try {
            const res = await fetch(hook.url, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                [SIGNATURE_HEADER]: signature,
                "x-suite-event": parsed.data.event,
              },
              body,
              signal: AbortSignal.timeout(8000),
            });

            await markWebhookStatus(
              c.env,
              userId,
              hook.id,
              res.ok ? `ok:${res.status}` : `error:${res.status}`,
            );

            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return { id: hook.id, url: hook.url, status: res.status };
          } catch (err) {
            await markWebhookStatus(c.env, userId, hook.id, "error").catch(
              () => undefined,
            );
            throw err;
          }
        }),
      );

      const delivered = settled.filter((r) => r.status === "fulfilled").length;
      const failed = settled.length - delivered;

      return c.json({
        delivered,
        failed,
        results: settled.map((r) =>
          r.status === "fulfilled"
            ? { ok: true, ...r.value }
            : { ok: false, error: String(r.reason) },
        ),
      });
    } catch (err) {
      console.error("[events] emit", err);
      return c.json({ error: "Error interno" }, 500);
    }
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));

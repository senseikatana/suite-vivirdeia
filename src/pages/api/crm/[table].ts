import { Hono } from "hono";
import { z } from "zod";
import type { APIRoute } from "astro";
import { getEnv, type ServerEnv } from "@/Platform/Env/Env";
import {
  CrmError,
  createCrm,
  deleteCrm,
  isCrmTable,
  listCrm,
  updateCrm,
} from "@/Features/CRM/CrmService";

const BodySchema = z.record(z.string(), z.unknown());

function createApp(locals: App.Locals) {
  const app = new Hono<{ Bindings: ServerEnv }>();

  app.on(["GET", "POST", "PATCH", "DELETE"], "/api/crm/:table", async (c) => {
    const userId = locals.user?.id;
    if (!userId) return c.json({ error: "Unauthorized" }, 401);

    const table = c.req.param("table");
    if (!isCrmTable(table)) {
      return c.json({ error: `Tabla CRM desconocida: ${table}` }, 404);
    }

    try {
      if (c.req.method === "GET") {
        return c.json({ rows: await listCrm(c.env, userId, table) });
      }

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

      const data = parsed.data;

      switch (c.req.method) {
        case "POST":
          return c.json(
            { row: await createCrm(c.env, userId, table, data) },
            201,
          );
        case "PATCH":
          return c.json({ row: await updateCrm(c.env, userId, table, data) });
        case "DELETE":
          return c.json(await deleteCrm(c.env, userId, table, data));
        default:
          return c.json({ error: "Método no permitido" }, 405);
      }
    } catch (err) {
      if (err instanceof CrmError) {
        return c.json({ error: err.message }, err.status as 400);
      }
      console.error("[crm]", err);
      return c.json({ error: "Error interno" }, 500);
    }
  });

  return app;
}

export const ALL: APIRoute = ({ request, locals }) =>
  createApp(locals).fetch(request, getEnv(locals));

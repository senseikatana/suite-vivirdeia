import { and, desc, eq } from "drizzle-orm";
import { campaign, client, contact } from "@workers/db/schema";
import { getDb } from "@/Platform/Database/Db";
import type { ServerEnv } from "@/Platform/Env/Env";

export type CrmTable = "clients" | "contacts" | "campaigns";

export const CRM_TABLES: readonly CrmTable[] = [
  "clients",
  "contacts",
  "campaigns",
];

export function isCrmTable(value: string): value is CrmTable {
  return (CRM_TABLES as readonly string[]).includes(value);
}

export class CrmError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = "CrmError";
  }
}

type Row = Record<string, unknown> & { createdAt: Date; updatedAt?: Date };

function serializeRow(row: Row): Record<string, unknown> {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    ...(row.updatedAt instanceof Date
      ? { updatedAt: row.updatedAt.toISOString() }
      : {}),
  };
}

function text(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s.length > 0 ? s : null;
}

function opt(value: unknown): string | undefined {
  return text(value) ?? undefined;
}

function required(value: unknown, label: string): string {
  const s = text(value);
  if (!s) throw new CrmError(`${label} es obligatorio`);
  return s;
}

/** Lista las filas del usuario autenticado. */
export async function listCrm(
  env: ServerEnv,
  userId: string,
  table: CrmTable,
): Promise<Record<string, unknown>[]> {
  const db = getDb(env);

  switch (table) {
    case "clients": {
      const rows = await db
        .select()
        .from(client)
        .where(eq(client.ownerId, userId))
        .orderBy(desc(client.createdAt));
      return rows.map((row) => serializeRow(row as unknown as Row));
    }
    case "contacts": {
      const rows = await db
        .select()
        .from(contact)
        .where(eq(contact.ownerId, userId))
        .orderBy(desc(contact.createdAt));
      return rows.map((row) => serializeRow(row as unknown as Row));
    }
    case "campaigns": {
      const rows = await db
        .select()
        .from(campaign)
        .where(eq(campaign.ownerId, userId))
        .orderBy(desc(campaign.createdAt));
      return rows.map((row) => serializeRow(row as unknown as Row));
    }
  }
}

/** Crea una fila; `owner_id` SIEMPRE sale de la sesión, nunca del body. */
export async function createCrm(
  env: ServerEnv,
  userId: string,
  table: CrmTable,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const db = getDb(env);

  switch (table) {
    case "clients": {
      const [row] = await db
        .insert(client)
        .values({
          ownerId: userId,
          name: required(data.name, "El nombre"),
          company: text(data.company),
          email: text(data.email),
          phone: text(data.phone),
          status: opt(data.status) ?? "activo",
          notes: text(data.notes),
        })
        .returning();
      return serializeRow(row as unknown as Row);
    }
    case "contacts": {
      const [row] = await db
        .insert(contact)
        .values({
          ownerId: userId,
          clientId: text(data.clientId),
          name: required(data.name, "El nombre"),
          email: text(data.email),
          phone: text(data.phone),
          role: text(data.role),
          status: opt(data.status) ?? "activo",
          notes: text(data.notes),
        })
        .returning();
      return serializeRow(row as unknown as Row);
    }
    case "campaigns": {
      const [row] = await db
        .insert(campaign)
        .values({
          ownerId: userId,
          name: required(data.name, "El nombre"),
          channel: opt(data.channel) ?? "email",
          status: opt(data.status) ?? "borrador",
          budget: text(data.budget),
          notes: text(data.notes),
        })
        .returning();
      return serializeRow(row as unknown as Row);
    }
  }
}

/** Actualiza una fila propia (filtra por id + owner_id). */
export async function updateCrm(
  env: ServerEnv,
  userId: string,
  table: CrmTable,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const id = required(data.id, "El id");
  const db = getDb(env);

  switch (table) {
    case "clients": {
      const patch: Partial<typeof client.$inferInsert> = {};
      if ("name" in data) patch.name = required(data.name, "El nombre");
      if ("company" in data) patch.company = text(data.company);
      if ("email" in data) patch.email = text(data.email);
      if ("phone" in data) patch.phone = text(data.phone);
      if ("status" in data) patch.status = opt(data.status) ?? "activo";
      if ("notes" in data) patch.notes = text(data.notes);
      const [row] = await db
        .update(client)
        .set(patch)
        .where(and(eq(client.id, id), eq(client.ownerId, userId)))
        .returning();
      if (!row) throw new CrmError("Cliente no encontrado", 404);
      return serializeRow(row as unknown as Row);
    }
    case "contacts": {
      const patch: Partial<typeof contact.$inferInsert> = {};
      if ("clientId" in data) patch.clientId = text(data.clientId);
      if ("name" in data) patch.name = required(data.name, "El nombre");
      if ("email" in data) patch.email = text(data.email);
      if ("phone" in data) patch.phone = text(data.phone);
      if ("role" in data) patch.role = text(data.role);
      if ("status" in data) patch.status = opt(data.status) ?? "activo";
      if ("notes" in data) patch.notes = text(data.notes);
      const [row] = await db
        .update(contact)
        .set(patch)
        .where(and(eq(contact.id, id), eq(contact.ownerId, userId)))
        .returning();
      if (!row) throw new CrmError("Contacto no encontrado", 404);
      return serializeRow(row as unknown as Row);
    }
    case "campaigns": {
      const patch: Partial<typeof campaign.$inferInsert> = {};
      if ("name" in data) patch.name = required(data.name, "El nombre");
      if ("channel" in data) patch.channel = opt(data.channel) ?? "email";
      if ("status" in data) patch.status = opt(data.status) ?? "borrador";
      if ("budget" in data) patch.budget = text(data.budget);
      if ("notes" in data) patch.notes = text(data.notes);
      const [row] = await db
        .update(campaign)
        .set(patch)
        .where(and(eq(campaign.id, id), eq(campaign.ownerId, userId)))
        .returning();
      if (!row) throw new CrmError("Campaña no encontrada", 404);
      return serializeRow(row as unknown as Row);
    }
  }
}

/** Elimina una fila propia. */
export async function deleteCrm(
  env: ServerEnv,
  userId: string,
  table: CrmTable,
  data: Record<string, unknown>,
): Promise<{ id: string }> {
  const id = required(data.id, "El id");
  const db = getDb(env);

  switch (table) {
    case "clients": {
      const [row] = await db
        .delete(client)
        .where(and(eq(client.id, id), eq(client.ownerId, userId)))
        .returning({ id: client.id });
      if (!row) throw new CrmError("Cliente no encontrado", 404);
      return row;
    }
    case "contacts": {
      const [row] = await db
        .delete(contact)
        .where(and(eq(contact.id, id), eq(contact.ownerId, userId)))
        .returning({ id: contact.id });
      if (!row) throw new CrmError("Contacto no encontrado", 404);
      return row;
    }
    case "campaigns": {
      const [row] = await db
        .delete(campaign)
        .where(and(eq(campaign.id, id), eq(campaign.ownerId, userId)))
        .returning({ id: campaign.id });
      if (!row) throw new CrmError("Campaña no encontrada", 404);
      return row;
    }
  }
}

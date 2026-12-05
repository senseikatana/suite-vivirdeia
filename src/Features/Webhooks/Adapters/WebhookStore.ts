import { and, desc, eq } from "drizzle-orm";
import { webhook } from "@workers/db/schema";
import {
  decryptSecret,
  encryptSecret,
  packSecret,
  unpackSecret,
} from "@workers/lib/crypto";
import { getDb } from "@/Platform/Database/Db";
import type { ServerEnv } from "@/Platform/Env/Env";

export class WebhookError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
  ) {
    super(message);
    this.name = "WebhookError";
  }
}

/** Vista pública: NUNCA incluye el secreto (ni cifrado). */
export interface WebhookView {
  id: string;
  url: string;
  active: boolean;
  lastStatus: string | null;
  createdAt: string;
}

interface WebhookRow {
  id: string;
  url: string;
  active: boolean;
  lastStatus: string | null;
  createdAt: Date;
}

function toView(row: WebhookRow): WebhookView {
  return {
    id: row.id,
    url: row.url,
    active: row.active,
    lastStatus: row.lastStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

function requireKey(env: ServerEnv): string {
  if (!env.SECRETS_KEY) {
    throw new WebhookError(
      "Falta SECRETS_KEY en el entorno: no se pueden cifrar secretos.",
      500,
    );
  }
  return env.SECRETS_KEY;
}

/** 32 bytes aleatorios en hex (portable: WebCrypto, Node y Workers). */
function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Valida que sea una URL http(s) sin credenciales embebidas. */
export function assertHttpUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new WebhookError("La URL del webhook no es válida");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new WebhookError("El webhook debe usar http o https");
  }
  if (parsed.username || parsed.password) {
    throw new WebhookError("La URL no puede incluir credenciales");
  }
  return parsed.toString();
}

export async function listWebhooks(
  env: ServerEnv,
  ownerId: string,
): Promise<WebhookView[]> {
  const db = getDb(env);
  const rows = await db
    .select()
    .from(webhook)
    .where(eq(webhook.ownerId, ownerId))
    .orderBy(desc(webhook.createdAt));

  return rows.map((row) => toView(row as unknown as WebhookRow));
}

/** Crea un webhook con un secreto aleatorio cifrado en reposo. */
export async function createWebhook(
  env: ServerEnv,
  ownerId: string,
  rawUrl: string,
): Promise<WebhookView> {
  const url = assertHttpUrl(rawUrl);
  const secret = randomSecret();
  const encrypted = await encryptSecret(secret, requireKey(env));

  const db = getDb(env);
  const [row] = await db
    .insert(webhook)
    .values({ ownerId, url, secretEnc: packSecret(encrypted) })
    .returning();

  return toView(row as unknown as WebhookRow);
}

export async function setWebhookActive(
  env: ServerEnv,
  ownerId: string,
  id: string,
  active: boolean,
): Promise<WebhookView> {
  const db = getDb(env);
  const [row] = await db
    .update(webhook)
    .set({ active })
    .where(and(eq(webhook.id, id), eq(webhook.ownerId, ownerId)))
    .returning();

  if (!row) throw new WebhookError("Webhook no encontrado", 404);
  return toView(row as unknown as WebhookRow);
}

export async function deleteWebhook(
  env: ServerEnv,
  ownerId: string,
  id: string,
): Promise<{ id: string }> {
  const db = getDb(env);
  const [row] = await db
    .delete(webhook)
    .where(and(eq(webhook.id, id), eq(webhook.ownerId, ownerId)))
    .returning({ id: webhook.id });

  if (!row) throw new WebhookError("Webhook no encontrado", 404);
  return row;
}

/**
 * Devuelve los webhooks activos con su secreto DESCIFRADO. Solo para uso
 * interno del emisor de eventos; nunca se serializa al cliente.
 */
export async function activeWebhooksWithSecrets(
  env: ServerEnv,
  ownerId: string,
): Promise<{ id: string; url: string; secret: string }[]> {
  const key = requireKey(env);
  const db = getDb(env);
  const rows = await db
    .select()
    .from(webhook)
    .where(and(eq(webhook.ownerId, ownerId), eq(webhook.active, true)));

  const resolved = await Promise.all(
    rows.map(async (row) => {
      try {
        const secret = await decryptSecret(unpackSecret(row.secretEnc), key);
        return { id: row.id, url: row.url, secret };
      } catch (err) {
        console.error(`[webhooks] no se pudo descifrar ${row.id}`, err);
        return null;
      }
    }),
  );

  return resolved.filter(
    (item): item is { id: string; url: string; secret: string } =>
      item !== null,
  );
}

/** Guarda el resultado del último envío (ok / error) sin exponer detalles. */
export async function markWebhookStatus(
  env: ServerEnv,
  ownerId: string,
  id: string,
  status: string,
): Promise<void> {
  const db = getDb(env);
  await db
    .update(webhook)
    .set({ lastStatus: status })
    .where(and(eq(webhook.id, id), eq(webhook.ownerId, ownerId)));
}

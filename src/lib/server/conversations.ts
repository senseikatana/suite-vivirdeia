import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { conversation, conversationMessage, user } from "@workers/db/schema";
import { getDb } from "./db";
import type { ServerEnv } from "./env";

/** Canales de la ayuda pública. */
export type Channel = "web" | "telegram";

/** Estados del escalado a una persona. */
export type ConversationStatus = "bot" | "waiting" | "human" | "closed";

/** Roles de un mensaje dentro de una conversación. */
export type MessageRole = "user" | "assistant" | "human" | "system";

export interface ConversationRecord {
  id: string;
  ownerId: string;
  channel: string;
  externalId: string;
  visitorName: string | null;
  visitorEmail: string | null;
  visitorPhone: string | null;
  status: string;
  handoffReason: string | null;
  lastMessageAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationMessageRecord {
  id: string;
  conversationId: string;
  role: string;
  content: string;
  createdAt: Date;
}

export interface ConversationSummary extends ConversationRecord {
  preview: string | null;
  messageCount: number;
}

/**
 * Cuenta que recibe la ayuda pública. Se puede fijar con
 * `SUPPORT_OWNER_EMAIL`; si no, se usa la cuenta más antigua (instalación de
 * un solo equipo).
 */
export async function resolveSupportOwner(
  env: ServerEnv,
): Promise<string | null> {
  if (!env.DATABASE_URL) return null;
  const db = getDb(env);

  if (env.SUPPORT_OWNER_EMAIL) {
    const byEmail = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, env.SUPPORT_OWNER_EMAIL))
      .limit(1);
    if (byEmail[0]?.id) return byEmail[0].id;
  }

  const oldest = await db
    .select({ id: user.id })
    .from(user)
    .orderBy(asc(user.createdAt))
    .limit(1);
  return oldest[0]?.id ?? null;
}

/**
 * Normaliza la allowlist de agentes de soporte (`SUPPORT_AGENT_EMAILS`).
 *
 * Acepta una lista separada por comas; recorta espacios, pasa a minúsculas y
 * descarta entradas vacías. Una lista vacía significa «solo el dueño de los
 * datos» (ver `isSupportAgent`).
 */
export function parseSupportAgentEmails(value?: string): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

/** Comprueba si un email está en la allowlist (comparación sin mayúsculas). */
export function isSupportAgentEmail(email: string, allow: string[]): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return allow.includes(normalized);
}

/**
 * Decide si un usuario de la sesión puede usar la bandeja `/api/team`.
 *
 * Reglas:
 * 1. Si su email está en `SUPPORT_AGENT_EMAILS`, es agente.
 * 2. Si no, solo si es el dueño de los datos (`resolveSupportOwner`), que
 *    siempre conserva acceso aunque la allowlist esté vacía o mal escrita.
 * 3. Cualquier otra cuenta registrada queda fuera (403).
 *
 * Ojo: `resolveSupportOwner` aquí **autoriza**, pero sigue siendo la fuente de
 * `owner_id` para listar/filtrar datos (propiedad), no para identificar al
 * usuario de la sesión.
 */
export async function isSupportAgent(
  env: ServerEnv,
  user: { id: string; email: string },
): Promise<boolean> {
  const allow = parseSupportAgentEmails(env.SUPPORT_AGENT_EMAILS);
  if (isSupportAgentEmail(user.email, allow)) return true;

  const ownerId = await resolveSupportOwner(env);
  return Boolean(ownerId && user.id === ownerId);
}

/** Busca una conversación abierta del visitante o crea una nueva. */
export async function findOrCreateConversation(
  env: ServerEnv,
  input: {
    ownerId: string;
    channel: Channel;
    externalId: string;
    visitorName?: string | null;
    visitorEmail?: string | null;
    visitorPhone?: string | null;
  },
): Promise<ConversationRecord> {
  const db = getDb(env);

  const existing = await db
    .select()
    .from(conversation)
    .where(
      and(
        eq(conversation.ownerId, input.ownerId),
        eq(conversation.channel, input.channel),
        eq(conversation.externalId, input.externalId),
        ne(conversation.status, "closed"),
      ),
    )
    .orderBy(desc(conversation.lastMessageAt))
    .limit(1);

  if (existing[0]) {
    const current = existing[0];
    const patch: Partial<typeof conversation.$inferInsert> = {};
    if (input.visitorName && !current.visitorName) {
      patch.visitorName = input.visitorName;
    }
    if (input.visitorEmail && !current.visitorEmail) {
      patch.visitorEmail = input.visitorEmail;
    }
    if (input.visitorPhone && !current.visitorPhone) {
      patch.visitorPhone = input.visitorPhone;
    }
    if (Object.keys(patch).length > 0) {
      const [updated] = await db
        .update(conversation)
        .set(patch)
        .where(eq(conversation.id, current.id))
        .returning();
      if (updated) return updated;
    }
    return current;
  }

  const [created] = await db
    .insert(conversation)
    .values({
      ownerId: input.ownerId,
      channel: input.channel,
      externalId: input.externalId,
      visitorName: input.visitorName?.trim() || null,
      visitorEmail: input.visitorEmail?.trim() || null,
      visitorPhone: input.visitorPhone?.trim() || null,
      status: "bot",
    })
    .returning();

  return created;
}

export async function getConversation(
  env: ServerEnv,
  id: string,
): Promise<ConversationRecord | null> {
  if (!env.DATABASE_URL) return null;
  const rows = await getDb(env)
    .select()
    .from(conversation)
    .where(eq(conversation.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function listMessages(
  env: ServerEnv,
  conversationId: string,
  limit = 100,
): Promise<ConversationMessageRecord[]> {
  if (!env.DATABASE_URL) return [];
  return getDb(env)
    .select()
    .from(conversationMessage)
    .where(eq(conversationMessage.conversationId, conversationId))
    .orderBy(asc(conversationMessage.createdAt))
    .limit(limit);
}

export async function addMessage(
  env: ServerEnv,
  conversationId: string,
  role: MessageRole,
  content: string,
): Promise<ConversationMessageRecord> {
  const db = getDb(env);
  const [created] = await db
    .insert(conversationMessage)
    .values({ conversationId, role, content })
    .returning();

  await db
    .update(conversation)
    .set({ lastMessageAt: new Date() })
    .where(eq(conversation.id, conversationId));

  return created;
}

export async function setConversationStatus(
  env: ServerEnv,
  id: string,
  status: ConversationStatus,
  handoffReason?: string | null,
): Promise<void> {
  await getDb(env)
    .update(conversation)
    .set({
      status,
      handoffReason:
        status === "waiting" || status === "human"
          ? (handoffReason ?? null)
          : null,
    })
    .where(eq(conversation.id, id));
}

export async function setVisitorContact(
  env: ServerEnv,
  id: string,
  contact: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  },
): Promise<void> {
  const patch: Partial<typeof conversation.$inferInsert> = {};
  if (contact.name !== undefined)
    patch.visitorName = contact.name?.trim() || null;
  if (contact.email !== undefined)
    patch.visitorEmail = contact.email?.trim() || null;
  if (contact.phone !== undefined)
    patch.visitorPhone = contact.phone?.trim() || null;
  if (Object.keys(patch).length === 0) return;

  await getDb(env)
    .update(conversation)
    .set(patch)
    .where(eq(conversation.id, id));
}

/** Conversaciones del equipo, con el último mensaje y el recuento. */
export async function listConversations(
  env: ServerEnv,
  ownerId: string,
  status?: ConversationStatus | "all",
): Promise<ConversationSummary[]> {
  if (!env.DATABASE_URL) return [];
  const db = getDb(env);

  const where =
    status && status !== "all"
      ? and(eq(conversation.ownerId, ownerId), eq(conversation.status, status))
      : eq(conversation.ownerId, ownerId);

  const rows = await db
    .select({
      conversation,
      preview: sql<string | null>`(
        select m.content from conversation_message m
        where m.conversation_id = ${conversation.id}
        order by m.created_at desc
        limit 1
      )`,
      messageCount: sql<number>`(
        select count(*)::int from conversation_message m
        where m.conversation_id = ${conversation.id}
      )`,
    })
    .from(conversation)
    .where(where)
    .orderBy(desc(conversation.lastMessageAt))
    .limit(100);

  return rows.map((row) => ({
    ...row.conversation,
    preview: row.preview,
    messageCount: row.messageCount,
  }));
}

/** Número de mensajes del visitante en la última hora (límite anti-abuso). */
export async function recentUserMessageCount(
  env: ServerEnv,
  conversationId: string,
): Promise<number> {
  if (!env.DATABASE_URL) return 0;
  const rows = await getDb(env)
    .select({ n: sql<number>`count(*)::int` })
    .from(conversationMessage)
    .where(
      and(
        eq(conversationMessage.conversationId, conversationId),
        eq(conversationMessage.role, "user"),
        sql`${conversationMessage.createdAt} > now() - interval '1 hour'`,
      ),
    );
  return rows[0]?.n ?? 0;
}

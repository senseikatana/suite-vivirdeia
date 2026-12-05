import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { conversation, conversationMessage, user } from "@workers/db/schema";
import { getDb } from "@/Platform/Database/Db";
import type { ServerEnv } from "@/Platform/Env/Env";
import type {
  Channel,
  ConversationMessageRecord,
  ConversationRecord,
  ConversationStatus,
  ConversationSummary,
  MessageRole,
} from "../../Domain/Conversation";
import type {
  ConversationRepository,
  FindOrCreateConversationInput,
  VisitorContactPatch,
} from "../../Domain/Ports";

/**
 * Adaptador Drizzle/Neon del puerto `ConversationRepository`.
 *
 * Es la única pieza de la feature que conoce SQL y el esquema de la base de
 * datos. Los casos de uso reciben esta interfaz, no la implementación.
 */
export class DrizzleConversationRepository implements ConversationRepository {
  private readonly db;

  constructor(private readonly env: ServerEnv) {
    this.db = getDb(env);
  }

  async findOrCreate(
    input: FindOrCreateConversationInput,
  ): Promise<ConversationRecord> {
    const existing = await this.db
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
        const [updated] = await this.db
          .update(conversation)
          .set(patch)
          .where(eq(conversation.id, current.id))
          .returning();
        if (updated) return updated;
      }
      return current;
    }

    const [created] = await this.db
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

  async get(id: string): Promise<ConversationRecord | null> {
    if (!this.env.DATABASE_URL) return null;
    const rows = await this.db
      .select()
      .from(conversation)
      .where(eq(conversation.id, id))
      .limit(1);
    return rows[0] ?? null;
  }

  async listMessages(
    conversationId: string,
    limit = 100,
  ): Promise<ConversationMessageRecord[]> {
    if (!this.env.DATABASE_URL) return [];
    return this.db
      .select()
      .from(conversationMessage)
      .where(eq(conversationMessage.conversationId, conversationId))
      .orderBy(asc(conversationMessage.createdAt))
      .limit(limit);
  }

  async addMessage(
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<ConversationMessageRecord> {
    const [created] = await this.db
      .insert(conversationMessage)
      .values({ conversationId, role, content })
      .returning();

    await this.db
      .update(conversation)
      .set({ lastMessageAt: new Date() })
      .where(eq(conversation.id, conversationId));

    return created;
  }

  async setStatus(
    id: string,
    status: ConversationStatus,
    reason?: string | null,
  ): Promise<void> {
    await this.db
      .update(conversation)
      .set({
        status,
        handoffReason:
          status === "waiting" || status === "human" ? (reason ?? null) : null,
      })
      .where(eq(conversation.id, id));
  }

  async setVisitorContact(
    id: string,
    contact: VisitorContactPatch,
  ): Promise<void> {
    const patch: Partial<typeof conversation.$inferInsert> = {};
    if (contact.name !== undefined)
      patch.visitorName = contact.name?.trim() || null;
    if (contact.email !== undefined)
      patch.visitorEmail = contact.email?.trim() || null;
    if (contact.phone !== undefined)
      patch.visitorPhone = contact.phone?.trim() || null;
    if (Object.keys(patch).length === 0) return;

    await this.db
      .update(conversation)
      .set(patch)
      .where(eq(conversation.id, id));
  }

  async list(
    ownerId: string,
    status?: ConversationStatus | "all",
  ): Promise<ConversationSummary[]> {
    if (!this.env.DATABASE_URL) return [];

    const where =
      status && status !== "all"
        ? and(
            eq(conversation.ownerId, ownerId),
            eq(conversation.status, status),
          )
        : eq(conversation.ownerId, ownerId);

    const rows = await this.db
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

  async recentUserMessageCount(conversationId: string): Promise<number> {
    if (!this.env.DATABASE_URL) return 0;
    const rows = await this.db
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

  async resolveOwner(email?: string): Promise<string | null> {
    if (!this.env.DATABASE_URL) return null;
    const target = email ?? this.env.SUPPORT_OWNER_EMAIL;

    if (target) {
      const byEmail = await this.db
        .select({ id: user.id })
        .from(user)
        .where(eq(user.email, target))
        .limit(1);
      if (byEmail[0]?.id) return byEmail[0].id;
    }

    const oldest = await this.db
      .select({ id: user.id })
      .from(user)
      .orderBy(asc(user.createdAt))
      .limit(1);
    return oldest[0]?.id ?? null;
  }
}

/** Fábrica para el composition root de la feature. */
export function createConversationRepository(
  env: ServerEnv,
): DrizzleConversationRepository {
  return new DrizzleConversationRepository(env);
}

export type { Channel };

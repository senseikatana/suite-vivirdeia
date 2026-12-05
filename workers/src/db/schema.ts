/**
 * Schema de la base de datos (Postgres / Neon).
 *
 * El bloque `user` / `session` / `account` / `verification` lo GENERA el CLI de
 * Better Auth. Si actualizas Better Auth, regenera con:
 *
 *   cd workers && bun run auth:generate
 *
 * No lo edites a mano: el CLI sobrescribe el archivo completo.
 *
 * ── Regla de seguridad (RLS) ──────────────────────────────────────────────
 * La propiedad de cada fila de dominio se expresa vía `owner_id → user.id` y
 * se IMPONE en la capa de aplicación: el `owner_id` sale siempre de la sesión
 * verificada, nunca del body de la request. Si quieres RLS nativo de Postgres
 * en Neon, habilita `FORCE ROW LEVEL SECURITY` y firma `current_setting(...)`
 * con el id de sesión; queda como hardening opcional.
 */
import { relations } from "drizzle-orm";
import {
  pgTable,
  text,
  timestamp,
  boolean,
  index,
  integer,
  jsonb,
} from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

// ---------------------------------------------------------------------------
// Dominio: CRM, actividad y webhooks
//
// Propiedad por `owner_id → user.id`. La API impone el filtro por sesión; el
// RLS nativo de Postgres queda como hardening opcional (ver migración SQL).
// ---------------------------------------------------------------------------

export const client = pgTable(
  "client",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    company: text("company"),
    email: text("email"),
    phone: text("phone"),
    status: text("status").default("activo").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("client_ownerId_idx").on(table.ownerId)],
);

export const contact = pgTable(
  "contact",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").references(() => client.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    role: text("role"),
    status: text("status").default("activo").notNull(),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("contact_ownerId_idx").on(table.ownerId),
    index("contact_clientId_idx").on(table.clientId),
  ],
);

export const campaign = pgTable(
  "campaign",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    channel: text("channel").default("email").notNull(),
    status: text("status").default("borrador").notNull(),
    budget: text("budget"),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("campaign_ownerId_idx").on(table.ownerId)],
);

export const activityLog = pgTable(
  "activity_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toolSlug: text("tool_slug").notNull(),
    toolTitle: text("tool_title").notNull(),
    summary: text("summary"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("activity_log_ownerId_idx").on(table.ownerId),
    index("activity_log_createdAt_idx").on(table.createdAt),
  ],
);

export const webhook = pgTable(
  "webhook",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    /** Secreto cifrado con AES-256-GCM, serializado `v1.iv.tag.ciphertext`. */
    secretEnc: text("secret_enc").notNull(),
    active: boolean("active").default(true).notNull(),
    lastStatus: text("last_status"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [index("webhook_ownerId_idx").on(table.ownerId)],
);

/**
 * Consulta guardada de una herramienta. `answers` conserva el contexto de
 * entrada y `prompt`/`resultJson` el artefacto reutilizable. `kind` indica qué
 * campo es el principal: `prompt`, `json`, `text` o `score`.
 */
export const project = pgTable(
  "project",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    toolSlug: text("tool_slug").notNull(),
    toolTitle: text("tool_title").notNull(),
    title: text("title").notNull(),
    kind: text("kind").default("prompt").notNull(),
    prompt: text("prompt"),
    resultJson: jsonb("result_json"),
    /** Versión Markdown generada por el asistente para mostrar/copiar. */
    resultMd: text("result_md"),
    score: integer("score"),
    answers: jsonb("answers"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("project_ownerId_idx").on(table.ownerId),
    index("project_toolSlug_idx").on(table.toolSlug),
    index("project_createdAt_idx").on(table.createdAt),
  ],
);

/**
 * Documento de la base de conocimiento del asistente. Cada usuario mantiene
 * sus propias fuentes (texto pegado o importado desde una URL). La búsqueda
 * usa full-text de Postgres (`spanish`); el contenido se recorta a fragmentos
 * relevantes antes de inyectarlo en el prompt.
 */
export const knowledgeDoc = pgTable(
  "knowledge_doc",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    content: text("content").notNull(),
    sourceUrl: text("source_url"),
    tags: text("tags"),
    enabled: boolean("enabled").default(true).notNull(),
    /** `private` (asistente interno) o `public` (ayuda web/WhatsApp). */
    visibility: text("visibility").default("private").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("knowledge_doc_ownerId_idx").on(table.ownerId),
    index("knowledge_doc_updatedAt_idx").on(table.updatedAt),
  ],
);

/**
 * Conversación de la ayuda pública (web o WhatsApp). El `ownerId` apunta al
 * equipo que la atiende; el `externalId` identifica al visitante (uuid en web,
 * número E.164 en WhatsApp). `status` gobierna el escalado a una persona.
 */
export const conversation = pgTable(
  "conversation",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    externalId: text("external_id").notNull(),
    visitorName: text("visitor_name"),
    visitorEmail: text("visitor_email"),
    visitorPhone: text("visitor_phone"),
    status: text("status").default("bot").notNull(),
    handoffReason: text("handoff_reason"),
    lastMessageAt: timestamp("last_message_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull(),
  },
  (table) => [
    index("conversation_ownerId_idx").on(table.ownerId),
    index("conversation_status_idx").on(table.status),
    index("conversation_lastMessageAt_idx").on(table.lastMessageAt),
    index("conversation_externalId_idx").on(table.channel, table.externalId),
  ],
);

/** Mensajes de una conversación (visitante, asistente o persona del equipo). */
export const conversationMessage = pgTable(
  "conversation_message",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("conversation_message_conversationId_idx").on(table.conversationId),
    index("conversation_message_createdAt_idx").on(table.createdAt),
  ],
);

// Relaciones de dominio (opcionales para consultas, útiles para `db.query`).
export const clientRelations = relations(client, ({ one, many }) => ({
  owner: one(user, { fields: [client.ownerId], references: [user.id] }),
  contacts: many(contact),
}));

export const contactRelations = relations(contact, ({ one }) => ({
  owner: one(user, { fields: [contact.ownerId], references: [user.id] }),
  client: one(client, {
    fields: [contact.clientId],
    references: [client.id],
  }),
}));

export const campaignRelations = relations(campaign, ({ one }) => ({
  owner: one(user, { fields: [campaign.ownerId], references: [user.id] }),
}));

export const activityLogRelations = relations(activityLog, ({ one }) => ({
  owner: one(user, { fields: [activityLog.ownerId], references: [user.id] }),
}));

export const webhookRelations = relations(webhook, ({ one }) => ({
  owner: one(user, { fields: [webhook.ownerId], references: [user.id] }),
}));

export const projectRelations = relations(project, ({ one }) => ({
  owner: one(user, { fields: [project.ownerId], references: [user.id] }),
}));

export const knowledgeDocRelations = relations(knowledgeDoc, ({ one }) => ({
  owner: one(user, { fields: [knowledgeDoc.ownerId], references: [user.id] }),
}));

export const conversationRelations = relations(
  conversation,
  ({ one, many }) => ({
    owner: one(user, { fields: [conversation.ownerId], references: [user.id] }),
    messages: many(conversationMessage),
  }),
);

export const conversationMessageRelations = relations(
  conversationMessage,
  ({ one }) => ({
    conversation: one(conversation, {
      fields: [conversationMessage.conversationId],
      references: [conversation.id],
    }),
  }),
);

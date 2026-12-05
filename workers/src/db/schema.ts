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
import { pgTable, text, timestamp, boolean, index } from "drizzle-orm/pg-core";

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
// Dominio (patrón de propiedad). Añade tus tablas aquí.
// ---------------------------------------------------------------------------
//
// export const project = pgTable(
//   "project",
//   {
//     id: text("id").primaryKey(),
//     ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
//     name: text("name").notNull(),
//     createdAt: timestamp("created_at").defaultNow().notNull(),
//   },
//   (table) => [index("project_ownerId_idx").on(table.ownerId)],
// );

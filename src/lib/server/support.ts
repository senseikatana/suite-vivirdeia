import type { Locale } from "@/i18n";
import {
  addMessage,
  findOrCreateConversation,
  getConversation,
  listMessages,
  recentUserMessageCount,
  setConversationStatus,
  setVisitorContact,
  type Channel,
  type ConversationRecord,
  type ConversationStatus,
} from "./conversations";
import type { ServerEnv } from "./env";
import { runSupportAssistant, wantsHuman } from "./support-assistant";
import { sendWhatsAppText } from "./whatsapp";

export interface PublicMessage {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

export interface PublicConversation {
  id: string;
  channel: string;
  status: ConversationStatus;
  visitorName: string | null;
  visitorEmail: string | null;
  handoffReason: string | null;
  messages: PublicMessage[];
  /** El mensaje ha derivado a una persona. */
  handoff: boolean;
}

const MAX_MESSAGE_CHARS = 4_000;
const HOURLY_LIMIT = 30;

function asStatus(value: string): ConversationStatus {
  return value === "waiting" || value === "human" || value === "closed"
    ? value
    : "bot";
}

async function view(
  env: ServerEnv,
  record: ConversationRecord,
  extra: { handoff?: boolean } = {},
): Promise<PublicConversation> {
  const rows = await listMessages(env, record.id, 200);
  return {
    id: record.id,
    channel: record.channel,
    status: asStatus(record.status),
    visitorName: record.visitorName,
    visitorEmail: record.visitorEmail,
    handoffReason: record.handoffReason,
    messages: rows.map((row) => ({
      id: row.id,
      role: row.role,
      content: row.content,
      createdAt: row.createdAt.toISOString(),
    })),
    handoff: extra.handoff ?? asStatus(record.status) !== "bot",
  };
}

/** Abre (o recupera) la conversación de un visitante web. */
export async function openConversation(
  env: ServerEnv,
  input: {
    ownerId: string;
    externalId: string;
    channel?: Channel;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
  },
): Promise<PublicConversation> {
  const record = await findOrCreateConversation(env, {
    ownerId: input.ownerId,
    channel: input.channel ?? "web",
    externalId: input.externalId,
    visitorName: input.name ?? null,
    visitorEmail: input.email ?? null,
    visitorPhone: input.phone ?? null,
  });
  return view(env, record);
}

/** Lee una conversación pública por id (el uuid hace de token). */
export async function readConversation(
  env: ServerEnv,
  id: string,
): Promise<PublicConversation | null> {
  const record = await getConversation(env, id);
  if (!record) return null;
  return view(env, record);
}

/**
 * Añade un mensaje del visitante y, si la conversación sigue con el bot,
 * genera la respuesta con la base de conocimiento. Deriva a una persona si el
 * visitante la pide o si el asistente no encuentra la respuesta.
 */
export async function handleVisitorMessage(
  env: ServerEnv,
  input: {
    id: string;
    content: string;
    locale?: Locale;
    brand?: string;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    /** Fuerza la derivación (botón «hablar con una persona»). */
    requestHuman?: boolean;
  },
): Promise<PublicConversation | null> {
  const record = await getConversation(env, input.id);
  if (!record) return null;

  const content = input.content.trim().slice(0, MAX_MESSAGE_CHARS);
  if (!content) return view(env, record);

  if (record.status === "closed") return view(env, record);

  if (
    input.name !== undefined ||
    input.email !== undefined ||
    input.phone !== undefined
  ) {
    await setVisitorContact(env, record.id, {
      name: input.name,
      email: input.email,
      phone: input.phone,
    });
  }

  const used = await recentUserMessageCount(env, record.id);
  if (used >= HOURLY_LIMIT) {
    throw new RateLimitError("rate_limited");
  }

  await addMessage(env, record.id, "user", content);

  // Con una persona asignada (o esperándola) el bot no responde.
  if (record.status === "human" || record.status === "waiting") {
    const current = (await getConversation(env, record.id)) ?? record;
    return view(env, current);
  }

  if (input.requestHuman) {
    await escalate(env, record, "visitor_request");
    const current = (await getConversation(env, record.id)) ?? record;
    return view(env, current, { handoff: true });
  }

  const history = await listMessages(env, record.id, 30);
  const messages = history.map((row) => ({
    role:
      row.role === "user"
        ? ("user" as const)
        : row.role === "assistant"
          ? ("assistant" as const)
          : ("human" as const),
    content: row.content,
  }));

  try {
    const result = await runSupportAssistant(env, {
      ownerId: record.ownerId,
      messages,
      locale: input.locale,
      brand: input.brand,
    });

    if (result.reply) {
      await addMessage(env, record.id, "assistant", result.reply);
    }

    if (result.uncertain || wantsHuman(content)) {
      await escalate(env, record, "assistant_unknown");
    }
  } catch (err) {
    console.error("[support] fallo del asistente", err);
    await escalate(env, record, "assistant_error");
  }

  const current = (await getConversation(env, record.id)) ?? record;
  return view(env, current, {
    handoff: asStatus(current.status) !== "bot",
  });
}

/** Marca la conversación como pendiente de una persona. */
export async function escalate(
  env: ServerEnv,
  record: ConversationRecord,
  reason: string,
): Promise<void> {
  if (record.status === "waiting" || record.status === "human") return;
  await setConversationStatus(env, record.id, "waiting", reason);
  await addMessage(
    env,
    record.id,
    "system",
    "Conversación derivada al equipo.",
  );
}

/** Entrante de WhatsApp: guarda, responde y deriva igual que la web. */
export async function handleWhatsAppMessage(
  env: ServerEnv,
  input: {
    ownerId: string;
    from: string;
    name: string | null;
    text: string;
    locale?: Locale;
    brand?: string;
  },
): Promise<void> {
  const record = await findOrCreateConversation(env, {
    ownerId: input.ownerId,
    channel: "whatsapp",
    externalId: input.from,
    visitorPhone: input.from,
    visitorName: input.name,
  });

  // Solo reenviamos la respuesta nueva de este turno, no una anterior.
  const previous = await listMessages(env, record.id, 200);
  const previousIds = new Set(previous.map((message) => message.id));

  const conversation = await handleVisitorMessage(env, {
    id: record.id,
    content: input.text,
    locale: input.locale,
    brand: input.brand,
    phone: input.from,
  });

  const lastReply = conversation?.messages
    .filter(
      (message) => message.role === "assistant" && !previousIds.has(message.id),
    )
    .at(-1);

  if (lastReply) {
    await sendWhatsAppText(env, input.from, lastReply.content);
  } else if (conversation?.status === "waiting") {
    await sendWhatsAppText(
      env,
      input.from,
      "Te paso con una persona del equipo. En breve te respondemos por aquí.",
    );
  }
}

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitError";
  }
}

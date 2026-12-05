import type { ServerEnv } from "@/Platform/Env/Env";
import type {
  ConversationRecord,
  ConversationStatus,
  ConversationSummary,
} from "./Domain/Conversation";
import type { ChannelSender, ConversationRepository } from "./Domain/Ports";
import {
  isSupportAgentEmail,
  parseSupportAgentEmails,
} from "./Domain/SupportAgentPolicy";
import { createSupportAssistant } from "./Adapters/Assistant/AiSupportAssistant";
import { createConversationRepository } from "./Adapters/Persistence/DrizzleConversationRepository";
import {
  isTelegramConfigured,
  sendTelegramText,
  telegramLink,
} from "./Adapters/Telegram/Channel";
import { createTelegramChannelSender } from "./Adapters/Telegram/ChannelSender";
import { telegramUpdatePayload } from "./Adapters/Telegram/Contract";
import type { IncomingTelegramMessage } from "./Adapters/Telegram/Updates";
import {
  parseTelegramUpdates,
  verifyTelegramSecret,
} from "./Adapters/Telegram/Updates";
import { applyTeamAction } from "./UseCases/ApplyTeamAction";
import { authorizeSupportAgent } from "./UseCases/AuthorizeSupportAgent";
import { escalateConversation } from "./UseCases/EscalateConversation";
import { getTeamConversation } from "./UseCases/GetTeamConversation";
import { ingestTelegramMessage } from "./UseCases/IngestTelegramMessage";
import { listTeamConversations } from "./UseCases/ListTeamConversations";
import { openConversation } from "./UseCases/OpenConversation";
import { postVisitorMessage } from "./UseCases/PostVisitorMessage";
import { readConversation } from "./UseCases/ReadConversation";
import { requestHandoff } from "./UseCases/RequestHandoff";
import { resolveSupportOwner } from "./UseCases/ResolveSupportOwner";

export type {
  PublicConversation,
  PublicMessage,
} from "./UseCases/ConversationView";
export type {
  ConversationRecord,
  ConversationStatus,
  ConversationSummary,
} from "./Domain/Conversation";
export type {
  ApplyTeamActionInput,
  TeamAction,
} from "./UseCases/ApplyTeamAction";
export type { PostVisitorMessageInput } from "./UseCases/PostVisitorMessage";
export type { IngestTelegramMessageInput } from "./UseCases/IngestTelegramMessage";
export { RateLimitError } from "./Domain/Errors";
export { TELEGRAM_HANDOFF_NOTICE } from "./Domain/TelegramMessages";
export {
  MAX_TELEGRAM_BODY_BYTES,
  MAX_TELEGRAM_UPDATES,
} from "./Adapters/Telegram/Updates";

/**
 * Facade singleton de la feature `Support`.
 *
 * Los métodos son **arrow functions** para que se puedan pasar como callback o
 * desestructurar sin perder `this`. La facade no guarda estado de request: los
 * adaptadores se construyen por llamada a partir del `env`.
 *
 * El despacho al `TelegramAgent` no vive aquí a propósito: el webhook importa
 * `Adapters/Telegram/Dispatch` directamente para que el alias de Vite pueda
 * sustituirlo por `DispatchCloudflare` en el build de Workers.
 */
export class SupportFacade {
  static readonly instance = new SupportFacade();

  private conversations = (env: ServerEnv): ConversationRepository =>
    createConversationRepository(env);

  private assistant = (env: ServerEnv) => createSupportAssistant(env);

  private sender = (env: ServerEnv): ChannelSender =>
    createTelegramChannelSender(env);

  private deps = (env: ServerEnv) => ({
    conversations: this.conversations(env),
    assistant: this.assistant(env),
  });

  open = (env: ServerEnv, input: Parameters<typeof openConversation>[1]) =>
    openConversation({ conversations: this.conversations(env) }, input);

  read = (env: ServerEnv, id: string) =>
    readConversation({ conversations: this.conversations(env) }, id);

  handleVisitorMessage = (
    env: ServerEnv,
    input: Parameters<typeof postVisitorMessage>[1],
  ) => postVisitorMessage(this.deps(env), input);

  handleTelegramMessage = (
    env: ServerEnv,
    input: Parameters<typeof ingestTelegramMessage>[1],
  ) => ingestTelegramMessage(this.deps(env), input);

  requestHandoff = (
    env: ServerEnv,
    input: Parameters<typeof requestHandoff>[1],
  ) => requestHandoff({ conversations: this.conversations(env) }, input);

  escalate = (env: ServerEnv, record: ConversationRecord, reason: string) =>
    escalateConversation(
      { conversations: this.conversations(env) },
      record,
      reason,
    );

  resolveOwner = (env: ServerEnv) =>
    resolveSupportOwner({ conversations: this.conversations(env) });

  isAgent = (
    env: ServerEnv,
    user: { id: string; email: string },
  ): Promise<boolean> =>
    authorizeSupportAgent(
      { conversations: this.conversations(env) },
      {
        user,
        allowEmails: parseSupportAgentEmails(env.SUPPORT_AGENT_EMAILS),
      },
    );

  listTeam = (
    env: ServerEnv,
    ownerId: string,
    status?: ConversationStatus | "all",
  ): Promise<ConversationSummary[]> =>
    listTeamConversations(
      { conversations: this.conversations(env) },
      ownerId,
      status,
    );

  getTeam = (env: ServerEnv, input: { ownerId: string; id: string }) =>
    getTeamConversation({ conversations: this.conversations(env) }, input);

  applyTeamAction = (
    env: ServerEnv,
    input: Parameters<typeof applyTeamAction>[1],
  ) =>
    applyTeamAction(
      {
        conversations: this.conversations(env),
        sender: this.sender(env),
      },
      input,
    );

  isTelegramConfigured = (env: ServerEnv) => isTelegramConfigured(env);

  telegramLink = (env: ServerEnv) => telegramLink(env);

  sendTelegram = (env: ServerEnv, chatId: string, text: string) =>
    sendTelegramText(env, chatId, text);

  parseUpdates = (payload: unknown) => parseTelegramUpdates(payload);

  verifyWebhook = (env: ServerEnv, header: string | null) =>
    verifyTelegramSecret(env, header);

  updatePayload = (
    message: IncomingTelegramMessage,
    input: Parameters<typeof telegramUpdatePayload>[1],
  ) => telegramUpdatePayload(message, input);
}

/** Instancia única que consumen las rutas y páginas. */
export const support = SupportFacade.instance;

export { isSupportAgentEmail, parseSupportAgentEmails };

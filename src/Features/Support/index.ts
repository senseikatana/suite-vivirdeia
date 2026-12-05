import type { ServerEnv } from "@/Platform/Env/Env";
import type {
  ConversationRecord,
  ConversationStatus,
  ConversationSummary,
} from "./Domain/Conversation";
import type { ChannelSender, ConversationRepository } from "./Domain/Ports";
import { parseSupportAgentEmails } from "./Domain/SupportAgentPolicy";
import { createSupportAssistant } from "./Adapters/Assistant/AiSupportAssistant";
import { createConversationRepository } from "./Adapters/Persistence/DrizzleConversationRepository";
import { createTelegramChannelSender } from "./Adapters/Telegram/ChannelSender";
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
  parseSupportAgentEmails,
  isSupportAgentEmail,
} from "./Domain/SupportAgentPolicy";
export {
  isTelegramConfigured,
  sendTelegramText,
  telegramLink,
} from "./Adapters/Telegram/Channel";
export {
  MAX_TELEGRAM_BODY_BYTES,
  MAX_TELEGRAM_UPDATES,
  parseTelegramUpdates,
  verifyTelegramSecret,
} from "./Adapters/Telegram/Updates";
export { telegramUpdatePayload } from "./Adapters/Telegram/Contract";

/**
 * Composition root de la feature `Support`.
 *
 * Une los puertos con los adaptadores reales (Drizzle, IA, Telegram) y expone
 * operaciones con la firma que consumen las rutas Astro/Hono. Los casos de uso
 * siguen siendo independientes y testables con dobles.
 */
function deps(env: ServerEnv): {
  conversations: ConversationRepository;
  assistant: ReturnType<typeof createSupportAssistant>;
} {
  return {
    conversations: createConversationRepository(env),
    assistant: createSupportAssistant(env),
  };
}

function sender(env: ServerEnv): ChannelSender {
  return createTelegramChannelSender(env);
}

export function openPublicConversation(
  env: ServerEnv,
  input: Parameters<typeof openConversation>[1],
) {
  return openConversation(
    { conversations: createConversationRepository(env) },
    input,
  );
}

export function readPublicConversation(env: ServerEnv, id: string) {
  return readConversation(
    { conversations: createConversationRepository(env) },
    id,
  );
}

export function handleVisitorMessage(
  env: ServerEnv,
  input: Parameters<typeof postVisitorMessage>[1],
) {
  return postVisitorMessage(deps(env), input);
}

export function handleTelegramMessage(
  env: ServerEnv,
  input: Parameters<typeof ingestTelegramMessage>[1],
) {
  return ingestTelegramMessage(deps(env), input);
}

export function requestPublicHandoff(
  env: ServerEnv,
  input: Parameters<typeof requestHandoff>[1],
) {
  return requestHandoff(
    { conversations: createConversationRepository(env) },
    input,
  );
}

export function escalate(
  env: ServerEnv,
  record: ConversationRecord,
  reason: string,
) {
  return escalateConversation(
    { conversations: createConversationRepository(env) },
    record,
    reason,
  );
}

export function resolveSupportOwnerId(env: ServerEnv) {
  return resolveSupportOwner({
    conversations: createConversationRepository(env),
  });
}

export async function isSupportAgent(
  env: ServerEnv,
  user: { id: string; email: string },
): Promise<boolean> {
  return authorizeSupportAgent(
    { conversations: createConversationRepository(env) },
    {
      user,
      allowEmails: parseSupportAgentEmails(env.SUPPORT_AGENT_EMAILS),
    },
  );
}

export function listTeamConversationsFor(
  env: ServerEnv,
  ownerId: string,
  status?: ConversationStatus | "all",
): Promise<ConversationSummary[]> {
  return listTeamConversations(
    { conversations: createConversationRepository(env) },
    ownerId,
    status,
  );
}

export function getTeamConversationFor(
  env: ServerEnv,
  input: { ownerId: string; id: string },
) {
  return getTeamConversation(
    { conversations: createConversationRepository(env) },
    input,
  );
}

export function applyTeamActionFor(
  env: ServerEnv,
  input: Parameters<typeof applyTeamAction>[1],
) {
  return applyTeamAction(
    {
      conversations: createConversationRepository(env),
      sender: sender(env),
    },
    input,
  );
}

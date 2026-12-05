import { Agent, getAgentByName, type QueueItem } from "agents";
import { buildServerEnv, type ServerEnv } from "@/Platform/Env/EnvShared";
import {
  applyDuplicateUpdate,
  applyIncomingMessage,
  applyTurnError,
  applyTurnResult,
  createTelegramAgentState,
  type TelegramAgentState,
} from "../../Domain/TelegramAgentState";
import { RateLimitError } from "../../Domain/Errors";
import { TELEGRAM_HANDOFF_NOTICE } from "../../Domain/TelegramMessages";
import { ingestTelegramMessage } from "../../UseCases/IngestTelegramMessage";
import { createConversationRepository } from "../Persistence/DrizzleConversationRepository";
import { createSupportAssistant } from "../Assistant/AiSupportAssistant";
import {
  telegramAgentName,
  type TelegramIngestResult,
  type TelegramUpdatePayload,
} from "./Contract";
import {
  isTelegramConfigured,
  sendTelegramTextStrict,
  TelegramSendError,
} from "./Channel";

/** Entorno del Worker visto desde el Durable Object. */
export type TelegramAgentEnv = ServerEnv & {
  /** Namespace del propio Agent (se usa para diagnósticos/uso futuro). */
  TELEGRAM_AGENT?: DurableObjectNamespace<TelegramAgent>;
};

/** Filas de la tabla local de updates (SQLite del Durable Object). */
interface UpdateRow {
  update_id: string;
  attempts: number;
  status: string;
  reply: string | null;
}

/** Máximo de `update_id` que conservamos para deduplicar. */
const KEEP_UPDATES = 500;

/**
 * `TelegramAgent`: una instancia por `chat_id`.
 *
 * Responsabilidades:
 * - **Deduplicación durable** por `update_id` (SQLite del DO), en lugar del
 *   `Set` en memoria del webhook anterior. Telegram puede reintentar un
 *   update durante horas/días; el cursor sobrevive a reinicios y despliegues.
 * - **Cola durable** (`this.queue`): el webhook responde 200 en cuanto el
 *   update queda encolado. El turno se procesa en orden FIFO y sobrevive a la
 *   hibernación del Durable Object.
 * - **Reintentos** (`this.retry`) para el envío HTTP a Telegram, que es la
 *   parte más expuesta a fallos de red/429/5xx.
 * - **Memoria del chat**: metadatos (contadores, último mensaje, handoff) en
 *   el estado del Agent. El historial sigue en Neon para no duplicar la
 *   fuente de verdad que comparten `/support` y `/team`.
 */
export class TelegramAgent extends Agent<TelegramAgentEnv, TelegramAgentState> {
  initialState = createTelegramAgentState();

  /** Evita repetir el DDL en cada wake; las sentencias son idempotentes. */
  private schemaReady = false;

  /**
   * Entrada del webhook. Solo deduplica y encola: nunca llama a la IA ni a
   * Neon en línea, así el `POST /api/telegram` responde rápido.
   */
  async ingest(payload: TelegramUpdatePayload): Promise<TelegramIngestResult> {
    this.ensureSchema();

    const existing = this.sql<UpdateRow>`
      SELECT update_id, attempts, status, reply
      FROM telegram_update
      WHERE update_id = ${payload.updateId}
    `;

    if (existing.length > 0) {
      this.setState(applyDuplicateUpdate(this.state, payload.updateId));
      return { accepted: false, reason: "duplicate" };
    }

    this.sql`
      INSERT INTO telegram_update (update_id, received_at, status, attempts)
      VALUES (${payload.updateId}, ${Date.now()}, 'queued', 0)
    `;
    this.pruneUpdates();

    try {
      await this.queue("processUpdate", payload, {
        id: `update:${payload.updateId}`,
        retry: { maxAttempts: 3, baseDelayMs: 1_000, maxDelayMs: 10_000 },
      });
    } catch (err) {
      // Sin ítem en la cola no hay nada que procesar: borramos la marca para
      // que el reintento de Telegram pueda volver a encolarlo.
      this.forgetUpdate(payload.updateId);
      throw err;
    }

    this.setState(
      applyIncomingMessage(
        this.state,
        {
          chatId: payload.chatId,
          id: payload.updateId,
          text: payload.text,
        },
        payload.ownerId,
      ),
    );

    return { accepted: true, reason: "queued" };
  }

  /**
   * Callback de la cola: ejecuta el turno del asistente y envía la respuesta.
   * Si falla, el ítem se reintenta con backoff; `handleTelegramMessage`
   * detecta el intento y reanuda sin duplicar mensajes en Neon.
   */
  async processUpdate(
    payload: TelegramUpdatePayload,
    _item: QueueItem<TelegramUpdatePayload>,
  ): Promise<void> {
    this.ensureSchema();
    const attempt = this.bumpAttempt(payload.updateId);
    const env = this.serverEnv();

    try {
      const result = await ingestTelegramMessage(
        {
          conversations: createConversationRepository(env),
          assistant: createSupportAssistant(env),
        },
        {
          ownerId: payload.ownerId,
          from: payload.chatId,
          name: payload.name,
          text: payload.text,
          locale: payload.locale,
          brand: payload.brand,
          attempt,
        },
      );

      if (result.reply) {
        await this.send(payload.chatId, result.reply, env);
      } else if (result.status === "waiting") {
        await this.send(payload.chatId, TELEGRAM_HANDOFF_NOTICE, env);
      }

      this.completeUpdate(payload.updateId, result.reply);
      this.setState(applyTurnResult(this.state, result));
    } catch (err) {
      this.failUpdate(payload.updateId, err);
      this.setState(applyTurnError(this.state, err));

      // El límite de cuota no se arregla reintentando: lo damos por cerrado.
      if (err instanceof RateLimitError) {
        console.warn(
          `[telegram-agent] ${telegramAgentName(payload.chatId)}: límite de mensajes alcanzado`,
        );
        return;
      }

      // El resto (red, Neon) sí se reintenta desde la cola.
      throw err;
    }
  }

  /** Envía texto a Telegram con reintentos solo para errores transitorios. */
  private async send(
    chatId: string,
    body: string,
    env: ServerEnv,
  ): Promise<void> {
    if (!isTelegramConfigured(env)) {
      // Sin token el canal queda en modo solo-historial (comportamiento
      // heredado de `sendTelegramText`).
      console.warn(
        `[telegram-agent] ${telegramAgentName(chatId)}: TELEGRAM_BOT_TOKEN no configurado`,
      );
      return;
    }

    await this.retry(() => sendTelegramTextStrict(env, chatId, body), {
      maxAttempts: 4,
      baseDelayMs: 500,
      maxDelayMs: 5_000,
      shouldRetry: (err) =>
        !(err instanceof TelegramSendError) || err.retryable,
    });
  }

  /** Construye el `ServerEnv` normalizado a partir de los bindings del DO. */
  private serverEnv(): ServerEnv {
    const bindings = this.env as unknown as Record<string, unknown>;
    return buildServerEnv((name) => {
      const value = bindings[name];
      return typeof value === "string" ? value : undefined;
    });
  }

  private ensureSchema(): void {
    if (this.schemaReady) return;

    this.sql`
      CREATE TABLE IF NOT EXISTS telegram_update (
        update_id TEXT PRIMARY KEY,
        received_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued',
        attempts INTEGER NOT NULL DEFAULT 0,
        reply TEXT,
        error TEXT
      )
    `;

    this.sql`
      CREATE INDEX IF NOT EXISTS telegram_update_received_idx
      ON telegram_update (received_at DESC)
    `;

    this.schemaReady = true;
  }

  /** Conserva solo los últimos `KEEP_UPDATES` ids (ventana de deduplicación). */
  private pruneUpdates(): void {
    this.sql`
      DELETE FROM telegram_update
      WHERE update_id IN (
        SELECT update_id FROM telegram_update
        ORDER BY received_at DESC
        LIMIT -1 OFFSET ${KEEP_UPDATES}
      )
    `;
  }

  /** Elimina la marca de un update que no llegó a encolarse. */
  private forgetUpdate(updateId: string): void {
    this.sql`DELETE FROM telegram_update WHERE update_id = ${updateId}`;
  }

  private bumpAttempt(updateId: string): number {
    this.sql`
      UPDATE telegram_update
      SET attempts = attempts + 1, status = 'processing', error = NULL
      WHERE update_id = ${updateId}
    `;

    const rows = this.sql<{ attempts: number }>`
      SELECT attempts FROM telegram_update WHERE update_id = ${updateId}
    `;
    return rows[0]?.attempts ?? 1;
  }

  private completeUpdate(updateId: string, reply: string | null): void {
    this.sql`
      UPDATE telegram_update
      SET status = 'done', reply = ${reply}, error = NULL
      WHERE update_id = ${updateId}
    `;
  }

  private failUpdate(updateId: string, err: unknown): void {
    const message = (err instanceof Error ? err.message : String(err)).slice(
      0,
      500,
    );
    this.sql`
      UPDATE telegram_update
      SET status = 'failed', error = ${message}
      WHERE update_id = ${updateId}
    `;
  }
}

/**
 * Atajo tipado para resolver la instancia de un chat. Mantiene el prefijo del
 * nombre en un solo sitio y alinea el `Env` del Agent con `getAgentByName`.
 */
export async function getTelegramAgent(
  namespace: DurableObjectNamespace<TelegramAgent>,
  chatId: string,
): Promise<DurableObjectStub<TelegramAgent>> {
  return getAgentByName<TelegramAgentEnv, TelegramAgent>(
    namespace,
    telegramAgentName(chatId),
  );
}

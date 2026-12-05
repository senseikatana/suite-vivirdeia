import type { ServerEnv } from "@/Platform/Env/Env";
import type { ChannelSender } from "../../Domain/Ports";
import { sendTelegramText } from "./Channel";

/** Adaptador del puerto `ChannelSender` para Telegram. */
export class TelegramChannelSender implements ChannelSender {
  constructor(private readonly env: ServerEnv) {}

  send(externalId: string, text: string): Promise<boolean> {
    return sendTelegramText(this.env, externalId, text);
  }
}

export function createTelegramChannelSender(
  env: ServerEnv,
): TelegramChannelSender {
  return new TelegramChannelSender(env);
}

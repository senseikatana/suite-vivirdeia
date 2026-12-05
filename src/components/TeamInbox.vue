<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Inbox, RefreshCw, Send } from "@lucide/vue";
import { renderMarkdown } from "@/lib/markdown";
import { translate } from "@/lib/translate";

/**
 * Bandeja de equipo: conversaciones de la ayuda pública (web y WhatsApp).
 * Permite tomar una conversación, responder como persona, cerrarla o
 * devolverla al bot. Se refresca sola mientras hay una seleccionada.
 */
interface Summary {
  id: string;
  channel: string;
  externalId: string;
  visitorName: string | null;
  visitorEmail: string | null;
  visitorPhone: string | null;
  status: "bot" | "waiting" | "human" | "closed";
  handoffReason: string | null;
  lastMessageAt: string;
  preview: string | null;
  messageCount: number;
}

interface Message {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

interface Detail extends Omit<Summary, "preview" | "messageCount"> {
  messages: Message[];
}

const props = withDefaults(
  defineProps<{
    messages?: unknown;
    base?: string;
  }>(),
  { messages: undefined, base: "" },
);

const t = (key: string, params?: Record<string, string | number>) =>
  translate(props.messages, key, params);

const filter = ref<"waiting" | "human" | "all" | "closed">("waiting");
const conversations = ref<Summary[]>([]);
const selectedId = ref<string | null>(null);
const detail = ref<Detail | null>(null);
const draft = ref("");
const loading = ref(true);
const replyBusy = ref(false);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);
let timer: number | null = null;

const locale =
  typeof document === "undefined" ? "es" : document.documentElement.lang || "es";
const dateFmt = new Intl.DateTimeFormat(locale, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : dateFmt.format(date);
}

function statusLabel(status: string): string {
  switch (status) {
    case "waiting":
      return t("team.statusWaiting");
    case "human":
      return t("team.statusHuman");
    case "closed":
      return t("team.statusClosed");
    default:
      return t("team.statusBot");
  }
}

function channelLabel(channel: string): string {
  return channel === "whatsapp" ? t("team.whatsapp") : t("team.web");
}

function visitorLabel(item: {
  visitorName: string | null;
  visitorEmail: string | null;
  visitorPhone: string | null;
}): string {
  return (
    item.visitorName || item.visitorEmail || item.visitorPhone || t("team.anonymous")
  );
}

const filtered = computed(() => conversations.value);

async function loadList() {
  error.value = null;
  try {
    const res = await fetch(
      `/api/team/conversations?status=${encodeURIComponent(filter.value)}`,
      { credentials: "include" },
    );
    const data = (await res.json().catch(() => null)) as {
      conversations?: Summary[];
      error?: string;
    } | null;
    if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
    conversations.value = data?.conversations ?? [];
    if (
      selectedId.value &&
      !conversations.value.some((item) => item.id === selectedId.value)
    ) {
      selectedId.value = null;
      detail.value = null;
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
}

async function loadDetail(id: string) {
  try {
    const res = await fetch(`/api/team/conversations/${id}`, {
      credentials: "include",
    });
    const data = (await res.json().catch(() => null)) as {
      conversation?: Detail;
      error?: string;
    } | null;
    if (!res.ok || !data?.conversation) {
      throw new Error(data?.error ?? `HTTP ${res.status}`);
    }
    detail.value = data.conversation;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  }
}

function select(item: Summary) {
  selectedId.value = item.id;
  void loadDetail(item.id);
}

async function act(action: "take" | "close" | "reopen") {
  const id = selectedId.value;
  if (!id) return;
  replyBusy.value = true;
  error.value = null;
  try {
    const res = await fetch(`/api/team/conversations/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action }),
    });
    const data = (await res.json().catch(() => null)) as {
      conversation?: Detail;
      error?: string;
    } | null;
    if (!res.ok || !data?.conversation) {
      throw new Error(data?.error ?? `HTTP ${res.status}`);
    }
    detail.value = data.conversation;
    notice.value = t("team.statusUpdated");
    await loadList();
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    replyBusy.value = false;
  }
}

async function reply() {
  const id = selectedId.value;
  const text = draft.value.trim();
  if (!id || !text || replyBusy.value) return;

  replyBusy.value = true;
  error.value = null;
  try {
    const res = await fetch(`/api/team/conversations/${id}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "reply", content: text }),
    });
    const data = (await res.json().catch(() => null)) as {
      conversation?: Detail;
      error?: string;
    } | null;
    if (!res.ok || !data?.conversation) {
      throw new Error(data?.error ?? `HTTP ${res.status}`);
    }
    detail.value = data.conversation;
    draft.value = "";
    notice.value = t("team.replySent");
    await loadList();
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    replyBusy.value = false;
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    void reply();
  }
}

watch(filter, () => {
  void loadList();
});

onMounted(() => {
  void loadList();
  timer = window.setInterval(() => {
    void loadList();
    if (selectedId.value) void loadDetail(selectedId.value);
  }, 6000);
});

onBeforeUnmount(() => {
  if (timer !== null) window.clearInterval(timer);
});
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center gap-2">
      <button
        v-for="option in ['waiting', 'human', 'all', 'closed'] as const"
        :key="option"
        type="button"
        class="rounded-full border px-3 py-1 text-xs font-medium transition-colors"
        :class="
          filter === option
            ? 'border-foreground bg-accent text-foreground'
            : 'border-border text-muted-foreground hover:bg-accent/60'
        "
        @click="filter = option"
      >
        {{ t(`team.${option === 'all' ? 'all' : option}`) }}
      </button>
      <button
        type="button"
        class="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        @click="loadList"
      >
        <RefreshCw
          class="h-3.5 w-3.5"
          aria-hidden="true"
        />
        {{ t("common.refresh") }}
      </button>
    </div>

    <p
      v-if="error"
      class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {{ error }}
    </p>
    <p
      v-else-if="notice"
      class="rounded-lg border border-border bg-accent px-3 py-2 text-sm"
    >
      {{ notice }}
    </p>

    <div class="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <!-- Lista -->
      <div class="overflow-hidden rounded-xl border border-border bg-card">
        <div
          v-if="loading"
          class="px-4 py-6 text-sm text-muted-foreground"
        >
          {{ t("team.loading") }}
        </div>
        <div
          v-else-if="filtered.length === 0"
          class="px-4 py-8 text-center"
        >
          <Inbox
            class="mx-auto h-6 w-6 text-muted-foreground"
            aria-hidden="true"
          />
          <p class="mt-2 text-sm font-medium">
            {{ t("team.empty") }}
          </p>
          <p class="mt-1 text-xs text-muted-foreground">
            {{ t("team.emptyText") }}
          </p>
        </div>
        <ul
          v-else
          class="max-h-[32rem] divide-y divide-border overflow-y-auto"
        >
          <li
            v-for="item in filtered"
            :key="item.id"
          >
            <button
              type="button"
              class="block w-full px-3 py-3 text-left transition-colors hover:bg-accent/50"
              :class="selectedId === item.id ? 'bg-accent' : ''"
              @click="select(item)"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="truncate text-sm font-medium">
                  {{ visitorLabel(item) }}
                </span>
                <span
                  class="shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[10px] uppercase"
                  :class="
                    item.status === 'waiting'
                      ? 'border-amber-500/40 text-amber-700 dark:text-amber-300'
                      : item.status === 'human'
                        ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                        : 'border-border text-muted-foreground'
                  "
                >
                  {{ statusLabel(item.status) }}
                </span>
              </div>
              <p class="mt-0.5 text-[11px] text-muted-foreground">
                {{ channelLabel(item.channel) }} ·
                {{ formatDate(item.lastMessageAt) }}
              </p>
              <p class="mt-1 line-clamp-2 text-xs text-muted-foreground">
                {{ item.preview ?? "—" }}
              </p>
            </button>
          </li>
        </ul>
      </div>

      <!-- Detalle -->
      <div class="rounded-xl border border-border bg-card">
        <div
          v-if="!detail"
          class="px-4 py-10 text-center text-sm text-muted-foreground"
        >
          {{ t("team.select") }}
        </div>

        <template v-else>
          <header
            class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3"
          >
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">
                {{ visitorLabel(detail) }}
              </p>
              <p class="text-[11px] text-muted-foreground">
                {{ channelLabel(detail.channel) }} ·
                {{ statusLabel(detail.status) }}
                <span v-if="detail.visitorEmail">
                  · {{ detail.visitorEmail }}
                </span>
                <span v-if="detail.visitorPhone">
                  · {{ detail.visitorPhone }}
                </span>
              </p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-if="detail.status !== 'human' && detail.status !== 'closed'"
                type="button"
                class="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent disabled:opacity-40"
                :disabled="replyBusy"
                @click="act('take')"
              >
                {{ t("team.take") }}
              </button>
              <button
                v-if="detail.status !== 'closed'"
                type="button"
                class="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent disabled:opacity-40"
                :disabled="replyBusy"
                @click="act('close')"
              >
                {{ t("team.close") }}
              </button>
              <button
                v-else
                type="button"
                class="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent disabled:opacity-40"
                :disabled="replyBusy"
                @click="act('reopen')"
              >
                {{ t("team.reopen") }}
              </button>
            </div>
          </header>

          <p
            v-if="detail.handoffReason"
            class="border-b border-border bg-muted/40 px-4 py-2 text-[11px] text-muted-foreground"
          >
            {{ t("team.handoff") }}: {{ detail.handoffReason }}
          </p>

          <div class="max-h-[26rem] space-y-3 overflow-y-auto px-4 py-4">
            <div
              v-for="message in detail.messages"
              :key="message.id"
              class="flex"
              :class="message.role === 'user' ? 'justify-start' : 'justify-end'"
            >
              <div
                v-if="message.role !== 'system'"
                class="chat-bubble"
                :class="{
                  'chat-bubble-user': message.role === 'user',
                  'chat-bubble-human': message.role === 'human',
                  'chat-bubble-assistant': message.role === 'assistant',
                }"
              >
                <div
                  v-if="message.role === 'assistant'"
                  class="markdown-body text-sm"
                  v-html="renderMarkdown(message.content)"
                />
                <p
                  v-else
                  class="whitespace-pre-wrap break-words"
                >
                  {{ message.content }}
                </p>
              </div>
              <p
                v-else
                class="mx-auto text-[11px] text-muted-foreground"
              >
                {{ message.content }}
              </p>
            </div>
          </div>

          <div
            v-if="detail.status !== 'closed'"
            class="border-t border-border p-3"
          >
            <div class="flex items-end gap-2">
              <textarea
                v-model="draft"
                rows="2"
                :placeholder="t('team.replyPlaceholder')"
                class="min-h-[2.75rem] flex-1 resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                @keydown="onKeydown"
              />
              <button
                type="button"
                class="inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                :disabled="replyBusy || !draft.trim()"
                @click="reply"
              >
                <Send
                  class="h-3.5 w-3.5"
                  aria-hidden="true"
                />
                {{ replyBusy ? t("team.sending") : t("team.send") }}
              </button>
            </div>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

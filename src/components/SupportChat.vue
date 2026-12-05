<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, nextTick, ref } from "vue";
import { MessageCircle, Send, UserRound } from "@lucide/vue";
import { renderMarkdown } from "@/lib/markdown";
import { translate } from "@/lib/translate";

/**
 * Asistente público de ayuda.
 *
 * Abre (o recupera) una conversación anónima con el equipo, conversa con la IA
 * y, si el asistente no sabe o el visitante lo pide, deriva a una persona. El
 * hilo se refresca mientras espera respuesta humana y permite dejar contacto.
 */
interface PublicMessage {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

interface PublicConversation {
  id: string;
  channel: string;
  status: "bot" | "waiting" | "human" | "closed";
  visitorName: string | null;
  visitorEmail: string | null;
  handoffReason: string | null;
  messages: PublicMessage[];
  handoff: boolean;
}

const props = withDefaults(
  defineProps<{
    messages?: unknown;
    locale?: string;
    brand?: string;
    whatsapp?: string | null;
  }>(),
  { messages: undefined, locale: "es", brand: "Mi Suite", whatsapp: null },
);

const t = (key: string, params?: Record<string, string | number>) =>
  translate(props.messages, key, params);

const STORAGE_KEY = "suite:support:visitor";
const conversation = ref<PublicConversation | null>(null);
const draft = ref("");
const loading = ref(false);
const booting = ref(true);
const error = ref<string | null>(null);
const contactName = ref("");
const contactEmail = ref("");
const contactOpen = ref(false);
const contactNotice = ref<string | null>(null);
const scroller = ref<HTMLElement | null>(null);
let timer: number | null = null;

const hasConversation = computed(
  () => (conversation.value?.messages.length ?? 0) > 0,
);
const waiting = computed(
  () =>
    conversation.value?.status === "waiting" ||
    conversation.value?.status === "human",
);
const closed = computed(() => conversation.value?.status === "closed");

function visitorId(): string {
  const fallback = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  try {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing) return existing;
    const id = globalThis.crypto?.randomUUID?.() ?? fallback();
    localStorage.setItem(STORAGE_KEY, id);
    return id;
  } catch {
    return fallback();
  }
}

async function scrollToEnd() {
  await nextTick();
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight;
}

async function boot() {
  booting.value = true;
  error.value = null;
  try {
    const res = await fetch("/api/public/conversations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ externalId: visitorId() }),
    });
    const data = (await res.json().catch(() => null)) as {
      conversation?: PublicConversation;
      error?: string;
    } | null;
    if (!res.ok || !data?.conversation) {
      throw new Error(data?.error ?? `HTTP ${res.status}`);
    }
    conversation.value = data.conversation;
    await scrollToEnd();
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    booting.value = false;
  }
}

function scheduleRefresh() {
  if (timer !== null) window.clearInterval(timer);
  timer = window.setInterval(async () => {
    const id = conversation.value?.id;
    if (!id) return;
    if (!conversation.value?.handoff) return;
    try {
      const res = await fetch(`/api/public/conversations/${id}`);
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        conversation?: PublicConversation;
      } | null;
      if (data?.conversation) {
        const previousCount = conversation.value?.messages.length ?? 0;
        conversation.value = data.conversation;
        if (data.conversation.messages.length !== previousCount) {
          await scrollToEnd();
        }
      }
    } catch {
      /* se reintenta en el siguiente ciclo */
    }
  }, 4000);
}

async function send() {
  const text = draft.value.trim();
  const id = conversation.value?.id;
  if (!text || loading.value || !id || closed.value) return;

  error.value = null;
  loading.value = true;
  draft.value = "";

  try {
    const res = await fetch(`/api/public/conversations/${id}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content: text, locale: props.locale }),
    });
    const data = (await res.json().catch(() => null)) as {
      conversation?: PublicConversation;
      error?: string;
    } | null;

    if (res.status === 429) {
      error.value = t("support.rateLimited");
      draft.value = text;
      return;
    }
    if (!res.ok || !data?.conversation) {
      throw new Error(data?.error ?? `HTTP ${res.status}`);
    }
    conversation.value = data.conversation;
    if (data.conversation.handoff) scheduleRefresh();
  } catch {
    error.value = t("support.error");
    draft.value = text;
  } finally {
    loading.value = false;
    await scrollToEnd();
  }
}

async function requestHuman() {
  const id = conversation.value?.id;
  if (!id || loading.value) return;
  loading.value = true;
  error.value = null;
  try {
    const res = await fetch(`/api/public/conversations/${id}/handoff`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason: "visitor_request" }),
    });
    const data = (await res.json().catch(() => null)) as {
      conversation?: PublicConversation;
    } | null;
    if (res.ok && data?.conversation) {
      conversation.value = data.conversation;
      scheduleRefresh();
    }
  } catch {
    error.value = t("support.error");
  } finally {
    loading.value = false;
  }
}

async function saveContact() {
  const name = contactName.value.trim();
  const email = contactEmail.value.trim();
  if (!name && !email) {
    error.value = t("support.contactRequired");
    return;
  }
  const id = conversation.value?.id;
  if (!id) return;

  try {
    // El contacto se guarda junto con la derivación a una persona.
    const res = await fetch(`/api/public/conversations/${id}/handoff`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, reason: "visitor_request" }),
    });
    if (!res.ok) throw new Error();
    const data = (await res.json().catch(() => null)) as {
      conversation?: PublicConversation;
    } | null;
    if (data?.conversation) {
      conversation.value = data.conversation;
      scheduleRefresh();
    }
    contactNotice.value = t("support.contactSaved");
    contactOpen.value = false;
  } catch {
    error.value = t("support.error");
  }
}

function newConversation() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignorar */
  }
  conversation.value = null;
  contactOpen.value = false;
  contactNotice.value = null;
  void boot();
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    void send();
  }
}

onMounted(() => {
  void boot();
  scheduleRefresh();
});

onBeforeUnmount(() => {
  if (timer !== null) window.clearInterval(timer);
});
</script>

<template>
  <div
    class="flex min-h-[28rem] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
  >
    <!-- Conversación -->
    <div
      ref="scroller"
      class="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6"
    >
      <div
        v-if="booting"
        class="text-sm text-muted-foreground"
      >
        {{ t("common.loading") }}
      </div>

      <div
        v-else-if="!hasConversation"
        class="rounded-xl border border-dashed border-border px-4 py-8 text-center"
      >
        <MessageCircle
          class="mx-auto h-7 w-7 text-muted-foreground"
          aria-hidden="true"
        />
        <p class="mt-3 text-sm font-medium">
          {{ t("support.heading") }}
        </p>
        <p class="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
          {{ t("support.empty") }}
        </p>
      </div>

      <div
        v-for="message in conversation?.messages ?? []"
        :key="message.id"
        class="flex flex-col gap-1"
        :class="message.role === 'user' ? 'items-end' : 'items-start'"
      >
        <div
          class="chat-bubble"
          :class="{
            'chat-bubble-user': message.role === 'user',
            'chat-bubble-human': message.role === 'human',
            'chat-bubble-assistant': message.role === 'assistant',
            'chat-bubble-system': message.role === 'system',
          }"
        >
          <div
            v-if="message.role === 'assistant'"
            class="markdown-body text-sm leading-relaxed"
            v-html="renderMarkdown(message.content)"
          />
          <p
            v-else
            class="whitespace-pre-wrap break-words"
          >
            {{ message.content }}
          </p>
        </div>
        <span
          v-if="message.role === 'human'"
          class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
        >
          {{ t("support.team") }}
        </span>
      </div>

      <div
        v-if="loading"
        class="flex items-center gap-2 text-xs text-muted-foreground"
      >
        <span class="h-2 w-2 animate-pulse rounded-full bg-foreground/60" />
        {{ t("support.thinking") }}
      </div>

      <p
        v-if="waiting"
        class="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
      >
        {{ t("support.waiting") }}
      </p>

      <p
        v-if="closed"
        class="rounded-lg border border-border bg-muted px-3 py-2 text-xs text-muted-foreground"
      >
        {{ t("support.closed") }}
      </p>
    </div>

    <!-- Contacto -->
    <div
      v-if="contactOpen"
      class="border-t border-border bg-muted/40 px-4 py-3 sm:px-6"
    >
      <p class="text-sm font-medium">
        {{ t("support.handoffTitle") }}
      </p>
      <p class="mt-0.5 text-xs text-muted-foreground">
        {{ t("support.handoffText") }}
      </p>
      <div class="mt-2 grid gap-2 sm:grid-cols-2">
        <input
          v-model="contactName"
          type="text"
          :placeholder="t('support.name')"
          class="rounded-md border border-input bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
        <input
          v-model="contactEmail"
          type="email"
          :placeholder="t('support.email')"
          class="rounded-md border border-input bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
      </div>
      <div class="mt-2 flex justify-end gap-2">
        <button
          type="button"
          class="rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-accent"
          @click="contactOpen = false"
        >
          {{ t("knowledge.cancel") }}
        </button>
        <button
          type="button"
          class="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
          @click="saveContact"
        >
          {{ t("support.saveContact") }}
        </button>
      </div>
    </div>

    <p
      v-if="contactNotice"
      class="border-t border-border bg-accent px-4 py-2 text-xs sm:px-6"
    >
      {{ contactNotice }}
    </p>

    <p
      v-if="error"
      class="border-t border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive sm:px-6"
    >
      {{ error }}
    </p>

    <!-- Composer -->
    <div class="border-t border-border p-3 sm:p-4">
      <div class="flex items-end gap-2">
        <textarea
          v-model="draft"
          rows="2"
          :placeholder="t('support.placeholder')"
          :disabled="booting || closed"
          class="min-h-[2.75rem] flex-1 resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring disabled:opacity-60"
          @keydown="onKeydown"
        />
        <button
          type="button"
          class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="booting || loading || closed || !draft.trim()"
          :aria-label="t('support.send')"
          @click="send"
        >
          <Send
            class="h-4 w-4"
            aria-hidden="true"
          />
        </button>
      </div>

      <div class="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          :disabled="loading || waiting || closed"
          @click="requestHuman"
        >
          <UserRound
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
          {{ t("support.talkToHuman") }}
        </button>
        <button
          v-if="hasConversation && !closed"
          type="button"
          class="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="contactOpen = !contactOpen"
        >
          {{ t("support.contactOptional") }}
        </button>
        <button
          v-if="closed"
          type="button"
          class="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="newConversation"
        >
          {{ t("support.newConversation") }}
        </button>
        <a
          v-if="whatsapp"
          :href="whatsapp"
          target="_blank"
          rel="noopener noreferrer"
          class="ml-auto text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {{ t("common.whatsapp") }} →
        </a>
      </div>

      <p class="mt-2 text-[10px] text-muted-foreground">
        {{ t("support.disclaimer") }}
      </p>
    </div>
  </div>
</template>

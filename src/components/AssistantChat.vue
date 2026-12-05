<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";

/**
 * Asistente de IA del dashboard.
 *
 * Conversa con el servidor (`POST /api/assistant`). El servidor inyecta el
 * contexto del proyecto (AGENTS.md/README.md) y, si el mensaje contiene o se
 * indica una URL, la lee para dar contexto de rediseño. El cliente solo pinta.
 */
interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface ContextInfo {
  project: { used: boolean; files: { name: string; chars: number }[] };
  knowledge?: {
    used: boolean;
    docs: { title: string; score: number }[];
  };
  site?: {
    used: boolean;
    url: string;
    title: string;
    ok: boolean;
    chars: number;
    error?: string;
  };
}

const props = withDefaults(
  defineProps<{
    compact?: boolean;
    starter?: string;
    floating?: boolean;
    page?: { path?: string; title?: string };
  }>(),
  { compact: false, starter: "", floating: false, page: undefined },
);

const messages = ref<ChatMessage[]>([]);
const draft = ref(props.starter);
const manualUrl = ref("");
const useProject = ref(true);
const useKnowledge = ref(true);
const loading = ref(false);
const error = ref<string | null>(null);
const context = ref<ContextInfo | null>(null);
const copiedIndex = ref<number | null>(null);
const savingIndex = ref<number | null>(null);
const savedProjects = ref<Record<number, string>>({});
const scroller = ref<HTMLElement | null>(null);

const URL_RE = /https?:\/\/[^\s<>"'`]+/i;
const detectedUrl = computed(() => draft.value.match(URL_RE)?.[0] ?? "");
const effectiveUrl = computed(
  () => manualUrl.value.trim() || detectedUrl.value,
);
const hasConversation = computed(() => messages.value.length > 0);

const starters = [
  {
    label: "Tengo una idea vaga",
    prompt:
      "Tengo una idea vaga y quiero convertirla en algo concreto. Hazme 3 supuestos razonables y propón el alcance mínimo de una v1.",
  },
  {
    label: "Rediseñar una web",
    prompt:
      "Quiero rediseñar esta web: https:// — léela y dame diagnóstico, arquitectura de información y plan por fases.",
  },
  {
    label: "Qué construyo primero",
    prompt:
      "Si solo tengo dos semanas, ¿qué construyo primero y qué dejo fuera? Prioriza por impacto y riesgo.",
  },
  {
    label: "Brief para generar código",
    prompt:
      "Convierte mi idea en un brief técnico listo para pegar en Cursor/Lovable: alcance, modelo de datos, permisos y flujo principal.",
  },
];

const emptyHint = computed(() =>
  props.compact
    ? "Pregunta lo que necesites: la idea más pequeña basta."
    : "Escríbeme la idea más pequeña que tengas. Si pegas la URL de una web existente, la leeré para guiar el rediseño. También uso tu base de conocimiento.",
);

onMounted(() => {
  if (props.starter) draft.value = props.starter;
});

async function scrollToEnd() {
  await nextTick();
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight;
}

function useStarter(prompt: string) {
  draft.value = prompt;
}

async function send() {
  const text = draft.value.trim();
  if (!text || loading.value) return;

  error.value = null;
  messages.value.push({ role: "user", content: text });
  draft.value = "";
  loading.value = true;
  await scrollToEnd();

  try {
    const res = await fetch("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        messages: messages.value,
        url: effectiveUrl.value || undefined,
        useProjectContext: useProject.value,
        useKnowledge: useKnowledge.value,
        page: props.page,
      }),
    });

    const data = (await res.json().catch(() => null)) as {
      reply?: string;
      meta?: { provider: string; model: string };
      context?: ContextInfo;
      error?: string;
    } | null;

    if (!res.ok || !data?.reply) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }

    messages.value.push({ role: "assistant", content: data.reply });
    if (data.context) context.value = data.context;
  } catch (err) {
    // Se retira el mensaje del usuario para que pueda reintentar sin duplicar.
    messages.value.pop();
    draft.value = text;
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
    await scrollToEnd();
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    void send();
  }
}

async function copy(index: number, content: string) {
  try {
    await navigator.clipboard.writeText(content);
    copiedIndex.value = index;
    window.setTimeout(() => {
      if (copiedIndex.value === index) copiedIndex.value = null;
    }, 1500);
  } catch {
    error.value = "No se pudo copiar al portapapeles.";
  }
}

async function saveMessage(index: number, content: string) {
  if (savedProjects.value[index] || savingIndex.value !== null) return;
  savingIndex.value = index;
  error.value = null;

  try {
    const res = await fetch("/api/assistant/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        content,
        messages: messages.value.slice(0, index + 1),
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      project?: { id: string };
      error?: string;
    } | null;

    if (!res.ok || !data?.project) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    savedProjects.value[index] = data.project.id;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    savingIndex.value = null;
  }
}

function reset() {
  messages.value = [];
  context.value = null;
  error.value = null;
  draft.value = "";
  manualUrl.value = "";
  savedProjects.value = {};
}
</script>

<template>
  <div
    class="flex flex-col overflow-hidden rounded-xl border border-border bg-card"
  >
    <!-- Barra superior -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5"
    >
      <div class="flex items-center gap-2">
        <span
          class="grid h-7 w-7 place-items-center rounded-md bg-muted text-sm"
          aria-hidden="true"
        >
          ✦
        </span>
        <span
          class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          asistente
        </span>
      </div>
      <div class="flex items-center gap-2">
        <label
          class="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground"
        >
          <input
            v-model="useProject"
            type="checkbox"
            class="h-3.5 w-3.5 accent-foreground"
          >
          AGENTS.md / README.md
        </label>
        <label
          class="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground"
        >
          <input
            v-model="useKnowledge"
            type="checkbox"
            class="h-3.5 w-3.5 accent-foreground"
          >
          Conocimiento
        </label>
        <button
          v-if="hasConversation"
          type="button"
          class="rounded-md border border-border px-2 py-1 text-[11px] transition-colors hover:bg-accent"
          @click="reset"
        >
          Nueva
        </button>
      </div>
    </div>

    <!-- Conversación -->
    <div
      ref="scroller"
      class="space-y-4 overflow-y-auto px-4 py-4"
      :class="
        floating
          ? 'min-h-0 flex-1'
          : compact
            ? 'max-h-[24rem] min-h-[15rem]'
            : 'max-h-[60vh] min-h-[22rem]'
      "
    >
      <div
        v-if="!hasConversation"
        class="space-y-4"
      >
        <p class="text-sm text-muted-foreground">
          {{ emptyHint }}
        </p>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="item in starters"
            :key="item.label"
            type="button"
            class="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            @click="useStarter(item.prompt)"
          >
            {{ item.label }}
          </button>
        </div>
      </div>

      <div
        v-for="(message, index) in messages"
        :key="index"
        class="flex"
        :class="message.role === 'user' ? 'justify-end' : 'justify-start'"
      >
        <div
          class="max-w-[92%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed sm:max-w-[85%]"
          :class="
            message.role === 'user'
              ? 'rounded-br-sm bg-primary text-primary-foreground'
              : 'rounded-bl-sm border border-border bg-background'
          "
        >
          <p class="whitespace-pre-wrap break-words">
            {{ message.content }}
          </p>
          <div
            v-if="message.role === 'assistant'"
            class="mt-2 flex items-center gap-3 border-t border-border/60 pt-1.5"
          >
            <button
              type="button"
              class="text-[11px] text-muted-foreground hover:text-foreground"
              @click="copy(index, message.content)"
            >
              {{ copiedIndex === index ? "Copiado ✓" : "Copiar" }}
            </button>
            <button
              type="button"
              class="text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50"
              :disabled="savingIndex === index || Boolean(savedProjects[index])"
              @click="saveMessage(index, message.content)"
            >
              {{
                savedProjects[index]
                  ? "Guardado ✓"
                  : savingIndex === index
                    ? "Guardando…"
                    : "Guardar"
              }}
            </button>
            <a
              v-if="savedProjects[index]"
              :href="`/projects/${savedProjects[index]}`"
              class="text-[11px] font-medium text-foreground underline-offset-2 hover:underline"
            >
              Ver proyecto →
            </a>
          </div>
        </div>
      </div>

      <div
        v-if="loading"
        class="flex items-center gap-2 text-xs text-muted-foreground"
      >
        <span class="h-2 w-2 animate-pulse rounded-full bg-foreground/60" />
        Pensando…
      </div>
    </div>

    <!-- Contexto usado -->
    <div
      v-if="context"
      class="flex flex-wrap gap-1.5 border-t border-border px-4 py-2 text-[11px] text-muted-foreground"
    >
      <span
        v-if="context.project.used"
        class="rounded-full border border-border px-2 py-0.5"
      >
        contexto: {{ context.project.files.map((f) => f.name).join(" · ") }}
      </span>
      <span
        v-if="context.knowledge?.used"
        class="rounded-full border border-border px-2 py-0.5"
        :title="context.knowledge.docs.map((d) => d.title).join('\n')"
      >
        conocimiento:
        {{ context.knowledge.docs.map((d) => d.title).join(" · ") }}
      </span>
      <span
        v-if="context.site"
        class="rounded-full border px-2 py-0.5"
        :class="
          context.site.ok
            ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
            : 'border-destructive/40 text-destructive'
        "
        :title="context.site.url"
      >
        {{
          context.site.ok
            ? `web leída: ${context.site.title} (${context.site.chars} chars)`
            : `no se pudo leer la web: ${context.site.error ?? "error"}`
        }}
      </span>
    </div>

    <!-- Error -->
    <p
      v-if="error"
      class="border-t border-destructive/40 bg-destructive/10 px-4 py-2 text-xs text-destructive"
    >
      {{ error }}
    </p>

    <!-- Composer -->
    <div class="border-t border-border p-3">
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <input
          v-model="manualUrl"
          type="url"
          placeholder="URL a rediseñar (opcional)"
          class="min-w-0 flex-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-ring"
        >
        <span
          v-if="detectedUrl && !manualUrl"
          class="max-w-[16rem] truncate rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground"
          :title="detectedUrl"
        >
          URL detectada en el mensaje
        </span>
      </div>

      <div class="flex items-end gap-2">
        <textarea
          v-model="draft"
          rows="2"
          placeholder="Escribe tu idea, pega una URL o pide el siguiente paso… (Enter envía, Shift+Enter salto de línea)"
          class="min-h-[2.75rem] flex-1 resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          :disabled="loading"
          @keydown="onKeydown"
        />
        <button
          type="button"
          class="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="loading || !draft.trim()"
          @click="send"
        >
          Enviar
        </button>
      </div>
      <p class="mt-1.5 text-[10px] text-muted-foreground">
        La IA puede equivocarse. Revisa datos y decisiones antes de ejecutar.
      </p>
    </div>
  </div>
</template>

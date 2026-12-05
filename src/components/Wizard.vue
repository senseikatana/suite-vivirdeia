<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import MarkdownIt from "markdown-it";
import type { Question, ToolDefinition, ToolRunResult } from "@shared/types";
import { translate } from "@/lib/translate";

/**
 * Wizard genérico: renderiza cualquier herramienta del catálogo a partir de sus
 * `questions` y ejecuta `POST /api/tools/:slug`. No conoce slugs ni prompts.
 */
const props = withDefaults(
  defineProps<{
    tool: ToolDefinition;
    messages?: unknown;
    /** Prefijo de idioma (`/en`), sin barra final. */
    base?: string;
  }>(),
  { messages: undefined, base: "" },
);

const t = (key: string, params?: Record<string, string | number>) =>
  translate(props.messages, key, params);
const lp = (path: string) => `${props.base}${path}`;

type AnswerValue = string | number | boolean | string[];

const step = ref(0);
const answers = reactive<Record<string, AnswerValue>>({});
const idea = ref("");
const result = ref<ToolRunResult | null>(null);
const error = ref<string | null>(null);
const loading = ref(false);
const copied = ref(false);
const viewMode = ref<"markdown" | "json">("markdown");

const md = new MarkdownIt({ html: false, linkify: true, breaks: false });

const total = computed(() => props.tool.questions.length);
const current = computed<Question | undefined>(
  () => props.tool.questions[step.value],
);
const isLast = computed(() => step.value >= total.value - 1);
const showResult = computed(() => result.value !== null);
const progress = computed(() =>
  total.value === 0 ? 100 : Math.round((step.value / total.value) * 100),
);

function initAnswers() {
  for (const q of props.tool.questions) {
    if (q.type === "multi") answers[q.id] = [];
    else if (q.type === "boolean") answers[q.id] = false;
    else answers[q.id] = "";
  }
}
initAnswers();

// El estado `idea` se sincroniza con la pregunta `idea` cuando existe.
watch(idea, (value) => {
  if (props.tool.questions.some((q) => q.id === "idea")) {
    answers.idea = value;
  }
});

function textValue(id: string): string {
  const value = answers[id];
  if (typeof value === "string") return value;
  return value == null ? "" : String(value);
}

function numberValue(id: string): number | "" {
  const value = answers[id];
  return typeof value === "number" && !Number.isNaN(value) ? value : "";
}

function setText(id: string, event: Event) {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement | null;
  answers[id] = target?.value ?? "";
}

function setNumber(id: string, event: Event) {
  const target = event.target as HTMLInputElement | null;
  const raw = target?.value ?? "";
  answers[id] = raw === "" ? 0 : Number(raw);
}

function isSelected(id: string, value: string): boolean {
  const current = answers[id];
  return Array.isArray(current) && current.includes(value);
}

function isOn(id: string): boolean {
  return answers[id] === true;
}

function isAnswered(q: Question): boolean {
  const value = answers[q.id];
  if (q.type === "multi") return Array.isArray(value) && value.length > 0;
  if (q.type === "boolean") return true;
  if (q.type === "number")
    return typeof value === "number" && !Number.isNaN(value);
  return typeof value === "string" && value.trim().length > 0;
}

function fieldError(q: Question): string | null {
  if (q.type === "text" || q.type === "textarea") {
    const value = String(answers[q.id] ?? "").trim();
    if (q.required && !value) return t("wizard.required");
    if (q.minLength && value.length > 0 && value.length < q.minLength) {
      return t("wizard.minLength", {
        min: q.minLength,
        length: value.length,
      });
    }
  }
  if (q.type === "multi" && q.required && !isAnswered(q)) {
    return t("wizard.selectOne");
  }
  if (q.type === "number" && q.required) {
    const value = answers[q.id];
    if (typeof value !== "number" || Number.isNaN(value)) {
      return t("wizard.enterNumber");
    }
  }
  return null;
}

const canAdvance = computed(() => {
  const q = current.value;
  return q ? fieldError(q) === null : true;
});

/** ¿Ya están cubiertos los campos obligatorios de toda la herramienta? */
const requiredDone = computed(() =>
  props.tool.questions
    .filter((q) => q.required)
    .every((q) => {
      const value = answers[q.id];
      return !(
        value === undefined ||
        value === null ||
        value === "" ||
        (Array.isArray(value) && value.length === 0)
      );
    }),
);

const canGenerateNow = computed(
  () => requiredDone.value && !isLast.value && !loading.value,
);

function toggleMulti(id: string, value: string) {
  const raw = answers[id];
  const list = Array.isArray(raw) ? [...raw] : [];
  const index = list.indexOf(value);
  if (index >= 0) list.splice(index, 1);
  else list.push(value);
  answers[id] = list;
}

function next() {
  if (!canAdvance.value) return;
  if (isLast.value) void submit();
  else step.value += 1;
}

function prev() {
  if (step.value > 0) step.value -= 1;
}

async function submit() {
  error.value = null;
  loading.value = true;
  result.value = null;

  try {
    const res = await fetch(
      `/api/tools/${encodeURIComponent(props.tool.slug)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ answers: { ...answers } }),
      },
    );

    const data = (await res.json().catch(() => null)) as
      (ToolRunResult & { error?: string }) | null;

    if (!res.ok) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    result.value = data;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
}

function reset() {
  result.value = null;
  error.value = null;
  step.value = 0;
  copied.value = false;
  viewMode.value = "markdown";
  idea.value = "";
  initAnswers();
}

const formattedResult = computed(() => {
  const data = result.value;
  if (!data) return "";
  if (data.prompt) return data.prompt;
  if (data.text) return data.text;
  if (data.data !== undefined) return JSON.stringify(data.data, null, 2);
  if (data.error) return data.error;
  return t("wizard.noResult");
});

const hasMarkdown = computed(() => Boolean(result.value?.markdown?.trim()));

const renderedMarkdown = computed(() => {
  const markdown = result.value?.markdown?.trim();
  return markdown ? md.render(markdown) : "";
});

/** Texto que se copia según la pestaña activa. */
const copyValue = computed(() => {
  if (!result.value) return "";
  if (hasMarkdown.value && viewMode.value === "markdown") {
    return result.value.markdown!.trim();
  }
  return formattedResult.value;
});

interface Guidance {
  suggestions: string[];
  questions: string[];
  risks: string[];
}

function readStrings(source: Record<string, unknown>, key: string): string[] {
  const value = source[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

/** Sugerencias guiadas (solo las herramientas que las devuelven). */
const guidance = computed<Guidance | null>(() => {
  const data = result.value?.data;
  if (!data || typeof data !== "object") return null;
  const source = data as Record<string, unknown>;
  const parsed = {
    suggestions: readStrings(source, "suggestions"),
    questions: readStrings(source, "questions"),
    risks: readStrings(source, "risks"),
  };
  return parsed.suggestions.length ||
    parsed.questions.length ||
    parsed.risks.length
    ? parsed
    : null;
});

/** Referencia leída de una URL (si la herramienta la aporta). */
const reference = computed(() => {
  const data = result.value?.data;
  if (!data || typeof data !== "object") return null;
  const ref = (data as Record<string, unknown>).reference;
  if (!ref || typeof ref !== "object") return null;
  const site = ref as { url?: unknown; title?: unknown; headings?: unknown };
  if (typeof site.url !== "string") return null;
  return {
    url: site.url,
    title: typeof site.title === "string" ? site.title : site.url,
    headings: Array.isArray(site.headings)
      ? site.headings
          .filter((h): h is string => typeof h === "string")
          .slice(0, 8)
      : [],
  };
});

async function copyResult() {
  try {
    await navigator.clipboard.writeText(copyValue.value);
    copied.value = true;
    window.setTimeout(() => {
      copied.value = false;
    }, 1500);
  } catch {
    error.value = t("wizard.copyFailed");
  }
}
</script>

<template>
  <div class="space-y-6">
    <!-- Cabecera de la herramienta -->
    <header class="flex flex-wrap items-start justify-between gap-4">
      <div class="flex items-start gap-3">
        <span
          class="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-card text-xl"
          aria-hidden="true"
        >{{ tool.icon }}</span>
        <div>
          <p
            class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
          >
            {{ tool.category }}
          </p>
          <h1 class="text-2xl font-semibold tracking-tight">
            {{ tool.title }}
          </h1>
          <p class="mt-1 max-w-2xl text-sm text-muted-foreground">
            {{ tool.description }}
          </p>
        </div>
      </div>
      <span
        class="rounded-full border border-border px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
      >
        {{
          tool.output === "json"
            ? t("wizard.outputJson")
            : t("wizard.outputText")
        }}
      </span>
    </header>

    <!-- Resultado -->
    <section
      v-if="showResult"
      class="space-y-4"
    >
      <div
        v-if="typeof result?.score === 'number'"
        class="flex items-center gap-3 rounded-xl border border-border bg-card p-4"
      >
        <div class="text-3xl font-semibold tabular-nums">
          {{ result.score }}
          <span class="text-base text-muted-foreground">/100</span>
        </div>
        <div class="text-sm text-muted-foreground">
          {{ t("wizard.score") }}
        </div>
      </div>

      <div
        v-if="reference"
        class="rounded-xl border border-border bg-card px-4 py-3"
      >
        <p
          class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          {{ t("wizard.reference") }}
        </p>
        <a
          :href="reference.url"
          target="_blank"
          rel="noopener noreferrer"
          class="mt-1 inline-block text-sm font-medium underline-offset-2 hover:underline"
        >
          {{ reference.title }}
        </a>
        <p
          v-if="reference.headings.length"
          class="mt-1 line-clamp-2 text-xs text-muted-foreground"
        >
          {{ reference.headings.join(" · ") }}
        </p>
      </div>

      <div
        v-if="guidance"
        class="grid gap-3 md:grid-cols-3"
      >
        <div class="rounded-xl border border-border bg-card p-4">
          <p
            class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
          >
            {{ t("wizard.suggestions") }}
          </p>
          <ul class="mt-2 space-y-1.5 text-sm">
            <li
              v-for="(item, index) in guidance.suggestions"
              :key="index"
              class="flex gap-2"
            >
              <span
                class="text-muted-foreground"
                aria-hidden="true"
              >→</span>
              <span>{{ item }}</span>
            </li>
          </ul>
        </div>
        <div class="rounded-xl border border-border bg-card p-4">
          <p
            class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
          >
            {{ t("wizard.keyQuestions") }}
          </p>
          <ul class="mt-2 space-y-1.5 text-sm">
            <li
              v-for="(item, index) in guidance.questions"
              :key="index"
              class="flex gap-2"
            >
              <span
                class="text-muted-foreground"
                aria-hidden="true"
              >·</span>
              <span>{{ item }}</span>
            </li>
          </ul>
        </div>
        <div class="rounded-xl border border-border bg-card p-4">
          <p
            class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
          >
            {{ t("wizard.risks") }}
          </p>
          <ul class="mt-2 space-y-1.5 text-sm">
            <li
              v-for="(item, index) in guidance.risks"
              :key="index"
              class="flex gap-2"
            >
              <span
                class="text-muted-foreground"
                aria-hidden="true"
              >!</span>
              <span>{{ item }}</span>
            </li>
          </ul>
        </div>
      </div>

      <div class="overflow-hidden rounded-xl border border-border bg-card">
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5"
        >
          <div class="flex items-center gap-3">
            <span
              class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
            >{{ t("wizard.result") }}</span>
            <div
              v-if="hasMarkdown"
              class="flex overflow-hidden rounded-md border border-border"
            >
              <button
                type="button"
                class="px-2.5 py-1 text-[11px] font-medium transition-colors"
                :class="
                  viewMode === 'markdown'
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:bg-accent'
                "
                @click="viewMode = 'markdown'"
              >
                Markdown
              </button>
              <button
                type="button"
                class="border-l border-border px-2.5 py-1 text-[11px] font-medium transition-colors"
                :class="
                  viewMode === 'json'
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:bg-accent'
                "
                @click="viewMode = 'json'"
              >
                JSON
              </button>
            </div>
          </div>
          <button
            type="button"
            class="rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
            @click="copyResult"
          >
            {{ copied ? t("wizard.copied") : t("wizard.copy") }}
          </button>
        </div>

        <!-- eslint-disable vue/no-v-html -->
        <div
          v-if="hasMarkdown && viewMode === 'markdown'"
          class="markdown-body max-h-[65vh] overflow-auto p-4 text-sm leading-relaxed"
          v-html="renderedMarkdown"
        />
        <!-- eslint-enable vue/no-v-html -->
        <pre
          v-else
          class="max-h-[65vh] overflow-auto whitespace-pre-wrap break-words p-4 text-sm leading-relaxed"
        >{{ formattedResult }}</pre>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <p
            class="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
          >
            {{ result?.meta?.provider }} · {{ result?.meta?.model }}
          </p>
          <a
            v-if="result?.projectId"
            :href="lp(`/projects/${result.projectId}`)"
            class="rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium transition-colors hover:bg-accent"
          >
            {{ t("wizard.saved") }}
          </a>
        </div>
        <button
          type="button"
          class="rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
          @click="reset"
        >
          {{ t("wizard.newQuery") }}
        </button>
      </div>
    </section>

    <!-- Wizard -->
    <section
      v-else
      class="space-y-5"
    >
      <div>
        <div
          class="mb-1 flex items-center justify-between text-xs text-muted-foreground"
        >
          <span>{{ t("wizard.stepOf", { step: step + 1, total }) }}</span>
          <span>{{ progress }}%</span>
        </div>
        <div class="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            class="h-full rounded-full bg-foreground transition-all"
            :style="{ width: `${progress}%` }"
          />
        </div>
      </div>

      <div
        v-if="current"
        class="rounded-xl border border-border bg-card p-5"
      >
        <label class="block text-base font-medium">
          {{ current.label }}
          <span
            v-if="current.required"
            class="text-destructive"
          >*</span>
        </label>
        <p
          v-if="current.description"
          class="mt-1 text-sm text-muted-foreground"
        >
          {{ current.description }}
        </p>

        <div class="mt-4">
          <!-- text -->
          <input
            v-if="current.type === 'text'"
            :value="textValue(current.id)"
            type="text"
            :placeholder="current.placeholder"
            class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            @input="setText(current.id, $event)"
          >

          <!-- textarea -->
          <textarea
            v-else-if="current.type === 'textarea'"
            :value="textValue(current.id)"
            :placeholder="current.placeholder"
            rows="4"
            class="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
            @input="setText(current.id, $event)"
          />

          <!-- number -->
          <div
            v-else-if="current.type === 'number'"
            class="flex max-w-xs items-center gap-2"
          >
            <input
              :value="numberValue(current.id)"
              type="number"
              :min="current.min"
              :max="current.max"
              :step="current.step ?? 1"
              class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
              @input="setNumber(current.id, $event)"
            >
            <span
              v-if="current.unit"
              class="text-sm text-muted-foreground"
            >{{
              current.unit
            }}</span>
          </div>

          <!-- single -->
          <div
            v-else-if="current.type === 'single'"
            class="grid gap-2 sm:grid-cols-2"
          >
            <button
              v-for="option in current.options"
              :key="option.value"
              type="button"
              class="rounded-lg border px-3 py-2.5 text-left text-sm transition-colors"
              :class="
                answers[current.id] === option.value
                  ? 'border-foreground bg-accent'
                  : 'border-border hover:bg-accent/60'
              "
              @click="answers[current.id] = option.value"
            >
              <span class="font-medium">{{ option.label }}</span>
              <span
                v-if="option.hint"
                class="mt-0.5 block text-xs text-muted-foreground"
              >{{ option.hint }}</span>
            </button>
          </div>

          <!-- multi -->
          <div
            v-else-if="current.type === 'multi'"
            class="grid gap-2 sm:grid-cols-2"
          >
            <button
              v-for="option in current.options"
              :key="option.value"
              type="button"
              class="rounded-lg border px-3 py-2.5 text-left text-sm transition-colors"
              :class="
                isSelected(current.id, option.value)
                  ? 'border-foreground bg-accent'
                  : 'border-border hover:bg-accent/60'
              "
              @click="toggleMulti(current.id, option.value)"
            >
              <span class="font-medium">{{ option.label }}</span>
              <span
                v-if="option.hint"
                class="mt-0.5 block text-xs text-muted-foreground"
              >{{ option.hint }}</span>
            </button>
          </div>

          <!-- boolean -->
          <button
            v-else-if="current.type === 'boolean'"
            type="button"
            class="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm"
            @click="answers[current.id] = !isOn(current.id)"
          >
            <span
              class="grid h-5 w-5 place-items-center rounded border border-border text-xs"
              :class="isOn(current.id) ? 'bg-foreground text-background' : ''"
            >{{ isOn(current.id) ? "✓" : "" }}</span>
            {{ isOn(current.id) ? t("common.yes") : t("common.no") }}
          </button>
        </div>

        <p
          v-if="fieldError(current)"
          class="mt-2 text-xs text-destructive"
        >
          {{ fieldError(current) }}
        </p>
      </div>

      <p
        v-if="error"
        class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
      >
        {{ error }}
      </p>

      <p
        v-else-if="canGenerateNow"
        class="text-xs text-muted-foreground"
      >
        {{ t("wizard.minEnough") }}
      </p>

      <div class="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          class="rounded-md border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-40"
          :disabled="step === 0 || loading"
          @click="prev"
        >
          {{ t("wizard.previous") }}
        </button>

        <div class="flex flex-wrap items-center gap-2">
          <button
            v-if="canGenerateNow"
            type="button"
            class="rounded-md border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-40"
            :disabled="loading"
            @click="submit"
          >
            {{ t("wizard.generateMinimum") }}
          </button>

          <button
            type="button"
            class="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40"
            :disabled="!canAdvance || loading"
            @click="next"
          >
            <span v-if="loading">{{ t("wizard.generating") }}</span>
            <span v-else-if="isLast">{{ t("wizard.generate") }}</span>
            <span v-else>{{ t("wizard.next") }}</span>
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

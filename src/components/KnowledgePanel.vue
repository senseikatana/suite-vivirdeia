<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import {
  BookOpen,
  ChevronDown,
  Globe,
  Loader2,
  Plus,
  Power,
  Trash2,
} from "@lucide/vue";
import { renderMarkdown } from "@/lib/markdown";
import { translate } from "@/lib/translate";

/**
 * Gestión de la base de conocimiento del asistente.
 *
 * Habla con `/api/knowledge`: listado, alta (texto pegado o importación desde
 * URL), activar/desactivar y borrado. Los documentos activos se recuperan por
 * relevancia antes de cada respuesta del asistente.
 */
interface KnowledgeSummary {
  id: string;
  title: string;
  sourceUrl: string | null;
  tags: string | null;
  enabled: boolean;
  visibility: string;
  chars: number;
  updatedAt: string;
}

interface KnowledgeDocument extends KnowledgeSummary {
  content: string;
  createdAt: string;
}

const props = withDefaults(
  defineProps<{ messages?: unknown }>(),
  { messages: undefined },
);

const t = (key: string, params?: Record<string, string | number>) =>
  translate(props.messages, key, params);

const locale =
  typeof document === "undefined" ? "es" : document.documentElement.lang || "es";

const docs = ref<KnowledgeSummary[]>([]);
const loading = ref(true);
const saving = ref(false);
const busyId = ref<string | null>(null);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);
const formOpen = ref(false);

const title = ref("");
const content = ref("");
const sourceUrl = ref("");
const tags = ref("");
const visibility = ref<"private" | "public">("private");

const previewId = ref<string | null>(null);
const previewDoc = ref<KnowledgeDocument | null>(null);
const previewLoading = ref(false);

const totalChars = computed(() =>
  docs.value.reduce((sum, doc) => sum + doc.chars, 0),
);
const activeCount = computed(
  () => docs.value.filter((doc) => doc.enabled).length,
);

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

async function load() {
  loading.value = true;
  error.value = null;
  try {
    const res = await fetch("/api/knowledge", { credentials: "include" });
    const data = (await res.json().catch(() => null)) as {
      documents?: KnowledgeSummary[];
      error?: string;
    } | null;
    if (!res.ok) throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    docs.value = data?.documents ?? [];
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
}

function resetForm() {
  title.value = "";
  content.value = "";
  sourceUrl.value = "";
  tags.value = "";
  visibility.value = "private";
}

function closeForm() {
  formOpen.value = false;
  resetForm();
}

async function createDoc() {
  if (saving.value) return;
  const hasContent = content.value.trim().length > 0;
  const hasUrl = sourceUrl.value.trim().length > 0;
  if (!hasContent && !hasUrl) {
    error.value = t("knowledge.emptyError");
    return;
  }

  saving.value = true;
  error.value = null;
  notice.value = null;

  try {
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        title: title.value.trim() || undefined,
        content: content.value.trim() || undefined,
        sourceUrl: sourceUrl.value.trim() || undefined,
        tags: tags.value.trim() || undefined,
        visibility: visibility.value,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      document?: KnowledgeDocument;
      error?: string;
    } | null;
    if (!res.ok || !data?.document) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }

    docs.value = [data.document, ...docs.value];
    notice.value = t("knowledge.created", {
      count: data.document.chars.toLocaleString(locale),
    });
    closeForm();
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    saving.value = false;
  }
}

async function toggleVisibility(doc: KnowledgeSummary) {
  if (busyId.value) return;
  busyId.value = doc.id;
  error.value = null;
  try {
    const next = doc.visibility === "public" ? "private" : "public";
    const res = await fetch(`/api/knowledge/${doc.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ visibility: next }),
    });
    const data = (await res.json().catch(() => null)) as {
      document?: KnowledgeDocument;
      error?: string;
    } | null;
    if (!res.ok || !data?.document) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    docs.value = docs.value.map((item) =>
      item.id === doc.id
        ? { ...item, visibility: data.document!.visibility }
        : item,
    );
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busyId.value = null;
  }
}

async function toggleDoc(doc: KnowledgeSummary) {
  if (busyId.value) return;
  busyId.value = doc.id;
  error.value = null;
  try {
    const res = await fetch(`/api/knowledge/${doc.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ enabled: !doc.enabled }),
    });
    const data = (await res.json().catch(() => null)) as {
      document?: KnowledgeDocument;
      error?: string;
    } | null;
    if (!res.ok || !data?.document) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    docs.value = docs.value.map((item) =>
      item.id === doc.id ? { ...item, enabled: data.document!.enabled } : item,
    );
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busyId.value = null;
  }
}

async function removeDoc(doc: KnowledgeSummary) {
  if (busyId.value) return;
  if (!window.confirm(t("knowledge.confirmDelete", { title: doc.title }))) {
    return;
  }
  busyId.value = doc.id;
  error.value = null;
  notice.value = null;
  try {
    const res = await fetch(`/api/knowledge/${doc.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    docs.value = docs.value.filter((item) => item.id !== doc.id);
    if (previewId.value === doc.id) {
      previewId.value = null;
      previewDoc.value = null;
    }
    notice.value = t("knowledge.deleted");
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busyId.value = null;
  }
}

async function togglePreview(doc: KnowledgeSummary) {
  if (previewId.value === doc.id) {
    previewId.value = null;
    previewDoc.value = null;
    return;
  }

  previewId.value = doc.id;
  previewDoc.value = null;
  previewLoading.value = true;
  error.value = null;

  try {
    const res = await fetch(`/api/knowledge/${doc.id}`, {
      credentials: "include",
    });
    const data = (await res.json().catch(() => null)) as {
      document?: KnowledgeDocument;
      error?: string;
    } | null;
    if (!res.ok || !data?.document) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    if (previewId.value === doc.id) previewDoc.value = data.document;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
    previewId.value = null;
  } finally {
    previewLoading.value = false;
  }
}

function addSample() {
  formOpen.value = true;
  title.value = t("knowledge.templateTitle");
  tags.value = t("knowledge.templateTags");
  content.value = t("knowledge.templateContent");
}

onMounted(load);
</script>

<template>
  <div class="space-y-5">
    <div class="grid gap-3 sm:grid-cols-3">
      <div class="rounded-xl border border-border bg-card p-4">
        <p
          class="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          {{ t("knowledge.documents") }}
        </p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {{ docs.length }}
        </p>
      </div>
      <div class="rounded-xl border border-border bg-card p-4">
        <p
          class="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          {{ t("knowledge.activeDocs") }}
        </p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {{ activeCount }}
        </p>
      </div>
      <div class="rounded-xl border border-border bg-card p-4">
        <p
          class="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          {{ t("knowledge.content") }}
        </p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {{ totalChars.toLocaleString(locale) }}
          <span class="text-sm font-normal text-muted-foreground">{{
            t("knowledge.chars")
          }}</span>
        </p>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        @click="formOpen ? closeForm() : (formOpen = true)"
      >
        <Plus
          class="h-4 w-4"
          aria-hidden="true"
        />
        {{ t("knowledge.add") }}
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-2 rounded-md border border-border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-accent"
        @click="addSample"
      >
        {{ t("knowledge.useTemplate") }}
      </button>
      <span class="ml-auto text-xs text-muted-foreground">
        {{ t("knowledge.hint") }}
      </span>
    </div>

    <p
      v-if="error"
      class="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {{ error }}
    </p>
    <p
      v-if="notice"
      class="rounded-md border border-border bg-muted px-3 py-2 text-sm"
    >
      {{ notice }}
    </p>

    <form
      v-if="formOpen"
      class="space-y-3 rounded-xl border border-border bg-card p-4"
      @submit.prevent="createDoc"
    >
      <div class="grid gap-3 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="mb-1 block font-medium">{{
            t("knowledge.titleLabel")
          }}</span>
          <input
            v-model="title"
            type="text"
            maxlength="160"
            :placeholder="t('knowledge.titlePlaceholder')"
            class="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
        </label>
        <label class="block text-sm">
          <span class="mb-1 block font-medium">{{
            t("knowledge.tags")
          }}</span>
          <input
            v-model="tags"
            type="text"
            maxlength="200"
            :placeholder="t('knowledge.tagsPlaceholder')"
            class="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          >
        </label>
      </div>

      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{
          t("knowledge.visibility")
        }}</span>
        <select
          v-model="visibility"
          class="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="private">{{ t("knowledge.visibilityPrivate") }}</option>
          <option value="public">{{ t("knowledge.visibilityPublic") }}</option>
        </select>
        <span class="mt-1 block text-xs text-muted-foreground">
          {{ t("knowledge.visibilityHint") }}
        </span>
      </label>

      <label class="block text-sm">
        <span class="mb-1 flex items-center gap-1.5 font-medium">
          <Globe
            class="h-3.5 w-3.5"
            aria-hidden="true"
          />
          {{ t("knowledge.importUrl") }}
        </span>
        <input
          v-model="sourceUrl"
          type="url"
          maxlength="2048"
          :placeholder="t('knowledge.urlPlaceholder')"
          class="w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        >
        <span class="mt-1 block text-xs text-muted-foreground">
          {{ t("knowledge.importUrlHint") }}
        </span>
      </label>

      <label class="block text-sm">
        <span class="mb-1 block font-medium">{{
          t("knowledge.contentLabel")
        }}</span>
        <textarea
          v-model="content"
          rows="8"
          maxlength="200000"
          :placeholder="t('knowledge.contentPlaceholder')"
          class="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        />
      </label>

      <div class="flex items-center justify-end gap-2">
        <button
          type="button"
          class="rounded-md border border-border px-3.5 py-2 text-sm font-medium transition-colors hover:bg-accent"
          @click="closeForm"
        >
          {{ t("knowledge.cancel") }}
        </button>
        <button
          type="submit"
          class="inline-flex items-center gap-2 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
          :disabled="saving"
        >
          <Loader2
            v-if="saving"
            class="h-4 w-4 animate-spin"
            aria-hidden="true"
          />
          {{ saving ? t("knowledge.saving") : t("knowledge.save") }}
        </button>
      </div>
    </form>

    <div
      v-if="loading"
      class="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-6 text-sm text-muted-foreground"
    >
      <Loader2
        class="h-4 w-4 animate-spin"
        aria-hidden="true"
      />
      {{ t("knowledge.loading") }}
    </div>

    <div
      v-else-if="!docs.length"
      class="rounded-xl border border-dashed border-border bg-card px-4 py-10 text-center"
    >
      <BookOpen
        class="mx-auto h-6 w-6 text-muted-foreground"
        aria-hidden="true"
      />
      <p class="mt-3 text-sm font-medium">
        {{ t("knowledge.emptyTitle") }}
      </p>
      <p class="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
        {{ t("knowledge.emptyText") }}
      </p>
    </div>

    <ul
      v-else
      class="space-y-2"
    >
      <li
        v-for="doc in docs"
        :key="doc.id"
        class="rounded-xl border border-border bg-card"
      >
        <div class="flex flex-wrap items-start gap-3 px-4 py-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <p class="truncate text-sm font-medium">
                {{ doc.title }}
              </p>
              <span
                class="rounded-full border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide"
                :class="
                  doc.enabled
                    ? 'border-border bg-muted text-foreground'
                    : 'border-border text-muted-foreground'
                "
              >
                {{ doc.enabled ? t("knowledge.active") : t("knowledge.inactive") }}
              </span>
              <button
                type="button"
                class="rounded-full border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide transition-colors hover:bg-accent disabled:opacity-40"
                :class="
                  doc.visibility === 'public'
                    ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                    : 'border-border text-muted-foreground'
                "
                :title="t('knowledge.visibilityHint')"
                :disabled="busyId === doc.id"
                @click="toggleVisibility(doc)"
              >
                {{
                  doc.visibility === "public"
                    ? t("knowledge.publicBadge")
                    : t("knowledge.privateBadge")
                }}
              </button>
              <span
                v-if="doc.tags"
                class="truncate text-[11px] text-muted-foreground"
              >
                {{ doc.tags }}
              </span>
            </div>
            <p class="mt-0.5 truncate text-xs text-muted-foreground">
              <a
                v-if="doc.sourceUrl"
                :href="doc.sourceUrl"
                target="_blank"
                rel="noreferrer noopener"
                class="hover:text-foreground hover:underline"
              >{{ doc.sourceUrl }}</a>
              <span v-else>{{ doc.chars.toLocaleString(locale) }}
                {{ t("knowledge.chars") }}</span>
              <span class="mx-1.5">·</span>
              {{
                t("knowledge.updated", { date: formatDate(doc.updatedAt) })
              }}
            </p>
          </div>

          <div class="flex items-center gap-1">
            <button
              type="button"
              class="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              :title="
                doc.enabled ? t('knowledge.disable') : t('knowledge.enable')
              "
              :aria-label="
                doc.enabled ? 'Desactivar documento' : 'Activar documento'
              "
              :disabled="busyId === doc.id"
              @click="toggleDoc(doc)"
            >
              <Power
                class="h-4 w-4"
                :class="doc.enabled ? 'text-foreground' : 'opacity-50'"
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              class="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              :title="
                previewId === doc.id ? t('knowledge.hide') : t('knowledge.view')
              "
              :aria-label="t('knowledge.view')"
              @click="togglePreview(doc)"
            >
              <ChevronDown
                class="h-4 w-4 transition-transform"
                :class="previewId === doc.id ? 'rotate-180' : ''"
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              class="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
              :title="t('knowledge.deleteDoc')"
              :aria-label="t('knowledge.deleteDoc')"
              :disabled="busyId === doc.id"
              @click="removeDoc(doc)"
            >
              <Trash2
                class="h-4 w-4"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <div
          v-if="previewId === doc.id"
          class="border-t border-border px-4 py-3"
        >
          <div
            v-if="previewLoading"
            class="flex items-center gap-2 text-sm text-muted-foreground"
          >
            <Loader2
              class="h-4 w-4 animate-spin"
              aria-hidden="true"
            />
            {{ t("common.loading") }}
          </div>
          <!-- eslint-disable vue/no-v-html -->
          <div
            v-else-if="previewDoc"
            class="markdown-body max-h-72 overflow-auto text-sm"
            v-html="renderMarkdown(previewDoc.content)"
          />
          <!-- eslint-enable vue/no-v-html -->
        </div>
      </li>
    </ul>
  </div>
</template>

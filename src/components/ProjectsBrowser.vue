<script setup lang="ts">
import { computed, ref } from "vue";
import { translate } from "@/lib/translate";

/** Vista de proyecto (duplicada a propósito: no importa código de servidor). */
interface ProjectItem {
  id: string;
  toolSlug: string;
  toolTitle: string;
  title: string;
  kind: string;
  prompt: string | null;
  resultJson: unknown;
  score: number | null;
  answers: unknown;
  createdAt: string;
  updatedAt: string;
}

const props = withDefaults(
  defineProps<{
    projects: ProjectItem[];
    tools: { slug: string; title: string }[];
    messages?: unknown;
    /** Prefijo de idioma (`/en`), sin barra final. */
    base?: string;
  }>(),
  { messages: undefined, base: "" },
);

const t = (key: string) => translate(props.messages, key);
const lp = (path: string) => `${props.base}${path}`;

const items = ref<ProjectItem[]>([...props.projects]);
const query = ref("");
const toolFilter = ref("");
const editingId = ref<string | null>(null);
const draftTitle = ref("");
const busyId = ref<string | null>(null);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);
const copiedId = ref<string | null>(null);

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  return items.value.filter((item) => {
    if (toolFilter.value && item.toolSlug !== toolFilter.value) return false;
    if (!q) return true;
    const haystack = [
      item.title,
      item.toolTitle,
      item.prompt ?? "",
      JSON.stringify(item.resultJson ?? ""),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
});

function body(item: ProjectItem): string {
  if (item.prompt) return item.prompt;
  if (item.resultJson !== null && item.resultJson !== undefined) {
    return JSON.stringify(item.resultJson, null, 2);
  }
  return JSON.stringify(item.answers ?? {}, null, 2);
}

function excerpt(item: ProjectItem): string {
  return body(item).replace(/\s+/g, " ").trim().slice(0, 180);
}

function kindLabel(kind: string): string {
  switch (kind) {
    case "prompt":
      return t("dashboard.kindPrompt");
    case "json":
      return t("dashboard.kindJson");
    case "score":
      return t("dashboard.kindScore");
    default:
      return t("dashboard.kindText");
  }
}

const locale =
  typeof document === "undefined" ? "es" : document.documentElement.lang || "es";
const dateFmt = new Intl.DateTimeFormat(locale, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDate(iso: string): string {
  return dateFmt.format(new Date(iso));
}

async function copy(item: ProjectItem) {
  try {
    await navigator.clipboard.writeText(body(item));
    copiedId.value = item.id;
    window.setTimeout(() => {
      if (copiedId.value === item.id) copiedId.value = null;
    }, 1600);
  } catch {
    error.value = t("projects.copyFailed");
  }
}

function startRename(item: ProjectItem) {
  editingId.value = item.id;
  draftTitle.value = item.title;
  error.value = null;
}

async function submitRename(item: ProjectItem) {
  const title = draftTitle.value.trim();
  if (!title) return;
  busyId.value = item.id;
  error.value = null;
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(item.id)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ title }),
    });
    const data = (await res.json().catch(() => null)) as
      | { project?: ProjectItem; error?: string }
      | null;
    if (!res.ok || !data?.project) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    const index = items.value.findIndex((p) => p.id === item.id);
    if (index >= 0) items.value[index] = data.project;
    editingId.value = null;
    notice.value = t("projects.renamed");
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busyId.value = null;
  }
}

async function remove(item: ProjectItem) {
  if (!window.confirm(t("projects.confirmDelete"))) return;
  busyId.value = item.id;
  error.value = null;
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(item.id)}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    items.value = items.value.filter((p) => p.id !== item.id);
    notice.value = t("projects.deleted");
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busyId.value = null;
  }
}

const inputClass =
  "w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring";
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center gap-2">
      <input
        v-model="query"
        type="search"
        :placeholder="t('projects.search')"
        :class="inputClass"
        class="max-w-xs"
      >
      <select
        v-model="toolFilter"
        :class="inputClass"
        class="max-w-[14rem]"
      >
        <option value="">
          {{ t("projects.allTools") }}
        </option>
        <option
          v-for="tool in tools"
          :key="tool.slug"
          :value="tool.slug"
        >
          {{ tool.title }}
        </option>
      </select>
      <span class="text-xs text-muted-foreground">
        {{ t("projects.count", { filtered: filtered.length, total: items.length }) }}
      </span>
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

    <div
      v-if="filtered.length === 0"
      class="rounded-xl border border-border bg-card p-10 text-center"
    >
      <p class="text-sm text-muted-foreground">
        {{ t("projects.empty") }}
      </p>
      <a
        :href="lp('/tools/catalog')"
        class="mt-3 inline-block rounded-md bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground"
      >
        {{ t("projects.generate") }}
      </a>
    </div>

    <ul
      v-else
      class="space-y-3"
    >
      <li
        v-for="item in filtered"
        :key="item.id"
        class="rounded-xl border border-border bg-card p-4"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
              >
                {{ kindLabel(item.kind) }}
              </span>
              <span class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                {{ item.toolTitle }}
              </span>
              <span
                v-if="item.score !== null"
                class="text-xs font-semibold tabular-nums"
              >
                {{ item.score }}/100
              </span>
            </div>

            <div
              v-if="editingId === item.id"
              class="mt-2 flex flex-wrap items-center gap-2"
            >
              <input
                v-model="draftTitle"
                :class="inputClass"
                class="max-w-md"
              >
              <button
                type="button"
                class="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-40"
                :disabled="busyId === item.id"
                @click="submitRename(item)"
              >
                {{ t("projects.save") }}
              </button>
              <button
                type="button"
                class="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                @click="editingId = null"
              >
                {{ t("projects.cancel") }}
              </button>
            </div>
            <h3
              v-else
              class="mt-1 font-medium leading-snug"
            >
              {{ item.title }}
            </h3>

            <p class="mt-1 line-clamp-2 text-xs text-muted-foreground">
              {{ excerpt(item) }}
            </p>
            <p class="mt-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              {{ formatDate(item.createdAt) }}
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <a
              :href="lp(`/projects/${item.id}`)"
              class="rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
            >
              {{ t("projects.open") }}
            </a>
            <button
              type="button"
              class="rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
              @click="copy(item)"
            >
              {{
                copiedId === item.id ? t("projects.copied") : t("projects.copy")
              }}
            </button>
            <button
              type="button"
              class="rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
              @click="startRename(item)"
            >
              {{ t("projects.rename") }}
            </button>
            <button
              type="button"
              class="rounded-md border border-destructive/40 px-2.5 py-1 text-xs text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-40"
              :disabled="busyId === item.id"
              @click="remove(item)"
            >
              {{ t("projects.delete") }}
            </button>
          </div>
        </div>
      </li>
    </ul>
  </div>
</template>

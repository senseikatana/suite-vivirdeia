<script setup lang="ts">
import { ref } from "vue";
import { translate } from "@/Shared/Translate";

interface WebhookItem {
  id: string;
  url: string;
  active: boolean;
  lastStatus: string | null;
  createdAt: string;
}

const props = withDefaults(
  defineProps<{ webhooks: WebhookItem[]; messages?: unknown }>(),
  { messages: undefined },
);

const t = (key: string) => translate(props.messages, key);
const locale =
  typeof document === "undefined"
    ? "es"
    : document.documentElement.lang || "es";
const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

const items = ref<WebhookItem[]>([...props.webhooks]);
const url = ref("");
const busy = ref(false);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);

async function create() {
  error.value = null;
  notice.value = null;

  const value = url.value.trim();
  if (!/^https?:\/\//i.test(value)) {
    error.value = t("webhooks.invalidUrl");
    return;
  }

  busy.value = true;
  try {
    const res = await fetch("/api/integrations/webhook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "create", url: value }),
    });
    const data = (await res.json().catch(() => null)) as {
      webhook?: WebhookItem;
      error?: string;
    } | null;
    if (!res.ok || !data?.webhook) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    items.value.unshift(data.webhook);
    url.value = "";
    notice.value = t("webhooks.created");
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

async function toggle(item: WebhookItem) {
  busy.value = true;
  error.value = null;
  try {
    const res = await fetch("/api/integrations/webhook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        action: "update",
        id: item.id,
        active: !item.active,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      webhook?: WebhookItem;
      error?: string;
    } | null;
    if (!res.ok || !data?.webhook) {
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    const index = items.value.findIndex((w) => w.id === item.id);
    if (index >= 0) items.value[index] = data.webhook;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

async function remove(item: WebhookItem) {
  if (!window.confirm(t("webhooks.confirmDelete"))) return;
  busy.value = true;
  error.value = null;
  try {
    const res = await fetch("/api/integrations/webhook", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ action: "delete", id: item.id }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(data?.error ?? `Error HTTP ${res.status}`);
    }
    items.value = items.value.filter((w) => w.id !== item.id);
    notice.value = t("webhooks.deleted");
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

const inputClass =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring";
</script>

<template>
  <div class="space-y-6">
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        {{ t("webhooks.new") }}
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        {{ t("webhooks.newHint") }}
      </p>
      <div class="mt-3 flex flex-wrap gap-2">
        <input
          v-model="url"
          type="url"
          :placeholder="t('webhooks.urlPlaceholder')"
          :class="inputClass"
          class="max-w-xl flex-1"
          @keyup.enter="create"
        />
        <button
          type="button"
          class="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="busy"
          @click="create"
        >
          {{ t("webhooks.add") }}
        </button>
      </div>

      <p
        v-if="error"
        class="mt-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
      >
        {{ error }}
      </p>
      <p
        v-else-if="notice"
        class="mt-3 rounded-lg border border-border bg-accent px-3 py-2 text-sm"
      >
        {{ notice }}
      </p>
    </section>

    <section class="overflow-hidden rounded-xl border border-border">
      <table class="w-full border-collapse text-sm">
        <thead>
          <tr class="border-b border-border bg-card text-left">
            <th
              class="px-4 py-2.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
            >
              {{ t("webhooks.url") }}
            </th>
            <th
              class="px-4 py-2.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
            >
              {{ t("webhooks.status") }}
            </th>
            <th
              class="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
            >
              {{ t("webhooks.actions") }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="items.length === 0">
            <td
              colspan="3"
              class="px-4 py-10 text-center text-sm text-muted-foreground"
            >
              {{ t("webhooks.empty") }}
            </td>
          </tr>
          <tr
            v-for="item in items"
            :key="item.id"
            class="border-b border-border last:border-0"
          >
            <td class="px-4 py-3">
              <p class="break-all font-medium">
                {{ item.url }}
              </p>
              <p
                class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
              >
                {{ dateFmt.format(new Date(item.createdAt)) }}
                <span v-if="item.lastStatus">
                  ·
                  {{
                    translate(messages, "webhooks.last", {
                      status: item.lastStatus,
                    })
                  }}
                </span>
              </p>
            </td>
            <td class="px-4 py-3">
              <span
                class="rounded-full border px-2 py-0.5 text-xs"
                :class="
                  item.active
                    ? 'border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                    : 'border-border text-muted-foreground'
                "
              >
                {{ item.active ? t("webhooks.active") : t("webhooks.paused") }}
              </span>
            </td>
            <td class="whitespace-nowrap px-4 py-3 text-right">
              <div class="inline-flex gap-1">
                <button
                  type="button"
                  class="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent disabled:opacity-40"
                  :disabled="busy"
                  @click="toggle(item)"
                >
                  {{
                    item.active ? t("webhooks.pause") : t("webhooks.activate")
                  }}
                </button>
                <button
                  type="button"
                  class="rounded-md border border-destructive/40 px-2.5 py-1 text-xs text-destructive hover:bg-destructive/10 disabled:opacity-40"
                  :disabled="busy"
                  @click="remove(item)"
                >
                  {{ t("webhooks.delete") }}
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
</template>

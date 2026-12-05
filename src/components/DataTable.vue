<script setup lang="ts">
import { reactive, ref } from "vue";
import type { DataColumn } from "@/lib/data-table";
import { translate } from "@/lib/translate";

const props = withDefaults(
  defineProps<{
    table: string;
    columns: DataColumn[];
    rows: Record<string, unknown>[];
    title: string;
    emptyLabel?: string;
    messages?: unknown;
    enumLabels?: Record<string, string>;
  }>(),
  { emptyLabel: undefined, messages: undefined, enumLabels: undefined },
);

const t = (key: string, params?: Record<string, string | number>) =>
  translate(props.messages, key, params);

function optionLabel(column: DataColumn, option: string): string {
  return column.labels?.[option] ?? props.enumLabels?.[option] ?? option;
}

const items = ref<Record<string, unknown>[]>([...props.rows]);
const editingId = ref<string | null>(null);
const draft = reactive<Record<string, string>>({});
const showCreate = ref(false);
const newRow = reactive<Record<string, string>>({});
const busy = ref(false);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);

function cellValue(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  return value == null ? "" : String(value);
}

function draftValue(key: string): string {
  return draft[key] ?? "";
}

function newValue(key: string): string {
  return newRow[key] ?? "";
}

function setDraft(key: string, event: Event) {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  draft[key] = target?.value ?? "";
}

function setNew(key: string, event: Event) {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
  newRow[key] = target?.value ?? "";
}

function resetCreate() {
  for (const column of props.columns) newRow[column.key] = "";
  showCreate.value = false;
}

function startCreate() {
  resetCreate();
  showCreate.value = true;
  error.value = null;
}

async function request(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  body?: unknown,
): Promise<Record<string, unknown>> {
  const res = await fetch(`/api/crm/${props.table}`, {
    method,
    headers: { "content-type": "application/json" },
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    throw new Error((data?.error as string) ?? `Error HTTP ${res.status}`);
  }
  return data ?? {};
}

function validate(values: Record<string, string>): string | null {
  for (const column of props.columns) {
    if (column.required && !values[column.key]?.trim()) {
      return t("common.requiredField", { field: column.label });
    }
  }
  return null;
}

async function submitCreate() {
  const invalid = validate(newRow);
  if (invalid) {
    error.value = invalid;
    return;
  }
  busy.value = true;
  error.value = null;
  try {
    const data = await request("POST", { ...newRow });
    if (data.row) items.value.unshift(data.row as Record<string, unknown>);
    notice.value = t("common.recordCreated");
    resetCreate();
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

function startEdit(row: Record<string, unknown>) {
  editingId.value = String(row.id);
  for (const column of props.columns) {
    draft[column.key] = cellValue(row, column.key);
  }
  error.value = null;
  notice.value = null;
}

function cancelEdit() {
  editingId.value = null;
}

async function submitEdit() {
  const id = editingId.value;
  if (!id) return;
  const invalid = validate(draft);
  if (invalid) {
    error.value = invalid;
    return;
  }
  busy.value = true;
  error.value = null;
  try {
    const data = await request("PATCH", { id, ...draft });
    const index = items.value.findIndex((item) => String(item.id) === id);
    if (index >= 0 && data.row) {
      items.value[index] = data.row as Record<string, unknown>;
    }
    notice.value = t("common.recordUpdated");
    editingId.value = null;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

async function removeRow(row: Record<string, unknown>) {
  const id = String(row.id);
  if (!window.confirm(t("common.confirmDeleteRecord"))) {
    return;
  }
  busy.value = true;
  error.value = null;
  try {
    await request("DELETE", { id });
    items.value = items.value.filter((item) => String(item.id) !== id);
    notice.value = t("common.recordDeleted");
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    busy.value = false;
  }
}

const inputClass =
  "w-full min-w-[8rem] rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-2 focus:ring-ring";
</script>

<template>
  <section class="space-y-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 class="text-2xl font-semibold tracking-tight">
          {{ title }}
        </h1>
        <p class="text-sm text-muted-foreground">
          {{ items.length }}
          {{
            items.length === 1
              ? t("common.records")
              : t("common.recordsPlural")
          }}
        </p>
      </div>
      <button
        type="button"
        class="rounded-md bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        @click="showCreate ? resetCreate() : startCreate()"
      >
        {{ showCreate ? t("common.cancel") : t("common.addRecord") }}
      </button>
    </header>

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

    <!-- Formulario de creación -->
    <div
      v-if="showCreate"
      class="rounded-xl border border-border bg-card p-4"
    >
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label
          v-for="column in columns"
          :key="column.key"
          class="block text-sm"
        >
          <span class="mb-1 block text-xs font-medium text-muted-foreground">{{ column.label }}
            <span
              v-if="column.required"
              class="text-destructive"
            >*</span></span>
          <select
            v-if="column.type === 'select'"
            :value="newValue(column.key)"
            :class="inputClass"
            @change="setNew(column.key, $event)"
          >
            <option value="">—</option>
            <option
              v-for="option in column.options ?? []"
              :key="option"
              :value="option"
            >
              {{ optionLabel(column, option) }}
            </option>
          </select>
          <textarea
            v-else-if="column.type === 'textarea'"
            :value="newValue(column.key)"
            rows="2"
            :class="inputClass"
            @input="setNew(column.key, $event)"
          />
          <input
            v-else
            :value="newValue(column.key)"
            type="text"
            :class="inputClass"
            @input="setNew(column.key, $event)"
          >
        </label>
      </div>
      <div class="mt-3 flex justify-end gap-2">
        <button
          type="button"
          class="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-accent"
          @click="resetCreate"
        >
          {{ t("common.cancel") }}
        </button>
        <button
          type="button"
          class="rounded-md bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground disabled:opacity-40"
          :disabled="busy"
          @click="submitCreate"
        >
          {{ busy ? t("common.saving") : t("common.create") }}
        </button>
      </div>
    </div>

    <!-- Tabla -->
    <div class="overflow-hidden rounded-xl border border-border">
      <div class="overflow-x-auto">
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr class="border-b border-border bg-card text-left">
              <th
                v-for="column in columns"
                :key="column.key"
                class="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                {{ column.label }}
              </th>
              <th
                class="whitespace-nowrap px-3 py-2.5 text-right font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                {{ t("common.actions") }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="items.length === 0">
              <td
                :colspan="columns.length + 1"
                class="px-3 py-10 text-center text-sm text-muted-foreground"
              >
                {{ emptyLabel ?? t("common.noRecords") }}
              </td>
            </tr>
            <tr
              v-for="row in items"
              :key="String(row.id)"
              class="border-b border-border last:border-0"
            >
              <td
                v-for="column in columns"
                :key="column.key"
                class="px-3 py-2 align-top"
              >
                <template v-if="editingId === String(row.id)">
                  <select
                    v-if="column.type === 'select'"
                    :value="draftValue(column.key)"
                    :class="inputClass"
                    @change="setDraft(column.key, $event)"
                  >
                    <option value="">
                      —
                    </option>
                    <option
                      v-for="option in column.options ?? []"
                      :key="option"
                      :value="option"
                    >
                      {{ optionLabel(column, option) }}
                    </option>
                  </select>
                  <textarea
                    v-else-if="column.type === 'textarea'"
                    :value="draftValue(column.key)"
                    rows="2"
                    :class="inputClass"
                    @input="setDraft(column.key, $event)"
                  />
                  <input
                    v-else
                    :value="draftValue(column.key)"
                    type="text"
                    :class="inputClass"
                    @input="setDraft(column.key, $event)"
                  >
                </template>
                <span
                  v-else
                  class="block max-w-[22rem] truncate"
                >
                  {{ cellValue(row, column.key) || "—" }}
                </span>
              </td>
              <td class="whitespace-nowrap px-3 py-2 text-right">
                <div
                  v-if="editingId === String(row.id)"
                  class="inline-flex gap-1"
                >
                  <button
                    type="button"
                    class="rounded-md bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-40"
                    :disabled="busy"
                    @click="submitEdit"
                  >
                    {{ t("common.save") }}
                  </button>
                  <button
                    type="button"
                    class="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                    @click="cancelEdit"
                  >
                    {{ t("common.cancel") }}
                  </button>
                </div>
                <div
                  v-else
                  class="inline-flex gap-1"
                >
                  <button
                    type="button"
                    class="rounded-md border border-border px-2.5 py-1 text-xs hover:bg-accent"
                    @click="startEdit(row)"
                  >
                    {{ t("common.edit") }}
                  </button>
                  <button
                    type="button"
                    class="rounded-md border border-destructive/40 px-2.5 py-1 text-xs text-destructive hover:bg-destructive/10"
                    :disabled="busy"
                    @click="removeRow(row)"
                  >
                    {{ t("common.delete") }}
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

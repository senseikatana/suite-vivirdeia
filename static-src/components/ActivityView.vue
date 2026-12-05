<script setup lang="ts">
import { computed } from "vue";
import { activityCount, listActivity } from "../lib/local-data";
import type { LocalUser } from "../lib/local-auth";

const props = defineProps<{ user: LocalUser; page: number }>();

const PAGE_SIZE = 20;
const total = activityCount(props.user.id);
const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
const page = Math.min(Math.max(props.page, 1), totalPages);
const items = listActivity(props.user.id, {
  limit: PAGE_SIZE,
  offset: (page - 1) * PAGE_SIZE,
});

const dateFmt = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "medium",
  timeStyle: "short",
});

const prevHref = computed(() =>
  page > 1 ? `/mi-actividad?page=${page - 1}` : "",
);
const nextHref = computed(() =>
  page < totalPages ? `/mi-actividad?page=${page + 1}` : "",
);
</script>

<template>
  <div class="space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p
          class="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground"
        >
          Historial local
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">
          Mi actividad
        </h1>
        <p class="mt-1 text-sm text-muted-foreground">
          {{ total }} ejecución{{ total === 1 ? "" : "es" }} registrada{{
            total === 1 ? "" : "s"
          }}.
        </p>
      </div>
      <a
        href="/tools/catalog"
        class="rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
      >
        Ejecutar una herramienta
      </a>
    </header>

    <div class="overflow-hidden rounded-xl border border-border">
      <div class="overflow-x-auto">
        <table class="w-full border-collapse text-sm">
          <thead>
            <tr class="border-b border-border bg-card text-left">
              <th
                class="px-4 py-2.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                Herramienta
              </th>
              <th
                class="px-4 py-2.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                Resultado
              </th>
              <th
                class="whitespace-nowrap px-4 py-2.5 text-right font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                Fecha
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="items.length === 0">
              <td
                colspan="3"
                class="px-4 py-12 text-center text-sm text-muted-foreground"
              >
                Aún no hay actividad. Ejecuta tu primera herramienta.
              </td>
            </tr>
            <tr
              v-for="item in items"
              :key="item.id"
              class="border-b border-border last:border-0"
            >
              <td class="px-4 py-3">
                <a
                  :href="`/tools/${item.toolSlug}`"
                  class="font-medium underline-offset-4 hover:underline"
                >
                  {{ item.toolTitle }}
                </a>
                <p
                  class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
                >
                  {{ item.toolSlug }}
                </p>
              </td>
              <td class="max-w-md px-4 py-3 text-sm text-muted-foreground">
                <span class="line-clamp-2">
                  {{ item.summary ?? "Ejecución completada" }}
                </span>
              </td>
              <td
                class="whitespace-nowrap px-4 py-3 text-right text-xs text-muted-foreground"
              >
                {{ dateFmt.format(new Date(item.createdAt)) }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <nav
      v-if="totalPages > 1"
      class="flex items-center justify-between gap-3"
    >
      <a
        :href="prevHref || undefined"
        class="rounded-md border border-border px-3 py-1.5 text-sm"
        :class="
          page <= 1 ? 'pointer-events-none opacity-40' : 'hover:bg-accent'
        "
      >
        ← Anterior
      </a>
      <span class="text-xs text-muted-foreground">
        Página {{ page }} de {{ totalPages }}
      </span>
      <a
        :href="nextHref || undefined"
        class="rounded-md border border-border px-3 py-1.5 text-sm"
        :class="
          page >= totalPages ? 'pointer-events-none opacity-40' : 'hover:bg-accent'
        "
      >
        Siguiente →
      </a>
    </nav>
  </div>
</template>

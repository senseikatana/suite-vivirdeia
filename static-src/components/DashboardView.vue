<script setup lang="ts">
import AssistantChat from "@/components/AssistantChat.vue";
import type { ToolDefinition } from "@shared/types";
import { getLocalStats, listProjects } from "../lib/local-data";
import type { LocalUser } from "../lib/local-auth";

const props = defineProps<{
  user: LocalUser;
  tools: ToolDefinition[];
}>();

const stats = getLocalStats(props.user.id, props.tools.length);
const saved = listProjects(props.user.id, { limit: 5 });
const categories = [...new Set(props.tools.map((tool) => tool.category))];

const cards = [
  {
    label: "Herramientas",
    value: stats.tools,
    hint: "disponibles",
    href: "/tools/catalog",
  },
  {
    label: "Proyectos",
    value: stats.projects,
    hint: "consultas guardadas",
    href: "/projects",
  },
  {
    label: "Clientes",
    value: stats.clients,
    hint: "en tu CRM",
    href: "/clients",
  },
  {
    label: "Campañas",
    value: stats.campaigns,
    hint: "creadas",
    href: "/campaigns",
  },
];

const dateFmt = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" });

function kindLabel(kind: string): string {
  return kind === "prompt"
    ? "Prompt"
    : kind === "json"
      ? "JSON"
      : kind === "score"
        ? "Score"
        : "Texto";
}
</script>

<template>
  <div class="space-y-8">
    <!-- Hero -->
    <section
      class="overflow-hidden rounded-2xl border border-border bg-card p-6 lg:p-8"
    >
      <p
        class="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground"
      >
        Suite de productividad · modo local
      </p>
      <h1 class="mt-2 text-3xl font-semibold tracking-tight lg:text-4xl">
        Tu centro de mando
      </h1>
      <p class="mt-2 max-w-2xl text-sm text-muted-foreground lg:text-base">
        {{ tools.length }} herramientas de IA, CRM y proyectos en un solo lugar.
        Todo se guarda en este navegador: puedes consultarlo, copiarlo o
        repetirlo cuando quieras.
      </p>
      <div class="mt-5 flex flex-wrap gap-2">
        <a
          href="/tools/catalog"
          class="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
        >
          Explorar herramientas
        </a>
        <a
          href="/projects"
          class="rounded-md border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-accent"
        >
          Mis proyectos
        </a>
      </div>
    </section>

    <!-- Stats -->
    <section class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <a
        v-for="card in cards"
        :key="card.label"
        :href="card.href"
        class="group rounded-xl border border-border bg-card p-4 transition-colors hover:bg-accent/40"
      >
        <p
          class="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground"
        >
          {{ card.label }}
        </p>
        <p class="mt-2 text-3xl font-semibold tabular-nums">
          {{ card.value }}
        </p>
        <p class="mt-0.5 text-xs text-muted-foreground">
          {{ card.hint }}
        </p>
      </a>
    </section>

    <!-- Asistente -->
    <section class="space-y-3">
      <div class="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 class="text-lg font-semibold tracking-tight">
            Asistente
          </h2>
          <p class="text-xs text-muted-foreground">
            Poca información basta. Pega una URL y la lee para guiar el
            rediseño.
          </p>
        </div>
        <a
          href="/assistant"
          class="text-xs text-muted-foreground hover:text-foreground"
        >
          Abrir completo →
        </a>
      </div>
      <AssistantChat compact />
    </section>

    <div class="grid gap-6 lg:grid-cols-3">
      <!-- Herramientas -->
      <section class="lg:col-span-2">
        <div class="mb-3 flex items-end justify-between">
          <h2 class="text-lg font-semibold tracking-tight">
            Herramientas
          </h2>
          <a
            href="/tools/catalog"
            class="text-xs text-muted-foreground hover:text-foreground"
          >
            Ver todas →
          </a>
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <a
            v-for="tool in tools.slice(0, 6)"
            :key="tool.slug"
            :href="`/tools/${tool.slug}`"
            class="group flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/20 hover:bg-accent/40"
          >
            <div class="flex items-center gap-2">
              <span
                class="text-lg"
                aria-hidden="true"
              >{{ tool.icon }}</span>
              <span
                class="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground"
              >
                {{ tool.category }}
              </span>
            </div>
            <h3 class="mt-2 font-medium leading-snug">
              {{ tool.title }}
            </h3>
            <p class="mt-1 line-clamp-2 flex-1 text-xs text-muted-foreground">
              {{ tool.description }}
            </p>
            <span
              class="mt-3 text-xs font-medium text-foreground/70 group-hover:text-foreground"
            >
              Abrir →
            </span>
          </a>
        </div>
      </section>

      <!-- Proyectos guardados -->
      <section>
        <div class="mb-3 flex items-end justify-between">
          <h2 class="text-lg font-semibold tracking-tight">
            Guardados
          </h2>
          <a
            href="/projects"
            class="text-xs text-muted-foreground hover:text-foreground"
          >
            Ver todos →
          </a>
        </div>
        <div class="rounded-xl border border-border bg-card">
          <div
            v-if="saved.length === 0"
            class="px-4 py-8 text-center text-sm text-muted-foreground"
          >
            Aún no has guardado proyectos. Ejecuta una herramienta y aparecerá
            aquí.
          </div>
          <ul
            v-else
            class="divide-y divide-border"
          >
            <li
              v-for="item in saved"
              :key="item.id"
              class="px-4 py-3"
            >
              <a
                :href="`/projects/${item.id}`"
                class="block"
              >
                <div class="flex items-start justify-between gap-2">
                  <p class="line-clamp-1 text-sm font-medium leading-snug">
                    {{ item.title }}
                  </p>
                  <span
                    class="shrink-0 rounded-full border border-border px-1.5 py-0.5 font-mono text-[10px] uppercase text-muted-foreground"
                  >
                    {{ kindLabel(item.kind) }}
                  </span>
                </div>
                <p class="mt-0.5 truncate text-xs text-muted-foreground">
                  {{ item.toolTitle }}
                </p>
                <p class="mt-0.5 text-[11px] text-muted-foreground">
                  {{ dateFmt.format(new Date(item.createdAt)) }}
                  {{ item.score !== null ? ` · ${item.score}/100` : "" }}
                </p>
              </a>
            </li>
          </ul>
          <div class="border-t border-border px-4 py-2.5">
            <a
              href="/mi-actividad"
              class="text-xs text-muted-foreground hover:text-foreground"
            >Ver actividad →</a>
          </div>
        </div>
      </section>
    </div>

    <!-- Categorías -->
    <section>
      <h2 class="mb-3 text-lg font-semibold tracking-tight">
        Categorías
      </h2>
      <div class="flex flex-wrap gap-2">
        <a
          v-for="cat in categories"
          :key="cat"
          :href="`/tools/catalog#${encodeURIComponent(cat)}`"
          class="rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          {{ cat }}
        </a>
      </div>
    </section>
  </div>
</template>

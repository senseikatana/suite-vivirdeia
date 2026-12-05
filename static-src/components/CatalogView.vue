<script setup lang="ts">
import { computed } from "vue";
import type { ToolDefinition } from "@shared/types";

const props = defineProps<{ tools: ToolDefinition[] }>();

const grouped = computed(() => {
  const acc: Record<string, ToolDefinition[]> = {};
  for (const tool of props.tools) (acc[tool.category] ??= []).push(tool);
  return acc;
});
</script>

<template>
  <div class="space-y-8">
    <header class="space-y-2">
      <p
        class="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground"
      >
        Catálogo
      </p>
      <h1 class="text-3xl font-semibold tracking-tight">
        Todas las herramientas
      </h1>
      <p class="max-w-2xl text-sm text-muted-foreground">
        {{ tools.length }} herramientas organizadas por categoría. Cada una abre
        un asistente guiado que recoge el contexto necesario antes de generar.
      </p>
    </header>

    <section
      v-for="(items, category) in grouped"
      :id="category"
      :key="category"
      class="scroll-mt-24 space-y-3"
    >
      <div class="flex items-center gap-3">
        <h2 class="text-lg font-semibold capitalize tracking-tight">
          {{ category }}
        </h2>
        <span
          class="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
        >
          {{ items.length }}
        </span>
      </div>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <a
          v-for="tool in items"
          :key="tool.slug"
          :href="`/tools/${tool.slug}`"
          class="group flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/20 hover:bg-accent/40"
        >
          <div class="flex items-center justify-between">
            <span
              class="text-xl"
              aria-hidden="true"
            >{{ tool.icon }}</span>
            <span
              class="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
            >
              {{ tool.output === "json" ? "json" : "texto" }}
            </span>
          </div>
          <h3 class="mt-3 font-medium leading-snug">
            {{ tool.title }}
          </h3>
          <p class="mt-1 line-clamp-3 flex-1 text-xs text-muted-foreground">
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
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import Wizard from "@/components/Wizard.vue";
import type { ToolDefinition } from "@shared/types";

const props = defineProps<{
  tool: ToolDefinition;
  tools: ToolDefinition[];
}>();

const related = computed(() =>
  props.tools
    .filter(
      (item) =>
        item.category === props.tool.category && item.slug !== props.tool.slug,
    )
    .slice(0, 4),
);
</script>

<template>
  <div class="grid gap-8 lg:grid-cols-[minmax(0,1fr)_16rem]">
    <div>
      <Wizard :tool="tool" />
    </div>

    <aside class="space-y-4">
      <div class="rounded-xl border border-border bg-card p-4">
        <p
          class="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          Detalles
        </p>
        <dl class="mt-2 space-y-2 text-sm">
          <div class="flex items-center justify-between gap-2">
            <dt class="text-muted-foreground">
              Categoría
            </dt>
            <dd class="font-medium capitalize">
              {{ tool.category }}
            </dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-muted-foreground">
              Pasos
            </dt>
            <dd class="tabular-nums">
              {{ tool.questions.length }}
            </dd>
          </div>
          <div class="flex items-center justify-between gap-2">
            <dt class="text-muted-foreground">
              Salida
            </dt>
            <dd>{{ tool.output === "json" ? "JSON" : "Texto" }}</dd>
          </div>
        </dl>
      </div>

      <div
        v-if="related.length > 0"
        class="rounded-xl border border-border bg-card p-4"
      >
        <p
          class="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          Relacionadas
        </p>
        <ul class="mt-2 space-y-1">
          <li
            v-for="item in related"
            :key="item.slug"
          >
            <a
              :href="`/tools/${item.slug}`"
              class="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <span aria-hidden="true">{{ item.icon }}</span>
              <span class="truncate">{{ item.title }}</span>
            </a>
          </li>
        </ul>
      </div>

      <a
        href="/tools/catalog"
        class="block rounded-xl border border-border bg-card p-3 text-center text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        ← Volver al catálogo
      </a>
    </aside>
  </div>
</template>

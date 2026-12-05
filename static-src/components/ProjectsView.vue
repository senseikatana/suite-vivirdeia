<script setup lang="ts">
import ProjectsBrowser from "@/components/ProjectsBrowser.vue";
import type { ToolDefinition } from "@shared/types";
import { listProjects } from "../lib/local-data";
import type { LocalUser } from "../lib/local-auth";

const props = defineProps<{
  user: LocalUser;
  tools: ToolDefinition[];
}>();

const projects = listProjects(props.user.id, { limit: 200 });
const filters = props.tools.map((tool) => ({
  slug: tool.slug,
  title: tool.title,
}));
if (projects.some((project) => project.toolSlug === "assistant")) {
  filters.push({ slug: "assistant", title: "Asistente IA" });
}
</script>

<template>
  <div class="space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p
          class="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground"
        >
          Consultas guardadas
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">
          Proyectos
        </h1>
        <p class="mt-1 max-w-2xl text-sm text-muted-foreground">
          Cada ejecución se guarda automáticamente: prompts, análisis y scores
          listos para consultar o copiar en otra herramienta. Se almacenan en
          este navegador.
        </p>
      </div>
      <a
        href="/tools/catalog"
        class="rounded-md bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
      >
        Nuevo proyecto
      </a>
    </header>

    <ProjectsBrowser
      :projects="projects"
      :tools="filters"
    />
  </div>
</template>

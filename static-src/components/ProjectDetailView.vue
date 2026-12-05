<script setup lang="ts">
import CopyButton from "@/components/CopyButton.vue";
import { getProject } from "../lib/local-data";
import type { LocalUser } from "../lib/local-auth";

const props = defineProps<{ user: LocalUser; id: string }>();

const project = getProject(props.user.id, props.id);

const body = project
  ? (project.prompt ??
    (project.resultJson !== null && project.resultJson !== undefined
      ? JSON.stringify(project.resultJson, null, 2)
      : JSON.stringify(project.answers ?? {}, null, 2)))
  : "";

const answers =
  project?.answers && typeof project.answers === "object"
    ? Object.entries(project.answers as Record<string, unknown>).filter(
        ([key]) => key !== "messages",
      )
    : [];

const result =
  project?.resultJson && typeof project.resultJson === "object"
    ? (project.resultJson as Record<string, unknown>)
    : null;

function readList(key: string): string[] {
  const value = result?.[key];
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

const guidance = {
  suggestions: readList("suggestions"),
  questions: readList("questions"),
  risks: readList("risks"),
};
const hasGuidance =
  guidance.suggestions.length > 0 ||
  guidance.questions.length > 0 ||
  guidance.risks.length > 0;

const dateFmt = new Intl.DateTimeFormat("es-ES", {
  dateStyle: "long",
  timeStyle: "short",
});

function renderValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.join(", ") || "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
</script>

<template>
  <div
    v-if="!project"
    class="space-y-4 rounded-xl border border-border bg-card p-10 text-center"
  >
    <p class="text-sm text-muted-foreground">
      Este proyecto no existe o se ha borrado de este navegador.
    </p>
    <a
      href="/projects"
      class="inline-block rounded-md bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground"
    >
      ← Volver a proyectos
    </a>
  </div>

  <div
    v-else
    class="space-y-6"
  >
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="min-w-0">
        <a
          href="/projects"
          class="text-xs text-muted-foreground hover:text-foreground"
        >
          ← Proyectos
        </a>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <span
            class="rounded-full border border-border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
          >
            {{ project.kind }}
          </span>
          <a
            :href="`/tools/${project.toolSlug}`"
            class="font-mono text-[10px] uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            {{ project.toolTitle }}
          </a>
          <span
            v-if="project.score !== null"
            class="text-xs font-semibold tabular-nums"
          >
            {{ project.score }}/100
          </span>
        </div>
        <h1 class="mt-1 text-3xl font-semibold tracking-tight">
          {{ project.title }}
        </h1>
        <p class="mt-1 text-xs text-muted-foreground">
          Guardado el {{ dateFmt.format(new Date(project.createdAt)) }}
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <CopyButton
          :text="body"
          label="Copiar todo"
        />
        <a
          :href="`/tools/${project.toolSlug}`"
          class="rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
        >
          Repetir en {{ project.toolTitle }}
        </a>
      </div>
    </div>

    <div class="overflow-hidden rounded-xl border border-border bg-card">
      <div
        class="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5"
      >
        <span
          class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          {{ project.prompt ? "prompt" : "resultado" }}
        </span>
        <CopyButton
          :text="body"
          label="Copiar"
        />
      </div>
      <pre
        class="max-h-[65vh] overflow-auto whitespace-pre-wrap break-words p-4 text-sm leading-relaxed"
      >{{ body }}</pre>
    </div>

    <div
      v-if="hasGuidance"
      class="grid gap-3 md:grid-cols-3"
    >
      <div
        v-if="guidance.suggestions.length > 0"
        class="rounded-xl border border-border bg-card p-4"
      >
        <p
          class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          ✦ sugerencias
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
      <div
        v-if="guidance.questions.length > 0"
        class="rounded-xl border border-border bg-card p-4"
      >
        <p
          class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          ? preguntas clave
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
      <div
        v-if="guidance.risks.length > 0"
        class="rounded-xl border border-border bg-card p-4"
      >
        <p
          class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          ⚠ riesgos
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

    <div
      v-if="answers.length > 0"
      class="rounded-xl border border-border bg-card"
    >
      <div class="border-b border-border px-4 py-2.5">
        <span
          class="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground"
        >
          contexto de entrada
        </span>
      </div>
      <dl class="divide-y divide-border">
        <div
          v-for="[key, value] in answers"
          :key="key"
          class="grid gap-1 px-4 py-2.5 sm:grid-cols-3 sm:gap-4"
        >
          <dt
            class="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
          >
            {{ key }}
          </dt>
          <dd class="whitespace-pre-wrap break-words text-sm sm:col-span-2">
            {{ renderValue(value) }}
          </dd>
        </div>
      </dl>
    </div>
  </div>
</template>

<script setup lang="ts">
import AssistantChat from "@/components/AssistantChat.vue";
import { getAIConfig } from "../lib/ai-config";
import { getBrowserProjectContext } from "../lib/browser-context";

const ai = getAIConfig();
const project = getBrowserProjectContext();

// En una página HTTPS el navegador bloquea `fetch` a un Ollama HTTP
// (contenido mixto). El aviso evita que parezca un fallo del modelo.
const mixedContent =
  typeof location !== "undefined" &&
  location.protocol === "https:" &&
  ai.provider === "ollama" &&
  ai.url.startsWith("http://");
</script>

<template>
  <div class="space-y-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p
          class="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground"
        >
          Copiloto
        </p>
        <h1 class="text-3xl font-semibold tracking-tight">
          Asistente IA
        </h1>
        <p class="mt-1 max-w-2xl text-sm text-muted-foreground">
          Trabaja con muy poca información: propone supuestos, te guía paso a
          paso y lee las URLs que pegues para ayudarte a rediseñar una web o app
          existente.
        </p>
      </div>
      <div
        class="rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
      >
        <p>
          <span class="font-medium text-foreground">Motor:</span>
          {{ ai.provider }} · {{ ai.model }}
        </p>
        <p class="mt-0.5">
          <span class="font-medium text-foreground">Contexto:</span>
          {{
            project.files.length > 0
              ? project.files.map((file) => file.name).join(", ")
              : "sin AGENTS.md/README.md"
          }}
        </p>
      </div>
    </header>

    <p
      v-if="mixedContent"
      class="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:text-amber-400"
    >
      <strong class="font-semibold">Aviso:</strong>
      esta página es HTTPS y tu Ollama es HTTP, así que el navegador bloqueará
      la conexión. Expón Ollama con un túnel HTTPS (por ejemplo
      <code class="font-mono">cloudflared</code>) y pega esa URL en Ajustes, o
      usa un proveedor en la nube (Groq/OpenAI).
    </p>

    <AssistantChat />
  </div>
</template>

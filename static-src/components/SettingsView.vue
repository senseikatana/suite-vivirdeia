<script setup lang="ts">
import { onMounted, ref } from "vue";
import type { AIProvider } from "@shared/types";
import { getStoredTheme, setTheme, type Theme } from "@/lib/theme";
import {
  DEFAULT_AI,
  PROVIDER_MODELS,
  getAIConfig,
  setAIConfig,
  type AIConfig,
} from "../lib/ai-config";
import { wipeUserData, type LocalUser } from "../lib/local-auth";
import { listActivity, listCrm, listProjects } from "../lib/local-data";

const props = defineProps<{ user: LocalUser }>();
const emit = defineEmits<{ updated: [user: LocalUser] }>();

const theme = ref<Theme>("system");
const name = ref(props.user.name);
const saving = ref(false);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);

const ai = ref<AIConfig>(getAIConfig());
const aiSaved = ref<string | null>(null);

const themes: { value: Theme; label: string; hint: string; icon: string }[] = [
  { value: "light", label: "Claro", hint: "Fondo blanco", icon: "☀" },
  { value: "dark", label: "Oscuro", hint: "Fondo negro", icon: "☾" },
  { value: "system", label: "Sistema", hint: "Según tu dispositivo", icon: "◐" },
];

const providers: { value: AIProvider; label: string }[] = [
  { value: "ollama", label: "Ollama (local)" },
  { value: "openai", label: "OpenAI" },
  { value: "groq", label: "Groq" },
  { value: "anthropic", label: "Anthropic" },
];

onMounted(() => {
  theme.value = getStoredTheme();
});

function choose(value: Theme) {
  theme.value = value;
  setTheme(value);
}

function chooseProvider(value: string) {
  const provider = value as AIProvider;
  ai.value = {
    ...ai.value,
    provider,
    model: PROVIDER_MODELS[provider],
    url: provider === "ollama" ? ai.value.url || DEFAULT_AI.url : ai.value.url,
  };
  aiSaved.value = null;
}

function saveAI() {
  ai.value = setAIConfig({
    provider: ai.value.provider,
    url: ai.value.url,
    model: ai.value.model,
    apiKey: ai.value.apiKey,
  });
  aiSaved.value = "Motor de IA guardado en este navegador.";
}

async function saveProfile() {
  error.value = null;
  notice.value = null;

  const clean = name.value.trim();
  if (!clean) {
    error.value = "El nombre no puede estar vacío.";
    return;
  }
  if (clean === props.user.name) {
    notice.value = "No hay cambios que guardar.";
    return;
  }

  saving.value = true;
  try {
    const res = await fetch("/api/auth/update-user", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: clean }),
    });
    const data = (await res.json().catch(() => null)) as {
      message?: string;
      error?: string;
      user?: LocalUser;
    } | null;
    if (!res.ok) {
      throw new Error(
        data?.message ?? data?.error ?? `Error HTTP ${res.status}`,
      );
    }
    notice.value = "Perfil actualizado.";
    if (data?.user) emit("updated", data.user);
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    saving.value = false;
  }
}

function exportData() {
  const payload = {
    exportedAt: new Date().toISOString(),
    user: props.user,
    projects: listProjects(props.user.id, { limit: 10_000 }),
    clients: listCrm(props.user.id, "clients"),
    contacts: listCrm(props.user.id, "contacts"),
    campaigns: listCrm(props.user.id, "campaigns"),
    activity: listActivity(props.user.id, { limit: 10_000 }),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `mi-suite-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function wipeData() {
  if (
    !window.confirm(
      "¿Borrar todos tus proyectos, CRM y actividad de este navegador? La cuenta se mantiene.",
    )
  ) {
    return;
  }
  wipeUserData(props.user.id);
  window.location.href = "/";
}

const inputClass =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring";
</script>

<template>
  <div class="space-y-6">
    <!-- Apariencia -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        Apariencia
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        Elige el tema de la interfaz. Se guarda en este dispositivo.
      </p>
      <div class="mt-4 grid gap-2 sm:grid-cols-3">
        <button
          v-for="option in themes"
          :key="option.value"
          type="button"
          class="flex items-start gap-3 rounded-lg border px-3 py-3 text-left transition-colors"
          :class="
            theme === option.value
              ? 'border-foreground bg-accent'
              : 'border-border hover:bg-accent/60'
          "
          @click="choose(option.value)"
        >
          <span
            class="text-lg"
            aria-hidden="true"
          >{{ option.icon }}</span>
          <span>
            <span class="block text-sm font-medium">{{ option.label }}</span>
            <span class="block text-xs text-muted-foreground">{{ option.hint }}</span>
          </span>
        </button>
      </div>
    </section>

    <!-- Perfil -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        Perfil
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        Tu identidad en esta copia local de la suite.
      </p>

      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="mb-1 block text-xs font-medium text-muted-foreground">Nombre</span>
          <input
            v-model="name"
            type="text"
            :class="inputClass"
          >
        </label>
        <label class="block text-sm">
          <span class="mb-1 block text-xs font-medium text-muted-foreground">Email</span>
          <input
            :value="user.email"
            type="email"
            disabled
            :class="inputClass"
            class="opacity-60"
          >
        </label>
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

      <div class="mt-4 flex justify-end">
        <button
          type="button"
          class="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          :disabled="saving"
          @click="saveProfile"
        >
          {{ saving ? "Guardando…" : "Guardar cambios" }}
        </button>
      </div>
    </section>

    <!-- IA -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        Motor de IA
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        En estático no hay servidor: el navegador llama directamente al motor.
        Ollama debe aceptar CORS y, si esta web está en HTTPS, estar detrás de
        un endpoint HTTPS.
      </p>

      <div class="mt-4 grid gap-3 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="mb-1 block text-xs font-medium text-muted-foreground">Proveedor</span>
          <select
            :value="ai.provider"
            :class="inputClass"
            @change="chooseProvider(($event.target as HTMLSelectElement).value)"
          >
            <option
              v-for="provider in providers"
              :key="provider.value"
              :value="provider.value"
            >
              {{ provider.label }}
            </option>
          </select>
        </label>
        <label class="block text-sm">
          <span class="mb-1 block text-xs font-medium text-muted-foreground">Modelo</span>
          <input
            v-model="ai.model"
            type="text"
            :class="inputClass"
          >
        </label>
        <label
          v-if="ai.provider === 'ollama'"
          class="block text-sm sm:col-span-2"
        >
          <span class="mb-1 block text-xs font-medium text-muted-foreground">Endpoint de Ollama</span>
          <input
            v-model="ai.url"
            type="url"
            :class="inputClass"
            placeholder="http://localhost:11434"
          >
        </label>
        <label
          v-else
          class="block text-sm sm:col-span-2"
        >
          <span class="mb-1 block text-xs font-medium text-muted-foreground">API key (se guarda en este navegador)</span>
          <input
            v-model="ai.apiKey"
            type="password"
            :class="inputClass"
            autocomplete="off"
          >
        </label>
      </div>

      <p
        v-if="aiSaved"
        class="mt-3 rounded-lg border border-border bg-accent px-3 py-2 text-sm"
      >
        {{ aiSaved }}
      </p>

      <div class="mt-4 flex justify-end">
        <button
          type="button"
          class="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
          @click="saveAI"
        >
          Guardar motor
        </button>
      </div>
    </section>

    <!-- Datos -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        Datos locales
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        Proyectos, CRM y actividad viven en este navegador. Puedes exportarlos
        como JSON o borrarlos.
      </p>
      <div class="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          class="rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
          @click="exportData"
        >
          Exportar JSON
        </button>
        <button
          type="button"
          class="rounded-md border border-destructive/40 px-3 py-1.5 text-sm text-destructive transition-colors hover:bg-destructive/10"
          @click="wipeData"
        >
          Borrar datos locales
        </button>
      </div>
      <p class="mt-3 text-xs text-muted-foreground">
        Modo estático: no hay webhooks ni base de datos remota. Los cambios se
        quedan en este dispositivo y no se sincronizan.
      </p>
    </section>
  </div>
</template>

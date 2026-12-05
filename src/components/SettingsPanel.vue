<script setup lang="ts">
import { onMounted, ref } from "vue";
import { getStoredTheme, setTheme, type Theme } from "@/lib/theme";

const props = defineProps<{
  user: { name: string; email: string };
  ai: { provider: string; model: string; url: string };
}>();

const theme = ref<Theme>("system");
const name = ref(props.user.name);
const saving = ref(false);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);

const themes: { value: Theme; label: string; hint: string; icon: string }[] = [
  { value: "light", label: "Claro", hint: "Fondo blanco", icon: "☀" },
  { value: "dark", label: "Oscuro", hint: "Fondo negro", icon: "☾" },
  { value: "system", label: "Sistema", hint: "Según tu dispositivo", icon: "◐" },
];

onMounted(() => {
  theme.value = getStoredTheme();
});

function choose(value: Theme) {
  theme.value = value;
  setTheme(value);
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
      credentials: "include",
      body: JSON.stringify({ name: clean }),
    });
    const data = (await res.json().catch(() => null)) as {
      message?: string;
      error?: string;
    } | null;
    if (!res.ok) {
      throw new Error(data?.message ?? data?.error ?? `Error HTTP ${res.status}`);
    }
    notice.value = "Perfil actualizado.";
    window.setTimeout(() => window.location.reload(), 600);
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    saving.value = false;
  }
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
        Tu identidad dentro de la suite.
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
        Configuración global de generación (definida en el servidor).
      </p>
      <dl class="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div class="rounded-lg border border-border px-3 py-2.5">
          <dt class="text-xs text-muted-foreground">
            Proveedor
          </dt>
          <dd class="mt-0.5 font-medium capitalize">
            {{ ai.provider }}
          </dd>
        </div>
        <div class="rounded-lg border border-border px-3 py-2.5">
          <dt class="text-xs text-muted-foreground">
            Modelo
          </dt>
          <dd class="mt-0.5 truncate font-medium">
            {{ ai.model }}
          </dd>
        </div>
        <div class="rounded-lg border border-border px-3 py-2.5">
          <dt class="text-xs text-muted-foreground">
            Endpoint
          </dt>
          <dd class="mt-0.5 truncate font-medium">
            {{ ai.url || "—" }}
          </dd>
        </div>
      </dl>
    </section>

    <!-- Conocimiento -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        Base de conocimiento
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        Documentos que el asistente usa como fuente: servicios, precios, tono,
        preguntas frecuentes o páginas importadas.
      </p>
      <a
        href="/settings/knowledge"
        class="mt-3 inline-block rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
      >
        Gestionar conocimiento
      </a>
    </section>

    <!-- Integraciones -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        Integraciones
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        Webhooks firmados para conectar la suite con otras herramientas.
      </p>
      <a
        href="/settings/webhooks"
        class="mt-3 inline-block rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
      >
        Gestionar webhooks
      </a>
    </section>
  </div>
</template>

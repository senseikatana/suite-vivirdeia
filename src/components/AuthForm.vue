<script setup lang="ts">
import { computed, reactive, ref } from "vue";

const props = defineProps<{ mode: "login" | "register" }>();

const form = reactive({ name: "", email: "", password: "" });
const error = ref<string | null>(null);
const loading = ref(false);

const isRegister = computed(() => props.mode === "register");

async function submit() {
  error.value = null;

  // Se lee en el cliente: durante el SSR `window` no existe.
  // Solo se aceptan rutas internas: `//evil.com`, `/\evil.com` o URLs
  // absolutas a otro origen se descartan.
  const next = new URLSearchParams(window.location.search).get("next");
  let target = "/";
  if (next) {
    try {
      const url = new URL(next, window.location.origin);
      if (url.origin === window.location.origin) {
        target = `${url.pathname}${url.search}${url.hash}`;
      }
    } catch {
      /* next inválido: se queda en "/" */
    }
  }

  if (!form.email.trim() || !form.password) {
    error.value = "Introduce tu email y contraseña.";
    return;
  }
  if (isRegister.value && !form.name.trim()) {
    error.value = "Introduce tu nombre.";
    return;
  }
  if (isRegister.value && form.password.length < 8) {
    error.value = "La contraseña debe tener al menos 8 caracteres.";
    return;
  }

  loading.value = true;
  try {
    const endpoint = isRegister.value
      ? "/api/auth/sign-up/email"
      : "/api/auth/sign-in/email";

    const body = isRegister.value
      ? { name: form.name.trim(), email: form.email.trim(), password: form.password }
      : { email: form.email.trim(), password: form.password };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });

    const data = (await res.json().catch(() => null)) as
      | { message?: string; error?: string }
      | null;

    if (!res.ok) {
      throw new Error(
        data?.message ?? data?.error ?? `Error HTTP ${res.status}`,
      );
    }

    window.location.href = target;
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <form
    class="space-y-4"
    @submit.prevent="submit"
  >
    <div v-if="isRegister">
      <label
        class="mb-1 block text-sm font-medium"
        for="name"
      >Nombre</label>
      <input
        id="name"
        v-model="form.name"
        type="text"
        autocomplete="name"
        class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        placeholder="Tu nombre"
      >
    </div>

    <div>
      <label
        class="mb-1 block text-sm font-medium"
        for="email"
      >Email</label>
      <input
        id="email"
        v-model="form.email"
        type="email"
        autocomplete="email"
        class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        placeholder="tu@email.com"
      >
    </div>

    <div>
      <label
        class="mb-1 block text-sm font-medium"
        for="password"
      >Contraseña</label>
      <input
        id="password"
        v-model="form.password"
        type="password"
        :autocomplete="isRegister ? 'new-password' : 'current-password'"
        class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        placeholder="••••••••"
      >
    </div>

    <p
      v-if="error"
      class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
    >
      {{ error }}
    </p>

    <button
      type="submit"
      :disabled="loading"
      class="w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      <span v-if="loading">Procesando…</span>
      <span v-else>{{ isRegister ? "Crear cuenta" : "Entrar" }}</span>
    </button>
  </form>
</template>

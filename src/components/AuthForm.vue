<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { translate } from "@/lib/translate";

const props = withDefaults(
  defineProps<{
    mode: "login" | "register";
    messages?: unknown;
    /** Destino tras autenticarse (URL limpia, ya localizada). */
    redirect?: string;
  }>(),
  { messages: undefined, redirect: "/" },
);

const t = (key: string) => translate(props.messages, key);

const form = reactive({ name: "", email: "", password: "" });
const error = ref<string | null>(null);
const loading = ref(false);

const isRegister = computed(() => props.mode === "register");

async function submit() {
  error.value = null;

  if (!form.email.trim() || !form.password) {
    error.value = t("auth.missingCredentials");
    return;
  }
  if (isRegister.value && !form.name.trim()) {
    error.value = t("auth.missingName");
    return;
  }
  if (isRegister.value && form.password.length < 8) {
    error.value = t("auth.shortPassword");
    return;
  }

  loading.value = true;
  try {
    const endpoint = isRegister.value
      ? "/api/auth/sign-up/email"
      : "/api/auth/sign-in/email";

    const body = isRegister.value
      ? {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
        }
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

    window.location.href = props.redirect;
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
      >{{ t("auth.name") }}</label>
      <input
        id="name"
        v-model="form.name"
        type="text"
        autocomplete="name"
        class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        :placeholder="t('auth.namePlaceholder')"
      >
    </div>

    <div>
      <label
        class="mb-1 block text-sm font-medium"
        for="email"
      >{{ t("auth.email") }}</label>
      <input
        id="email"
        v-model="form.email"
        type="email"
        autocomplete="email"
        class="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
        :placeholder="t('auth.emailPlaceholder')"
      >
    </div>

    <div>
      <label
        class="mb-1 block text-sm font-medium"
        for="password"
      >{{ t("auth.password") }}</label>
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
      <span v-if="loading">{{ t("common.processing") }}</span>
      <span v-else>{{
        isRegister ? t("auth.submitRegister") : t("auth.submitLogin")
      }}</span>
    </button>
  </form>
</template>

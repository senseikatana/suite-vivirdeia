<script setup lang="ts">
import { ref } from "vue";

const busy = ref(false);

async function signOut() {
  if (busy.value) return;
  busy.value = true;
  try {
    await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: "{}",
    });
  } catch {
    // Aunque falle, salimos de la app.
  } finally {
    window.location.href = "/login";
  }
}
</script>

<template>
  <button
    type="button"
    :disabled="busy"
    class="w-full rounded-md px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
    @click="signOut"
  >
    {{ busy ? "Saliendo…" : "Cerrar sesión" }}
  </button>
</template>

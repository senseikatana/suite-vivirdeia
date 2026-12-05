<script setup lang="ts">
import { onMounted, ref } from "vue";
import { getStoredTheme, setTheme, type Theme } from "@/lib/theme";

const mode = ref<Theme>("system");
const resolved = ref<"light" | "dark">("light");

function sync() {
  const root = document.documentElement;
  resolved.value = root.classList.contains("dark") ? "dark" : "light";
}

onMounted(() => {
  mode.value = getStoredTheme();
  sync();
});

function toggle() {
  const next: Theme = resolved.value === "dark" ? "light" : "dark";
  mode.value = next;
  setTheme(next);
  sync();
}
</script>

<template>
  <button
    type="button"
    :aria-label="resolved === 'dark' ? 'Activar modo claro' : 'Activar modo oscuro'"
    :title="resolved === 'dark' ? 'Modo claro' : 'Modo oscuro'"
    class="grid h-9 w-9 place-items-center rounded-md border border-border text-sm transition-colors hover:bg-accent"
    @click="toggle"
  >
    <span
      v-if="resolved === 'dark'"
      aria-hidden="true"
    >☀</span>
    <span
      v-else
      aria-hidden="true"
    >☾</span>
  </button>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useColorMode } from "@vueuse/core";
import { Moon, Sun } from "@lucide/vue";

/**
 * Isla Vue: alterna el tema claro/oscuro. `useColorMode` de VueUse aplica la
 * clase `.dark` a <html>, que es la que consume Tailwind v4 + shadcn-vue
 * (ver src/styles/global.css).
 *
 * El `hydrated` evita un flash de icono antes de hidratar la isla en cliente.
 */
const mode = useColorMode("light");
const hydrated = ref(false);
hydrated.value = true;
</script>

<template>
  <button
    v-if="hydrated"
    type="button"
    :aria-label="mode === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
    class="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-foreground transition-colors hover:bg-accent"
    @click="mode = mode === 'dark' ? 'light' : 'dark'"
  >
    <Moon
      v-if="mode === 'dark'"
      class="h-4 w-4"
    />
    <Sun
      v-else
      class="h-4 w-4"
    />
  </button>
</template>

<script setup lang="ts">
import { ref } from "vue";

const props = withDefaults(
  defineProps<{
    text: string;
    label?: string;
    copiedLabel?: string;
  }>(),
  { label: "Copiar", copiedLabel: "Copiado ✓" },
);

const copied = ref(false);
const failed = ref(false);

async function copy() {
  failed.value = false;
  try {
    await navigator.clipboard.writeText(props.text);
    copied.value = true;
    window.setTimeout(() => {
      copied.value = false;
    }, 1600);
  } catch {
    failed.value = true;
  }
}
</script>

<template>
  <button
    type="button"
    class="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent"
    @click="copy"
  >
    {{ failed ? "No se pudo copiar" : copied ? copiedLabel : label }}
  </button>
</template>

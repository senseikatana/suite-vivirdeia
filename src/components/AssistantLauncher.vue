<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { Sparkles, X } from "@lucide/vue";
import AssistantChat from "./AssistantChat.vue";
import { translate } from "@/Shared/Translate";

/**
 * Botón flotante del asistente. Se monta en el layout autenticado y abre un
 * panel con el chat, enviando la página actual como contexto.
 */
const props = withDefaults(
  defineProps<{
    messages?: unknown;
    base?: string;
    brand?: string;
    userName?: string;
  }>(),
  { messages: undefined, base: "", brand: "Mi Suite", userName: "" },
);

const t = (key: string, params?: Record<string, string | number>) =>
  translate(props.messages, key, params);
const lp = (path: string) => `${props.base}${path}`;

const open = ref(false);
const page = ref<{ path: string; title: string }>({ path: "/", title: "" });

function syncPage() {
  if (typeof window === "undefined") return;
  page.value = {
    path: window.location.pathname,
    title: document.title.replace(/\s*·\s*[^·]+$/, "").trim(),
  };
}

function toggle() {
  if (!open.value) syncPage();
  open.value = !open.value;
}

function close() {
  open.value = false;
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") close();
}

const onAssistantPage = computed(() =>
  /\/assistant(\/|$)/.test(page.value.path),
);

onMounted(() => {
  syncPage();
  window.addEventListener("keydown", onKeydown);
  document.addEventListener("astro:page-load", syncPage);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
  document.removeEventListener("astro:page-load", syncPage);
});
</script>

<template>
  <div v-if="!onAssistantPage">
    <button
      type="button"
      class="fixed bottom-5 right-5 z-50 flex h-11 items-center gap-2 rounded-full bg-primary px-4 text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      :aria-expanded="open"
      aria-controls="assistant-panel"
      :aria-label="open ? t('common.close') : t('assistant.askButton')"
      @click="toggle"
    >
      <X v-if="open" class="h-4 w-4" aria-hidden="true" />
      <Sparkles v-else class="h-4 w-4" aria-hidden="true" />
      <span class="text-sm font-medium">
        {{ open ? t("common.close") : t("assistant.askButton") }}
      </span>
    </button>

    <section
      v-if="open"
      id="assistant-panel"
      role="dialog"
      :aria-label="t('assistant.heading')"
      class="fixed inset-x-3 bottom-20 top-16 z-50 flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl sm:inset-auto sm:bottom-24 sm:right-5 sm:top-auto sm:max-h-[calc(100vh-8rem)] sm:w-[27rem]"
    >
      <header
        class="flex items-center justify-between gap-3 border-b border-border px-4 py-3"
      >
        <div class="flex items-center gap-2.5">
          <span
            class="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground"
          >
            <Sparkles class="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p class="text-sm font-semibold">
              {{ t("assistant.title") }}
            </p>
            <p class="text-[11px] text-muted-foreground">
              {{ t("assistant.pageContext") }}
            </p>
          </div>
        </div>
        <button
          type="button"
          class="grid h-8 w-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          :aria-label="t('common.close')"
          @click="close"
        >
          <X class="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      <div class="min-h-0 flex-1 overflow-hidden">
        <AssistantChat
          :page="page"
          floating
          :messages="messages"
          :base="base"
          :user-name="userName"
          class="h-full rounded-none border-0"
        />
      </div>

      <footer
        class="border-t border-border px-4 py-2 text-[11px] text-muted-foreground"
      >
        <a
          :href="lp('/settings/knowledge')"
          class="underline-offset-2 hover:text-foreground hover:underline"
        >
          {{ t("settings.manageKnowledge") }} →
        </a>
      </footer>
    </section>
  </div>
</template>

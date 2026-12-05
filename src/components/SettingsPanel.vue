<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Monitor, Moon, Sun } from "@lucide/vue";
import { getStoredTheme, setTheme, type Theme } from "@/Shared/Theme";
import { translate } from "@/Shared/Translate";

const props = defineProps<{
  user: { name: string; email: string };
  ai: { provider: string; model: string; url: string };
  messages?: unknown;
  knowledgePath?: string;
  webhooksPath?: string;
  teamPath?: string;
}>();

const t = (key: string, params?: Record<string, string | number>) =>
  translate(props.messages, key, params);

const theme = ref<Theme>("system");
const name = ref(props.user.name);
const saving = ref(false);
const error = ref<string | null>(null);
const notice = ref<string | null>(null);

const themes = [
  {
    value: "light" as const,
    label: t("theme.light"),
    hint: t("theme.lightHint"),
    icon: Sun,
  },
  {
    value: "dark" as const,
    label: t("theme.dark"),
    hint: t("theme.darkHint"),
    icon: Moon,
  },
  {
    value: "system" as const,
    label: t("theme.system"),
    hint: t("theme.systemHint"),
    icon: Monitor,
  },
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
    error.value = t("settings.nameEmpty");
    return;
  }
  if (clean === props.user.name) {
    notice.value = t("settings.noChanges");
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
      throw new Error(
        data?.message ?? data?.error ?? `Error HTTP ${res.status}`,
      );
    }
    notice.value = t("settings.profileUpdated");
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
        {{ t("settings.appearance") }}
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        {{ t("settings.appearanceHint") }}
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
          <component
            :is="option.icon"
            class="mt-0.5 h-5 w-5"
            aria-hidden="true"
          />
          <span>
            <span class="block text-sm font-medium">{{ option.label }}</span>
            <span class="block text-xs text-muted-foreground">{{
              option.hint
            }}</span>
          </span>
        </button>
      </div>
    </section>

    <!-- Perfil -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        {{ t("settings.profile") }}
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        {{ t("settings.profileHint") }}
      </p>

      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <label class="block text-sm">
          <span class="mb-1 block text-xs font-medium text-muted-foreground">{{
            t("settings.name")
          }}</span>
          <input v-model="name" type="text" :class="inputClass" />
        </label>
        <label class="block text-sm">
          <span class="mb-1 block text-xs font-medium text-muted-foreground">{{
            t("settings.email")
          }}</span>
          <input
            :value="user.email"
            type="email"
            disabled
            :class="inputClass"
            class="opacity-60"
          />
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
          {{ saving ? t("settings.saving") : t("settings.saveChanges") }}
        </button>
      </div>
    </section>

    <!-- IA -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        {{ t("settings.ai") }}
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        {{ t("settings.aiHint") }}
      </p>
      <dl class="mt-4 grid gap-3 text-sm sm:grid-cols-3">
        <div class="rounded-lg border border-border px-3 py-2.5">
          <dt class="text-xs text-muted-foreground">
            {{ t("settings.provider") }}
          </dt>
          <dd class="mt-0.5 font-medium capitalize">
            {{ ai.provider }}
          </dd>
        </div>
        <div class="rounded-lg border border-border px-3 py-2.5">
          <dt class="text-xs text-muted-foreground">
            {{ t("settings.model") }}
          </dt>
          <dd class="mt-0.5 truncate font-medium">
            {{ ai.model }}
          </dd>
        </div>
        <div class="rounded-lg border border-border px-3 py-2.5">
          <dt class="text-xs text-muted-foreground">
            {{ t("settings.endpoint") }}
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
        {{ t("settings.knowledge") }}
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        {{ t("settings.knowledgeHint") }}
      </p>
      <a
        :href="knowledgePath ?? '/settings/knowledge'"
        class="mt-3 inline-block rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
      >
        {{ t("settings.manageKnowledge") }}
      </a>
    </section>

    <!-- Equipo -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        {{ t("settings.team") }}
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        {{ t("settings.teamHint") }}
      </p>
      <a
        :href="teamPath ?? '/team'"
        class="mt-3 inline-block rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
      >
        {{ t("settings.manageTeam") }}
      </a>
    </section>

    <!-- Integraciones -->
    <section class="rounded-xl border border-border bg-card p-5">
      <h2 class="text-base font-semibold">
        {{ t("settings.integrations") }}
      </h2>
      <p class="mt-0.5 text-sm text-muted-foreground">
        {{ t("settings.integrationsHint") }}
      </p>
      <a
        :href="webhooksPath ?? '/settings/webhooks'"
        class="mt-3 inline-block rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
      >
        {{ t("settings.manageWebhooks") }}
      </a>
    </section>
  </div>
</template>

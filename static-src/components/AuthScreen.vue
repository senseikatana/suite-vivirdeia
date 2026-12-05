<script setup lang="ts">
import AuthForm from "@/components/AuthForm.vue";
import ThemeToggle from "@/components/ThemeToggle.vue";

defineProps<{ mode: "login" | "register" }>();
</script>

<template>
  <div class="grid min-h-screen lg:grid-cols-2">
    <!-- Panel de marca -->
    <div
      class="relative hidden flex-col justify-between overflow-hidden border-r border-border bg-card p-10 lg:flex"
    >
      <div class="flex items-center gap-2">
        <span
          class="grid h-9 w-9 place-items-center rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground"
        >S</span>
        <span class="text-sm font-semibold tracking-tight">Mi Suite</span>
      </div>

      <div class="max-w-sm">
        <p
          class="font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground"
        >
          Productividad con IA
        </p>
        <h2 class="mt-3 text-3xl font-semibold leading-tight tracking-tight">
          Un panel. Todas tus herramientas.
        </h2>
        <p class="mt-3 text-sm leading-relaxed text-muted-foreground">
          Estrategia, seguridad, rentabilidad, CRM y automatizaciones. Versión
          estática: tus datos viven en este navegador.
        </p>
      </div>

      <p class="text-xs text-muted-foreground">
        © {{ new Date().getFullYear() }} Mi Suite
      </p>
    </div>

    <!-- Formulario -->
    <div class="relative flex items-center justify-center p-6">
      <div class="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div class="w-full max-w-sm">
        <div class="mb-8 flex items-center gap-2 lg:hidden">
          <span
            class="grid h-9 w-9 place-items-center rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground"
          >S</span>
          <span class="text-sm font-semibold tracking-tight">Mi Suite</span>
        </div>

        <h1 class="text-2xl font-semibold tracking-tight">
          {{ mode === "register" ? "Crea tu cuenta" : "Bienvenido de nuevo" }}
        </h1>
        <p class="mt-1 text-sm text-muted-foreground">
          {{
            mode === "register"
              ? "Empieza gratis. Los datos se guardan solo en este navegador."
              : "Entra para acceder a tu panel y a tus herramientas."
          }}
        </p>

        <div class="mt-6">
          <AuthForm :mode="mode" />
        </div>

        <p class="mt-6 text-center text-sm text-muted-foreground">
          <template v-if="mode === 'register'">
            ¿Ya tienes cuenta?
            <a
              href="/login"
              class="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Entrar
            </a>
          </template>
          <template v-else>
            ¿No tienes cuenta?
            <a
              href="/register"
              class="font-medium text-foreground underline-offset-4 hover:underline"
            >
              Crear una
            </a>
          </template>
        </p>

        <p
          class="mt-6 rounded-lg border border-border bg-card px-3 py-2 text-[11px] leading-relaxed text-muted-foreground"
        >
          <strong class="font-medium text-foreground">Modo local:</strong>
          no hay servidor. Tu cuenta, proyectos y CRM se guardan en
          <code class="font-mono">localStorage</code>. Exporta o borra los datos
          desde Ajustes.
        </p>
      </div>
    </div>
  </div>
</template>

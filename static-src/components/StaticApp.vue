<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from "vue";
import ThemeToggle from "@/components/ThemeToggle.vue";
import SignOutButton from "@/components/SignOutButton.vue";
import { installFetchShim } from "../lib/api-shim";
import { getSessionUser, type LocalUser } from "../lib/local-auth";
import { listDefinitions } from "../lib/run-tool";
import AuthScreen from "./AuthScreen.vue";
import DashboardView from "./DashboardView.vue";
import AssistantView from "./AssistantView.vue";
import CatalogView from "./CatalogView.vue";
import ToolView from "./ToolView.vue";
import ProjectsView from "./ProjectsView.vue";
import ProjectDetailView from "./ProjectDetailView.vue";
import CrmView from "./CrmView.vue";
import ActivityView from "./ActivityView.vue";
import SettingsView from "./SettingsView.vue";

// El shim debe existir antes de que cualquier isla haga `fetch("/api/...")`.
installFetchShim();

const user = ref<LocalUser | null>(getSessionUser());
const path = ref(location.pathname);
const search = ref(location.search);

const tools = listDefinitions();

const grouped = computed(() => {
  const acc: Record<string, typeof tools> = {};
  for (const tool of tools) (acc[tool.category] ??= []).push(tool);
  return acc;
});

const nav = [
  { href: "/", label: "Dashboard", icon: "◧" },
  { href: "/assistant", label: "Asistente", icon: "✦" },
  { href: "/projects", label: "Proyectos", icon: "▤" },
  { href: "/clients", label: "Clientes", icon: "◉" },
  { href: "/contacts", label: "Contactos", icon: "◎" },
  { href: "/campaigns", label: "Campañas", icon: "◇" },
  { href: "/mi-actividad", label: "Mi actividad", icon: "≡" },
  { href: "/settings", label: "Ajustes", icon: "⚙" },
];

const isAuthRoute = computed(
  () => path.value === "/login" || path.value === "/register",
);

const projectId = computed(
  () => path.value.match(/^\/projects\/([^/]+)$/)?.[1] ?? "",
);
const toolSlug = computed(
  () => path.value.match(/^\/tools\/([^/]+)$/)?.[1] ?? "",
);
const currentTool = computed(() =>
  toolSlug.value && toolSlug.value !== "catalog"
    ? (tools.find((tool) => tool.slug === toolSlug.value) ?? null)
    : null,
);
const page = computed(() => {
  const value = Number(new URLSearchParams(search.value).get("page") ?? "1");
  return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 1;
});

type View =
  | "auth"
  | "dashboard"
  | "assistant"
  | "projects"
  | "project"
  | "catalog"
  | "tool"
  | "clients"
  | "contacts"
  | "campaigns"
  | "activity"
  | "settings"
  | "notfound";

const view = computed<View>(() => {
  if (!user.value || isAuthRoute.value) return "auth";
  if (path.value === "/") return "dashboard";
  if (path.value === "/assistant") return "assistant";
  if (path.value === "/projects") return "projects";
  if (projectId.value) return "project";
  if (path.value === "/tools/catalog") return "catalog";
  if (currentTool.value) return "tool";
  if (path.value === "/clients") return "clients";
  if (path.value === "/contacts") return "contacts";
  if (path.value === "/campaigns") return "campaigns";
  if (path.value === "/mi-actividad") return "activity";
  if (path.value === "/settings") return "settings";
  return "notfound";
});

const title = computed(() => {
  switch (view.value) {
    case "auth":
      return path.value === "/register" ? "Crear cuenta" : "Entrar";
    case "dashboard":
      return "Dashboard";
    case "assistant":
      return "Asistente";
    case "projects":
      return "Proyectos";
    case "project":
      return "Proyecto";
    case "catalog":
      return "Catálogo";
    case "tool":
      return currentTool.value?.title ?? "Herramienta";
    case "clients":
      return "Clientes";
    case "contacts":
      return "Contactos";
    case "campaigns":
      return "Campañas";
    case "activity":
      return "Mi actividad";
    case "settings":
      return "Ajustes";
    default:
      return "No encontrado";
  }
});

watchEffect(() => {
  document.title = `${title.value} · Mi Suite`;
});

function isActive(href: string): boolean {
  return href === "/"
    ? path.value === "/"
    : path.value === href || path.value.startsWith(`${href}/`);
}

function navigate(to: string, replace = false): void {
  const url = new URL(to, location.origin);
  if (replace) history.replaceState({}, "", url);
  else history.pushState({}, "", url);
  path.value = url.pathname;
  search.value = url.search;
  window.scrollTo({ top: 0 });
}

function onClick(event: MouseEvent): void {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }

  const element = event.target as Element | null;
  const anchor = element?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!anchor) return;
  if (anchor.target && anchor.target !== "_self") return;
  if (anchor.hasAttribute("download")) return;

  const href = anchor.getAttribute("href") ?? "";
  if (!href || href.startsWith("#")) return;

  let url: URL;
  try {
    url = new URL(href, location.origin);
  } catch {
    return;
  }
  if (url.origin !== location.origin) return;

  event.preventDefault();
  navigate(url.pathname + url.search + url.hash);
}

function onPopState(): void {
  path.value = location.pathname;
  search.value = location.search;
}

function onUserUpdated(updated: LocalUser): void {
  user.value = updated;
}

onMounted(() => {
  document.getElementById("boot")?.remove();
  document.addEventListener("click", onClick);
  window.addEventListener("popstate", onPopState);

  // Rutas protegidas: sin sesión local se va al login recordando el destino.
  if (!user.value && !isAuthRoute.value) {
    const next = path.value + search.value;
    navigate(`/login?next=${encodeURIComponent(next)}`, true);
  } else if (user.value && isAuthRoute.value) {
    navigate("/", true);
  }
});

onBeforeUnmount(() => {
  document.removeEventListener("click", onClick);
  window.removeEventListener("popstate", onPopState);
});
</script>

<template>
  <!-- Auth: sin shell -->
  <AuthScreen
    v-if="view === 'auth'"
    :mode="path === '/register' ? 'register' : 'login'"
  />

  <!-- App -->
  <div
    v-else
    class="flex min-h-screen"
  >
    <!-- Sidebar -->
    <aside
      class="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-border bg-card/40 lg:flex"
    >
      <div class="flex items-center gap-2 px-4 py-4">
        <a
          href="/"
          class="flex items-center gap-2"
        >
          <span
            class="grid h-8 w-8 place-items-center rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground"
          >S</span>
          <span class="text-sm font-semibold tracking-tight">Mi Suite</span>
        </a>
        <span
          class="ml-auto rounded-full border border-border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-muted-foreground"
        >
          local
        </span>
      </div>

      <nav class="flex-1 space-y-6 overflow-y-auto p-3">
        <div>
          <p
            class="px-3 pb-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
          >
            Panel
          </p>
          <ul class="space-y-0.5">
            <li
              v-for="item in nav"
              :key="item.href"
            >
              <a
                :href="item.href"
                class="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors"
                :class="
                  isActive(item.href)
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                "
              >
                <span
                  class="w-4 text-center opacity-70"
                  aria-hidden="true"
                >{{ item.icon }}</span>
                {{ item.label }}
              </a>
            </li>
          </ul>
        </div>

        <div
          v-for="(items, category) in grouped"
          :key="category"
        >
          <p
            class="px-3 pb-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground"
          >
            {{ category }}
          </p>
          <ul class="space-y-0.5">
            <li
              v-for="tool in items"
              :key="tool.slug"
            >
              <a
                :href="`/tools/${tool.slug}`"
                class="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors"
                :class="
                  isActive(`/tools/${tool.slug}`)
                    ? 'bg-accent font-medium text-accent-foreground'
                    : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground'
                "
              >
                <span
                  class="w-4 text-center"
                  aria-hidden="true"
                >{{ tool.icon }}</span>
                <span class="truncate">{{ tool.title }}</span>
              </a>
            </li>
          </ul>
        </div>
      </nav>

      <div
        v-if="user"
        class="border-t border-border p-3"
      >
        <a
          href="/settings"
          class="flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-accent"
          title="Ajustes de la cuenta"
        >
          <span
            class="grid h-8 w-8 place-items-center rounded-full bg-muted text-xs font-semibold uppercase"
          >
            {{ user.name?.slice(0, 1) || user.email.slice(0, 1) }}
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">
              {{ user.name || user.email }}
            </p>
            <p class="truncate text-xs text-muted-foreground">
              {{ user.email }}
            </p>
          </div>
          <span
            class="text-muted-foreground"
            aria-hidden="true"
          >⚙</span>
        </a>
        <div class="mt-1">
          <SignOutButton />
        </div>
      </div>
    </aside>

    <!-- Contenido -->
    <div class="flex min-w-0 flex-1 flex-col">
      <header
        class="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-border bg-background/80 px-4 backdrop-blur lg:px-8"
      >
        <div class="flex items-center gap-3 lg:hidden">
          <a
            href="/"
            class="grid h-8 w-8 place-items-center rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground"
          >S</a>
          <span class="text-sm font-semibold">Mi Suite</span>
        </div>
        <div class="hidden text-sm text-muted-foreground lg:block">
          {{ user ? `Hola, ${user.name || user.email}` : "Bienvenido" }}
        </div>
        <div class="flex items-center gap-2">
          <ThemeToggle />
          <a
            href="/tools/catalog"
            class="rounded-md border border-border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-accent"
          >
            Ver herramientas
          </a>
        </div>
      </header>

      <main class="flex-1 px-4 py-6 lg:px-8 lg:py-8">
        <div class="mx-auto w-full max-w-6xl">
          <DashboardView
            v-if="view === 'dashboard' && user"
            :user="user"
            :tools="tools"
          />
          <AssistantView v-else-if="view === 'assistant'" />
          <ProjectsView
            v-else-if="view === 'projects' && user"
            :user="user"
            :tools="tools"
          />
          <ProjectDetailView
            v-else-if="view === 'project' && user"
            :id="projectId"
            :user="user"
          />
          <CatalogView
            v-else-if="view === 'catalog'"
            :tools="tools"
          />
          <ToolView
            v-else-if="view === 'tool' && currentTool"
            :tool="currentTool"
            :tools="tools"
          />
          <CrmView
            v-else-if="view === 'clients' && user"
            :user="user"
            table="clients"
          />
          <CrmView
            v-else-if="view === 'contacts' && user"
            :user="user"
            table="contacts"
          />
          <CrmView
            v-else-if="view === 'campaigns' && user"
            :user="user"
            table="campaigns"
          />
          <ActivityView
            v-else-if="view === 'activity' && user"
            :user="user"
            :page="page"
          />
          <SettingsView
            v-else-if="view === 'settings' && user"
            :user="user"
            @updated="onUserUpdated"
          />
          <div
            v-else
            class="space-y-4 rounded-xl border border-border bg-card p-10 text-center"
          >
            <p class="text-sm text-muted-foreground">
              Esta ruta no existe en el build estático.
            </p>
            <a
              href="/"
              class="inline-block rounded-md bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground"
            >
              Volver al dashboard
            </a>
          </div>
        </div>
      </main>
    </div>
  </div>
</template>

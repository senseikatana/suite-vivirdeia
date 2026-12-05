# 08 · i18n e interfaz

## Idiomas y rutas

| Idioma            | Prefijo | Ejemplo       |
| :---------------- | :------ | :------------ |
| Español (defecto) | ninguno | `/support`    |
| Catalán           | `/ca`   | `/ca/support` |
| Inglés            | `/en`   | `/en/support` |
| Francés           | `/fr`   | `/fr/support` |

`i18n.routing` es `"manual"` en ambas configuraciones de Astro. El middleware
hace el trabajo:

- `stripLocale("/en/projects")` → `{ locale: "en", pathname: "/projects" }`.
- Si el idioma es español y hay prefijo, redirige `301` a la ruta limpia.
- Para el resto, reescribe a la ruta interna y fija `locals.locale`.
- El idioma se resuelve desde `context.originPathname` porque la reescritura
  vuelve a ejecutar el middleware con la ruta interna (sin prefijo).

La respuesta incluye `content-language` para que el cliente conozca el idioma.

## Diccionarios

```text
src/i18n/locales/es.json   # fuente de verdad (tipado)
src/i18n/locales/ca.json
src/i18n/locales/en.json
src/i18n/locales/fr.json
```

- Claves anidadas: `t("nav.projects")`.
- Interpolación: `t("support.poweredBy", { brand })` con `{brand}` en el JSON.
- Si falta una clave, se usa el español.

### Añadir o cambiar textos

1. Edita `es.json`.
2. Replica la clave en `ca.json`, `en.json` y `fr.json`.
3. Comprueba que no queden claves usadas sin definir:

```bash
bun run check
bun test
```

### En páginas Astro

```astro
---
import { createTranslator, defaultLocale } from "@/i18n";
const locale = Astro.locals.locale ?? defaultLocale;
const t = createTranslator(locale);
---

<h1>{t("support.heading")}</h1>
```

### En islas Vue

Las islas reciben el diccionario del idioma activo y el prefijo base:

```astro
<SupportChat
  client:load
  messages={getMessages(locale)}
  locale={locale}
  brand={brand}
  base={lp("").replace(/\/$/, "")}
/>
```

```ts
import { translate } from "@/Shared/Translate";
const t = (key: string) => translate(props.messages, key);
```

Así no se cargan los cuatro JSON en el cliente.

## Enlaces localizados

- En Astro: `localizePath(locale, "/projects")`.
- En islas: `props.base` (`""`, `/ca`, `/en`, `/fr`).

No construyas enlaces a mano con `/${locale}/...`; usa los helpers para evitar
dobles prefijos.

## Menús de idioma y tema

- `LanguageMenu.astro`: desplegable con enlaces a la misma ruta en los cuatro
  idiomas.
- `ThemeMenu.astro` y `ThemeScript.astro`: tema claro/oscuro/sistema.
- Ambos viven en el header de `BaseLayout` y `PublicLayout`.

## Sidebar

- `BaseLayout.astro` + `SidebarScript.astro`.
- Botón para plegar/ocultar; en escritorio queda solo con iconos.
- En móvil se abre como panel lateral.
- El estado se guarda en el cliente (localStorage) y se aplica sin parpadeo.

## Componentes destacados

| Componente                             | Uso                                             |
| :------------------------------------- | :---------------------------------------------- |
| `SupportChat.vue`                      | Chat público, polling, handoff y Telegram.      |
| `TeamInbox.vue`                        | Bandeja de conversaciones y respuestas.         |
| `AssistantChat.vue`                    | Asistente interno con Markdown, URL y guardado. |
| `AssistantLauncher.vue`                | Botón flotante que abre el asistente.           |
| `Wizard.vue`                           | Máquina de estados de las herramientas.         |
| `KnowledgePanel.vue`                   | CRUD de la base de conocimiento.                |
| `WebhooksPanel.vue`                    | Alta/baja de webhooks salientes.                |
| `DataTable.vue`, `ProjectsBrowser.vue` | Tablas y proyectos guardados.                   |

## Estilos

- Tailwind v4 + tokens shadcn-vue en `src/styles/global.css`.
- Iconos `@lucide/astro` y `@lucide/vue`.
- En `@lucide/astro` 1.88 no existen `Trash2` ni `Loader2`: usa `Trash` y
  `LoaderCircle`.

## Accesibilidad

- Botones con `aria-label`/`aria-expanded`/`aria-controls`.
- Foco visible y navegación por teclado en menús.
- `lang` correcto en `<html>` por idioma.
- Los mensajes del chat usan regiones con `aria-live` donde aplica.

## Pruebas de idioma

```bash
for p in support en/support ca/support fr/support; do
  printf "%-11s " "$p"
  curl -s "http://localhost:4321/$p" | grep -o 'html lang="[^"]*"' | head -1
done
```

Esperado: `es`, `en`, `ca`, `fr`.

## Errores frecuentes

| Síntoma                                | Causa                                                         |
| :------------------------------------- | :------------------------------------------------------------ |
| Todo sale en español                   | Falta la clave en el JSON del idioma o no se pasó `messages`. |
| `/en/...` redirige a `/...`            | El middleware no ve `originPathname`; revisa la versión.      |
| Enlaces con doble prefijo              | Se concatenó el prefijo a una ruta ya localizada.             |
| `lang` correcto pero textos en español | Falta la traducción de esa clave.                             |

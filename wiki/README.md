# Wiki — Mi Suite

Documentación operativa y técnica de **Mi Suite**, una suite SaaS de
herramientas de IA para agencias con asistente interno, ayuda pública y canal de
Telegram.

- **Producción:** <https://suite.senseikatana.com> (Cloudflare Workers, SSR)
- **Repositorio:** `senseikatana/suite-vivirdeia` (rama `dev`)
- **Worker:** `suite-vivirdeia`
- **Base de datos:** Neon Postgres (driver HTTP + Drizzle)
- **Idiomas:** español (sin prefijo), catalán (`/ca`), inglés (`/en`), francés (`/fr`)

## Índice

| Documento                                                               | Contenido                                                      |
| :---------------------------------------------------------------------- | :------------------------------------------------------------- |
| [01 · Arquitectura](./01-arquitectura.md)                               | Capas, runtimes, ciclo de una petición y mapa del código.      |
| [02 · Desarrollo local](./02-desarrollo-local.md)                       | Instalación, `.env`, arranque, tareas frecuentes y depuración. |
| [03 · Variables de entorno](./03-variables-de-entorno.md)               | Todas las claves, para qué sirven y dónde se configuran.       |
| [04 · Despliegue en Cloudflare](./04-despliegue-cloudflare.md)          | Build, deploy, dominio, verificación y rollback.               |
| [05 · IA y asistentes](./05-ia-y-asistentes.md)                         | Proveedores, RAG, contexto y comportamiento de los asistentes. |
| [06 · Ayuda pública y equipo](./06-ayuda-publica-y-equipo.md)           | Flujo visitante, estados, bandeja y límites.                   |
| [07 · Telegram paso a paso](./07-telegram-paso-a-paso.md)               | Cómo crear el bot con BotFather y activar el canal.            |
| [08 · i18n e interfaz](./08-i18n-e-interfaz.md)                         | Enrutado de idiomas, traducciones, sidebar y temas.            |
| [09 · Base de datos](./09-base-de-datos.md)                             | Tablas, relaciones, migraciones y búsqueda full-text.          |
| [10 · API HTTP](./10-api-http.md)                                       | Endpoints, autenticación, cuerpos y errores.                   |
| [11 · Seguridad](./11-seguridad.md)                                     | Sesión, `owner_id`, cifrado, cabeceras y secretos.             |
| [12 · Operación y troubleshooting](./12-operacion-y-troubleshooting.md) | Runbooks, logs, diagnóstico y errores comunes.                 |
| [13 · Arquitectura por features](./13-arquitectura-por-features.md)     | Decisiones, reglas de dependencias y cómo añadir una feature.  |

## Estado verificado

Comprobado contra producción tras el último despliegue:

- `/api/health` → `ok:true`, `tools:10`, `ai:"radium"`, `model:"hal-2.0-preview"`.
- `/support` en es/ca/en/fr → `200` con `lang` y `content-language` correctos.
- `/team` sin sesión → `302` a `/login` del idioma.
- `/api/team/conversations` sin sesión → `401`.
- `/api/telegram` con secreto inválido → `403`.
- Crear conversación pública y pedir persona → `waiting` + `handoff:true`.
- Cabeceras de seguridad presentes (`X-Frame-Options`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`, HSTS).

## Cómo usar esta wiki

- Para **levantar el proyecto**: 02 y 03.
- Para **desplegar**: 03, 04 y 12.
- Para **entender el asistente**: 05 y 09.
- Para **activar Telegram**: 07.
- Para **integrar o depurar la API**: 10 y 11.

# 05 · IA y asistentes

## Cliente de IA

`workers/src/lib/ai/` implementa un cliente modular con una interfaz común
`complete(messages, options)`.

```ts
const ai = createAIClient(env);
const res = await ai.complete(messages, { temperature: 0.4, maxTokens: 800 });
// res.text, res.provider, res.model
```

Proveedores:

| `AI_PROVIDER` | Driver             | Notas                                                            |
| :------------ | :----------------- | :--------------------------------------------------------------- |
| `radium`      | OpenAI-compatible  | Producción. `RADIUM_BASE_URL`, `RADIUM_MODEL`, `RADIUM_API_KEY`. |
| `openai`      | OpenAI-compatible  | Vale para OpenRouter, TokenHarbor, vLLM, etc.                    |
| `groq`        | OpenAI-compatible  | `GROQ_API_KEY`.                                                  |
| `anthropic`   | Anthropic Messages | `ANTHROPIC_API_KEY`.                                             |
| `ollama`      | API local          | Solo desarrollo; el Worker no alcanza `localhost`.               |

`describeAI(env)` alimenta `/api/health` y la UI de ajustes.

## Asistente interno (`/assistant`)

Endpoint: `POST /api/assistant` (sesión obligatoria).

Entradas:

```ts
{
  messages: { role: "user" | "assistant"; content: string }[],
  url?: string,
  useProjectContext?: boolean,
  useKnowledge?: boolean,
  page?: { path?: string; title?: string }
}
```

Contexto que se inyecta, en este orden:

1. **Contexto del proyecto**: `AGENTS.md`, `README.md`, `CLAUDE.md`,
   `CONTRIBUTING.md` empaquetados en build con `import.meta.glob` (máx. 12 000
   caracteres por archivo y 24 000 en total). Funciona en Workers, donde no hay
   sistema de ficheros.
2. **URL**: si el usuario pega una URL o la pasa en `url`, se descarga y se
   extraen título, encabezados, navegación, acciones y texto
   (`src/Features/Assistant/Adapters/SiteReader.ts`). Solo `http(s)`.
3. **Base de conocimiento**: recuperación full-text sobre los documentos del
   usuario (`retrieveKnowledge`), por defecto también `private`.
4. **Página actual**: ruta y título para orientar la respuesta.

El resultado se devuelve en Markdown. El frontend lo renderiza con
`markdown-it` (`html: false`) y ofrece copiar o guardar.

Las ejecuciones se registran en `activity_log` y, si se guardan, en `project`.

## Asistente público (`/support`)

Endpoint: `POST /api/public/conversations/:id/messages` (sin sesión).

Reglas del prompt (`src/Features/Support/Adapters/Assistant/AiSupportAssistant.ts`)
y de derivación (`src/Features/Support/Domain/HandoffRules.ts`):

- Responde en el idioma de la conversación.
- Solo usa la base de conocimiento **pública** y el historial.
- No inventa precios, plazos, disponibilidad ni condiciones.
- Si no sabe, lo dice y ofrece una persona.
- Markdown ligero (como máximo una lista corta).

### Recuperación (RAG)

`retrieveKnowledgeFor(env, ownerId, query, limit, visibility)`:

- Normaliza la consulta y extrae términos significativos.
- Construye una consulta `to_tsquery('spanish', ...)` con prefijos de 5 letras
  unidos por `OR` (tolera variantes morfológicas).
- Ordena por `ts_rank` y limita a 4 documentos.
- Si no hay coincidencias, cae a los documentos recientes habilitados.
- Con `visibility: "public"` solo usa documentos `public`.

El contenido se recorta a fragmentos relevantes con
`selectKnowledgeExcerpt` (`src/Features/Knowledge/Domain/Text.ts`) antes de
entrar en el prompt.

### Detección de derivación

- `wantsHuman(text)`: el visitante pide explícitamente persona/agente/equipo.
- `looksUncertain(reply)`: la respuesta del modelo contiene fórmulas de “no
  tengo información” u ofrece derivar.

Ambas viven en `src/Features/Support/Domain/HandoffRules.ts`.

Si cualquiera se cumple, la conversación pasa a `waiting` y se añade un mensaje
`system`. El bot deja de responder hasta que una persona la atiende.

## Base de conocimiento

- Gestionada en `/settings/knowledge` (`KnowledgePanel.vue`).
- Campos: título, contenido, URL de origen, etiquetas, `enabled` y `visibility`.
- `visibility: "private"` → solo asistente interno.
- `visibility: "public"` → interno + ayuda web/Telegram.
- Búsqueda con diccionario `spanish`; el contenido puede estar en otros idiomas,
  pero el stemmer está optimizado para español.

### Buenas prácticas de contenido

- Un documento por tema (precios, horarios, envíos, garantía…).
- Títulos claros y frases completas; evita tablas enormes.
- Revisa que los datos sensibles no estén en documentos `public`.
- Si cambias precios, actualiza el documento: el RAG no inventa.

## Markdown y salida

- El modelo devuelve Markdown.
- `markdown-it` con `html: false` evita inyección de HTML.
- Los enlaces se abren de forma segura (el renderer añade atributos).
- El botón **Guardar** persiste la respuesta como `project.result_md`.

## Costes y límites

| Límite                                             | Valor |
| :------------------------------------------------- | :---- |
| Mensajes de historial enviados al modelo (público) | 10    |
| Caracteres por mensaje                             | 4 000 |
| `maxTokens` público                                | 600   |
| `maxTokens` interno                                | 1 000 |
| Documentos recuperados                             | 4     |
| Mensajes de usuario por hora y conversación        | 30    |

Ajusta estos valores en `PostVisitorMessage.ts`, `AiSupportAssistant.ts` y `RunAssistant.ts`.

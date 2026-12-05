/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** URL pública del Worker de backend (Hono). No es secreto. */
  readonly PUBLIC_API_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

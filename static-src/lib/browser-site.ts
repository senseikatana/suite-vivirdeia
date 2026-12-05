/**
 * Lectura de URLs desde el navegador.
 *
 * `fetch` directo suele fallar por CORS. Primero se intenta la URL original
 * (funciona en local y en webs con CORS abierto) y, si falla, se reintenta con
 * proxies públicos que devuelven el HTML en crudo.
 */
import { fetchSiteContext, type SiteContext } from "@workers/lib/context/site";

const PROXIES: ((url: string) => string)[] = [
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.io/?url=${encodeURIComponent(url)}`,
];

export async function fetchSiteContextBrowser(
  rawUrl: string,
): Promise<SiteContext> {
  return fetchSiteContext(rawUrl, async (url, init) => {
    let lastError: unknown;

    try {
      const res = await fetch(url, init);
      if (res.ok) return res;
      lastError = new Error(`La página respondió HTTP ${res.status}.`);
    } catch (err) {
      lastError = err;
    }

    for (const proxy of PROXIES) {
      try {
        const res = await fetch(proxy(url), init);
        if (res.ok) return res;
      } catch (err) {
        lastError = err;
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error("No se pudo leer la URL.");
  });
}

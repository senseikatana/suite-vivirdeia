import { signHmac, verifyHmac } from "@workers/lib/crypto";

/**
 * Firma y verificación HMAC-SHA256 para webhooks salientes.
 *
 * Formato de la cabecera: `sha256=<hex>`. Usa WebCrypto (nativo tanto en Node
 * 22 como en Cloudflare Workers) y comparación en tiempo constante, así que
 * este módulo es portable entre runtimes.
 */
const PREFIX = "sha256=";

/** Cabecera estándar que enviamos a los receptores. */
export const SIGNATURE_HEADER = "x-suite-signature";

/** Firma un payload. Devuelve `sha256=<hex>`. */
export async function sign(payload: string, secret: string): Promise<string> {
  const digest = await signHmac(payload, secret);
  return `${PREFIX}${digest}`;
}

/**
 * Verifica una firma recibida. Acepta con o sin el prefijo `sha256=` para
 * facilitar la integración de receptores escritos a mano.
 */
export async function verify(
  payload: string,
  secret: string,
  signature: string,
): Promise<boolean> {
  if (!signature) return false;

  const raw = signature.startsWith(PREFIX)
    ? signature.slice(PREFIX.length)
    : signature;

  // `signHmac` devuelve hex; verificamos en tiempo constante.
  return verifyHmac(payload, raw, secret);
}

/** Verificador por lotes (útil para pruebas y receptores con varias firmas). */
export async function verifyAny(
  payload: string,
  secret: string,
  signatures: string[],
): Promise<boolean> {
  for (const sig of signatures) {
    if (await verify(payload, secret, sig)) return true;
  }
  return false;
}

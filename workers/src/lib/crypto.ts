/**
 * Utilidades criptográficas basadas en WebCrypto (nativas en Workers, sin Node).
 *
 * - HMAC-SHA256 para firmar webhooks (verificación con comparación en tiempo
 *   constante).
 * - AES-256-GCM para cifrar secretos (p. ej. API keys) antes de guardarlos en DB.
 *
 * Derivación de clave: SHA-256 del secreto → clave AES de 32 bytes. Usa un
 * secreto de al menos 32 caracteres de alta entropía (`openssl rand -base64 32`).
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(str: string): Uint8Array<ArrayBuffer> {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Comparación en tiempo constante (evita timing attacks). */
export function timingSafeEqual(a: string, b: string): boolean {
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i]! ^ bb[i]!;
  return diff === 0;
}

// ---------------------------------------------------------------------------
// HMAC-SHA256 (firma de webhooks)
// ---------------------------------------------------------------------------

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/** Firma HMAC-SHA256 en hex de un payload. */
export async function signHmac(
  payload: string,
  secret: string,
): Promise<string> {
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/** Verifica una firma HMAC. `signature` puede venir en hex o base64. */
export async function verifyHmac(
  payload: string,
  signature: string,
  secret: string,
): Promise<boolean> {
  const expected = await signHmac(payload, secret);
  return timingSafeEqual(expected.toLowerCase(), signature.toLowerCase());
}

// ---------------------------------------------------------------------------
// AES-256-GCM (cifrado de secretos en DB)
// ---------------------------------------------------------------------------

async function aesKey(secret: string): Promise<CryptoKey> {
  // SHA-256(secret) → clave de 256 bits determinista.
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, [
    "encrypt",
    "decrypt",
  ]);
}

export interface EncryptedSecret {
  iv: string; // base64
  tag: string; // base64 (auth tag)
  ciphertext: string; // base64
}

/** Cifra un texto con AES-256-GCM. Devuelve componentes en base64. */
export async function encryptSecret(
  plaintext: string,
  secret: string,
): Promise<EncryptedSecret> {
  const key = await aesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(plaintext),
  );

  // AES-GCM en WebCrypto devuelve `ciphertext || tag` (tag de 16 bytes al final).
  const combined = new Uint8Array(encrypted);
  const tag = combined.slice(-16);
  const ciphertext = combined.slice(0, -16);

  return {
    iv: toBase64(iv),
    tag: toBase64(tag),
    ciphertext: toBase64(ciphertext),
  };
}

/** Descifra un secreto cifrado con `encryptSecret`. */
export async function decryptSecret(
  encrypted: EncryptedSecret,
  secret: string,
): Promise<string> {
  const key = await aesKey(secret);
  const iv = fromBase64(encrypted.iv);
  const tag = fromBase64(encrypted.tag);
  const ciphertext = fromBase64(encrypted.ciphertext);

  const combined = new Uint8Array(ciphertext.length + tag.length);
  combined.set(ciphertext, 0);
  combined.set(tag, ciphertext.length);

  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv },
    key,
    combined,
  );
  return decoder.decode(decrypted);
}

/**
 * Serializa un `EncryptedSecret` a un único string guardable en una columna
 * `text`: `v1.<iv>.<tag>.<ciphertext>`.
 */
export function packSecret(encrypted: EncryptedSecret): string {
  return `v1.${encrypted.iv}.${encrypted.tag}.${encrypted.ciphertext}`;
}

export function unpackSecret(packed: string): EncryptedSecret {
  const parts = packed.split(".");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Formato de secreto cifrado inválido");
  }
  return { iv: parts[1]!, tag: parts[2]!, ciphertext: parts[3]! };
}

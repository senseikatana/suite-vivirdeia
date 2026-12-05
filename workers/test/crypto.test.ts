import { describe, expect, it } from "bun:test";
import {
  decryptSecret,
  encryptSecret,
  packSecret,
  signHmac,
  timingSafeEqual,
  unpackSecret,
  verifyHmac,
} from "../src/lib/crypto";

const SECRET = "clave-de-prueba-de-32-bytes-minimo!!";

describe("HMAC", () => {
  it("firma y verifica correctamente", async () => {
    const payload = JSON.stringify({ id: "evt_1", amount: 100 });
    const sig = await signHmac(payload, SECRET);
    expect(await verifyHmac(payload, sig, SECRET)).toBe(true);
  });

  it("rechaza si el payload fue alterado", async () => {
    const sig = await signHmac("payload-original", SECRET);
    expect(await verifyHmac("payload-modificado", sig, SECRET)).toBe(false);
  });

  it("rechaza si el secreto es distinto", async () => {
    const sig = await signHmac("payload", SECRET);
    expect(
      await verifyHmac("payload", sig, "otro-secreto-distinto-32-bytes"),
    ).toBe(false);
  });
});

describe("timingSafeEqual", () => {
  it("compara correctamente", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
  });
});

describe("AES-256-GCM", () => {
  it("cifra y descifra un secreto (roundtrip)", async () => {
    const plaintext = "sk-propietario-de-terceros";
    const encrypted = await encryptSecret(plaintext, SECRET);
    expect(encrypted.ciphertext).not.toContain(plaintext);
    expect(await decryptSecret(encrypted, SECRET)).toBe(plaintext);
  });

  it("usa un IV distinto en cada cifrado", async () => {
    const a = await encryptSecret("x", SECRET);
    const b = await encryptSecret("x", SECRET);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it("serializa y deserializa (pack/unpack)", async () => {
    const encrypted = await encryptSecret("valor", SECRET);
    const packed = packSecret(encrypted);
    expect(packed.startsWith("v1.")).toBe(true);
    const unpacked = unpackSecret(packed);
    expect(await decryptSecret(unpacked, SECRET)).toBe("valor");
  });

  it("falla al descifrar con otro secreto", async () => {
    const encrypted = await encryptSecret("valor", SECRET);
    await expect(
      decryptSecret(encrypted, "otro-secreto-distinto-32-bytes!!"),
    ).rejects.toThrow();
  });
});

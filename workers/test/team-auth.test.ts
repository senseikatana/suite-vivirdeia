import { describe, expect, it } from "bun:test";
import {
  isSupportAgentEmail,
  parseSupportAgentEmails,
} from "../../src/Features/Support/Domain/SupportAgentPolicy";

/**
 * Autorización de `/api/team` (F1).
 *
 * `isSupportAgent` (allowlist + fallback al dueño vía Neon) no se cubre aquí:
 * su segunda rama consulta la base de datos y requiere un `DATABASE_URL` real.
 * Se valida en integración con Neon; los helpers puros sí se testean abajo.
 */
describe("parseSupportAgentEmails", () => {
  it("devuelve una lista vacía si no hay valor", () => {
    expect(parseSupportAgentEmails(undefined)).toEqual([]);
    expect(parseSupportAgentEmails("")).toEqual([]);
  });

  it("separa por comas, recorta y pasa a minúsculas", () => {
    expect(
      parseSupportAgentEmails("Ana@Ejemplo.COM,  soporte@Ejemplo.com "),
    ).toEqual(["ana@ejemplo.com", "soporte@ejemplo.com"]);
  });

  it("descarta entradas vacías y comas sobrantes", () => {
    expect(parseSupportAgentEmails(" , a@b.com ,, , c@d.com, ")).toEqual([
      "a@b.com",
      "c@d.com",
    ]);
  });

  it("tolera una única entrada sin comas", () => {
    expect(parseSupportAgentEmails("solo@ejemplo.com")).toEqual([
      "solo@ejemplo.com",
    ]);
  });
});

describe("isSupportAgentEmail", () => {
  it("rechaza cualquier email si la allowlist está vacía", () => {
    expect(isSupportAgentEmail("ana@ejemplo.com", [])).toBe(false);
  });

  it("acepta el email autorizado", () => {
    expect(isSupportAgentEmail("ana@ejemplo.com", ["ana@ejemplo.com"])).toBe(
      true,
    );
  });

  it("acepta cualquiera de varios emails de la lista", () => {
    const allow = ["ana@ejemplo.com", "soporte@ejemplo.com"];
    expect(isSupportAgentEmail("ana@ejemplo.com", allow)).toBe(true);
    expect(isSupportAgentEmail("soporte@ejemplo.com", allow)).toBe(true);
  });

  it("ignora mayúsculas y espacios alrededor del email", () => {
    expect(isSupportAgentEmail("  ANA@Ejemplo.COM ", ["ana@ejemplo.com"])).toBe(
      true,
    );
  });

  it("rechaza un email no autorizado", () => {
    expect(
      isSupportAgentEmail("intruso@ejemplo.com", ["ana@ejemplo.com"]),
    ).toBe(false);
  });

  it("rechaza emails vacíos o en blanco", () => {
    expect(isSupportAgentEmail("", ["ana@ejemplo.com"])).toBe(false);
    expect(isSupportAgentEmail("   ", ["ana@ejemplo.com"])).toBe(false);
  });
});

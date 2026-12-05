import { describe, expect, it } from "bun:test";
import {
  assemblePrompt,
  DEFAULT_STACK,
  PROMPT_KEYS,
  renderAnswer,
} from "../src/lib/prompt/assemble";

const tool = {
  slug: "app-saas",
  title: "Genera una app SaaS",
  description: "Describe tu SaaS y obtén el prompt de construcción.",
  category: "dev",
};

const answers = {
  [PROMPT_KEYS.idea]: "Plataforma de gestión de suscripciones para agencias",
  [PROMPT_KEYS.type]: "SaaS B2B",
  [PROMPT_KEYS.mustHave]: [
    "Login con email",
    "Facturación con Stripe",
    "Dashboard de métricas",
  ],
  [PROMPT_KEYS.sector]: "Agencias de marketing",
  [PROMPT_KEYS.users]: "Owners y account managers",
  [PROMPT_KEYS.integrations]: "Stripe, Resend",
  [PROMPT_KEYS.data]: "workspaces, members, subscriptions, invoices",
  [PROMPT_KEYS.design]: "Minimalista, dark mode, shadcn-vue",
};

describe("assemblePrompt", () => {
  it("incluye todas las secciones canónicas", () => {
    const prompt = assemblePrompt({ answers }, { tool });
    for (const heading of [
      "IDEA",
      "TIPO DE PRODUCTO",
      "MUST-HAVE",
      "SECTOR",
      "USUARIOS",
      "INTEGRACIONES",
      "MODELO DE DATOS",
      "DISEÑO / UX",
    ]) {
      expect(prompt).toContain(`## ${heading}`);
    }
  });

  it("incluye REQUISITOS TÉCNICOS con stack y RLS", () => {
    const prompt = assemblePrompt({ answers }, { tool });
    expect(prompt).toContain("REQUISITOS TÉCNICOS");
    expect(prompt).toContain(DEFAULT_STACK.frontend);
    expect(prompt).toContain(DEFAULT_STACK.database);
    expect(prompt).toContain("Row-Level Security");
    expect(prompt).toContain("owner_id");
  });

  it("renderiza el array must-have como lista", () => {
    const prompt = assemblePrompt({ answers }, { tool });
    expect(prompt).toContain("- Login con email");
    expect(prompt).toContain("- Facturación con Stripe");
  });

  it("incluye el título de la herramienta en el header", () => {
    const prompt = assemblePrompt({ answers }, { tool });
    expect(prompt).toContain("# Genera una app SaaS");
  });

  it("omite secciones sin respuesta", () => {
    const prompt = assemblePrompt(
      { answers: { [PROMPT_KEYS.idea]: "Solo idea" } },
      { tool },
    );
    expect(prompt).toContain("## IDEA");
    expect(prompt).not.toContain("## SECTOR");
  });

  it("añade respuestas extra como CONTEXTO ADICIONAL", () => {
    const prompt = assemblePrompt(
      { answers: { ...answers, presupuesto: 5000, privacidad: true } },
      { tool },
    );
    expect(prompt).toContain("## CONTEXTO ADICIONAL");
    expect(prompt).toContain("presupuesto: 5000");
    expect(prompt).toContain("privacidad: Sí");
  });

  it("permite overrides por sección", () => {
    const prompt = assemblePrompt(
      { answers },
      { tool, overrides: { tecnicos: "Solo usa SQLite." } },
    );
    expect(prompt).toContain("Solo usa SQLite.");
    expect(prompt).not.toContain("Row-Level Security");
  });

  it("permite stack parcial", () => {
    const prompt = assemblePrompt(
      { answers },
      { tool, stack: { database: "Turso (SQLite)" } },
    );
    expect(prompt).toContain("Turso (SQLite)");
    expect(prompt).toContain(DEFAULT_STACK.frontend);
  });
});

describe("renderAnswer", () => {
  it("formatea arrays, booleanos y vacíos", () => {
    expect(renderAnswer(["a", "b"])).toBe("- a\n- b");
    expect(renderAnswer(true)).toBe("Sí");
    expect(renderAnswer(false)).toBe("No");
    expect(renderAnswer([])).toBe("");
    expect(renderAnswer(undefined)).toBe("");
    expect(renderAnswer("  hola  ")).toBe("hola");
  });
});

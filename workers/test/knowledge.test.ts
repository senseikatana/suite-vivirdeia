import { describe, expect, test } from "bun:test";
import {
  knowledgeTerms,
  knowledgeToPrompt,
  normalizeKnowledgeText,
  selectKnowledgeExcerpt,
  splitKnowledgeChunks,
} from "../../src/Features/Knowledge/Domain/Text";

describe("knowledgeTerms", () => {
  test("extrae términos significativos en minúsculas y sin duplicados", () => {
    const terms = knowledgeTerms("¿Cuánto cuesta el Mantenimiento mensual?");
    expect(terms).toContain("cuánto");
    expect(terms).toContain("cuesta");
    expect(terms).toContain("mantenimiento");
    expect(terms).toContain("mensual");
    expect(new Set(terms).size).toBe(terms.length);
    expect(terms.every((term) => term === term.toLowerCase())).toBe(true);
  });

  test("descarta palabras cortas", () => {
    expect(knowledgeTerms("de la y el sol", 4)).toEqual([]);
  });
});

describe("normalizeKnowledgeText", () => {
  test("unifica saltos de línea y espacios", () => {
    expect(normalizeKnowledgeText("Hola\r\n\r\n\r\nmundo   !  ")).toBe(
      "Hola\n\nmundo !",
    );
  });

  test("devuelve cadena vacía para texto en blanco", () => {
    expect(normalizeKnowledgeText("   \n\t\n ")).toBe("");
  });
});

describe("splitKnowledgeChunks", () => {
  test("un texto corto se devuelve íntegro como un único fragmento", () => {
    const chunks = splitKnowledgeChunks("Uno.\n\nDos.\n\nTres.", 1_600);
    expect(chunks).toEqual(["Uno.\n\nDos.\n\nTres."]);
  });

  test("parte párrafos largos por frases sin superar el máximo", () => {
    const text = `${"Frase de relleno. ".repeat(40)}Fin.`;
    const chunks = splitKnowledgeChunks(text, 100);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(100);
    }
  });

  test("texto vacío produce lista vacía", () => {
    expect(splitKnowledgeChunks("  \n\n ")).toEqual([]);
  });
});

describe("selectKnowledgeExcerpt", () => {
  const content = [
    "Precios: el plan básico cuesta 20 euros al mes.",
    "",
    "Soporte: respondemos en menos de 24 horas laborables.",
    "",
    "Horario: de lunes a viernes, de 9 a 18.",
  ].join("\n");

  test("prioriza el fragmento con términos de la consulta", () => {
    const excerpt = selectKnowledgeExcerpt(content, "¿cuánto cuesta el plan?");
    expect(excerpt).toContain("plan básico");
  });

  test("respeta el presupuesto de caracteres", () => {
    expect(
      selectKnowledgeExcerpt(content, "soporte", 40).length,
    ).toBeLessThanOrEqual(40);
  });

  test("sin coincidencias devuelve el inicio del documento", () => {
    const excerpt = selectKnowledgeExcerpt(content, "zzzz", 60);
    expect(excerpt.startsWith("Precios")).toBe(true);
  });
});

describe("knowledgeToPrompt", () => {
  test("compone bloques Markdown con título y extracto", () => {
    const prompt = knowledgeToPrompt([
      { title: "Precios", excerpt: "Plan básico 20 €." },
      { title: "Soporte", excerpt: "24 h." },
    ]);
    expect(prompt).toContain("## Precios");
    expect(prompt).toContain("Plan básico 20 €.");
    expect(prompt).toContain("## Soporte");
  });

  test("lista vacía produce cadena vacía", () => {
    expect(knowledgeToPrompt([])).toBe("");
  });
});

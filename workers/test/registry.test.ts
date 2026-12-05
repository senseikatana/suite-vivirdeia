import { describe, expect, it } from "bun:test";
import {
  registerTool,
  getTool,
  listTools,
  listToolDefinitions,
  toolCount,
} from "../../src/Features/Tools/Domain/Registry";
import type { Tool } from "../src/lib/types";

function makeTool(slug: string): Tool {
  return {
    slug,
    title: `Tool ${slug}`,
    description: "desc",
    category: "dev",
    icon: "🧪",
    questions: [],
    output: "text",
    async run() {
      return { slug, ok: true, text: "ok" };
    },
  };
}

describe("registry", () => {
  it("registra y recupera por slug", () => {
    const t = makeTool(`a-${Math.random()}`);
    registerTool(t);
    expect(getTool(t.slug)).toBe(t);
  });

  it("devuelve undefined para slug inexistente", () => {
    expect(getTool("no-existe-xyz")).toBeUndefined();
  });

  it("lanza al registrar un slug duplicado", () => {
    const t = makeTool(`dup-${Math.random()}`);
    registerTool(t);
    expect(() => registerTool(t)).toThrow(/ya está registrado/);
  });

  it("listTools incluye las registradas", () => {
    const before = toolCount();
    registerTool(makeTool(`b-${Math.random()}`));
    expect(toolCount()).toBe(before + 1);
    expect(listTools().length).toBe(toolCount());
  });

  it("listToolDefinitions NO expone run()", () => {
    const t = makeTool(`c-${Math.random()}`);
    registerTool(t);
    const def = listToolDefinitions().find((d) => d.slug === t.slug)!;
    expect(def).toBeDefined();
    expect("run" in def).toBe(false);
    expect(def.slug).toBe(t.slug);
  });
});

#!/usr/bin/env node
/**
 * Guardia de arquitectura por features.
 *
 * Regla: `Domain` y `UseCases` no conocen frameworks ni adaptadores. Los
 * adaptadores implementan los puertos y el composition root (`index.ts`) une
 * las piezas. Se ejecuta en local y en CI.
 *
 * Uso: bun scripts/check-architecture.mjs
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const FEATURES = join(ROOT, "src/Features");

const DOMAIN_FORBIDDEN = [
  /^astro($|\/)/,
  /^hono($|\/)/,
  /^drizzle-orm($|\/)/,
  /^@workers\/db/,
  /^@workers\/lib\/(ai|crypto)/,
  /^cloudflare:workers$/,
  /^vue($|\/)/,
  /^@\/Platform/,
  /^@\/Features\/[^/]+\/(Adapters|UI)/,
  /^node:/,
];

const USE_CASE_FORBIDDEN = [
  /^astro($|\/)/,
  /^hono($|\/)/,
  /^drizzle-orm($|\/)/,
  /^@workers\/db/,
  /^cloudflare:workers$/,
  /^vue($|\/)/,
  /^@\/Platform/,
  /^@\/Features\/[^/]+\/(Adapters|UI)/,
  /^node:/,
];

const UI_FORBIDDEN = [
  /^drizzle-orm($|\/)/,
  /^@workers\/db/,
  /^@\/Platform/,
  /^@\/Features\/[^/]+\/(Adapters|UseCases)/,
];

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) out.push(...walk(path));
    else if (/\.(ts|tsx|vue)$/.test(entry)) out.push(path);
  }
  return out;
}

function specifiers(code) {
  const found = [];
  const patterns = [
    /\bfrom\s+["']([^"']+)["']/g,
    /\bimport\s+["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) found.push(match[1]);
  }
  return found;
}

function forbiddenFor(file) {
  const path = file.replaceAll("\\", "/");
  if (path.includes("/Domain/")) return DOMAIN_FORBIDDEN;
  if (path.includes("/UseCases/")) return USE_CASE_FORBIDDEN;
  if (path.includes("/UI/")) return UI_FORBIDDEN;
  return null;
}

const violations = [];

for (const file of walk(FEATURES)) {
  const rules = forbiddenFor(file);
  if (!rules) continue;

  const lines = readFileSync(file, "utf8").split("\n");
  for (let i = 0; i < lines.length; i++) {
    for (const spec of specifiers(lines[i])) {
      if (rules.some((rule) => rule.test(spec))) {
        violations.push({
          file: relative(ROOT, file),
          line: i + 1,
          spec,
        });
      }
    }
  }
}

if (violations.length === 0) {
  console.log(
    "✅ architecture: Domain/UseCases/UI respetan la regla de dependencias.",
  );
  process.exit(0);
}

console.error("❌ Dependencias prohibidas por la arquitectura:\n");
for (const v of violations) {
  console.error(`  ${v.file}:${v.line}  ${v.spec}`);
}
console.error(
  "\nMueve el acceso a frameworks/infraestructura a un adaptador o al composition root.",
);
process.exit(1);

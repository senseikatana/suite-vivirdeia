#!/usr/bin/env bun
/**
 * gitguardian-incidents.mjs — automatiza incidentes de GitGuardian.
 *
 * No imprime valores de secretos: solo IDs, tipo de detector, severidad,
 * repositorio, fichero y estado. Por defecto es **dry-run**: para modificar
 * algo hay que pasar `--apply`.
 *
 * Requiere un token con scopes `incidents:read` e `incidents:write`:
 *
 *   export GITGUARDIAN_INCIDENTS_TOKEN="..."
 *   bun run security:incidents -- --repo senseikatana/suite-vivirdeia
 *
 * El token de `ggshield auth login` solo tiene `scan`; no sirve para esto.
 *
 * Ejemplos:
 *   bun run security:incidents -- --repo senseikatana/suite-vivirdeia
 *   bun run security:incidents -- --repo senseikatana/suite-vivirdeia \
 *     --file workers/.dev.vars.example --ignore false_positive --apply
 *   bun run security:incidents -- --incident 12345 --resolve --apply
 */

const API_BASE =
  process.env.GITGUARDIAN_API_URL ?? "https://api.gitguardian.com";
const TOKEN =
  process.env.GITGUARDIAN_INCIDENTS_TOKEN ??
  process.env.GITGUARDIAN_API_KEY ??
  "";

const IGNORE_REASONS = new Set([
  "false_positive",
  "test_credential",
  "low_risk",
  "invalid",
]);

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      out.help = true;
      continue;
    }
    if (!arg.startsWith("--")) {
      out._.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    if (eq !== -1) {
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      out[key] = next;
      i++;
    } else {
      out[key] = true;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  printHelp();
  process.exit(0);
}

if (!TOKEN) {
  console.error(
    "❌ Falta GITGUARDIAN_INCIDENTS_TOKEN (o GITGUARDIAN_API_KEY).\n" +
      "   Crea un PAT con scopes incidents:read e incidents:write en:\n" +
      "   https://dashboard.gitguardian.com/api/personal-access-tokens\n" +
      "   y expórtalo solo en tu shell. No lo escribas en el repo.",
  );
  process.exit(1);
}

const config = {
  statuses: String(args.status ?? "TRIGGERED,ASSIGNED")
    .split(",")
    .map((status) => status.trim().toUpperCase())
    .filter(Boolean),
  severity: args.severity ? String(args.severity) : undefined,
  repo: args.repo ? String(args.repo) : undefined,
  file: args.file ? String(args.file) : undefined,
  secretType: args["secret-type"] ? String(args["secret-type"]) : undefined,
  incidentIds: args.incident
    ? String(args.incident)
        .split(",")
        .map((id) => Number(id.trim()))
        .filter((id) => Number.isInteger(id) && id > 0)
    : [],
  limit: args.limit ? Number(args.limit) : 100,
  ignore: args.ignore ? String(args.ignore) : undefined,
  resolve: Boolean(args.resolve),
  secretRevoked: String(args["secret-revoked"] ?? "true") !== "false",
  apply: Boolean(args.apply),
  json: Boolean(args.json),
  verbose: Boolean(args.verbose),
};

if (config.ignore && !IGNORE_REASONS.has(config.ignore)) {
  console.error(
    `❌ --ignore debe ser uno de: ${[...IGNORE_REASONS].join(", ")}`,
  );
  process.exit(1);
}
if (config.ignore && config.resolve) {
  console.error("❌ --ignore y --resolve son mutuamente excluyentes.");
  process.exit(1);
}
if (!Number.isFinite(config.limit) || config.limit < 1) {
  console.error("❌ --limit debe ser un número mayor que 0.");
  process.exit(1);
}

const mutation = Boolean(config.ignore || config.resolve);
const dryRun = mutation && !config.apply;

function printHelp() {
  console.log(`GitGuardian incidents — automatización segura

Uso:
  bun run security:incidents -- [opciones]

Filtros:
  --repo <full_name>       Repositorio exacto (ej. senseikatana/suite-vivirdeia)
  --file <substring>       Fichero/ruta que contenga el texto
  --secret-type <texto>    Detector (ej. "Generic High Entropy")
  --severity <nivel>       critical|high|medium|low|info|unknown
  --status <lista>         TRIGGERED,ASSIGNED (por defecto), RESOLVED, IGNORED, ALL
  --incident <id[,id]>     IDs concretos; ignora los filtros de listado
  --limit <n>              Máximo de incidentes a procesar (por defecto 100)

Acciones:
  --ignore <razón>         false_positive|test_credential|low_risk|invalid
  --resolve                Marca el incidente como resuelto
  --secret-revoked false   Con --resolve: no marca el secreto como revocado
  --apply                  Ejecuta los cambios (sin esto es dry-run)

Salida:
  --json                   JSON sanitizado (sin valores de secretos)
  --verbose                Muestra todas las ocurrencias (repo/fichero)
  -h, --help               Esta ayuda

Token:
  GITGUARDIAN_INCIDENTS_TOKEN (o GITGUARDIAN_API_KEY) con scopes
  incidents:read e incidents:write.

Ejemplos:
  bun run security:incidents -- --repo senseikatana/suite-vivirdeia
  bun run security:incidents -- --repo senseikatana/suite-vivirdeia \\
    --file workers/.dev.vars.example --ignore false_positive --apply
  bun run security:incidents -- --incident 12345 --resolve --apply
`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function api(path, init = {}, attempt = 1) {
  const headers = {
    Authorization: `Token ${TOKEN}`,
    Accept: "application/json",
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(init.headers ?? {}),
  };

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`No se pudo conectar con GitGuardian: ${message}`, {
      cause: err,
    });
  }

  if (response.status === 429 && attempt <= 3) {
    const retry = Number(response.headers.get("retry-after") ?? 2);
    await sleep(Math.max(1, retry) * 1_000);
    return api(path, init, attempt + 1);
  }

  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    const detail =
      typeof data === "object" && data && "detail" in data
        ? String(data.detail)
        : `HTTP ${response.status}`;
    const error = new Error(`GitGuardian API ${response.status}: ${detail}`);
    error.status = response.status;
    throw error;
  }

  return data;
}

async function listIncidents() {
  if (config.incidentIds.length > 0) {
    const details = [];
    for (const id of config.incidentIds) {
      details.push(await api(`/v1/incidents/secrets/${id}`));
    }
    return details;
  }

  const statuses = config.statuses.includes("ALL") ? [null] : config.statuses;
  const all = [];

  for (const status of statuses) {
    for (let page = 1; page <= 20; page++) {
      const params = new URLSearchParams({
        per_page: "100",
        page: String(page),
      });
      if (status) params.set("status", status);
      if (config.severity) params.set("severity", config.severity);

      const batch = await api(`/v1/incidents/secrets?${params.toString()}`);
      const items = Array.isArray(batch) ? batch : (batch?.items ?? []);
      if (items.length === 0) break;
      all.push(...items);
      if (items.length < 100 || all.length >= config.limit) break;
    }
    if (all.length >= config.limit) break;
  }

  return [
    ...new Map(all.map((incident) => [incident.id, incident])).values(),
  ].slice(0, config.limit);
}

async function enrich(incident) {
  if (!config.repo && !config.file && !config.verbose && !config.json) {
    return incident;
  }
  if (Array.isArray(incident.occurrences) && incident.occurrences.length > 0) {
    return incident;
  }
  try {
    return await api(`/v1/incidents/secrets/${incident.id}`);
  } catch (err) {
    console.warn(
      `⚠️  No pude leer el detalle del incidente ${incident.id}: ${err.message}`,
    );
    return incident;
  }
}

function occurrencesOf(incident) {
  return Array.isArray(incident.occurrences) ? incident.occurrences : [];
}

function matches(incident) {
  const occurrences = occurrencesOf(incident);

  if (config.repo) {
    const target = config.repo.toLowerCase();
    const found = occurrences.some((occurrence) => {
      const source = occurrence.source ?? {};
      return [source.full_name, source.full_path].some(
        (value) => typeof value === "string" && value.toLowerCase() === target,
      );
    });
    if (!found) return false;
  }

  if (config.file) {
    const target = config.file.toLowerCase();
    const found = occurrences.some(
      (occurrence) =>
        typeof occurrence.filepath === "string" &&
        occurrence.filepath.toLowerCase().includes(target),
    );
    if (!found) return false;
  }

  if (config.secretType) {
    const detector = incident.detector ?? {};
    const text =
      `${detector.display_name ?? ""} ${detector.name ?? ""}`.toLowerCase();
    if (!text.includes(config.secretType.toLowerCase())) return false;
  }

  return true;
}

function summarize(incident) {
  const occurrences = occurrencesOf(incident);
  const first = occurrences[0] ?? {};
  return {
    id: incident.id,
    status: incident.status,
    severity: incident.severity,
    validity: incident.validity,
    detector:
      incident.detector?.display_name ??
      incident.detector?.name ??
      "desconocido",
    occurrences: incident.occurrences_count ?? occurrences.length,
    repo: first.source?.full_name ?? first.source?.full_path ?? "desconocido",
    file: first.filepath ?? "desconocido",
    files: occurrences
      .map((occurrence) => occurrence.filepath)
      .filter((value) => typeof value === "string"),
    url: incident.gitguardian_url,
  };
}

async function mutate(incident) {
  if (config.ignore) {
    return api(`/v1/incidents/secrets/${incident.id}/ignore`, {
      method: "POST",
      body: JSON.stringify({ ignore_reason: config.ignore }),
    });
  }
  if (config.resolve) {
    return api(`/v1/incidents/secrets/${incident.id}/resolve`, {
      method: "POST",
      body: JSON.stringify({ secret_revoked: config.secretRevoked }),
    });
  }
  return null;
}

async function main() {
  const listed = await listIncidents();
  const enriched = [];
  for (const incident of listed) {
    enriched.push(await enrich(incident));
  }

  const matched = enriched.filter(matches);
  const summaries = matched.map(summarize);

  if (config.json) {
    console.log(
      JSON.stringify(
        {
          dryRun,
          mutation,
          ignore: config.ignore ?? null,
          resolve: config.resolve,
          secretRevoked: config.secretRevoked,
          count: summaries.length,
          incidents: summaries,
        },
        null,
        2,
      ),
    );
  } else {
    if (summaries.length === 0) {
      console.log("No hay incidentes que coincidan con los filtros.");
      return;
    }

    console.log(
      `${summaries.length} incidente(s)` +
        (dryRun ? " (dry-run; añade --apply para modificar)" : ""),
    );
    console.log("");
    for (const item of summaries) {
      console.log(
        `#${item.id}  ${item.status}  ${item.severity}  ` +
          `${item.detector}  ${item.occurrences} ocurrencia(s)`,
      );
      console.log(`   repo: ${item.repo}`);
      console.log(`   file: ${item.file}`);
      if (config.verbose && item.files.length > 1) {
        for (const file of item.files.slice(0, 20)) {
          console.log(`         ${file}`);
        }
      }
      if (item.url) console.log(`   ${item.url}`);
      if (mutation) {
        const action = config.ignore
          ? `ignore (${config.ignore})`
          : `resolve (secret_revoked=${config.secretRevoked})`;
        console.log(`   → ${dryRun ? "DRY-RUN: " : ""}${action}`);
      }
      console.log("");
    }
  }

  if (!mutation) return;

  if (dryRun) {
    console.log(
      "DRY-RUN: no se ha modificado nada. Repite con --apply para aplicar.",
    );
    return;
  }

  let ok = 0;
  let failed = 0;
  for (const incident of matched) {
    try {
      const result = await mutate(incident);
      const status = result?.status ?? "ok";
      ok++;
      console.log(`✅ #${incident.id} → ${status}`);
    } catch (err) {
      failed++;
      console.error(`❌ #${incident.id}: ${err.message}`);
    }
    await sleep(150);
  }

  console.log("");
  console.log(`Resumen: ${ok} modificado(s), ${failed} fallido(s).`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`❌ ${err.message}`);
  if (err.status === 401) {
    console.error("   El token no es válido o ha caducado.");
  } else if (err.status === 403) {
    console.error(
      "   El token no tiene scope incidents:read/incidents:write. " +
        "Crea un PAT con esos scopes en GitGuardian.",
    );
  }
  process.exit(1);
});

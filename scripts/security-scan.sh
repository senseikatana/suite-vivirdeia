#!/usr/bin/env bash
# security-scan.sh — endurecimiento de secretos, fugas y variables de entorno.
#
# Seguro de ejecutar en local y en CI. No imprime valores de secretos: solo
# nombres de fichero y números de línea. No depende de herramientas externas:
# si `ggshield`/`gitleaks` no están instalados, avisa y continúa.
#
# Uso:
#   bun run security:scan
#   bash scripts/security-scan.sh
#
# Sale con código != 0 si encuentra un problema real.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT" || exit 1

FAILED=0
section() { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }
ok()      { printf '  \033[32m✅ %s\033[0m\n' "$*"; }
warn()    { printf '  \033[33m⚠️  %s\033[0m\n' "$*"; }
fail()    { printf '  \033[31m❌ %s\033[0m\n' "$*"; FAILED=1; }

# Ficheros que se excluyen del grep de patrones: lockfiles enormes y los dos
# falsos positivos conocidos (documentación con placeholders y vector de test).
PATTERN_EXCLUDES='^(bun\.lock|wiki/03-variables-de-entorno\.md|workers/test/crypto\.test\.ts)$'

# ---------------------------------------------------------------------------
# 1. .env local: ignorado, no trackeado y con permisos 600.
# ---------------------------------------------------------------------------
section "1. Verificación de .env local"

if git rev-parse --git-dir >/dev/null 2>&1; then
  if git check-ignore -q .env 2>/dev/null; then
    ok ".env está ignorado por .gitignore"
  elif [ -f .env ]; then
    fail ".env existe pero NO está ignorado por .gitignore"
  else
    warn ".env no existe en este árbol; se omite la comprobación de ignorado"
  fi

  if git ls-files --error-unmatch .env >/dev/null 2>&1; then
    fail ".env está VERSIONADO: ejecuta 'git rm --cached .env' y rota los secretos"
  else
    ok ".env no está trackeado"
  fi
else
  warn "No es un repositorio git; se omiten las comprobaciones basadas en git"
fi

if [ -f .env ]; then
  perms="$(stat -c '%a' .env 2>/dev/null || stat -f '%Lp' .env 2>/dev/null || echo '?')"
  if [ "$perms" = "600" ]; then
    ok ".env tiene permisos 600"
  else
    fail ".env tiene permisos '$perms' (esperado 600): ejecuta 'chmod 600 .env'"
  fi
else
  warn ".env no existe; se omiten las comprobaciones de permisos"
fi

# ---------------------------------------------------------------------------
# 2. Ficheros sensibles versionados.
# ---------------------------------------------------------------------------
section "2. Ficheros sensibles versionados"

# Plantillas permitidas a propósito (.env.example, .dev.vars.example).
SENSITIVE_RE='(^|/)\.env($|\.)|(^|/)\.dev\.vars($|\.)|\.(pem|key|p12|pfx)$|(^|/)secrets/'
sensitive_hits="$(git ls-files 2>/dev/null \
  | grep -Ev '(^|/)\.env\.example$|(^|/)\.dev\.vars\.example$' \
  | grep -Ei "$SENSITIVE_RE" || true)"

if [ -n "$sensitive_hits" ]; then
  fail "Ficheros sensibles versionados (elimínalos del índice y rota las claves):"
  printf '     %s\n' $sensitive_hits
else
  ok "No hay ficheros sensibles versionados"
fi

# ---------------------------------------------------------------------------
# 3. .env.example: solo placeholders, sin valores reales.
# ---------------------------------------------------------------------------
section "3. .env.example sin valores reales"

SECRET_VARS='DATABASE_URL|BETTER_AUTH_SECRET|SECRETS_KEY|RADIUM_API_KEY|TELEGRAM_BOT_TOKEN|TELEGRAM_WEBHOOK_SECRET|OPENAI_API_KEY|GROQ_API_KEY|ANTHROPIC_API_KEY'
if [ -f .env.example ]; then
  # Busca asignaciones no vacías en variables que deben quedar vacías.
  example_hits="$(grep -nE "^[[:space:]]*(${SECRET_VARS})=.+" .env.example 2>/dev/null \
    | cut -d: -f1 || true)"
  if [ -n "$example_hits" ]; then
    fail ".env.example tiene valores reales en las líneas: $(echo "$example_hits" | tr '\n' ' ')"
  else
    ok ".env.example solo contiene placeholders"
  fi
else
  warn ".env.example no existe"
fi

# ---------------------------------------------------------------------------
# 4. Patrones de secretos en ficheros versionados (sin imprimir valores).
# ---------------------------------------------------------------------------
section "4. Patrones de secretos en ficheros trackeados"

# Detectores de claves conocidas y claves privadas. Solo se reporta file:line.
SECRET_PATTERN='AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|-----BEGIN (RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----|sk-[A-Za-z0-9_-]{20,}'

scan_files="$(git ls-files 2>/dev/null | grep -Ev "$PATTERN_EXCLUDES" || true)"

if [ -n "$scan_files" ]; then
  # 'git grep -n' imprime "fichero:línea:contenido"; cortamos el contenido para
  # no filtrar nunca el valor del secreto.
  pattern_hits="$(echo "$scan_files" | tr '\n' '\0' \
    | xargs -0 git grep -nIE "$SECRET_PATTERN" -- 2>/dev/null \
    | cut -d: -f1,2 || true)"
  if [ -n "$pattern_hits" ]; then
    fail "Posibles secretos en ficheros versionados (revisa y rota si es real):"
    printf '     %s\n' $pattern_hits
  else
    ok "Sin patrones de secretos conocidos en ficheros versionados"
  fi
else
  warn "No hay ficheros versionados que escanear"
fi

# ---------------------------------------------------------------------------
# 5. Escáneres externos opcionales (ggshield / gitleaks).
# ---------------------------------------------------------------------------
section "5. Escáneres de secretos externos (opcionales)"

if command -v ggshield >/dev/null 2>&1; then
  if [ -z "${GITGUARDIAN_API_KEY:-}" ]; then
    warn "ggshield instalado sin GITGUARDIAN_API_KEY; se omite (exporta la clave para activarlo)"
  else
    gg_out="$(mktemp)"
    if ggshield secret scan path -r . >"$gg_out" 2>&1; then
      ok "ggshield: sin secretos detectados"
    elif grep -qiE 'unauthorized|api key|not authenticated|authentication' "$gg_out"; then
      warn "ggshield no pudo autenticarse; revisa GITGUARDIAN_API_KEY"
    else
      fail "ggshield detectó posibles secretos (ejecuta 'ggshield secret scan path -r .')"
    fi
    rm -f "$gg_out"
  fi
else
  warn "ggshield no instalado; se omite (instala: pipx install ggshield)"
fi

if command -v gitleaks >/dev/null 2>&1; then
  if gitleaks detect --no-banner --redact --config .gitleaks.toml --source . >/dev/null 2>&1; then
    ok "gitleaks: sin secretos detectados"
  else
    fail "gitleaks detectó posibles secretos (ejecuta 'gitleaks detect --redact -v --config .gitleaks.toml')"
  fi
else
  warn "gitleaks no instalado; se omite"
fi

# ---------------------------------------------------------------------------
# 6. Auditoría de dependencias.
# ---------------------------------------------------------------------------
section "6. Auditoría de dependencias (bun audit)"

# Las vulnerabilidades de dependencias de desarrollo transitorias NO se tratan
# como fallo de las comprobaciones de secretos/entorno: el CI tiene un job
# dedicado (`bun audit`) que sí actúa como puerta, y Dependabot propone las
# actualizaciones. Aquí se reportan como aviso accionable.
if command -v bun >/dev/null 2>&1; then
  if bun audit --production; then
    ok "bun audit --production: sin vulnerabilidades en dependencias de runtime"
  else
    fail "bun audit --production encontró vulnerabilidades de runtime"
  fi
  # Las CVEs de devDependencies (toolchain) no afectan al Worker desplegado;
  # se reportan como aviso accionable, no como fallo de este escaneo.
  if ! bun audit >/dev/null 2>&1; then
    warn "bun audit (dev) tiene hallazgos; ejecuta 'bun audit' para verlos"
  fi
else
  warn "bun no instalado; se omite bun audit"
fi

# ---------------------------------------------------------------------------
# Resumen.
# ---------------------------------------------------------------------------
echo
if [ "$FAILED" -eq 0 ]; then
  printf '\033[32m✔ security:scan OK\033[0m\n'
  exit 0
else
  printf '\033[31m✘ security:scan encontró problemas (ver arriba)\033[0m\n'
  exit 1
fi

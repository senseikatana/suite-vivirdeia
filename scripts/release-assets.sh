#!/usr/bin/env bash
#
# release-assets.sh — empaqueta el build de producción para el GitHub Release.
#
# El versionado (SemVer, CHANGELOG, tag, push y GitHub Release) lo gestiona la
# función de shell `onGit push -r`; este script solo crea los assets que el hook
# global de `onGit` sube con:
#
#   gh release upload "$tag" artifacts/* --clobber
#
# Uso:
#   bash scripts/release-assets.sh v0.3.0
#   bun run release:assets -- v0.3.0
#
# Genera en artifacts/ (ignorado por git):
#   suite-vivirdeia-v0.3.0-worker.tar.gz
#   suite-vivirdeia-v0.3.0-worker.zip
#   SHA256SUMS
#
# Antes de empaquetar comprueba que dist-worker no contenga .env, .dev.vars,
# node_modules, .git ni valores de secretos del .env local. El empaquetado fija
# orden, mtime y propietarios para no depender de metadatos locales (el
# contenido depende del build; Astro puede incluir valores aleatorios).

set -euo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
cd -- "$ROOT"

ARTIFACTS_DIR="$ROOT/artifacts"
BUILD_DIR="$ROOT/dist-worker"

if [[ -t 1 && -z "${NO_COLOR:-}" ]]; then
  BOLD=$'\033[1m'
  DIM=$'\033[2m'
  RED=$'\033[31m'
  GREEN=$'\033[32m'
  YELLOW=$'\033[33m'
  CYAN=$'\033[36m'
  RESET=$'\033[0m'
else
  BOLD='' DIM='' RED='' GREEN='' YELLOW='' CYAN='' RESET=''
fi

step() { printf '\n%s▶ %s%s\n' "$BOLD$CYAN" "$*" "$RESET"; }
info() { printf '  %s\n' "$*"; }
item() { printf '    %s\n' "$*"; }
ok() { printf '  %s✓%s %s\n' "$GREEN" "$RESET" "$*"; }
warn() { printf '  %s!%s %s\n' "$YELLOW" "$RESET" "$*" >&2; }
die() {
  printf '  %s✗%s %s\n' "$RED" "$RESET" "$*" >&2
  exit 1
}

usage() {
  printf 'Uso: %s vX.Y.Z\n' "${BASH_SOURCE[0]}" >&2
  printf 'Ejemplo: bash scripts/release-assets.sh v0.3.0\n' >&2
}

# ---------------------------------------------------------------------------
# Argumentos
# ---------------------------------------------------------------------------

# `bun run release:assets -- v0.3.0` puede entregar el separador como argv[1].
if [[ "${1:-}" == "--" ]]; then
  shift
fi

TAG="${1:-}"
if [[ -z "$TAG" ]]; then
  usage
  exit 2
fi

if [[ ! "$TAG" =~ ^v([0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?)$ ]]; then
  die "Tag inválido: '$TAG'. Se espera el formato vX.Y.Z (por ejemplo v0.3.0)."
fi
VERSION="${BASH_REMATCH[1]}"

# ---------------------------------------------------------------------------
# Requisitos
# ---------------------------------------------------------------------------

for command in bun tar zip unzip sha256sum find grep stat git; do
  command -v "$command" >/dev/null 2>&1 || die "Falta el comando requerido: $command"
done

if [[ ! -f "$ROOT/package.json" ]]; then
  die "No se encontró package.json en $ROOT."
fi

PKG_NAME="$(
  sed -n 's/^[[:space:]]*"name"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' \
    "$ROOT/package.json" | head -n 1
)"
PKG_NAME="${PKG_NAME:-suite-vivirdeia}"

PKG_VERSION="$(
  sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' \
    "$ROOT/package.json" | head -n 1
)"

DIR_NAME="${PKG_NAME}-v${VERSION}-worker"
TAR_NAME="${DIR_NAME}.tar.gz"
ZIP_NAME="${DIR_NAME}.zip"
TAR_PATH="$ARTIFACTS_DIR/$TAR_NAME"
ZIP_PATH="$ARTIFACTS_DIR/$ZIP_NAME"
SUMS_PATH="$ARTIFACTS_DIR/SHA256SUMS"

printf '\n%s▶ assets · v%s%s\n' "$BOLD$CYAN" "$VERSION" "$RESET"
info "Tag: $TAG"
info "Origen: dist-worker/"
info "Destino: artifacts/"

if [[ -n "$PKG_VERSION" && "$PKG_VERSION" != "$VERSION" ]]; then
  warn "package.json está en v$PKG_VERSION y el tag es v$VERSION."
  warn "El flujo onGit debería haber sincronizado la versión; revisa el empaquetado."
fi

if git rev-parse -q --verify "refs/tags/$TAG" >/dev/null 2>&1; then
  tag_commit="$(git rev-list -n 1 "$TAG")"
  head_commit="$(git rev-parse HEAD)"
  if [[ "$tag_commit" != "$head_commit" ]]; then
    warn "El tag $TAG apunta a ${tag_commit:0:7}, no a HEAD (${head_commit:0:7})."
    warn "Los assets se generan desde el árbol actual, no desde el tag."
  fi
else
  warn "El tag $TAG no existe localmente; se empaqueta el árbol actual."
fi

# ---------------------------------------------------------------------------
# Build
# ---------------------------------------------------------------------------

step "Build del Worker"
bun run build:worker

[[ -d "$BUILD_DIR" ]] || die "No existe dist-worker tras 'bun run build:worker'."
[[ -f "$BUILD_DIR/server/entry.mjs" ]] || die "Falta dist-worker/server/entry.mjs."
[[ ! -e "$BUILD_DIR/server/.dev.vars" ]] || die "El build contiene dist-worker/server/.dev.vars."

# ---------------------------------------------------------------------------
# Comprobación de seguridad
# ---------------------------------------------------------------------------

step "Comprobación de seguridad"

forbidden=()
while IFS= read -r -d '' path; do
  forbidden+=("$path")
done < <(
  find "$BUILD_DIR" \
    \( -name '.env' -o -name '.env.*' \
       -o -name '.dev.vars' -o -name '.dev.vars.*' \
       -o -name 'node_modules' -o -name '.git' \) \
    -print0 2>/dev/null || true
)

if (( ${#forbidden[@]} > 0 )); then
  printf '  %s✗%s Rutas prohibidas en dist-worker:\n' "$RED" "$RESET" >&2
  for entry in "${forbidden[@]:0:20}"; do
    printf '    %s\n' "${entry#"$ROOT/"}" >&2
  done
  die "El build contiene rutas que nunca deben publicarse."
fi

symlinks="$(find "$BUILD_DIR" -type l -print 2>/dev/null || true)"
if [[ -n "$symlinks" ]]; then
  warn "Hay symlinks en dist-worker; revisa que no apunten fuera del artefacto:"
  while IFS= read -r entry; do
    [[ -n "$entry" ]] && printf '    %s\n' "${entry#"$ROOT/"}" >&2
  done <<< "$symlinks"
fi

wrangler_state="$(find "$BUILD_DIR" -type d -name '.wrangler' -print 2>/dev/null || true)"
if [[ -n "$wrangler_state" ]]; then
  warn "Se excluirá el estado local de Wrangler del paquete."
fi

secret_findings=()

# Patrones conocidos de credenciales (solo nombres de archivo, nunca el valor).
# - postgres: exige usuario:contraseña@host.tld real (no plantillas `${...}`).
# - private key: exige material base64 tras la cabecera PEM.
secret_pattern='postgres(ql)?://[A-Za-z0-9_.-]+:[^@[:space:]"<>`$%{}]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----(\\n|\\r|[[:space:]])+[A-Za-z0-9+/=]{40,}|sk-[A-Za-z0-9_-]{20,}|[0-9]{8,10}:[A-Za-z0-9_-]{35}'
while IFS= read -r file; do
  [[ -n "$file" ]] && secret_findings+=("${file#"$ROOT/"} (patrón de credencial)")
done < <(grep -rIlE -- "$secret_pattern" "$BUILD_DIR" 2>/dev/null || true)

# Valores reales del .env local que hayan acabado dentro del bundle.
if [[ -f "$ROOT/.env" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^[[:space:]]*# ]] && continue
    [[ "$line" =~ ^[[:space:]]*([A-Za-z0-9_]+)[[:space:]]*=[[:space:]]*(.*)$ ]] || continue

    key="${BASH_REMATCH[1]}"
    value="${BASH_REMATCH[2]}"
    value="${value%$'\r'}"
    value="${value%"${value##*[![:space:]]}"}"

    if [[ "$value" =~ ^\"(.*)\"$ ]]; then
      value="${BASH_REMATCH[1]}"
    elif [[ "$value" =~ ^\'(.*)\'$ ]]; then
      value="${BASH_REMATCH[1]}"
    fi

    (( ${#value} >= 16 )) || continue
    [[ "$key" =~ (SECRET|TOKEN|KEY|PASSWORD|DATABASE_URL) ]] || continue
    [[ "$value" =~ ^(changeme|example|your[-_]|xxx) ]] && continue

    while IFS= read -r file; do
      [[ -n "$file" ]] && secret_findings+=("${file#"$ROOT/"} (valor de $key)")
    done < <(grep -rlF -- "$value" "$BUILD_DIR" 2>/dev/null || true)
  done < "$ROOT/.env"
fi

if (( ${#secret_findings[@]} > 0 )); then
  printf '  %s✗%s Posibles secretos dentro de dist-worker:\n' "$RED" "$RESET" >&2
  for entry in "${secret_findings[@]:0:20}"; do
    printf '    %s\n' "$entry" >&2
  done
  die "El build no es apto para publicar: contiene credenciales."
fi

ok "Sin .env, .dev.vars, node_modules, .git ni secretos detectados."
ok "Build listo: $(find "$BUILD_DIR" -type f | wc -l | tr -d ' ') archivos."

# ---------------------------------------------------------------------------
# Empaquetado
# ---------------------------------------------------------------------------

step "Empaquetado"

mkdir -p "$ARTIFACTS_DIR"

# El hook sube artifacts/*: elimina restos de versiones anteriores para no
# adjuntar builds antiguos al Release actual.
rm -f -- "$ARTIFACTS_DIR/${PKG_NAME}-"*-worker.tar.gz \
  "$ARTIFACTS_DIR/${PKG_NAME}-"*-worker.zip \
  "$SUMS_PATH"

STAGE="$(mktemp -d "${TMPDIR:-/tmp}/suite-release-assets.XXXXXX")"
cleanup() {
  rm -rf -- "$STAGE"
}
trap cleanup EXIT

cp -a "$BUILD_DIR" "$STAGE/$DIR_NAME"

# Estado local de Wrangler: fuera del artefacto.
find "$STAGE/$DIR_NAME" -depth -type d -name '.wrangler' -exec rm -rf -- {} + 2>/dev/null || true

# mtime fijo para que zip/tar sean reproducibles para el mismo build.
TZ=UTC find "$STAGE/$DIR_NAME" -exec touch -h -t 200001010000.00 {} + 2>/dev/null || true

tar --sort=name \
  --mtime=@0 \
  --owner=0 \
  --group=0 \
  --numeric-owner \
  -czf "$TAR_PATH" \
  -C "$STAGE" "$DIR_NAME"

(
  cd "$STAGE"
  zip -r -q -X "$ZIP_PATH" "$DIR_NAME"
)

[[ -s "$TAR_PATH" ]] || die "No se creó $TAR_NAME."
[[ -s "$ZIP_PATH" ]] || die "No se creó $ZIP_NAME."

# ---------------------------------------------------------------------------
# Verificación de los archivos
# ---------------------------------------------------------------------------

step "Verificación de los archivos"

for archive in "$TAR_PATH" "$ZIP_PATH"; do
  if [[ "$archive" == *.tar.gz ]]; then
    entries="$(tar -tzf "$archive")"
  else
    entries="$(unzip -Z1 "$archive")"
  fi

  [[ -n "$entries" ]] || die "$(basename "$archive") está vacío."

  if ! grep -qx -- "$DIR_NAME/server/entry.mjs" <<< "$entries"; then
    die "$(basename "$archive") no contiene $DIR_NAME/server/entry.mjs."
  fi

  unsafe="$(grep -E -- '(^|/)(\.env(\..*)?|\.dev\.vars(\..*)?|node_modules|\.git)(/|$)' <<< "$entries" || true)"
  if [[ -n "$unsafe" ]]; then
    printf '  %s✗%s Rutas prohibidas en %s:\n' "$RED" "$RESET" "$(basename "$archive")" >&2
    while IFS= read -r entry; do
      [[ -n "$entry" ]] && printf '    %s\n' "$entry" >&2
    done <<< "$unsafe"
    die "El artefacto contiene rutas prohibidas."
  fi

  file_count="$(wc -l <<< "$entries" | tr -d ' ')"
  ok "$(basename "$archive") · $file_count entradas"
done

# ---------------------------------------------------------------------------
# Checksums
# ---------------------------------------------------------------------------

(
  cd "$ARTIFACTS_DIR"
  sha256sum "$TAR_NAME" "$ZIP_NAME" > SHA256SUMS
  sha256sum -c SHA256SUMS >/dev/null
)

step "Artefactos"

for file in "$TAR_PATH" "$ZIP_PATH"; do
  size_bytes="$(stat -c '%s' "$file")"
  size_human="$(du -h -- "$file" | cut -f1)"
  printf '  %s%s%s · %s (%s bytes)\n' "$BOLD" "$(basename "$file")" "$RESET" "$size_human" "$size_bytes"
done

info "SHA-256:"
while read -r hash name; do
  item "$hash  $name"
done < "$SUMS_PATH"

extra="$(find "$ARTIFACTS_DIR" -maxdepth 1 -type f \
  ! -name "$TAR_NAME" ! -name "$ZIP_NAME" ! -name 'SHA256SUMS' -print)"
if [[ -n "$extra" ]]; then
  warn "Hay otros archivos en artifacts/ que el hook también subiría con artifacts/*:"
  while IFS= read -r file; do
    [[ -n "$file" ]] && printf '    %s\n' "${file#"$ROOT/"}" >&2
  done <<< "$extra"
fi

step "Siguiente"
item "El hook de onGit sube los assets con:"
item "gh release upload \"$TAG\" artifacts/* --clobber"
item "Verificación local: (cd artifacts && sha256sum -c SHA256SUMS)"

printf '\n%s✓ Assets de v%s listos.%s\n' "$GREEN" "$VERSION" "$RESET"

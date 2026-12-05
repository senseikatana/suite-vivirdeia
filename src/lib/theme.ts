/**
 * Utilidades de tema (cliente). Solo se llaman desde islas/interacciones.
 *
 * - `light` / `dark`: forzado.
 * - `system`: sigue `prefers-color-scheme`.
 *
 * La preferencia se guarda en `localStorage` y la clase `.dark` se aplica a
 * `<html>`. El script inline de los layouts la aplica antes del primer pintado
 * para evitar el destello.
 */
export type Theme = "light" | "dark" | "system";

const KEY = "theme";

export function getStoredTheme(): Theme {
  if (typeof localStorage === "undefined") return "system";
  const value = localStorage.getItem(KEY);
  return value === "light" || value === "dark" || value === "system"
    ? value
    : "system";
}

export function prefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

export function resolveTheme(theme: Theme): "light" | "dark" {
  if (theme === "system") return prefersDark() ? "dark" : "light";
  return theme;
}

export function applyTheme(theme: Theme): void {
  if (typeof document === "undefined") return;
  const resolved = resolveTheme(theme);
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
}

export function setTheme(theme: Theme): void {
  if (typeof localStorage !== "undefined") localStorage.setItem(KEY, theme);
  applyTheme(theme);
}

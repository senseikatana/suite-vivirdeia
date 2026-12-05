export type TranslateParams = Record<string, string | number>;

/** Lee una clave anidada (`nav.projects`) de un diccionario ya cargado. */
function readPath(source: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((acc, part) => {
    if (!acc || typeof acc !== "object") return undefined;
    return (acc as Record<string, unknown>)[part];
  }, source);
}

/**
 * Traduce con un diccionario ya cargado (una sola locale, sin importar los
 * cuatro JSON). Lo usan las islas Vue, que reciben `messages` como prop.
 */
export function translate(
  messages: unknown,
  key: string,
  params?: TranslateParams,
): string {
  const value = readPath(messages, key);
  if (typeof value !== "string") return key;
  if (!params) return value;

  return value.replace(/\{(\w+)\}/g, (_match, name: string) =>
    params[name] === undefined ? `{${name}}` : String(params[name]),
  );
}

/** Crea una función `t` ligada a un diccionario de una locale. */
export function createTranslator(
  messages: unknown,
): (key: string, params?: TranslateParams) => string {
  return (key, params) => translate(messages, key, params);
}

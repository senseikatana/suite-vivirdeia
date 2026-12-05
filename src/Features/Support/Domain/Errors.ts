/** Límite anti-abuso de mensajes del visitante por hora. */
export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitError";
  }
}

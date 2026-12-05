/**
 * Auth local del build estático.
 *
 * Reemplaza a Better Auth cuando no hay servidor: los usuarios y la sesión
 * viven en `localStorage`. La contraseña se guarda como SHA-256 con sal de
 * email. Es una demo local, no un sistema de seguridad real: cualquiera con
 * acceso al navegador puede leer los datos.
 */
import { KEYS, nowIso, readJson, removeKey, uid, writeJson } from "./storage";

export interface LocalUser {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface StoredUser extends LocalUser {
  passwordHash: string;
}

interface Session {
  userId: string;
  at: string;
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function hashPassword(email: string, password: string): Promise<string> {
  return sha256(`${email.toLowerCase()}:${password}:mi-suite-local`);
}

function listUsers(): StoredUser[] {
  return readJson<StoredUser[]>(KEYS.users, []);
}

function saveUsers(users: StoredUser[]): void {
  writeJson(KEYS.users, users);
}

function publicUser(user: StoredUser): LocalUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Usuario de la sesión actual, o `null`. */
export function getSessionUser(): LocalUser | null {
  const session = readJson<Session | null>(KEYS.session, null);
  if (!session?.userId) return null;
  const user = listUsers().find((item) => item.id === session.userId);
  return user ? publicUser(user) : null;
}

/** Exige sesión y devuelve el usuario (lanza si no hay). */
export function requireUser(): LocalUser {
  const user = getSessionUser();
  if (!user) throw new AuthError("No hay sesión activa.", 401);
  return user;
}

export async function signUp(input: {
  name: string;
  email: string;
  password: string;
}): Promise<LocalUser> {
  const name = input.name.trim();
  const email = normalizeEmail(input.email);
  const password = input.password;

  if (!name) throw new AuthError("El nombre es obligatorio.");
  if (!email || !email.includes("@")) {
    throw new AuthError("Introduce un email válido.");
  }
  if (password.length < 8) {
    throw new AuthError("La contraseña debe tener al menos 8 caracteres.");
  }

  const users = listUsers();
  if (users.some((user) => normalizeEmail(user.email) === email)) {
    throw new AuthError("Ya existe una cuenta con ese email.");
  }

  const stored: StoredUser = {
    id: uid(),
    name,
    email,
    createdAt: nowIso(),
    passwordHash: await hashPassword(email, password),
  };
  saveUsers([...users, stored]);
  setSession(stored.id);
  return publicUser(stored);
}

export async function signIn(input: {
  email: string;
  password: string;
}): Promise<LocalUser> {
  const email = normalizeEmail(input.email);
  const user = listUsers().find((item) => normalizeEmail(item.email) === email);
  if (!user) throw new AuthError("Email o contraseña incorrectos.", 401);

  const hash = await hashPassword(email, input.password);
  if (hash !== user.passwordHash) {
    throw new AuthError("Email o contraseña incorrectos.", 401);
  }

  setSession(user.id);
  return publicUser(user);
}

export function setSession(userId: string): void {
  writeJson(KEYS.session, { userId, at: nowIso() } satisfies Session);
}

export function signOut(): void {
  removeKey(KEYS.session);
}

export function updateUserName(name: string): LocalUser {
  const clean = name.trim();
  if (!clean) throw new AuthError("El nombre no puede estar vacío.");

  const current = requireUser();
  const users = listUsers().map((user) =>
    user.id === current.id ? { ...user, name: clean } : user,
  );
  saveUsers(users);
  return { ...current, name: clean };
}

/** Borra todos los datos locales del usuario actual. */
export function wipeUserData(userId: string): void {
  const prefixes = [`suite:user:${userId}:`];
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && prefixes.some((prefix) => key.startsWith(prefix))) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    /* ignorar */
  }
}

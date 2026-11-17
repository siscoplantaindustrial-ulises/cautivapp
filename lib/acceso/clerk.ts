/** Ruta del ingreso: la usan el proxy, el proveedor de Clerk y los enlaces. */
export const RUTA_INGRESO = "/ingresar";

/** Después de ingresar: corre `ensureUser` y lleva a cada rol a lo suyo (L6). */
export const RUTA_CONTINUAR = "/continuar";

type Entorno = Record<string, string | undefined>;

/**
 * Clerk corre cuando hay clave publicable o en `next dev` (modo keyless). Sin eso
 * (build local de CI e2e, odd/tasks/project-scaffold.md L6) no hay sesión y las
 * pantallas de personal se ven como antes. Solo para servidor y proxy.
 */
export function clerkConfigurado(env: Entorno = process.env): boolean {
  const clave = env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return (typeof clave === "string" && clave.trim() !== "") || env.NODE_ENV === "development";
}

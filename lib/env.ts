import { barIds, findBar } from "../bars";

/**
 * Environment validation, run from next.config.ts so `next dev`, `next build`
 * and `next start` refuse to boot with a bad configuration (docs/entornos.md).
 * Messages name the variable and never print secret values. The only value
 * echoed is BAR_ID, because the spec asks to name the missing bar.
 */

export const APP_ENVS = ["development", "staging", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

export interface Env {
  BAR_ID: string;
  APP_ENV: AppEnv;
  NEXT_PUBLIC_CONVEX_URL: string;
}

export class EnvError extends Error {
  constructor(readonly problems: string[]) {
    super(`Configuración inválida:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "EnvError";
  }
}

type RawEnv = Record<string, string | undefined>;

const present = (value: string | undefined): value is string => typeof value === "string" && value.trim() !== "";

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

export function validateEnv(raw: RawEnv): Env {
  const problems: string[] = [];

  const barId = raw.BAR_ID?.trim();
  if (!present(barId)) {
    problems.push(`BAR_ID: falta la variable. Bares disponibles: ${barIds.join(", ")}`);
  } else if (!findBar(barId)) {
    problems.push(
      `BAR_ID: no existe el bar "${barId}" (no hay carpeta bars/${barId}/ registrada en bars/index.ts). ` +
        `Bares disponibles: ${barIds.join(", ")}`,
    );
  }

  const appEnvRaw = present(raw.APP_ENV) ? raw.APP_ENV.trim() : "development";
  const appEnv = (APP_ENVS as readonly string[]).includes(appEnvRaw) ? (appEnvRaw as AppEnv) : undefined;
  if (!appEnv) problems.push(`APP_ENV: debe ser ${APP_ENVS.slice(0, -1).join(", ")} o ${APP_ENVS.at(-1)}`);

  const convexUrl = raw.NEXT_PUBLIC_CONVEX_URL?.trim();
  if (!present(convexUrl)) problems.push("NEXT_PUBLIC_CONVEX_URL: falta la variable");
  else if (!isHttpUrl(convexUrl)) problems.push("NEXT_PUBLIC_CONVEX_URL: no es una URL http(s) válida");

  if (appEnv && appEnv !== "development") {
    for (const key of ["NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "CLERK_SECRET_KEY"]) {
      if (!present(raw[key])) problems.push(`${key}: obligatoria en ${appEnv}`);
    }
  }

  if (problems.length > 0) throw new EnvError(problems);
  return { BAR_ID: barId!, APP_ENV: appEnv!, NEXT_PUBLIC_CONVEX_URL: convexUrl! };
}

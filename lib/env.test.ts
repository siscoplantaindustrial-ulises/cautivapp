import { describe, expect, it } from "vitest";
import { barIds } from "@/bars";
import { EnvError, validateEnv } from "./env";

const ok = {
  BAR_ID: barIds[0],
  NEXT_PUBLIC_CONVEX_URL: "https://happy-otter-123.convex.cloud",
};

function errorOf(raw: Record<string, string | undefined>): EnvError {
  try {
    validateEnv(raw);
  } catch (e) {
    if (e instanceof EnvError) return e;
    throw e;
  }
  throw new Error("validateEnv did not throw");
}

describe("validateEnv", () => {
  it("accepts a registered BAR_ID and defaults APP_ENV to development", () => {
    const env = validateEnv(ok);
    expect(env).toEqual({
      BAR_ID: ok.BAR_ID,
      APP_ENV: "development",
      NEXT_PUBLIC_CONVEX_URL: ok.NEXT_PUBLIC_CONVEX_URL,
    });
  });

  it("rejects an unknown BAR_ID naming the missing bar", () => {
    const error = errorOf({ ...ok, BAR_ID: "el-boliche" });
    expect(error.message).toContain('BAR_ID: no existe el bar "el-boliche"');
    expect(error.message).toContain("bars/el-boliche/");
    expect(error.message).toContain(`Bares disponibles: ${barIds.join(", ")}`);
  });

  it("rejects a missing BAR_ID", () => {
    expect(errorOf({ ...ok, BAR_ID: undefined }).message).toContain("BAR_ID: falta la variable");
  });

  it("requires NEXT_PUBLIC_CONVEX_URL and validates it without echoing values", () => {
    expect(errorOf({ BAR_ID: ok.BAR_ID }).message).toContain("NEXT_PUBLIC_CONVEX_URL: falta la variable");
    const bad = errorOf({ ...ok, NEXT_PUBLIC_CONVEX_URL: "secret-not-a-url" });
    expect(bad.message).toContain("NEXT_PUBLIC_CONVEX_URL: no es una URL http(s) válida");
    expect(bad.message).not.toContain("secret-not-a-url");
  });

  it("rejects an unknown APP_ENV", () => {
    expect(errorOf({ ...ok, APP_ENV: "qa" }).message).toContain(
      "APP_ENV: debe ser development, staging o production",
    );
  });

  it("requires Clerk keys outside development, never printing them", () => {
    const error = errorOf({ ...ok, APP_ENV: "staging", CLERK_SECRET_KEY: "sk_live_shh" });
    expect(error.message).toContain("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: obligatoria en staging");
    expect(error.message).not.toContain("CLERK_SECRET_KEY:");
    expect(error.message).not.toContain("sk_live_shh");

    const prod = validateEnv({
      ...ok,
      APP_ENV: "production",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_live_x",
      CLERK_SECRET_KEY: "sk_live_x",
    });
    expect(prod.APP_ENV).toBe("production");
  });

  it("reports every problem at once", () => {
    const error = errorOf({ BAR_ID: "nope", APP_ENV: "qa" });
    expect(error.problems).toHaveLength(3);
  });
});

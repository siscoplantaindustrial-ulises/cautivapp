import { describe, expect, it } from "vitest";
import { checkStagingDeployKey } from "../scripts/check-staging-deploy-key.mjs";

type Result = { ok: boolean; message: string; deployment?: string };
const check = checkStagingDeployKey as (env: Record<string, string | undefined>) => Result;

const PROD = "ideal-schnauzer-413";
const TOKEN = "s3cr3t-token-part";

describe("checkStagingDeployKey", () => {
  it("rejects the key of the production deployment without leaking the token", () => {
    const r = check({ CONVEX_DEPLOY_KEY: `prod:${PROD}|${TOKEN}`, CONVEX_PRODUCTION_DEPLOYMENT: PROD });
    expect(r.ok).toBe(false);
    expect(r.message).toContain(PROD);
    expect(r.message).not.toContain(TOKEN);
  });

  it("ignores surrounding whitespace in CONVEX_PRODUCTION_DEPLOYMENT", () => {
    const r = check({ CONVEX_DEPLOY_KEY: `prod:${PROD}|${TOKEN}`, CONVEX_PRODUCTION_DEPLOYMENT: ` ${PROD} ` });
    expect(r.ok).toBe(false);
  });

  it("accepts the key of another prod deployment and names it", () => {
    const r = check({ CONVEX_DEPLOY_KEY: `prod:other-name-123|${TOKEN}`, CONVEX_PRODUCTION_DEPLOYMENT: PROD });
    expect(r.ok).toBe(true);
    expect(r.deployment).toBe("other-name-123");
    expect(r.message).toContain("other-name-123");
    expect(r.message).not.toContain(TOKEN);
  });

  it("rejects a missing key", () => {
    expect(check({ CONVEX_PRODUCTION_DEPLOYMENT: PROD }).ok).toBe(false);
    expect(check({ CONVEX_DEPLOY_KEY: "  ", CONVEX_PRODUCTION_DEPLOYMENT: PROD }).ok).toBe(false);
  });

  it("rejects a missing CONVEX_PRODUCTION_DEPLOYMENT", () => {
    const r = check({ CONVEX_DEPLOY_KEY: `prod:other-name-123|${TOKEN}` });
    expect(r.ok).toBe(false);
    expect(r.message).not.toContain(TOKEN);
  });

  it("rejects malformed, preview and project keys without leaking them", () => {
    for (const key of [TOKEN, `preview:team:proj|${TOKEN}`, `project:team:proj|${TOKEN}`, `prod:|${TOKEN}`]) {
      const r = check({ CONVEX_DEPLOY_KEY: key, CONVEX_PRODUCTION_DEPLOYMENT: PROD });
      expect(r.ok).toBe(false);
      expect(r.message).not.toContain(TOKEN);
    }
  });
});

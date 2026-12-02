// @vitest-environment edge-runtime
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { modules } from "./_test/modules.helper";

describe("health.ping", () => {
  it("answers pong without auth", async () => {
    const t = convexTest(undefined, modules);
    expect(await t.query(api.health.ping, {})).toBe("pong");
  });
});

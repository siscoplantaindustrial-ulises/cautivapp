import { describe, expect, it } from "vitest";
import {
  CATALOG_ID_ARGS,
  CUSTOMER_LEVEL,
  IDENTITY_LEVEL,
  MEMBER_LEVEL,
  PUBLIC_LEVEL,
  PUBLIC_MUTATIONS,
  USER_LEVEL,
  WEBHOOKS,
  findUnwrapped,
  scan,
  type ModuleMap,
} from "../_test/coverage.helper";
import { getAccessMarker, isIdentityLevel, markIdentityLevel } from "./marker";

/**
 * Same rules as the Convex bundler: every extension it accepts, no `_generated`,
 * no `schema.*`, no dotfiles, and files with more than one dot are not deployed.
 */
const deployable: ModuleMap = import.meta.glob<Record<string, unknown>>([
  "/convex/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
  "!/convex/**/*.*.*",
  "!/convex/_generated/**",
  "!/convex/**/schema.ts",
  "!/convex/**/schema.js",
]);

describe("S5/S10: no business function without an access wrapper", () => {
  it("every registered function is wrapped, identity-level (listed) or health:ping", async () => {
    expect(await findUnwrapped(deployable)).toEqual([]);
  });

  it("the scan sees the real modules (guards against an empty glob)", async () => {
    const names = (await scan(deployable)).map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining(["health:ping", "users:me", "staff:list", "roles:update", ...IDENTITY_LEVEL]),
    );
  });

  it("detects unwrapped query, mutation and http functions, naming module:export", async () => {
    const bad = { "../_test/unwrapped.fixture.ts": () => import("../_test/unwrapped.fixture") };
    expect(await findUnwrapped(bad)).toEqual([
      "_test/unwrapped.fixture:bareHttp",
      "_test/unwrapped.fixture:bareMutation",
      "_test/unwrapped.fixture:bareQuery",
    ]);
  });

  it("an identity-level mark outside the exact list is not enough", async () => {
    const { query } = await import("../_generated/server");
    const sneaky = markIdentityLevel(query({ args: {}, handler: async () => 1 }));
    expect(isIdentityLevel(sneaky)).toBe(true);
    expect(await findUnwrapped({ "../sneaky.ts": async () => ({ sneaky }) })).toEqual(["sneaky:sneaky"]);
  });

  it("identity-level functions are internal, except the ones callable by a signed-in user", async () => {
    const found = new Map((await scan(deployable)).map((r) => [r.name, r.value]));
    for (const name of IDENTITY_LEVEL) {
      const value = found.get(name) as { isInternal?: boolean } | undefined;
      expect(value, name).toBeDefined();
      expect(Boolean(value?.isInternal), name).toBe(!["users:ensureUser", "customers:requestDeletion"].includes(name));
    }
  });

  it("the identity-level set is exactly the listed one", async () => {
    const marked = (await scan(deployable))
      .filter((r) => isIdentityLevel(r.value))
      .map((r) => r.name)
      .sort();
    expect(marked).toEqual([...IDENTITY_LEVEL].sort());
  });

  it("the 'member' permission marker is only used by the listed functions", async () => {
    const members = (await scan(deployable))
      .filter((r) => {
        const m = getAccessMarker(r.value);
        return m?.kind === "wrapper" && m.permission === "member";
      })
      .map((r) => r.name)
      .sort();
    expect(members).toEqual([...MEMBER_LEVEL].sort());
  });

  it("record processors and public queries declare 'none'; every other wrapper declares a permission", async () => {
    for (const { name, value } of await scan(deployable)) {
      const m = getAccessMarker(value);
      if (m?.kind !== "wrapper") continue;
      const processor = /^(internalRecord|publicQuery|publicMutation|webhookAction$|internalWebhookMutation$)/.test(
        m.wrapper,
      );
      expect(m.permission === "none", name).toBe(processor);
    }
  });

  it("customer-level markers ('user', 'customer') are only used by the listed functions", async () => {
    const byMarker = async (permission: string) =>
      (await scan(deployable))
        .filter((r) => {
          const m = getAccessMarker(r.value);
          return m?.kind === "wrapper" && m.permission === permission;
        })
        .map((r) => r.name)
        .sort();
    expect(await byMarker("user")).toEqual([...USER_LEVEL].sort());
    expect(await byMarker("customer")).toEqual([...CUSTOMER_LEVEL].sort());
  });

  it("catalog id exceptions name customer-level functions only", () => {
    for (const name of Object.keys(CATALOG_ID_ARGS)) expect(CUSTOMER_LEVEL, name).toContain(name);
  });

  it("publicMutation functions are exactly the listed ones", async () => {
    const found = (await scan(deployable))
      .filter((r) => {
        const m = getAccessMarker(r.value);
        return m?.kind === "wrapper" && m.wrapper === "publicMutation";
      })
      .map((r) => r.name)
      .sort();
    expect(found).toEqual([...PUBLIC_MUTATIONS].sort());
  });

  it("webhook functions are exactly the listed ones, and the ledger write is internal", async () => {
    const found = (await scan(deployable)).filter((r) => {
      const m = getAccessMarker(r.value);
      return m?.kind === "wrapper" && /^(webhookAction|internalWebhookMutation)$/.test(m.wrapper);
    });
    expect(found.map((r) => r.name).sort()).toEqual([...WEBHOOKS].sort());
    for (const { name, value } of found) {
      const m = getAccessMarker(value);
      const f = value as { isHttp?: boolean; isInternal?: boolean };
      if (m?.kind === "wrapper" && m.wrapper === "webhookAction") expect(Boolean(f.isHttp), name).toBe(true);
      else expect(Boolean(f.isInternal), name).toBe(true);
    }
  });

  it("publicQuery functions are exactly the listed ones", async () => {
    const found = (await scan(deployable))
      .filter((r) => {
        const m = getAccessMarker(r.value);
        return m?.kind === "wrapper" && m.wrapper === "publicQuery";
      })
      .map((r) => r.name)
      .sort();
    expect(found).toEqual([...PUBLIC_LEVEL].sort());
  });

  it("customer and user-level functions take no id or user argument: they can only act on the caller's own data", async () => {
    const ownLevel = [...USER_LEVEL, ...CUSTOMER_LEVEL];
    const own = (await scan(deployable)).filter(
      (r) => /^customers:/.test(r.name) || ownLevel.includes(r.name),
    );
    const inCustomers = (names: string[]) => names.filter((n) => n.startsWith("customers:"));
    const otherOwn = ownLevel.filter((n) => !n.startsWith("customers:"));
    expect(own.length).toBe(
      inCustomers(ownLevel).length +
        inCustomers(PUBLIC_LEVEL).length +
        inCustomers(IDENTITY_LEVEL).length +
        otherOwn.length,
    );
    for (const { name, value } of own) {
      const exported = (value as { exportArgs?: () => string }).exportArgs?.() ?? "";
      const catalogo = CATALOG_ID_ARGS[name] ?? {};
      let args = JSON.stringify(exported);
      if (Object.keys(catalogo).length > 0) {
        const parsed = JSON.parse(exported) as { value: Record<string, { fieldType: unknown }> };
        for (const [arg, tableName] of Object.entries(catalogo)) {
          expect(parsed.value[arg]?.fieldType, `${name}.${arg}`).toEqual({ type: "id", tableName });
          delete parsed.value[arg];
        }
        args = JSON.stringify(JSON.stringify(parsed));
      }
      expect(args, name).not.toMatch(/Id|userId|customerId|v\.id|"id"/);
    }
  });

  it("staff and roles functions are all guarded by users.manage (R2)", async () => {
    const guarded = (await scan(deployable)).filter((r) => /^(staff|roles):/.test(r.name));
    expect(guarded.length).toBeGreaterThanOrEqual(10);
    for (const { name, value } of guarded) {
      expect(getAccessMarker(value), name).toMatchObject({ kind: "wrapper", permission: "users.manage" });
    }
  });
});

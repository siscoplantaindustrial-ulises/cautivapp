import { httpAction, mutation, query } from "../_generated/server";
import { getTenancyMarker, isIdentityLevel, isTenancyWrapped } from "../_lib/tenancy";

export type ModuleLoader = () => Promise<Record<string, unknown>>;
export type ModuleMap = Record<string, ModuleLoader>;

/** The only registered functions allowed outside the tenant wrappers. */
export const UNWRAPPED_ALLOWED = ["health:ping"];

/** Identity-level functions (resolve identity themselves): exact list, ADR-006. */
export const IDENTITY_LEVEL = [
  "_lib/resolve:resolveForAction",
  "_lib/resolve:resolveRecordForAction",
  "tenants/admin:createTenant",
  "tenants/session:selectTenant",
];

/** Functions declared with the "member" permission marker: exact list. */
export const MEMBER_LEVEL = ["tenants/session:currentTenant"];

type Flagged = {
  isQuery?: boolean;
  isMutation?: boolean;
  isAction?: boolean;
  isHttp?: boolean;
};

/** A Convex registered function: object/function carrying the registration flags. */
export function isRegistered(value: unknown): value is Flagged {
  if (typeof value !== "function" && (typeof value !== "object" || value === null)) return false;
  const f = value as Flagged;
  return Boolean(f.isQuery || f.isMutation || f.isAction || f.isHttp);
}

/** `/convex/tenants/session.ts` (or `../tenants/session.ts`) -> `tenants/session` */
export const moduleName = (path: string) =>
  path.replace(/^(\.\.\/|\/convex\/)/, "").replace(/\.[^.]+$/, "");

export async function scan(modules: ModuleMap) {
  const registered: { name: string; value: unknown }[] = [];
  for (const [path, load] of Object.entries(modules)) {
    const mod = await load();
    for (const [exportName, value] of Object.entries(mod)) {
      if (isRegistered(value)) registered.push({ name: `${moduleName(path)}:${exportName}`, value });
    }
  }
  return registered;
}

/** Every registered function that is neither wrapped, listed identity-level nor allowed. */
export async function findUnwrapped(modules: ModuleMap) {
  const bad: string[] = [];
  for (const { name, value } of await scan(modules)) {
    if (isTenancyWrapped(value)) continue;
    if (isIdentityLevel(value) && IDENTITY_LEVEL.includes(name)) continue;
    if (UNWRAPPED_ALLOWED.includes(name)) continue;
    bad.push(name);
  }
  return bad.sort();
}

export { getTenancyMarker };

/** Deliberately unwrapped functions, to prove the detector catches them. */
export const bareQuery = query({ args: {}, handler: async () => 1 });
export const bareMutation = mutation({ args: {}, handler: async () => 1 });
export const bareHttp = httpAction(async () => new Response("x"));

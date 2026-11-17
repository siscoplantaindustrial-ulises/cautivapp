/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as _lib_errors from "../_lib/errors.js";
import type * as _lib_marker from "../_lib/marker.js";
import type * as _lib_permissions from "../_lib/permissions.js";
import type * as _lib_resolve from "../_lib/resolve.js";
import type * as _lib_tenancy from "../_lib/tenancy.js";
import type * as health from "../health.js";
import type * as tenants_admin from "../tenants/admin.js";
import type * as tenants_session from "../tenants/session.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "_lib/errors": typeof _lib_errors;
  "_lib/marker": typeof _lib_marker;
  "_lib/permissions": typeof _lib_permissions;
  "_lib/resolve": typeof _lib_resolve;
  "_lib/tenancy": typeof _lib_tenancy;
  health: typeof health;
  "tenants/admin": typeof tenants_admin;
  "tenants/session": typeof tenants_session;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};

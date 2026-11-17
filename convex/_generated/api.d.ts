/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as _lib_audit from "../_lib/audit.js";
import type * as _lib_auditCatalog from "../_lib/auditCatalog.js";
import type * as _lib_catalog from "../_lib/catalog.js";
import type * as _lib_customers from "../_lib/customers.js";
import type * as _lib_errors from "../_lib/errors.js";
import type * as _lib_manage from "../_lib/manage.js";
import type * as _lib_marker from "../_lib/marker.js";
import type * as _lib_permissions from "../_lib/permissions.js";
import type * as _lib_privacy from "../_lib/privacy.js";
import type * as _lib_resolve from "../_lib/resolve.js";
import type * as _lib_roles from "../_lib/roles.js";
import type * as _lib_self from "../_lib/self.js";
import type * as _lib_wrappers from "../_lib/wrappers.js";
import type * as audit from "../audit.js";
import type * as bootstrap from "../bootstrap.js";
import type * as customers from "../customers.js";
import type * as health from "../health.js";
import type * as roles from "../roles.js";
import type * as staff from "../staff.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "_lib/audit": typeof _lib_audit;
  "_lib/auditCatalog": typeof _lib_auditCatalog;
  "_lib/catalog": typeof _lib_catalog;
  "_lib/customers": typeof _lib_customers;
  "_lib/errors": typeof _lib_errors;
  "_lib/manage": typeof _lib_manage;
  "_lib/marker": typeof _lib_marker;
  "_lib/permissions": typeof _lib_permissions;
  "_lib/privacy": typeof _lib_privacy;
  "_lib/resolve": typeof _lib_resolve;
  "_lib/roles": typeof _lib_roles;
  "_lib/self": typeof _lib_self;
  "_lib/wrappers": typeof _lib_wrappers;
  audit: typeof audit;
  bootstrap: typeof bootstrap;
  customers: typeof customers;
  health: typeof health;
  roles: typeof roles;
  staff: typeof staff;
  users: typeof users;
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

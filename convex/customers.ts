import { v } from "convex/values";
import { accessError } from "./_lib/errors";
import {
  anonymizedFields,
  assertCurrentPolicy,
  customerOwnData,
  validNombre,
  validTelefono,
} from "./_lib/customers";
import { validEmail } from "./_lib/manage";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";
import { findCustomerOf, findMembershipOf } from "./_lib/resolve";
import { customerMutation, publicQuery, userMutation, userQuery } from "./_lib/wrappers";

/**
 * Customers (RF3, R6, R7). A customer is a signed-in user (Clerk) who registers; staff
 * membership is independent. Every function acts on the caller's own data: the
 * customer is resolved from the identity, never from an argument.
 */

/** The policy a new customer must accept. Public: the registration form shows it. */
export const currentPolicy = publicQuery({
  args: {},
  handler: async () => ({ version: PRIVACY_POLICY_VERSION }),
});

/** R6: needs the current policy version; stores version and date. */
export const register = userMutation({
  args: {
    nombre: v.string(),
    telefono: v.optional(v.string()),
    politicaVersion: v.string(),
  },
  handler: async (ctx, args) => {
    assertCurrentPolicy(args.politicaVersion);
    const nombre = validNombre(args.nombre);
    const telefono = args.telefono === undefined ? undefined : validTelefono(args.telefono);
    if ((await findCustomerOf(ctx, ctx.user._id)) !== null) throw accessError("CONFLICT");
    const now = Date.now();
    const id = await ctx.db.insert("customers", {
      userId: ctx.user._id,
      nombre,
      telefono,
      email: ctx.user.email,
      consentimiento: { version: args.politicaVersion, fecha: now },
      actualizadoEn: now,
    });
    return customerOwnData((await ctx.db.get(id))!);
  },
});

/** The caller's own customer data, or null if they are not (or no longer) a customer. */
export const me = userQuery({
  args: {},
  handler: async (ctx) => {
    const customer = await findCustomerOf(ctx, ctx.user._id);
    return customer === null ? null : customerOwnData(customer);
  },
});

/** Correct own data. At least one field; consent is never edited here. */
export const update = customerMutation({
  args: {
    nombre: v.optional(v.string()),
    telefono: v.optional(v.string()),
    email: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.nombre === undefined && args.telefono === undefined && args.email === undefined) {
      throw accessError("INVALID_INPUT");
    }
    const patch = {
      ...(args.nombre !== undefined && { nombre: validNombre(args.nombre) }),
      ...(args.telefono !== undefined && { telefono: validTelefono(args.telefono) }),
      ...(args.email !== undefined && { email: validEmail(args.email) }),
      actualizadoEn: Date.now(),
    };
    await ctx.db.patch(ctx.customer._id, patch);
    return customerOwnData((await ctx.db.get(ctx.customer._id))!);
  },
});

/**
 * R7 + L6: anonymizes the caller's personal data (the row stays so payments and audit
 * keep their reference) and, unless the caller is staff (a membership in any estado),
 * deletes their `users` row too. Staff keep it: the membership points at it.
 *
 * Idempotent for retries: with no customer profile it only skips the anonymization.
 * After a non-staff deletion there is no `users` row, so a retry is NOT_FOUND from the
 * wrapper; the caller (the Next server action) treats that as "not staff". Returns
 * `esPersonal` so it knows whether the Clerk account may be deleted as well.
 * Once the `auditoria` ledger exists, record the request there.
 */
export const requestDeletion = userMutation({
  args: {},
  handler: async (ctx) => {
    const customer = await findCustomerOf(ctx, ctx.user._id);
    if (customer !== null) await ctx.db.patch(customer._id, anonymizedFields(Date.now()));
    const esPersonal = (await findMembershipOf(ctx, ctx.user._id)) !== null;
    if (!esPersonal) await ctx.db.delete(ctx.user._id);
    return { esPersonal };
  },
});

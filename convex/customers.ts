import { v } from "convex/values";
import { audit } from "./_lib/audit";
import { accessError } from "./_lib/errors";
import {
  anonymizedFields,
  assertCurrentPolicy,
  customerOwnData,
  validNombre,
  validTelefono,
} from "./_lib/customers";
import { normalizeEmail, validEmail } from "./_lib/manage";
import { PRIVACY_POLICY_VERSION } from "./_lib/privacy";
import { findCustomerOf, findMembershipOf, findUserByToken } from "./_lib/resolve";
import { customerMutation, identityMutation, publicQuery, userMutation, userQuery } from "./_lib/wrappers";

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
 * keep their reference) and, unless the caller is staff, deletes their `users` row too.
 *
 * Identity-level: it needs an authenticated identity but NOT a `users` row, and never
 * answers NOT_FOUND. The caller (the Next server action) deletes the Clerk account only
 * on an explicit `esPersonal: false`, so "no row" must never be read as "not staff".
 * `esPersonal` is true if ANY of: the caller's users row has a membership (any estado);
 * a membership by email equals the identity email (any estado, e.g. an invitation never
 * activated); any users row with that email has a membership. Then only the customer
 * profile is anonymized and everything else stays.
 *
 * Idempotent: a retry after a non-staff deletion finds nothing to do and answers
 * `{ esPersonal: false }` again. Audited without personal data: the anonymization (actor:
 * the caller, or none if their users row goes) and, if it happens, the users row deletion.
 */
export const requestDeletion = identityMutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) throw accessError("UNAUTHENTICATED");
    const email = normalizeEmail(identity.email ?? "");
    const user = await findUserByToken(ctx, identity.tokenIdentifier);

    let esPersonal = user !== null && (await findMembershipOf(ctx, user._id)) !== null;
    if (!esPersonal && email !== "") {
      const byEmail = await ctx.db
        .query("memberships")
        .withIndex("by_email", (q) => q.eq("email", email))
        .first();
      esPersonal = byEmail !== null;
      if (!esPersonal) {
        const sameEmail = await ctx.db
          .query("users")
          .withIndex("by_email", (q) => q.eq("email", email))
          .collect();
        for (const other of sameEmail) {
          if ((await findMembershipOf(ctx, other._id)) !== null) {
            esPersonal = true;
            break;
          }
        }
      }
    }

    if (user !== null) {
      const customer = await findCustomerOf(ctx, user._id);
      // Once the users row is deleted it can't be an actor: the row would dangle.
      const actor = esPersonal ? { ...ctx, user } : ctx;
      if (customer !== null) {
        await ctx.db.patch(customer._id, anonymizedFields(Date.now()));
        await audit(actor, {
          accion: "customers.anonymize",
          entidad: "customers",
          id: customer._id,
          antes: { anonimizado: false },
          despues: { anonimizado: true },
        });
      }
      if (!esPersonal) {
        await ctx.db.delete(user._id);
        await audit(ctx, {
          accion: "users.delete",
          entidad: "users",
          id: user._id,
          antes: { existe: true },
          despues: { existe: false },
        });
      }
    }
    return { esPersonal };
  },
});

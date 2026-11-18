import { v } from "convex/values";
import { findPrefsOf, preferenciasOf, validSubscription } from "./_lib/avisos";
import { userMutation, userQuery } from "./_lib/wrappers";

/**
 * Avisos (docs/features/avisos.md). Every public function acts on the caller's own
 * subscriptions and preferences (§7): the user comes from the identity, never from
 * an argument.
 */

/** RF1: subscribe this device. A device that changes hands moves to the caller. */
export const suscribirPush = userMutation({
  args: { endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  handler: async (ctx, args) => {
    const sub = validSubscription(args);
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", sub.endpoint))
      .collect();
    for (const row of existing) await ctx.db.delete(row._id);
    await ctx.db.insert("pushSubscriptions", { userId: ctx.user._id, ...sub, creadoEn: Date.now() });
    return null;
  },
});

/** RF1: unsubscribe this device. Only the caller's own row; `false` when there was none. */
export const desuscribirPush = userMutation({
  args: { endpoint: v.string() },
  handler: async (ctx, args) => {
    const own = (
      await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint))
        .collect()
    ).filter((row) => row.userId === ctx.user._id);
    for (const row of own) await ctx.db.delete(row._id);
    return own.length > 0;
  },
});

/** §2: the caller's channel preferences (both on by default). */
export const preferencias = userQuery({
  args: {},
  handler: async (ctx) => preferenciasOf(ctx, ctx.user._id),
});

/** §2, §7: save the caller's own channel preferences. */
export const guardarPreferencias = userMutation({
  args: { push: v.boolean(), email: v.boolean() },
  handler: async (ctx, args) => {
    const row = await findPrefsOf(ctx, ctx.user._id);
    if (row === null) {
      await ctx.db.insert("notificationPrefs", { userId: ctx.user._id, push: args.push, email: args.email });
    } else {
      await ctx.db.patch(row._id, { push: args.push, email: args.email });
    }
    return null;
  },
});

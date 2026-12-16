import { v } from "convex/values";
import { internal } from "./_generated/api";
import { accessError, type AccessCode } from "./_lib/errors";
import { authAction, authMutation, internalAuthMutation } from "./_lib/wrappers";

/**
 * Product photos in Convex File Storage (S7). The client uploads to the URL from
 * `generarUrlSubida`, then calls `asignarFoto` with the resulting storage id.
 */

const TIPOS = ["image/jpeg", "image/png", "image/webp"];
/** The browser resizes before uploading (max 1280 px WebP/JPEG), so a stored photo never needs more than 1 MB. */
const MAX_BYTES_FOTO = 1024 * 1024;
/** Only an upload this recent is treated as "the bad file just uploaded" and deleted when rejected. */
const SUBIDA_RECIENTE_MS = 10 * 60 * 1000;

export const generarUrlSubida = authMutation({
  args: {},
  permission: "products.write",
  handler: async (ctx) => ctx.storage.generateUploadUrl(),
});

type Resultado = { ok: true } | { ok: false; code: AccessCode; borrar: boolean };

/**
 * Internal step of `asignarFoto`: validates and, if valid, links the file and deletes the
 * previous one, in one transaction. It never throws for a bad file (a throw would roll
 * back the cleanup); it tells the action what to do. The wrapper re-checks `products.write`.
 */
export const aplicarFoto = internalAuthMutation({
  args: { productId: v.id("products"), storageId: v.id("_storage") },
  permission: "products.write",
  handler: async (ctx, { productId, storageId }): Promise<Resultado> => {
    const meta = await ctx.db.system.get(storageId);
    if (meta === null) return { ok: false, code: "INVALID_INPUT", borrar: false };
    // Never delete a file something else already uses (another product's photo).
    const users = await ctx.db
      .query("products")
      .withIndex("by_foto", (q) => q.eq("fotoId", storageId))
      .collect();
    const enUso = users.some((p) => p._id !== productId);
    const reciente = Date.now() - meta._creationTime <= SUBIDA_RECIENTE_MS;
    const borrar = reciente && users.length === 0;

    const product = await ctx.db.get(productId);
    if (product === null || product.eliminada === true) return { ok: false, code: "NOT_FOUND", borrar };
    if (enUso) return { ok: false, code: "INVALID_INPUT", borrar: false };
    if (product.fotoId === storageId) return { ok: true };
    if (meta.contentType === undefined || !TIPOS.includes(meta.contentType) || meta.size > MAX_BYTES_FOTO) {
      return { ok: false, code: "INVALID_INPUT", borrar };
    }
    const previa = product.fotoId;
    await ctx.db.patch(productId, { fotoId: storageId });
    if (previa !== undefined && (await ctx.db.system.get(previa)) !== null) await ctx.storage.delete(previa);
    return { ok: true };
  },
});

/**
 * jpg/png/webp up to 1 MB (the client resizes first), else INVALID_INPUT and the uploaded file is deleted. It is an
 * action because deleting the bad upload and rejecting cannot happen in one mutation
 * (the rejection would roll the deletion back).
 */
export const asignarFoto = authAction({
  args: { productId: v.id("products"), storageId: v.id("_storage") },
  permission: "products.write",
  handler: async (ctx, args) => {
    const result: Resultado = await ctx.runMutation(internal.fotos.aplicarFoto, args);
    if (result.ok) return null;
    if (result.borrar) await ctx.storage.delete(args.storageId).catch(() => undefined);
    throw accessError(result.code);
  },
});

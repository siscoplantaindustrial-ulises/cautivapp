import type { Doc } from "../_generated/dataModel";
import { accessError } from "./errors";
import { PRIVACY_POLICY_VERSION } from "./privacy";
import { normalizarTelefono } from "./takeawayPedido";

/** Placeholder name of an anonymized customer (R7). */
export const ANONYMIZED_NAME = "Cliente anonimizado";

const PHONE = /^\+?[0-9][0-9 ()-]{4,19}$/;

/** 1 to 100 characters after trimming. INVALID_INPUT otherwise. */
export function validNombre(raw: string): string {
  const nombre = raw.trim();
  if (nombre.length < 1 || nombre.length > 100) throw accessError("INVALID_INPUT");
  return nombre;
}

/** Digits with an optional leading `+`, spaces, dashes and parentheses; 5 to 20 characters and a valid Argentine number with area code. */
export function validTelefono(raw: string): string {
  const telefono = raw.trim();
  // C8: the same rule take-away, viandas and reservas apply, so a saved phone is always usable.
  if (!PHONE.test(telefono) || normalizarTelefono(telefono) === null) throw accessError("INVALID_INPUT");
  return telefono;
}

/** R6: registering needs the accepted version to be exactly the current one. */
export function assertCurrentPolicy(accepted: string): void {
  if (accepted !== PRIVACY_POLICY_VERSION) throw accessError("INVALID_INPUT");
}

/** What a customer may know about themselves: no ids. */
export type CustomerOwnData = {
  nombre: string;
  telefono: string | null;
  email: string | null;
  consentimiento: { version: string; fecha: number };
};

export const customerOwnData = (c: Doc<"customers">): CustomerOwnData => ({
  nombre: c.nombre,
  telefono: c.telefono ?? null,
  email: c.email ?? null,
  consentimiento: c.consentimiento,
});

/**
 * R7: only personal fields. The row stays (payments and audit reference it), as does
 * the consent record; `userId` is dropped so the profile can't be reached again.
 */
export const anonymizedFields = (now: number) => ({
  nombre: ANONYMIZED_NAME,
  telefono: undefined,
  email: undefined,
  userId: undefined,
  actualizadoEn: now,
  anonimizadoEn: now,
});


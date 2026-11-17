import type { Doc } from "../_generated/dataModel";
import { effectivePermissions } from "./permissions";

/** What a user may know about themselves: no ids, no token. */
export type OwnData = {
  email: string;
  nombre: string;
  estado: Doc<"memberships">["estado"] | null;
  rolClave: string | null;
  rolNombre: string | null;
  permisos: string[];
};

/** A `desactivada` membership has no effective permissions. */
export function ownData(
  user: Pick<Doc<"users">, "email" | "nombre">,
  membership: Doc<"memberships"> | null,
  role: Doc<"roles"> | null,
): OwnData {
  const active = membership !== null && role !== null && membership.estado !== "desactivada";
  return {
    email: user.email,
    nombre: user.nombre,
    estado: membership?.estado ?? null,
    rolClave: role?.clave ?? null,
    rolNombre: role?.nombre ?? null,
    permisos: active ? [...effectivePermissions(role, membership)].sort() : [],
  };
}

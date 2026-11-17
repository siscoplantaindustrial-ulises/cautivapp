"use client";

import { PERMISSIONS } from "@/convex/_lib/catalog";
import { alternarPermiso } from "@/lib/acceso/personal";
import { useAcceso } from "./contexto";

/**
 * Lista de permisos del catálogo con casillas. Nadie otorga lo que no tiene
 * (R3): lo que el usuario no tiene se muestra apagado; igual decide el servidor.
 */
export function SelectorPermisos({
  valor,
  onCambio,
  etiquetas,
  soloLectura = false,
  legend,
}: {
  valor: readonly string[];
  onCambio?: (permisos: string[]) => void;
  etiquetas: Record<string, string>;
  soloLectura?: boolean;
  legend: string;
}) {
  const propios = useAcceso()?.permisos ?? [];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-semibold text-text-muted">{legend}</legend>
      <div className="grid gap-x-4 sm:grid-cols-2 xl:grid-cols-3">
        {PERMISSIONS.map((permiso) => {
          const marcado = valor.includes(permiso);
          const apagado = soloLectura || (!marcado && !propios.includes(permiso));
          return (
            <label
              key={permiso}
              className={`flex min-h-11 items-center gap-3 border-b border-rule py-1 ${apagado ? "opacity-60" : ""}`}
            >
              <input
                type="checkbox"
                className="size-5 accent-primary"
                checked={marcado}
                disabled={apagado}
                onChange={() => onCambio?.(alternarPermiso(valor, permiso, PERMISSIONS))}
              />
              <span>{etiquetas[permiso] ?? permiso}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

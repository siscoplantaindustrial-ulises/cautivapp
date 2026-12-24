"use client";

import { PERMISSIONS } from "@/convex/_lib/catalog";
import { alternarPermisoVisible, permisosVisibles } from "@/lib/acceso/permisos-visibles";
import { useAcceso } from "./contexto";

/** Grupos por el prefijo del permiso; lo que no entre en ninguno cae en "Otros" y no se pierde. */
const GRUPOS = [
  { titulo: "Carta", areas: ["products"] },
  { titulo: "Pedidos y ventas", areas: ["orders", "quickSales"] },
  { titulo: "Salón", areas: ["tables", "calls", "reservations"] },
  { titulo: "Cobros y caja", areas: ["payments", "discounts", "coupons", "cash"] },
  { titulo: "Promos y reportes", areas: ["promos", "points", "reports"] },
  { titulo: "Administración", areas: ["users", "settings", "audit"] },
];

function agrupar(permisos: string[]) {
  const area = (permiso: string) => permiso.split(".")[0];
  const conocidas = GRUPOS.flatMap((g) => g.areas);
  return [
    ...GRUPOS.map((g) => ({ titulo: g.titulo, permisos: permisos.filter((p) => g.areas.includes(area(p))) })),
    { titulo: "Otros", permisos: permisos.filter((p) => !conocidas.includes(area(p))) },
  ].filter((g) => g.permisos.length > 0);
}

/**
 * Lista de permisos del catálogo con casillas. Nadie otorga lo que no tiene
 * (R3): lo que el usuario no tiene se muestra apagado; igual decide el servidor.
 * No lista permisos de funciones sin construir (S12); los que el rol ya tiene se conservan al guardar.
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
    <fieldset className="@container min-w-0">
      <legend className="mb-1 text-sm font-semibold text-text-muted">{legend}</legend>
      <div className="flex flex-col gap-4">
        {agrupar(permisosVisibles(PERMISSIONS)).map((grupo) => (
          <fieldset key={grupo.titulo} className="min-w-0">
            <legend className="cartel w-full border-b border-rule pb-1 text-lg">{grupo.titulo}</legend>
            <div className="grid gap-x-4 @lg:grid-cols-2 @4xl:grid-cols-3">
              {grupo.permisos.map((permiso) => {
                const marcado = valor.includes(permiso);
                const apagado = soloLectura || (!marcado && !propios.includes(permiso));
                return (
                  <label
                    key={permiso}
                    className={`flex min-h-11 items-center gap-3 border-b border-rule py-1 ${apagado ? "opacity-60" : "cursor-pointer"}`}
                  >
                    <input
                      type="checkbox"
                      className="size-5 flex-none accent-primary"
                      checked={marcado}
                      disabled={apagado}
                      onChange={() => onCambio?.(alternarPermisoVisible(valor, permiso))}
                    />
                    <span>{etiquetas[permiso] ?? permiso}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
    </fieldset>
  );
}

"use client";

import { usePathname } from "next/navigation";
import type { BarCopy } from "@/bars";
import { PantallaMesa } from "@/components/comandas/pantalla-mesa";
import { Novedades } from "@/components/novedades/novedades";
import { ListosParaEntregar } from "@/components/listos/listos-para-entregar";
import { ProblemasDeEnvio, ResumenPorEnviar } from "@/components/sin-conexion/cola-del-mozo";
import { PrecargaMozo } from "@/components/sin-conexion/precarga";
import { useConsulta } from "@/components/sin-conexion/use-consulta";
import { api } from "@/convex/_generated/api";
import { conAperturas } from "@/lib/sin-conexion/mesas";
import { navegarSinRed, vistaDe } from "@/lib/sin-conexion/rutas";
import { useCola } from "@/lib/sin-conexion/store";
import { PantallaMozoMesas } from "./pantalla-mozo-mesas";

/**
 * modo-offline: Mis mesas and Mesa are the same page and the address picks which one shows, so the waiter moves
 * between them (and reloads them) without the network. Both routes render this.
 */
export function VistasMozo({ copy, zonaHoraria }: { copy: BarCopy; zonaHoraria: string }) {
  const vista = vistaDe(usePathname()) ?? { tipo: "mesas" as const };
  const cola = useCola();
  const mesas = useConsulta(api.salon.mesas, {});
  const sesionDe = (mesaId: string) => conAperturas(mesas ?? [], cola).find((m) => m._id === mesaId)?.sesion?._id ?? null;

  return (
    <>
      <PrecargaMozo />
      {/* The key: moving between the two screens must not carry the "closed" of one to the other. */}
      <Novedades key={vista.tipo} pantalla={vista.tipo} />
      {vista.tipo === "mesa" ? (
        <PantallaMesa key={vista.mesaId} mesaId={vista.mesaId} copy={copy} />
      ) : (
        <>
          <h1 className="cartel text-5xl lg:text-4xl">{copy.mozo.nav[0].label}</h1>
          <ProblemasDeEnvio sesionDe={sesionDe} alCorregir={(mesaId) => navegarSinRed(`/mozo/mesa/${mesaId}`, { preventDefault: () => undefined })} />
          <ResumenPorEnviar />
          <PantallaMozoMesas copy={copy} listos={<ListosParaEntregar copy={copy} zonaHoraria={zonaHoraria} />} />
        </>
      )}
    </>
  );
}

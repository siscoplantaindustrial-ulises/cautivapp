"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useQuery } from "convex/react";
import { textosMesa } from "@/bars/la-cautiva/textos-mesa";
import { api } from "@/convex/_generated/api";
import { RUTA_CARTA, vistaMesa } from "@/lib/mesa-comensal/acceso";
import { botonPrincipal, tarjeta } from "@/components/acceso/estilos";
import { PantallaVacia } from "@/components/pantalla-vacia";
import { useAcceso } from "./use-acceso";

const t = textosMesa;

type Vacio = { titulo: string; texto: string };

/** S4 S11 S13: the table of this device, read with its own access. Nothing stored keeps the empty state. */
export function MiMesa({ titulo, vacio, foto }: { titulo: string; vacio: Vacio; foto?: string }) {
  const router = useRouter();
  const { acceso, cargado, borrar } = useAcceso();
  const args = acceso ? { qrId: acceso.qrId, token: acceso.token } : "skip";
  const sesion = useQuery(api.mesas.sesion, args);
  const estado = useQuery(api.mesas.estadoAcceso, args);
  const vista = !cargado ? "cargando" : vistaMesa(acceso, sesion, estado);

  useEffect(() => {
    if (vista === "termino") borrar();
    if (vista === "esperando" && acceso) router.replace(`/m/${acceso.qrId}`);
  }, [vista, acceso, borrar, router]);

  if (vista === "cargando" || vista === "esperando") return <p className="text-text-muted">{t.sesion.cargando}</p>;
  if (vista === "vacio") return <PantallaVacia titulo={titulo} vacio={vacio} foto={foto} />;
  if (vista === "termino" || !sesion) return <TerminoAcceso />;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="cartel text-5xl">{t.mesa(sesion.numero)}</h1>
      <div className={`${tarjeta} flex flex-col items-start gap-3`}>
        {sesion.sector !== null && <p className="font-semibold">{t.sesion.sector(sesion.sector)}</p>}
        <p className="text-text-muted">{t.sesion.comensales(sesion.comensales)}</p>
        <p className="font-serif text-lg text-text-muted italic">{t.sesion.pronto}</p>
        <Link href={RUTA_CARTA} className={botonPrincipal}>
          {t.sesion.carta}
          <span aria-hidden="true">→</span>
        </Link>
      </div>
    </div>
  );
}

function TerminoAcceso() {
  return (
    <div className={`${tarjeta} flex flex-col items-start gap-4`}>
      <p className="cartel text-2xl">{t.sesion.terminoTitulo}</p>
      <p role="status" className="font-serif text-lg text-text-muted italic">
        {t.sesion.termino}
      </p>
      <Link href={RUTA_CARTA} className={botonPrincipal}>
        {t.sesion.carta}
        <span aria-hidden="true">→</span>
      </Link>
    </div>
  );
}

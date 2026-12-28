"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useQuery } from "convex/react";
import type { MensajesApi } from "@/bars";
import { TEXTOS_CUENTA } from "@/bars/la-cautiva/textos-cuenta";
import { textosMesa } from "@/bars/la-cautiva/textos-mesa";
import { api } from "@/convex/_generated/api";
import { RUTA_CARTA, vistaMesa } from "@/lib/mesa-comensal/acceso";
import { botonPrincipal, tarjeta } from "@/components/acceso/estilos";
import { PagarMesa } from "@/components/pago-mesa/pagar-mesa";
import { LlamarMozo } from "@/components/llamados-comensal/llamar-mozo";
import { EnlaceOpinion } from "@/components/opiniones/enlace-opinion";
import { PantallaVacia } from "@/components/pantalla-vacia";
import { TicketComensal } from "./ticket-comensal";
import { useAcceso } from "./use-acceso";

const t = textosMesa;

type Vacio = { titulo: string; texto: string };

/** S4 S11 S13: the table of this device, read with its own access. Nothing stored keeps the empty state. */
export function MiMesa({ titulo, vacio, foto, erroresApi, enlaceOpinion }: { titulo: string; vacio: Vacio; foto?: string; erroresApi: MensajesApi; enlaceOpinion: string }) {
  const router = useRouter();
  const { acceso, cargado, borrar } = useAcceso();
  const args = acceso ? { qrId: acceso.qrId, token: acceso.token } : "skip";
  const sesion = useQuery(api.mesas.sesion, args);
  const estado = useQuery(api.mesas.estadoAcceso, args);
  const cuenta = useQuery(api.mesas.cuenta, args);
  const vista = !cargado ? "cargando" : vistaMesa(acceso, sesion, estado);

  useEffect(() => {
    if (vista === "termino") borrar();
    if (vista === "esperando" && acceso) router.replace(`/m/${acceso.qrId}`);
  }, [vista, acceso, borrar, router]);

  if (vista === "cargando" || vista === "esperando") return <p className="text-text-muted">{t.sesion.cargando}</p>;
  if (vista === "vacio") return <PantallaVacia titulo={titulo} vacio={vacio} foto={foto} />;
  if (vista === "termino" || !sesion) return <TerminoAcceso enlaceOpinion={enlaceOpinion} />;

  return (
    // On a computer: what the diner can do on the left, the table's bill on the right.
    <div data-ancho className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <h1 className="cartel text-5xl lg:col-span-2">{t.mesa(sesion.numero)}</h1>
      <div className="contents lg:flex lg:flex-col lg:gap-6">
        <div className={`${tarjeta} flex flex-col items-start gap-3`}>
          {sesion.sector !== null && <p className="font-semibold">{t.sesion.sector(sesion.sector)}</p>}
          <p className="text-text-muted">{t.sesion.comensales(sesion.comensales)}</p>
          <Link href={RUTA_CARTA} className={botonPrincipal}>
            {t.sesion.carta}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
        {acceso && <LlamarMozo qrId={acceso.qrId} token={acceso.token} />}
        {acceso && <PagarMesa qrId={acceso.qrId} token={acceso.token} erroresApi={erroresApi} />}
      </div>
      {/* S8: a null bill never shows an error: the access state above already decides closed/revoked. */}
      {cuenta && acceso ? <TicketComensal qrId={acceso.qrId} token={acceso.token} cuenta={cuenta} erroresApi={erroresApi} /> : <p role="status" className="text-text-muted">{TEXTOS_CUENTA.cargando}</p>}
      <EnlaceOpinion texto={enlaceOpinion} className="lg:col-span-2 lg:justify-self-center" />
    </div>
  );
}

function TerminoAcceso({ enlaceOpinion }: { enlaceOpinion: string }) {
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
      <EnlaceOpinion texto={enlaceOpinion} className="self-start! text-left!" />
    </div>
  );
}

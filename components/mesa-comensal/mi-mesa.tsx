"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import type { MensajesApi } from "@/bars";
import { laCautiva } from "@/bars/la-cautiva";
import { TEXTOS_CUENTA } from "@/bars/la-cautiva/textos-cuenta";
import { textosMesa } from "@/bars/la-cautiva/textos-mesa";
import { api } from "@/convex/_generated/api";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { RUTA_CARTA, vistaMesa, type Acceso } from "@/lib/mesa-comensal/acceso";
import { itemsAsignables } from "@/lib/cuenta/cuenta";
import { soyVigente } from "@/lib/mesa-comensal/soy";
import { configRecibo } from "@/lib/recibos/config";
import { botonPrincipal, tarjeta } from "@/components/acceso/estilos";
import { PagarMesa } from "@/components/pago-mesa/pagar-mesa";
import { LlamarMozo } from "@/components/llamados-comensal/llamar-mozo";
import { MisRecibosDeMesa, ReciboCuentaMesa } from "@/components/recibos/lista-recibos";
import { TicketCuenta } from "@/components/cuenta/ticket-cuenta";
import { EnlaceOpinion } from "@/components/opiniones/enlace-opinion";
import { PantallaVacia } from "@/components/pantalla-vacia";
import { PedidosComensal } from "./acciones-comensal";
import { Desplegable } from "./desplegable";
import { NombresMesa } from "./nombres-mesa";
import { useAcceso } from "./use-acceso";
import { useSoy } from "./use-soy";

const t = textosMesa;
// Same direct bar import as the diner texts above: the page does not pass the receipt config to this screen.
const CONFIG_RECIBO = configRecibo(laCautiva);

type Vacio = { titulo: string; texto: string };

/** S4 S11 S13: the table of this device, read with its own access. Nothing stored keeps the empty state. */
export function MiMesa({ titulo, vacio, foto, erroresApi, enlaceOpinion }: { titulo: string; vacio: Vacio; foto?: string; erroresApi: MensajesApi; enlaceOpinion: string }) {
  const { acceso, cargado, borrar } = useAcceso();
  const args = acceso ? { qrId: acceso.qrId, token: acceso.token } : "skip";
  const sesion = useQuery(api.mesas.sesion, args);
  const estado = useQuery(api.mesas.estadoAcceso, args);
  const cuenta = useQuery(api.mesas.cuenta, args);
  const vista = !cargado ? "cargando" : vistaMesa(acceso, sesion, estado);
  // Forgetting the access empties `acceso`: this keeps the "it ended" notice up instead of falling back to the empty state.
  const [terminado, setTerminado] = useState(false);
  if (vista === "termino" && !terminado) setTerminado(true);

  useEffect(() => {
    if (vista === "termino") borrar();
  }, [vista, borrar]);

  if (vista === "cargando") return <p className="text-text-muted">{t.sesion.cargando}</p>;
  if (vista === "vacio" && !terminado) return <PantallaVacia titulo={titulo} vacio={vacio} foto={foto} />;
  if (vista === "termino" || !sesion || !acceso) return <TerminoAcceso enlaceOpinion={enlaceOpinion} />;

  return <MesaAbierta acceso={acceso} sesion={sesion} cuenta={cuenta} erroresApi={erroresApi} enlaceOpinion={enlaceOpinion} />;
}

/**
 * By importance: the menu first, then the waiter, then the bill (names and who ordered what, receipts, the total). Paying is
 * always in reach at the bottom.
 */
function MesaAbierta({
  acceso: { qrId, token },
  sesion,
  cuenta,
  erroresApi,
  enlaceOpinion,
}: {
  acceso: Acceso;
  sesion: { numero: number; sector: string | null; comensales: number | null; clave: string | null };
  cuenta: Cuenta | null | undefined;
  erroresApi: MensajesApi;
  enlaceOpinion: string;
}) {
  const { soy: guardado, elegir } = useSoy(qrId);
  const personas = (cuenta?.porPersona?.personas ?? []).map((p) => ({ id: p.id, nombre: p.nombre }));
  const soy = soyVigente(guardado, personas);
  // Once every item has a payment there is nothing left to split.
  const items = cuenta ? itemsAsignables(cuenta) : [];
  const seDivide = items.length === 0 || items.some((i) => !i.bloqueado);
  return (
    <div data-ancho className="flex flex-col gap-4 pb-24 lg:gap-8 lg:pb-0">
      <LlamarMozo qrId={qrId} token={token}>
        <div className="flex items-center justify-between gap-3 max-[359px]:flex-wrap">
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="cartel text-3xl whitespace-nowrap min-[390px]:text-4xl lg:text-5xl">{t.mesa(sesion.numero)}</h1>
            <p className="text-sm text-text-muted">{[sesion.sector, sesion.comensales !== null && t.sesion.comensales(sesion.comensales)].filter(Boolean).join(" · ")}</p>
          </div>
          <Link href={RUTA_CARTA} className={`${botonPrincipal} shrink-0 px-4!`}>
            {t.sesion.carta}
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      </LlamarMozo>
      {sesion.clave !== null && (
        <p className="text-sm text-text-muted">
          {t.sesion.clave} <strong className="font-mono text-lg tracking-widest text-text">{sesion.clave}</strong>
          <span className="block">{t.sesion.claveAyuda}</span>
        </p>
      )}
      <PagarMesa
        qrId={qrId}
        token={token}
        erroresApi={erroresApi}
        extras={
          <>
            {cuenta && seDivide && (
              <Desplegable titulo={t.dividir.titulo} detalle={personas.length === 0 ? t.dividir.sinNombres : personas.map((p) => p.nombre).join(", ")}>
                <NombresMesa qrId={qrId} token={token} personas={personas} soy={soy} elegirSoy={elegir} erroresApi={erroresApi} />
                {personas.length > 0 && <PedidosComensal qrId={qrId} token={token} cuenta={cuenta} personas={personas} erroresApi={erroresApi} />}
              </Desplegable>
            )}
            <RecibosDeLaMesa qrId={qrId} token={token} />
          </>
        }
      >
        {/* S8: a null bill never shows an error: the access state above already decides closed/revoked. */}
        {cuenta ? (
          <TicketCuenta cuenta={cuenta} comensal={{ soy }} />
        ) : (
          <p role="status" className="text-text-muted">
            {TEXTOS_CUENTA.cargando}
          </p>
        )}
      </PagarMesa>
      <EnlaceOpinion texto={enlaceOpinion} />
    </div>
  );
}

/** The receipts of this device and the one of the whole bill. Nothing while there are none. */
function RecibosDeLaMesa({ qrId, token }: { qrId: string; token: string }) {
  const mios = useQuery(api.recibos.misDeMesa, { qrId, token });
  const completa = useQuery(api.recibos.deCuentaMesa, { qrId, token });
  const cantidad = (mios?.length ?? 0) + (completa ? 1 : 0);
  if (cantidad === 0) return null;
  return (
    <Desplegable titulo={`${t.recibos.titulo} (${cantidad})`}>
      <MisRecibosDeMesa qrId={qrId} token={token} config={CONFIG_RECIBO} />
      <ReciboCuentaMesa qrId={qrId} token={token} config={CONFIG_RECIBO} />
    </Desplegable>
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

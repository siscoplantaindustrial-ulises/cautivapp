"use client";

import type { MensajesApi } from "@/bars";
import { TicketCuenta } from "@/components/cuenta/ticket-cuenta";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { soyVigente } from "@/lib/mesa-comensal/soy";
import { ErrorReclamo, useAccionesComensal } from "./acciones-comensal";
import { NombresMesa } from "./nombres-mesa";
import { useSoy } from "./use-soy";

/**
 * pago-por-items T4 (S2 S3 S4): the diner's bill. Names and «Soy …» first, then the ticket (grouped by person once the
 * table has names) with claim / share actions on each item. Never shows who paid.
 */
export function TicketComensal({ qrId, token, cuenta, erroresApi }: { qrId: string; token: string; cuenta: Cuenta; erroresApi: MensajesApi }) {
  const { soy: guardado, elegir } = useSoy(qrId);
  const personas = (cuenta.porPersona?.personas ?? []).map((p) => ({ id: p.id, nombre: p.nombre }));
  const soy = soyVigente(guardado, personas);
  const { acciones, error } = useAccionesComensal({ qrId, token, cuenta, soy, erroresApi });
  return (
    <>
      <NombresMesa qrId={qrId} token={token} personas={personas} soy={soy} elegirSoy={elegir} erroresApi={erroresApi} />
      <ErrorReclamo error={error} />
      <TicketCuenta cuenta={cuenta} acciones={acciones} />
    </>
  );
}

"use client";

import type { MensajesApi } from "@/bars";
import { TicketCuenta } from "@/components/cuenta/ticket-cuenta";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { soyVigente } from "@/lib/mesa-comensal/soy";
import { PedidosComensal } from "./acciones-comensal";
import { NombresMesa } from "./nombres-mesa";
import { useSoy } from "./use-soy";

/**
 * pago-por-items T4 (S2 S3 S4): «Pedidos» (names, «Soy …» and who ordered each item) and then the bill, read-only
 * (grouped by person once the table has names). Never shows who paid.
 */
export function TicketComensal({ qrId, token, cuenta, erroresApi }: { qrId: string; token: string; cuenta: Cuenta; erroresApi: MensajesApi }) {
  const { soy: guardado, elegir } = useSoy(qrId);
  const personas = (cuenta.porPersona?.personas ?? []).map((p) => ({ id: p.id, nombre: p.nombre }));
  const soy = soyVigente(guardado, personas);
  return (
    <>
      <PedidosComensal
        qrId={qrId}
        token={token}
        cuenta={cuenta}
        personas={personas}
        nombres={<NombresMesa qrId={qrId} token={token} personas={personas} soy={soy} elegirSoy={elegir} erroresApi={erroresApi} incrustada />}
        erroresApi={erroresApi}
      />
      <TicketCuenta cuenta={cuenta} />
    </>
  );
}

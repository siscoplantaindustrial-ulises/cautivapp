"use client";

import { useQuery } from "convex/react";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { formatearPesos } from "@/lib/carta/dinero";
import { formatearFecha } from "@/lib/auditoria/formato";
import type { Id } from "@/convex/_generated/dataModel";
import type { ConfigRecibo, DatosRecibo } from "@/lib/recibos/pdf";
import { BotonRecibo, rotuloRecibo } from "./boton-recibo";

/** The receipts as rows with their download button. Nothing is rendered while there are none. */
export function FilasRecibos({ recibos, config, titulo }: { recibos: DatosRecibo[]; config: ConfigRecibo; titulo?: ReactNode }) {
  if (recibos.length === 0) return null;
  return (
    <section aria-label={config.textos.ui.titulo} className="flex flex-col gap-3">
      {titulo}
      <ul className="flex flex-col gap-3">
        {recibos.map((r) => (
          <li key={r._id} className="papel flex flex-col gap-2 p-4">
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-display text-lg">{rotuloRecibo(r, config)}</span>
              <span className="cifras font-sans font-bold text-primary">
                {formatearPesos(r.tipo === "devolucion" && r.montoDevuelto !== null ? r.montoDevuelto : r.total)}
              </span>
            </p>
            <p className="text-sm text-text-muted">{formatearFecha(r.emitidoEn, config.zonaHoraria).slice(0, 16)}</p>
            <BotonRecibo recibo={r} config={config} />
          </li>
        ))}
      </ul>
    </section>
  );
}

const titulo = (config: ConfigRecibo) => <h2 className="cartel text-3xl">{config.textos.ui.titulo}</h2>;

/** S3: receipts of the order of a tracking token (take-away page, viandas). Hidden until one exists. */
export function RecibosPorToken({ token, config, compacto = false }: { token: string; config: ConfigRecibo; compacto?: boolean }) {
  const recibos = useQuery(api.recibos.porToken, { token });
  if (!recibos) return null;
  return <FilasRecibos recibos={recibos} config={config} titulo={compacto ? undefined : titulo(config)} />;
}

/** S3: Mi cuenta. */
export function MisRecibos({ config }: { config: ConfigRecibo }) {
  const recibos = useQuery(api.recibos.misRecibos, {});
  if (!recibos) return null;
  return <FilasRecibos recibos={[...recibos].reverse()} config={config} titulo={titulo(config)} />;
}

/** S11: panel pagos, "Reimprimir recibo" of one payment. Only for staff with payments.register (the query enforces it too). */
export function ReimprimirRecibo({ paymentId, config }: { paymentId: Id<"payments">; config: ConfigRecibo }) {
  const recibos = useQuery(api.recibos.delPago, { paymentId });
  const ui = config.textos.ui;
  if (recibos === undefined) return <p className="text-sm text-text-muted">{ui.cargando}</p>;
  if (recibos.length === 0) return <p className="text-sm text-text-muted">{ui.sinRecibos}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {recibos.map((r) => (
        <li key={r._id}>
          <BotonRecibo recibo={r} config={config} etiqueta={`${ui.reimprimir} · ${rotuloRecibo(r, config)}`} />
        </li>
      ))}
    </ul>
  );
}

/** recibo-mesa S6: the receipt summary (number, total, medio) of a table payment, with its download. */
function ResumenReciboMesa({ recibo, config }: { recibo: DatosRecibo; config: ConfigRecibo }) {
  const medios = config.textos.medios;
  return (
    <li className="papel flex flex-col gap-2 p-4">
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-display text-lg">{rotuloRecibo(recibo, config)}</span>
        <span className="cifras font-sans font-bold text-primary">
          {formatearPesos(recibo.tipo === "devolucion" && recibo.montoDevuelto !== null ? recibo.montoDevuelto : recibo.total)}
        </span>
      </p>
      {recibo.medio !== null && <p className="text-sm text-text-muted">{medios[recibo.medio] ?? recibo.medio}</p>}
      <BotonRecibo recibo={recibo} config={config} />
    </li>
  );
}

/**
 * recibo-mesa S6 S4: the receipt of one table payment of this device. While it is not issued yet (scheduled or retrying) a
 * waiting state shows instead of an error: the payment itself is approved. An unknown or foreign payment renders nothing.
 */
export function ReciboDeMiPagoMesa({ qrId, token, pagoId, config }: { qrId: string; token: string; pagoId: string; config: ConfigRecibo }) {
  const recibos = useQuery(api.recibos.deMiPagoMesa, { qrId, token, pagoId });
  const ui = config.textos.ui;
  if (!recibos) return null;
  return (
    <section aria-label={ui.mesaTitulo} className="flex flex-col gap-3">
      {recibos.length === 0 ? (
        <p role="status" className="text-text-muted">
          {ui.mesaEsperando}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {recibos.map((r) => (
            <ResumenReciboMesa key={r._id} recibo={r} config={config} />
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * recibo-mesa S5: the full-bill receipt of the table, shown to every device of the session once the saldo reached zero
 * (it carries no payer, only the medios). Hidden until it exists.
 */
export function ReciboCuentaMesa({ qrId, token, config }: { qrId: string; token: string; config: ConfigRecibo }) {
  const recibo = useQuery(api.recibos.deCuentaMesa, { qrId, token });
  if (!recibo) return null;
  return (
    <section aria-label={config.textos.ui.mesaCuentaTitulo} className="flex flex-col gap-3">
      <p role="status" className="font-semibold">
        {config.textos.ui.mesaCuentaTitulo}
      </p>
      <ul className="flex flex-col gap-3">
        <ResumenReciboMesa recibo={recibo} config={config} />
      </ul>
    </section>
  );
}

/** recibo-mesa S6: every receipt of the payments made from this device in the current session. Hidden while there are none. */
export function MisRecibosDeMesa({ qrId, token, config }: { qrId: string; token: string; config: ConfigRecibo }) {
  const recibos = useQuery(api.recibos.misDeMesa, { qrId, token });
  if (!recibos || recibos.length === 0) return null;
  return (
    <section aria-label={config.textos.ui.mesaMisRecibos} className="flex flex-col gap-3">
      <h3 className="font-semibold">{config.textos.ui.mesaMisRecibos}</h3>
      <ul className="flex flex-col gap-3">
        {recibos.map((r) => (
          <ResumenReciboMesa key={r._id} recibo={r} config={config} />
        ))}
      </ul>
    </section>
  );
}

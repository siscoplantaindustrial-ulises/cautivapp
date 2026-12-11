import type { BarCopy } from "@/bars";
import { botonSecundario, tarjeta } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { grillaDelMes } from "./mes";

type Textos = BarCopy["reservasPanel"];

export type DatosMes = {
  mes: string;
  totales: { mesas: number; personas: number; llegaron: number; noSePresentaron: number; canceladas: number };
  dias: { fecha: string; mesas: number; personas: number }[];
};

/** Calendario del mes con las mesas reservadas por día, los totales y la exportación (reservas-historial S2 S3 S4). */
export function VistaMes({
  mes,
  datos,
  t,
  onMes,
  onDia,
  onExportar,
  exportando,
  error,
}: {
  mes: string;
  /** `undefined` mientras carga. */
  datos: DatosMes | undefined;
  t: Textos;
  onMes: (delta: number) => void;
  onDia: (fecha: string) => void;
  onExportar: () => void;
  exportando: boolean;
  error: string | null;
}) {
  const m = t.mes;
  const nombreMes = m.meses[Number(mes.slice(5, 7)) - 1];
  const titulo = `${nombreMes.charAt(0).toUpperCase()}${nombreMes.slice(1)} ${mes.slice(0, 4)}`;
  const mesasDelDia = new Map((datos?.dias ?? []).map((d) => [d.fecha, d.mesas]));
  const totales: [string, number][] =
    datos === undefined
      ? []
      : [
          [m.totales.mesas, datos.totales.mesas],
          [m.totales.personas, datos.totales.personas],
          [m.totales.llegaron, datos.totales.llegaron],
          [m.totales.noSePresentaron, datos.totales.noSePresentaron],
          [m.totales.canceladas, datos.totales.canceladas],
        ];

  return (
    <section className="flex flex-col gap-4" aria-label={t.pestanas.mes}>
      <div className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2">
        <button type="button" className={`${botonSecundario} px-0`} aria-label={m.anterior} onClick={() => onMes(-1)}>
          ‹
        </button>
        <h2 className="cartel text-center text-2xl">{titulo}</h2>
        <button type="button" className={`${botonSecundario} px-0`} aria-label={m.siguiente} onClick={() => onMes(1)}>
          ›
        </button>
      </div>

      {datos === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {totales.map(([etiqueta, valor]) => (
              <div key={etiqueta} className={`${tarjeta} flex flex-col gap-1 !p-3`}>
                <dt className="text-xs font-semibold text-text-muted">{etiqueta}</dt>
                <dd className="cifras text-2xl tabular-nums">{valor}</dd>
              </div>
            ))}
          </dl>
          {datos.dias.length === 0 && (
            <p role="status" className="text-text-muted">
              {m.vacio}
            </p>
          )}
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-text-muted">
            {m.diasSemana.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {grillaDelMes(mes)
              .flat()
              .map((fecha, i) => {
                if (fecha === null) return <span key={`h${i}`} />;
                const dia = Number(fecha.slice(8, 10));
                const mesas = mesasDelDia.get(fecha);
                const etiqueta =
                  mesas === undefined
                    ? rellenar(m.diaSinReservas, { dia, mes: nombreMes })
                    : rellenar(m.diaConReservas, {
                        dia,
                        mes: nombreMes,
                        mesas: mesas === 1 ? t.agenda.mesasReserva.una : rellenar(t.agenda.mesasReserva.otras, { n: mesas }),
                      });
                return (
                  <button
                    key={fecha}
                    type="button"
                    aria-label={etiqueta}
                    onClick={() => onDia(fecha)}
                    className={`flex min-h-14 flex-col items-center justify-center rounded-lg border px-0 text-sm tabular-nums transition ${
                      mesas === undefined ? "border-rule bg-surface text-text-muted" : "border-transparent bg-accion font-semibold text-on-accion"
                    }`}
                  >
                    <span aria-hidden="true">{dia}</span>
                    {mesas !== undefined && <span aria-hidden="true" className="text-xs">{mesas}</span>}
                  </button>
                );
              })}
          </div>
        </>
      )}

      <button type="button" className={botonSecundario} disabled={exportando} onClick={onExportar}>
        {exportando ? m.exportando : m.exportar}
      </button>
      {error !== null && (
        <p role="alert" className="font-semibold text-danger">
          {error}
        </p>
      )}
    </section>
  );
}

"use client";

import { useConvex, useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { mensajeDeError } from "@/lib/acceso/errores";
import { rellenar } from "@/lib/acceso/personal";
import { formatearPesos, parsearPorcentaje } from "@/lib/carta/dinero";
import { codigoDeError } from "@/lib/carta/errores";
import { Dialogo } from "@/components/panel/dialogo";

type Fila = { productId: Id<"products">; nombre: string; categoryId: Id<"categories">; precioAntes: number; precioDespues: number };

/** S6: porcentaje + alcance → vista previa antes/después → aplicar enviando lo que se vio (`esperado`). */
export function AumentoMasivo({
  categorias,
  copy,
}: {
  categorias: Doc<"categories">[];
  copy: BarCopy;
}) {
  const t = copy.carta.aumento;
  const convex = useConvex();
  const aplicar = useMutation(api.aumento.aplicarAumento);
  const [abierto, setAbierto] = useState(false);
  const [porcentaje, setPorcentaje] = useState("");
  const [alcance, setAlcance] = useState("");
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);

  const pct = parsearPorcentaje(porcentaje);
  const categoryId = alcance === "" ? undefined : (alcance as Id<"categories">);

  function reset() {
    setFilas(null);
    setError(null);
    setHecho(null);
  }

  /** Devuelve las filas o `null` si falló (el error queda en pantalla). */
  async function calcular(): Promise<Fila[] | null> {
    if (pct === null) {
      setError(t.porcentajeInvalido);
      return null;
    }
    setPendiente(true);
    try {
      const nuevas = await convex.query(api.aumento.vistaPreviaAumento, { porcentaje: pct, categoryId });
      setFilas(nuevas);
      return nuevas;
    } catch (e) {
      setFilas(null);
      setError(mensajeDeError(e, copy.erroresApi));
      return null;
    } finally {
      setPendiente(false);
    }
  }

  async function verVistaPrevia(e: FormEvent) {
    e.preventDefault();
    reset();
    await calcular();
  }

  async function confirmar() {
    if (pct === null || filas === null) return;
    setPendiente(true);
    setError(null);
    try {
      const r = await aplicar({
        porcentaje: pct,
        categoryId,
        esperado: filas.map((f) => ({ productId: f.productId, precioAntes: f.precioAntes })),
      });
      setFilas(null);
      setHecho(rellenar(t.hecho, { cambiados: r.cambiados }));
    } catch (e) {
      if (codigoDeError(e) === "CONFLICT") {
        // Los precios se movieron desde la vista previa: se refresca y se avisa.
        setPendiente(false);
        await calcular();
        setError(t.conflicto);
        return;
      }
      setError(mensajeDeError(e, copy.erroresApi));
    } finally {
      setPendiente(false);
    }
  }

  function cerrar() {
    reset();
    setAbierto(false);
  }

  const cambian = filas?.filter((f) => f.precioAntes !== f.precioDespues).length ?? 0;
  return (
    <>
      <button type="button" className={botonSecundario} onClick={() => setAbierto(true)}>
        {t.abrir}
      </button>
      {abierto && (
        <Dialogo etiqueta={t.titulo} alCerrar={cerrar}>
          <div className="flex flex-col gap-4 p-5">
            <h2 className="cartel text-2xl">{t.titulo}</h2>
            <form onSubmit={verVistaPrevia} className="flex flex-wrap items-end gap-3">
              <label className={`${etiqueta} w-40`}>
                {t.porcentaje}
                <input
                  className={`${campo} cifras`}
                  inputMode="decimal"
                  value={porcentaje}
                  aria-describedby="aumento-ayuda"
                  onChange={(e) => {
                    setPorcentaje(e.target.value);
                    reset();
                  }}
                />
              </label>
              <label className={`${etiqueta} min-w-48`}>
                {t.alcance}
                <select
                  className={campo}
                  value={alcance}
                  onChange={(e) => {
                    setAlcance(e.target.value);
                    reset();
                  }}
                >
                  <option value="">{t.todaLaCarta}</option>
                  {categorias.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" className={botonSecundario} disabled={pendiente || porcentaje.trim() === ""}>
                {t.calcular}
              </button>
            </form>
            <p id="aumento-ayuda" className="text-sm text-text-muted">
              {t.ayudaPorcentaje}
            </p>

            {pendiente && (
              <p role="status" className="text-text-muted">
                {t.cargando}
              </p>
            )}
            {filas !== null &&
              (filas.length === 0 ? (
                <p className="text-text-muted">{t.sinProductos}</p>
              ) : (
                <div className="overflow-x-auto"><table className="w-full border-collapse text-left">
                  <caption className="mb-2 text-left font-semibold">{t.vistaPrevia}</caption>
                  <thead>
                    <tr className="border-b border-rule text-sm text-text-muted">
                      <th scope="col" className="py-2">
                        {t.columnas.producto}
                      </th>
                      <th scope="col" className="py-2 text-right">
                        {t.columnas.antes}
                      </th>
                      <th scope="col" className="py-2 text-right">
                        {t.columnas.despues}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((f) => (
                      <tr key={f.productId} className="border-b border-rule">
                        <td className="py-2">{f.nombre}</td>
                        <td className="cifras py-2 text-right">{formatearPesos(f.precioAntes)}</td>
                        <td className="cifras py-2 text-right font-bold">{formatearPesos(f.precioDespues)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              ))}
            {filas !== null && filas.length > 0 && cambian === 0 && <p className="text-text-muted">{t.sinCambios}</p>}
            {error && (
              <p role="alert" className="font-semibold text-danger">
                {error}
              </p>
            )}
            {hecho && (
              <p role="status" className="font-semibold text-success">
                {hecho}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={botonPrincipal}
                disabled={pendiente || filas === null || filas.length === 0 || cambian === 0}
                onClick={confirmar}
              >
                {t.confirmar}
              </button>
              <button
                type="button"
                className={botonSecundario}
                onClick={cerrar}
              >
                {t.cancelar}
              </button>
            </div>
          </div>
        </Dialogo>
      )}
    </>
  );
}

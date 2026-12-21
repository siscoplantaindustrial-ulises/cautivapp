"use client";

import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_DESCUENTOS as t } from "@/bars/la-cautiva/textos-descuentos";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { useConsultaViva } from "@/components/sin-conexion/use-consulta";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatearPesos } from "@/lib/carta/dinero";
import { nuevaClave } from "@/lib/comandas/comanda";
import { avisoDeResultado, puedeDescontar, textoValor, validarDescuento, type TipoDescuento } from "@/lib/descuentos/descuentos";

/** S1 S2 S3 S7 S10: the "Descuento" action (on the bill or on one item) with its form and result notice. */
export function AccionDescuento({ mesaId, itemId, copy }: { mesaId: string; itemId?: string; copy: BarCopy }) {
  const permisos = useAcceso()?.permisos ?? [];
  const lista = useConsultaViva(api.descuentos.deSesion, puedeDescontar(permisos) ? { mesaId } : "skip");
  const [abierto, setAbierto] = useState(false);
  const [ultimo, setUltimo] = useState<string | null>(null);
  if (!puedeDescontar(permisos)) return null;
  const aviso = avisoDeResultado(lista ?? [], ultimo);
  return (
    <div className="flex flex-col gap-3">
      {!abierto && (
        <button
          type="button"
          className={`${botonSecundario} min-h-12 self-start`}
          onClick={() => {
            setUltimo(null);
            setAbierto(true);
          }}
        >
          {itemId === undefined ? t.botonCuenta : t.botonItem}
        </button>
      )}
      {abierto && (
        <FormularioDescuento
          mesaId={mesaId}
          itemId={itemId}
          copy={copy}
          cerrar={() => setAbierto(false)}
          alAplicar={(id) => {
            setUltimo(id);
            setAbierto(false);
          }}
        />
      )}
      {aviso === "pendiente" && <p role="status" className="font-semibold text-danger">{t.pendiente}</p>}
      {aviso === "aplicado" && <p role="status" className="font-semibold text-success">{t.aplicado}</p>}
    </div>
  );
}

function FormularioDescuento({
  mesaId,
  itemId,
  copy,
  cerrar,
  alAplicar,
}: {
  mesaId: string;
  itemId?: string;
  copy: BarCopy;
  cerrar: () => void;
  alAplicar: (id: string) => void;
}) {
  const autorizadores = useConsultaViva(api.descuentos.autorizadores, {});
  const aplicar = useMutation(api.descuentos.aplicar);
  const accion = useAccion(copy.erroresApi);
  // S6: one key per opening of the form, reused on retries and double taps.
  const clave = useRef<string | null>(null);
  const [tipo, setTipo] = useState<TipoDescuento>("porcentaje");
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");
  const [autorizador, setAutorizador] = useState("");
  const [intento, setIntento] = useState(false);
  const enCurso = useRef(false);
  const revision = validarDescuento({ tipo, valor, motivo, autorizadoPor: autorizador });
  const errores = intento && !revision.ok ? revision.errores : {};

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (enCurso.current) return;
    setIntento(true);
    if (!revision.ok) return;
    enCurso.current = true;
    clave.current ??= nuevaClave();
    let id: string | null = null;
    const ok = await accion.correr(async () => {
      const r = await aplicar({
        mesaId,
        clave: clave.current!,
        alcance: itemId === undefined ? "sesion" : "item",
        itemId: itemId as Id<"orderItems"> | undefined,
        tipo,
        valor: revision.valor,
        motivo: motivo.trim(),
        autorizadoPor: autorizador as Id<"users">,
      });
      id = r.id;
    }, t.aplicado);
    enCurso.current = false;
    if (ok && id !== null) alAplicar(id);
  }

  return (
    <form onSubmit={enviar} noValidate className={`${tarjeta} flex flex-col gap-3 border-2 border-primary`}>
      <h3 className="cartel text-xl">{itemId === undefined ? t.formCuenta : t.formItem}</h3>
      <label className={etiqueta}>
        {t.tipo}
        <select className={campo} value={tipo} onChange={(e) => setTipo(e.target.value as TipoDescuento)}>
          <option value="porcentaje">{t.tipos.porcentaje}</option>
          <option value="monto">{t.tipos.monto}</option>
        </select>
      </label>
      <label className={etiqueta}>
        {t.valor[tipo]}
        <input className={campo} inputMode="decimal" placeholder={t.valorEjemplo[tipo]} value={valor} onChange={(e) => setValor(e.target.value)} />
        {errores.valor && <span role="alert" className="font-semibold text-danger">{t.errores[errores.valor]}</span>}
      </label>
      <label className={etiqueta}>
        {t.motivo}
        <input className={campo} maxLength={500} placeholder={t.motivoEjemplo} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        {errores.motivo && <span role="alert" className="font-semibold text-danger">{t.errores.motivo}</span>}
      </label>
      <label className={etiqueta}>
        {t.autorizadoPor}
        <select className={campo} value={autorizador} onChange={(e) => setAutorizador(e.target.value)}>
          <option value="">{t.elegirAutorizador}</option>
          {(autorizadores ?? []).map((u) => (
            <option key={u._id} value={u._id}>
              {u.nombre}
            </option>
          ))}
        </select>
        {autorizadores !== undefined && autorizadores.length === 0 && <span role="status" className="font-normal">{t.sinAutorizadores}</span>}
        {errores.autorizadoPor && <span role="alert" className="font-semibold text-danger">{t.errores.autorizador}</span>}
      </label>
      <Avisos error={accion.error} hecho={null} />
      <div className="flex gap-3">
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
          {accion.pendiente ? t.aplicando : t.aplicar}
        </button>
        <button type="button" className={botonSecundario} onClick={cerrar}>
          {t.cancelar}
        </button>
      </div>
    </form>
  );
}

/** Descuentos de la sesión en todos los estados, con "Anular" donde el servidor lo permite (S2, S10). */
export function ListaDescuentos({ mesaId, copy }: { mesaId: string; copy: BarCopy }) {
  const permisos = useAcceso()?.permisos ?? [];
  const lista = useConsultaViva(api.descuentos.deSesion, puedeDescontar(permisos) ? { mesaId } : "skip");
  const anular = useMutation(api.descuentos.anular);
  const accion = useAccion(copy.erroresApi);
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");
  if (!puedeDescontar(permisos)) return null;
  if (lista === undefined) return <p role="status" className="text-text-muted">{t.cargando}</p>;
  return (
    <section aria-label={t.titulo} className="flex flex-col gap-3">
      <h2 className="cartel text-xl">{t.titulo}</h2>
      <Avisos error={accion.error} hecho={accion.hecho} />
      {lista.length === 0 && <p className="text-text-muted">{t.vacio}</p>}
      <ul className="flex flex-col gap-3">
        {lista.map((d) => (
          <li key={d._id} className={`${tarjeta} flex flex-col gap-2`}>
            <div className="flex items-start justify-between gap-3">
              <span className="font-semibold">{d.alcance === "sesion" ? t.cuentaEntera : (d.itemNombre ?? "—")}</span>
              <span className={d.estado === "aplicado" ? insigniaAcento : insignia}>{t.estados[d.estado] ?? d.estado}</span>
            </div>
            <p className="cifras text-sm">
              {textoValor(d.tipo, d.valor)}
              {d.estado === "aplicado" && <> · −{formatearPesos(d.monto)}</>}
            </p>
            <p className="text-sm">{d.motivo}</p>
            <p className="text-sm text-text-muted">
              {d.autorizadoPor && t.autorizo(d.autorizadoPor.nombre)}
              {d.aplicadoPor && ` · ${t.cargo(d.aplicadoPor.nombre)}`}
            </p>
            {d.anulable && anulando !== d._id && (
              <button
                type="button"
                className={`${botonPeligro} self-start`}
                disabled={accion.pendiente}
                onClick={() => {
                  setAnulando(d._id);
                  setMotivo("");
                }}
              >
                {t.anular}
              </button>
            )}
            {anulando === d._id && (
              <form
                className="flex flex-col gap-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await accion.correr(
                    () => anular({ discountId: d._id as Id<"discounts">, motivo: motivo.trim() === "" ? undefined : motivo.trim() }),
                    t.hechoAnulado,
                  );
                  if (ok) setAnulando(null);
                }}
              >
                <p className="font-semibold">{t.anularTitulo}</p>
                <label className={etiqueta}>
                  {t.anularMotivo}
                  <input className={campo} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                </label>
                <div className="flex gap-3">
                  <button type="submit" className={botonPeligro} disabled={accion.pendiente}>
                    {accion.pendiente ? t.anulando : t.confirmarAnular}
                  </button>
                  <button type="button" className={botonSecundario} onClick={() => setAnulando(null)}>
                    {t.cancelar}
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}


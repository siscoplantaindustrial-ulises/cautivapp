"use client";

import { useMutation } from "convex/react";
import { useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_CUENTA } from "@/bars/la-cautiva/textos-cuenta";
import { TEXTOS_COBRO_MESA as t } from "@/bars/la-cautiva/textos-cobro-mesa";
import { botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import { mensajeDeError } from "@/lib/acceso/errores";
import { nuevaClave } from "@/lib/comandas/comanda";
import { formatearPesos } from "@/lib/carta/dinero";
import { armarCobro, partesDeTexto, type EstadoCobro } from "@/lib/cobro-mesa/cobro-mesa";
import { PROPINAS_SUGERIDAS, type EleccionPropina, type Forma } from "@/lib/pago-mesa/pago-mesa";

type Medio = "efectivo" | "transferencia" | "tarjeta";
type OpcionPropina = (typeof PROPINAS_SUGERIDAS)[number] | "libre";

/**
 * cuenta-en-vivo S10 / pago-en-mesa S10: cobra a mano todo lo que falta, una parte o un monto, con
 * propina aparte. El servidor calcula el monto exacto; acá se confirma lo que se va a cobrar.
 */
export function CobrarMesa({ mesaId, estado, copy, alCobrar }: { mesaId: string; estado: EstadoCobro; copy: BarCopy; alCobrar: (total: number) => void }) {
  const cobrar = useMutation(api.pagosMesa.cobrarManual);
  const dividir = useMutation(api.pagosMesa.dividirMesa);
  const [textoPartes, setTextoPartes] = useState("");
  const [cambiandoDivision, setCambiandoDivision] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [medio, setMedio] = useState<Medio | null>(null);
  const [forma, setForma] = useState<Forma>("todo");
  const [textoMonto, setTextoMonto] = useState("");
  const [opcionPropina, setOpcionPropina] = useState<OpcionPropina>(0);
  const [textoPropina, setTextoPropina] = useState("");
  const [pendiente, setPendiente] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enCurso = useRef(false);
  // pago-en-mesa R8: one key per collection, reused by every retry, so a double tap charges once.
  // It is dropped when the waiter changes what is charged, since that is a different collection.
  const clave = useRef<string | null>(null);
  const cambia = () => {
    if (!enCurso.current) clave.current = null;
  };

  const propina: EleccionPropina = opcionPropina === "libre" ? { tipo: "libre", texto: textoPropina } : { tipo: "pct", pct: opcionPropina };
  const armado = armarCobro({ forma, textoMonto, propina, disponible: estado.disponible, division: estado.division });
  const sinDivision = forma === "partes" && estado.division === null;

  const partes = partesDeTexto(textoPartes);
  const puedeFijar = forma === "partes" && (estado.division === null || (estado.division.pagadas === 0 && estado.division.enCurso === 0));
  const fijando = puedeFijar && (estado.division === null || cambiandoDivision);

  async function fijarDivision() {
    if (enCurso.current || partes === null) return;
    enCurso.current = true;
    setPendiente(true);
    setError(null);
    try {
      await dividir({ mesaId, partes });
      setCambiandoDivision(false);
      setTextoPartes("");
    } catch (e) {
      setError(mensajeDeError(e, copy.erroresApi));
    } finally {
      enCurso.current = false;
      setPendiente(false);
    }
  }

  async function confirmar() {
    if (enCurso.current || medio === null || !armado.ok) return;
    enCurso.current = true;
    setPendiente(true);
    setError(null);
    try {
      clave.current ??= nuevaClave();
      const r = await cobrar({ mesaId, medio, clave: clave.current, ...armado.args });
      clave.current = null;
      alCobrar(r.total); // the parent keeps the notice: this component may unmount once the table is paid
      setAbierto(false);
      setMedio(null);
      setForma("todo");
      setTextoMonto("");
      setOpcionPropina(0);
      setTextoPropina("");
    } catch (e) {
      setError(mensajeDeError(e, copy.erroresApi));
    } finally {
      enCurso.current = false;
      setPendiente(false);
    }
  }

  if (!abierto) {
    return (
      <div className="flex flex-col gap-3">
        <Avisos error={error} hecho={null} />
        <button
          type="button"
          className={`${botonPrincipal} min-h-12`}
          onClick={() => {
            setAbierto(true);
            setError(null);
          }}
        >
          {TEXTOS_CUENTA.cobrar.boton}
        </button>
      </div>
    );
  }

  const errorDeCobro = !armado.ok && !(forma === "monto" && textoMonto.trim() === "") ? t.cobrar.errores[armado.motivo] : null;
  return (
    <div role="group" aria-label={t.cobrar.titulo} className="flex flex-col gap-5">
      <p className="font-semibold">{t.cobrar.titulo}</p>

      <div role="group" aria-label={t.cobrar.medio} className="grid grid-cols-1 gap-3">
        {(["efectivo", "tarjeta", "transferencia"] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={medio === m}
            disabled={pendiente}
            onClick={() => {
              cambia();
              setMedio(m);
            }}
            className={`${medio === m ? botonPrincipal : botonSecundario} min-h-12`}
          >
            {t.cobrar[m]}
          </button>
        ))}
      </div>

      <div role="group" aria-label={t.cobrar.forma} className="grid grid-cols-1 gap-3">
        {(["todo", "partes", "monto"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={forma === f}
            disabled={pendiente}
            onClick={() => {
              cambia();
              setForma(f);
            }}
            className={`${forma === f ? botonPrincipal : botonSecundario} min-h-12 w-full px-4`}
          >
            {t.cobrar.formas[f]}
          </button>
        ))}
      </div>

      {forma === "monto" && (
        <label className={etiqueta}>
          {t.cobrar.monto}
          <input
            className={campo}
            inputMode="decimal"
            placeholder={t.cobrar.montoEjemplo}
            value={textoMonto}
            disabled={pendiente}
            onChange={(e) => {
              cambia();
              setTextoMonto(e.target.value);
            }}
          />
        </label>
      )}
      {fijando && (
        <div className="flex flex-col gap-2">
          <label className={etiqueta}>
            {t.cobrar.dividir}
            <input
              className={campo}
              inputMode="numeric"
              placeholder={t.cobrar.dividirEjemplo}
              aria-label={t.cobrar.dividirPartes}
              value={textoPartes}
              disabled={pendiente}
              onChange={(e) => setTextoPartes(e.target.value)}
            />
          </label>
          {textoPartes.trim() !== "" && partes === null && <p role="alert" className="font-semibold text-danger">{t.cobrar.dividirInvalida}</p>}
          <button type="button" className={`${botonSecundario} min-h-12`} disabled={partes === null || pendiente} onClick={fijarDivision}>
            {pendiente ? t.cobrar.dividiendo : partes === null ? t.cobrar.dividirPartes : t.cobrar.dividirConfirmar(partes)}
          </button>
        </div>
      )}
      {forma === "partes" && estado.division !== null && puedeFijar && !cambiandoDivision && (
        <button type="button" className={`${botonSecundario} min-h-12 w-full`} disabled={pendiente} onClick={() => setCambiandoDivision(true)}>
          {t.cobrar.cambiarDivision}
        </button>
      )}
      {forma === "partes" && armado.ok && <p className="text-sm text-text-muted">{t.cobrar.parteAproximada(formatearPesos(armado.monto))}</p>}

      <div role="group" aria-label={t.cobrar.propina} className="flex flex-col gap-2">
        <span className={etiqueta}>{t.cobrar.propina}</span>
        <div className="grid grid-cols-2 gap-3">
          {([...PROPINAS_SUGERIDAS, "libre"] as const).map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={opcionPropina === o}
              disabled={pendiente}
              onClick={() => {
                cambia();
                setOpcionPropina(o);
              }}
              className={`${opcionPropina === o ? botonPrincipal : botonSecundario} min-h-12 px-3`}
            >
              {t.cobrar.propinas[o]}
            </button>
          ))}
        </div>
        {opcionPropina === "libre" && (
          <label className={etiqueta}>
            {t.cobrar.propinaLibre}
            <input
              className={campo}
              inputMode="decimal"
              value={textoPropina}
              disabled={pendiente}
              onChange={(e) => {
                cambia();
                setTextoPropina(e.target.value);
              }}
            />
          </label>
        )}
      </div>

      {errorDeCobro && !sinDivision && <p role="alert" className="font-semibold text-danger">{errorDeCobro}</p>}
      <Avisos error={error} hecho={null} />
      <div className="flex flex-col gap-3">
        <button type="button" className={`${botonPrincipal} min-h-14 w-full text-base`} disabled={medio === null || !armado.ok || pendiente} onClick={confirmar}>
          {pendiente
            ? t.cobrar.cobrando
            : medio === null || !armado.ok
              ? t.cobrar.boton
              : t.cobrar.confirmar(t.cobrar[medio].toLowerCase(), formatearPesos(armado.monto), armado.args.propina > 0 ? formatearPesos(armado.args.propina) : null)}
        </button>
        <button type="button" className={`${botonSecundario} min-h-12 w-full`} disabled={pendiente} onClick={() => setAbierto(false)}>
          {t.cobrar.cancelar}
        </button>
      </div>
    </div>
  );
}

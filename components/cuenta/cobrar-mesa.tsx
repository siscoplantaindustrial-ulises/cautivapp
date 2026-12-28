"use client";

import { useConvex, useMutation } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { useEffect, useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_COBRO_MESA as t } from "@/bars/la-cautiva/textos-cobro-mesa";
import { botonPrincipal, botonSecundario, botonSeleccionado, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { ElegirItemsCobro, ElegirPersonaCobro } from "@/components/cuenta/cobrar-detalle";
import { CobroRapido, MEDIOS_MANUALES, type MedioManual } from "@/components/cuenta/cobro-rapido";
import { api } from "@/convex/_generated/api";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { mensajeDeError } from "@/lib/acceso/errores";
import { nuevaClave } from "@/lib/comandas/comanda";
import { formatearPesos } from "@/lib/carta/dinero";
import {
  armarCobro,
  armarCobroDetalle,
  itemElegible,
  itemIdsDeConflicto,
  personaVigente,
  partesDeTexto,
  quitarTomados,
  seleccionAArgs,
  type EstadoCobro,
  type FormaDetalle,
  type SeleccionItems,
} from "@/lib/cobro-mesa/cobro-mesa";
import { PROPINAS_SUGERIDAS, partesMaximas, puedeDividirEnPartes, type EleccionPropina, type Forma } from "@/lib/pago-mesa/pago-mesa";

type Medio = MedioManual;
type OpcionPropina = (typeof PROPINAS_SUGERIDAS)[number] | "libre";

/**
 * cuenta-en-vivo S10 / pago-en-mesa S10: cobra a mano todo lo que falta, una parte o un monto, con
 * propina aparte. El servidor calcula el monto exacto; acá se confirma lo que se va a cobrar.
 */
export function CobrarMesa({
  mesaId,
  estado,
  copy,
  alCobrar,
  cuenta,
}: {
  mesaId: string;
  estado: EstadoCobro;
  copy: BarCopy;
  alCobrar: (total: number) => void;
  /** pago-por-items: with it the waiter can also charge what one person owes, or items and fractions. */
  cuenta?: Cuenta;
}) {
  const convex = useConvex();
  const cobrar = useMutation(api.pagosMesa.cobrarManual);
  const dividir = useMutation(api.pagosMesa.dividirMesa);
  const [textoPartes, setTextoPartes] = useState("");
  const [cambiandoDivision, setCambiandoDivision] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [medio, setMedio] = useState<Medio | null>(null);
  const [forma, setForma] = useState<Forma | FormaDetalle>("todo");
  const [personaId, setPersonaId] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<SeleccionItems>({});
  // The server's quote of a person / items form, with the key of what it was asked for (a stale one is ignored).
  const [cotizado, setCotizado] = useState<{ clave: string; monto: number; recortado: boolean } | null>(null);
  const [falloCotizar, setFalloCotizar] = useState<{ clave: string; texto: string } | null>(null);
  const [tomados, setTomados] = useState<string[]>([]);
  const [textoMonto, setTextoMonto] = useState("");
  const [opcionPropina, setOpcionPropina] = useState<OpcionPropina>(0);
  const [textoPropina, setTextoPropina] = useState("");
  const [pendiente, setPendiente] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Quick charge: the amount on screen when the medio was tapped. */
  const [montoVisto, setMontoVisto] = useState<number | null>(null);
  const enCurso = useRef(false);
  // pago-en-mesa R8: one key per collection, reused by every retry, so a double tap charges once.
  // It is dropped when the waiter changes what is charged, since that is a different collection.
  const clave = useRef<string | null>(null);
  const cambia = () => {
    if (!enCurso.current) clave.current = null;
  };

  const propina: EleccionPropina = opcionPropina === "libre" ? { tipo: "libre", texto: textoPropina } : { tipo: "pct", pct: opcionPropina };
  const esDetalle = forma === "persona" || forma === "items";
  const hayPersonas = (cuenta?.porPersona?.personas ?? []).length > 0;
  const hayItems = (cuenta?.items ?? []).some((i) => !i.anulado && itemElegible(i));
  const formasDisponibles: (Forma | FormaDetalle)[] = ["todo", ...(puedeDividirEnPartes(estado) ? ["partes" as const] : []), "monto", ...(hayPersonas ? ["persona" as const] : []), ...(hayItems ? ["items" as const] : [])];

  // S5: the chosen person only counts while they still owe something (they may have paid since).
  const personaActual = personaVigente(personaId, cuenta?.porPersona?.personas);
  const personaSePago = forma === "persona" && personaId !== null && personaActual === null;
  // S5: what the quote is asked for; its key also carries the saldo, so a payment that lands meanwhile asks again.
  const pedido =
    forma === "persona" && personaActual !== null
      ? { forma, personaId: personaActual }
      : forma === "items" && Object.keys(seleccion).length > 0
        ? { forma, seleccion: seleccionAArgs(seleccion) }
        : null;
  const claveCotizacion = pedido === null ? null : JSON.stringify({ pedido, disponible: estado.disponible });

  useEffect(() => {
    if (claveCotizacion === null) return;
    let vivo = true;
    const { pedido: p } = JSON.parse(claveCotizacion) as { pedido: Record<string, unknown> };
    convex
      .query(api.pagosMesa.cotizarMesa, { mesaId, ...p } as FunctionArgs<typeof api.pagosMesa.cotizarMesa>)
      .then((q) => {
        if (!vivo) return;
        if (q === null) setFalloCotizar({ clave: claveCotizacion, texto: copy.erroresApi.otro });
        else setCotizado({ clave: claveCotizacion, monto: q.monto, recortado: (q as { recortado?: boolean }).recortado === true });
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        const ids = itemIdsDeConflicto(e);
        const pedidos = ((p.seleccion ?? []) as { itemId: string }[]).map((x) => x.itemId);
        // §9: somebody else took some of the items of the selection: warn and drop them. A CONFLICT about anything else
        // (a person with nothing left, ids that are not selected) is a failure with its message, never an endless "calculando".
        if (ids.some((id) => pedidos.includes(id))) {
          setTomados(ids);
          setSeleccion((s) => quitarTomados(s, ids).seleccion);
          // the key of a charge was made for the previous selection: a retry must not reuse it
          if (!enCurso.current) clave.current = null;
        } else setFalloCotizar({ clave: claveCotizacion, texto: mensajeDeError(e, copy.erroresApi) });
      });
    return () => {
      vivo = false;
    };
  }, [convex, mesaId, claveCotizacion, copy.erroresApi]);

  const cot = cotizado !== null && cotizado.clave === claveCotizacion ? cotizado : null;
  const falloCot = falloCotizar !== null && falloCotizar.clave === claveCotizacion ? falloCotizar.texto : null;
  const cotizando = claveCotizacion !== null && cot === null && falloCot === null;
  const armado = esDetalle
    ? armarCobroDetalle({ forma, personaId: personaActual, seleccion, propina, monto: cot?.monto ?? null })
    : armarCobro({ forma, textoMonto, propina, disponible: estado.disponible, division: estado.division });
  const sinDivision = forma === "partes" && estado.division === null;

  const partesMax = partesMaximas(estado.comensales);
  const partes = partesDeTexto(textoPartes, estado.comensales);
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

  /** Back to the quick buttons: everything that could be charged by mistake later is cleared. */
  function reiniciar() {
    cambia();
    setAbierto(false);
    setMedio(null);
    setForma("todo");
    setPersonaId(null);
    setSeleccion({});
    setTomados([]);
    setTextoMonto("");
    setOpcionPropina(0);
    setTextoPropina("");
  }

  function confirmarRapido() {
    // The bill moved since the medio was tapped: show the new amount and ask for one more tap.
    if (estado.disponible !== montoVisto) {
      setMontoVisto(estado.disponible);
      cambia();
      setError(t.cobrar.cotizacion.cambio(formatearPesos(estado.disponible)));
      return;
    }
    void confirmar();
  }

  async function confirmar() {
    if (enCurso.current || medio === null || !armado.ok) return;
    enCurso.current = true;
    setPendiente(true);
    setError(null);
    try {
      if (esDetalle && pedido !== null && claveCotizacion !== null) {
        // S5: the amount on screen is what is charged: ask again right before, and stop if it moved.
        const fresco = await convex.query(api.pagosMesa.cotizarMesa, { mesaId, ...pedido } as FunctionArgs<typeof api.pagosMesa.cotizarMesa>);
        if (fresco === null || fresco.monto !== armado.monto) {
          if (fresco !== null) setCotizado({ clave: claveCotizacion, monto: fresco.monto, recortado: (fresco as { recortado?: boolean }).recortado === true });
          setError(fresco === null ? copy.erroresApi.otro : t.cobrar.cotizacion.cambio(formatearPesos(fresco.monto)));
          return;
        }
      }
      clave.current ??= nuevaClave();
      const r = await cobrar({ mesaId, medio, clave: clave.current, ...(armado.args as Omit<FunctionArgs<typeof api.pagosMesa.cobrarManual>, "mesaId" | "medio" | "clave">) });
      clave.current = null;
      alCobrar(r.total); // the parent keeps the notice: this component may unmount once the table is paid
      reiniciar();
    } catch (e) {
      const ids = itemIdsDeConflicto(e);
      if (ids.length > 0) {
        // §9: another payment took some of the items between the quote and the charge. Nothing was charged.
        setTomados(ids);
        setSeleccion((s) => quitarTomados(s, ids).seleccion);
        clave.current = null;
      }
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
        <CobroRapido
          monto={estado.disponible}
          elegido={medio}
          pendiente={pendiente}
          alElegir={(m) => {
            reiniciar();
            setMedio(m);
            setMontoVisto(estado.disponible);
            setError(null);
          }}
          alConfirmar={confirmarRapido}
          alVolver={() => {
            reiniciar();
            setError(null);
          }}
          alVerOpciones={() => {
            setAbierto(true);
            setError(null);
          }}
        />
      </div>
    );
  }

  const errorDeCobro =
    armado.ok || (forma === "monto" && textoMonto.trim() === "")
      ? null
      : armado.motivo === "sin_persona" || armado.motivo === "sin_items" || armado.motivo === "sin_cotizacion"
        ? null // the picker and the quote line already say what is missing
        : t.cobrar.errores[armado.motivo];
  const nombresTomados = (cuenta?.items ?? []).flatMap((i) => (!i.anulado && i.itemId !== undefined && tomados.includes(i.itemId) ? [i.nombre] : []));
  const nombrePersona = (cuenta?.porPersona?.personas ?? []).find((p) => p.id === personaActual)?.nombre ?? null;
  return (
    <div role="group" aria-label={t.cobrar.titulo} className="flex flex-col gap-5">
      <p className="font-semibold">{t.cobrar.titulo}</p>

      <div role="group" aria-label={t.cobrar.medio} className="grid grid-cols-1 gap-3">
        {MEDIOS_MANUALES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={medio === m}
            disabled={pendiente}
            onClick={() => {
              cambia();
              setMedio(m);
            }}
            className={`${medio === m ? botonSeleccionado : botonSecundario} min-h-12`}
          >
            {t.cobrar[m]}
          </button>
        ))}
      </div>

      <div role="group" aria-label={t.cobrar.forma} className="grid grid-cols-1 gap-3">
        {formasDisponibles.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={forma === f}
            disabled={pendiente}
            onClick={() => {
              cambia();
              setForma(f);
              setTomados([]);
            }}
            className={`${forma === f ? botonSeleccionado : botonSecundario} min-h-12 w-full px-4`}
          >
            {t.cobrar.formas[f]}
          </button>
        ))}
      </div>

      {forma === "persona" && cuenta && (
        <ElegirPersonaCobro
          cuenta={cuenta}
          personaId={personaActual}
          deshabilitado={pendiente}
          alElegir={(id) => {
            cambia();
            setPersonaId(id);
          }}
        />
      )}
      {forma === "items" && cuenta && (
        <ElegirItemsCobro
          cuenta={cuenta}
          seleccion={seleccion}
          deshabilitado={pendiente}
          alCambiar={(s) => {
            cambia();
            setTomados([]);
            setSeleccion(s);
          }}
        />
      )}
      {personaSePago && <p role="alert" className="font-semibold text-danger">{t.cobrar.persona.yaNoDebe}</p>}
      {tomados.length > 0 && (
        <p role="alert" className="font-semibold text-danger">
          {nombresTomados.length > 0 ? t.cobrar.items.quitados(nombresTomados.join(", ")) : t.cobrar.items.quitadosSinNombre}
        </p>
      )}
      {esDetalle && (
        <div aria-live="polite" className="flex flex-col gap-1">
          {cotizando && <p className="text-sm text-text-muted">{t.cobrar.cotizacion.calculando}</p>}
          {falloCot && <p role="alert" className="font-semibold text-danger">{falloCot}</p>}
          {cot && (
            <>
              {forma === "persona" && nombrePersona && <p className="text-sm text-text-muted">{t.cobrar.persona.cobrando(nombrePersona)}</p>}
              <p className="cifras text-lg font-semibold">{t.cobrar.cotizacion.exacto(formatearPesos(cot.monto))}</p>
              {cot.recortado && <p role="status" className="font-semibold text-danger">{t.cobrar.cotizacion.recortado(formatearPesos(cot.monto))}</p>}
            </>
          )}
        </div>
      )}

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
              aria-label={t.cobrar.dividirPartes(partesMax)}
              value={textoPartes}
              disabled={pendiente}
              onChange={(e) => setTextoPartes(e.target.value)}
            />
          </label>
          {textoPartes.trim() !== "" && partes === null && <p role="alert" className="font-semibold text-danger">{t.cobrar.dividirInvalida(partesMax)}</p>}
          <button type="button" className={`${botonSecundario} min-h-12`} disabled={partes === null || pendiente} onClick={fijarDivision}>
            {pendiente ? t.cobrar.dividiendo : partes === null ? t.cobrar.dividirPartes(partesMax) : t.cobrar.dividirConfirmar(partes)}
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
              className={`${opcionPropina === o ? botonSeleccionado : botonSecundario} min-h-12 px-3`}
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
        <button type="button" className={`${botonSecundario} min-h-12 w-full`} disabled={pendiente} onClick={() => { reiniciar(); setError(null); }}>
          {t.cobrar.cancelar}
        </button>
      </div>
    </div>
  );
}

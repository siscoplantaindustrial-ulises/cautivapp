"use client";

import { useConvex, useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { MensajesApi } from "@/bars";
import { TEXTOS_PAGO_MESA as t } from "@/bars/la-cautiva/textos-pago-mesa";
import { botonPrincipal, botonSecundario, botonSeleccionado, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { HojaOpciones } from "@/components/comandas/hoja-opciones";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { mensajeDeError } from "@/lib/acceso/errores";
import { formatearPesos, parsearPesos } from "@/lib/carta/dinero";
import { nuevaClave } from "@/lib/comandas/comanda";
import { useSoy } from "@/components/mesa-comensal/use-soy";
import { soyVigente } from "@/lib/mesa-comensal/soy";
import type { SeleccionItems } from "@/lib/cobro-mesa/cobro-mesa";
import { detalleDeForma, faltaElegir, formasParaElegir, personaInicial, personasQueDeben, quitarTomadosDeError, resolverPersona, type FormaDiner } from "@/lib/pago-mesa/por-items";
import { laCautiva } from "@/bars/la-cautiva";
import { ReciboDeMiPagoMesa } from "@/components/recibos/lista-recibos";
import { configRecibo } from "@/lib/recibos/config";
import { ElegirItems, ElegirPersona } from "./elegir-detalle";
import { usePagoEnCurso } from "./use-pago-en-curso";
import {
  estadoDeDivision,
  partesMaximas,
  partesValidas,
  puedeDividirEnPartes,
  MEDIOS,
  pagoMpPropio,
  pedidoPropio,
  propinaDeEleccion,
  PROPINAS_SUGERIDAS,
  resultadoDelPedido,
  vistaDelEstado,
  vistaDelPago,
  type EleccionPropina,
  type Medio,
  type PedidoPropio,
  type VistaPago,
} from "@/lib/pago-mesa/pago-mesa";

// Same direct bar import as the diner texts above: the page does not pass the receipt config to this screen.
const CONFIG_RECIBO = configRecibo(laCautiva);

type Cotizacion = { monto: number; propina: number; total: number; /** S7: the saldo cut what was picked. */ recortado: boolean };

/**
 * pago-en-mesa T4 (S1 S3 S4 S8 S12 S13): the diner pays the table from "Mi mesa". The server
 * computes every amount (`cotizar`); this component only shows it and sends what the diner picked.
 *
 * Three pieces around the bill (`children`): the state of the diner's own payment on top, only while there is one; the bar with
 * what is missing and «Pagar», fixed over the bottom nav on the phone and beside the bill on a computer; and the sheet, in two
 * steps: what to pay, then tip and medio. `extras` are the closed sections that go next to the bar.
 */
export function PagarMesa({ qrId, token, erroresApi, extras, children }: { qrId: string; token: string; erroresApi: MensajesApi; extras: ReactNode; children: ReactNode }) {
  const convex = useConvex();
  const estado = useQuery(api.pagosMesa.estado, { qrId, token });
  const dividir = useMutation(api.pagosMesa.dividir);
  const pagar = useMutation(api.pagosMesa.pagar);
  const pedirPago = useMutation(api.pagosMesa.pedirPago);
  const cancelarMiPedido = useMutation(api.pagosMesa.cancelarMiPedido);
  const cancelarMiPagoMp = useMutation(api.pagosMesa.cancelarMiPagoMp);

  const [abierto, setAbierto] = useState(false);
  const [paso, setPaso] = useState<"que" | "medio">("que");
  const [masFormas, setMasFormas] = useState(false);
  const tituloPaso = useRef<HTMLHeadingElement>(null);
  const cuenta = useQuery(api.mesas.cuenta, { qrId, token });
  const { soy: soyGuardado } = useSoy(qrId);
  const [forma, setForma] = useState<FormaDiner>("todo");
  const [personaElegida, setPersonaId] = useState<string | null>(null);
  const [seleccion, setSeleccion] = useState<SeleccionItems>({});
  const [avisoItems, setAvisoItems] = useState<string | null>(null);
  const [textoMonto, setTextoMonto] = useState("");
  const [participantesElegidos, setParticipantes] = useState<string | null>(null);
  const [cambiandoDivision, setCambiandoDivision] = useState(false);
  const [medio, setMedio] = useState<Medio>("mercadopago");
  const [resultado, setResultado] = useState<{ tipo: "cobrado"; total: string; pagoId: string } | { tipo: "cancelado" } | null>(null);
  const [cancelando, setCancelando] = useState(false);
  const [cancelandoMp, setCancelandoMp] = useState(false);
  const [propina, setPropina] = useState<EleccionPropina>({ tipo: "pct", pct: 0 });
  const [cotizacion, setCotizacion] = useState<Cotizacion | null>(null);
  const [errorCotizacion, setErrorCotizacion] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const { pagoId, guardar: guardarPago, olvidar: olvidarPago } = usePagoEnCurso(qrId);
  const [iniciado, setIniciado] = useState(false);
  const enCurso = useRef(false);
  const clave = useRef<{ firma: string; valor: string } | null>(null);
  const pedido = useRef(0);
  const redirigido = useRef(false);

  const pedidoMozo = pedidoPropio(estado?.pedidos);
  // S19 (T10): the diner's own open Mercado Pago payment comes from the server, so it is there after a reload, in another browser
  // and when coming back from Mercado Pago. While it is open, Pagar is replaced by "Seguir con el pago" / "Cancelar pago".
  const pagoMp = pagoMpPropio(estado?.pagosMp);
  // S17: the request we last saw pending, to tell "cobrado" from "cancelado" once it disappears.
  const visto = useRef<(PedidoPropio & { saldo: number }) | null>(null);
  const canceladoPorMi = useRef(false);
  const saldoActual = estado?.saldo ?? null;
  const pedidoPagoId = pedidoMozo?.pagoId ?? null;
  useEffect(() => {
    if (saldoActual === null) return;
    if (pedidoMozo !== null) {
      visto.current = { ...pedidoMozo, saldo: saldoActual };
      return;
    }
    const v = visto.current;
    if (v === null) return;
    visto.current = null;
    const r = resultadoDelPedido({ pagoId: v.pagoId, saldo: v.saldo }, [], saldoActual);
    if (r === "cobrado") setResultado({ tipo: "cobrado", total: formatearPesos(v.total), pagoId: v.pagoId });
    else if (!canceladoPorMi.current) setResultado({ tipo: "cancelado" });
    canceladoPorMi.current = false;
    // `pedidoMozo` is read through its id; its other fields do not change while it is pending
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pedidoPagoId, saldoActual]);

  const pago = useQuery(api.pagosMesa.pago, pagoId === null ? "skip" : { qrId, token, pagoId: pagoId as Id<"payments"> });
  const vistaPago: VistaPago | null = pagoId === null ? null : vistaDelPago(pago ?? null);
  const vista = vistaDelEstado(estado ?? null);
  const division = estadoDeDivision(estado?.division ?? null);
  // Until the diner says otherwise, the split is among everybody at the table (2 when nobody said how many they are).
  const participantes = participantesElegidos ?? String(Math.max(2, partesMaximas(estado?.comensales ?? 2)));
  // A finished payment does not block the next one: «Pagar» puts its result away.
  const pagoTerminado = vistaPago !== null && (vistaPago.tipo === "aprobado" || vistaPago.tipo === "no_aprobado");
  const puedePagar = vista.tipo === "pagable" && pedidoMozo === null && pagoMp === null && (vistaPago === null || pagoTerminado);
  const mostrarPagoMp = pagoMp !== null && !iniciado;

  // A payment that is not this session's (or is gone) is forgotten.
  const ajeno = pagoId !== null && pago === null;
  useEffect(() => {
    if (ajeno) olvidarPago();
  }, [ajeno, olvidarPago]);

  // Only the page that started the payment redirects on its own; coming back it shows the state instead.
  const urlCheckout = vistaPago?.tipo === "redirigir" ? vistaPago.url : null;
  useEffect(() => {
    if (iniciado && urlCheckout !== null && !redirigido.current) {
      redirigido.current = true;
      window.location.assign(urlCheckout);
    }
  }, [iniciado, urlCheckout]);

  // S5: the person picked finished paying while choosing: back to «Soy» (if they still owe) or none, and say so (derived, so
  // there is never a stuck $0 quote for someone who owes nothing).
  const resuelta = forma === "persona" && cuenta ? resolverPersona(personaElegida, cuenta, soyVigente(soyGuardado, personasQueDeben(cuenta))) : null;
  const personaId = resuelta ? resuelta.personaId : personaElegida;
  const avisoPersona = resuelta?.reiniciada ? t.persona.yaPago(resuelta.nombre) : null;

  const montoLibre = forma === "monto" ? parsearPesos(textoMonto) : null;
  const disponible = estado?.disponible ?? 0;
  const seleccionClave = JSON.stringify(seleccion);
  const divisionClave = estado?.division ? `${estado.division.partes}/${estado.division.pagadas}/${estado.division.enCurso}` : "-";
  const eligiendoDivision = forma === "partes" && (division.tipo === "sin" || cambiandoDivision);

  // R1: the amount comes from the server; it is asked again whenever the choice or the saldo changes (S13).
  useEffect(() => {
    if (!abierto || !estado) return;
    const id = ++pedido.current;
    const listo = (c: Cotizacion | null, e: string | null) => {
      if (id !== pedido.current) return;
      setCotizacion(c);
      setErrorCotizacion(e);
    };
    if (forma === "monto" && textoMonto.trim() === "") return listo(null, null);
    if (forma === "monto" && montoLibre === null) return listo(null, t.monto.invalido);
    if (eligiendoDivision) return listo(null, null);
    // pago-por-items: nothing to quote until a person or an item is picked.
    if (faltaElegir(forma, { personaId, seleccion })) return listo(null, null);
    convex
      .query(api.pagosMesa.cotizar, {
        qrId,
        token,
        ...detalleDeForma(forma, { personaId, seleccion }),
        ...(forma === "monto" && montoLibre !== null ? { monto: montoLibre } : {}),
      })
      .then((q) => listo(q === null ? null : { monto: q.monto, propina: q.propina, total: q.total, recortado: "recortado" in q && q.recortado === true }, null))
      .catch((e: unknown) => {
        // S6 §9: somebody took an item while choosing: warn and drop it from the selection (the quote reruns).
        const tomados = id === pedido.current ? quitarTomadosDeError(e, seleccion, cuenta) : null;
        if (tomados !== null && tomados.quitados.length > 0) {
          setSeleccion(tomados.seleccion);
          setAvisoItems(tomados.nombres.length > 0 ? t.items.quitados(tomados.nombres.join(", ")) : t.items.quitadosSinNombre);
          return listo(null, null);
        }
        listo(null, mensajeDeError(e, erroresApi));
      });
    // `estado` itself is not a dependency: its parts that change the quote are (disponible, division); `cuenta` only names items
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, forma, personaId, seleccionClave, montoLibre, textoMonto, disponible, divisionClave, eligiendoDivision, convex, qrId, token, erroresApi]);

  const elegida = cotizacion ? propinaDeEleccion(propina, cotizacion.monto) : null;
  const propinaCentavos = elegida?.ok ? elegida.propina : 0;
  const errorPropina = elegida && !elegida.ok ? (elegida.motivo === "maxima" ? t.propina.maxima : t.propina.invalida) : null;

  // Somebody else's payment took what was left, or the table was paid: the sheet closes for good and the bar says why.
  if (abierto && !puedePagar && vista.tipo !== "cargando") setAbierto(false);
  // Without an amount (the item or the person is gone) there is nothing to pay in the second step.
  if (paso === "medio" && cotizacion === null) setPaso("que");

  function irAPaso(p: "que" | "medio") {
    setPaso(p);
    requestAnimationFrame(() => tituloPaso.current?.focus());
  }

  async function fijarDivision() {
    const n = Number(participantes);
    if (!partesValidas(n, estado?.comensales)) return setError(t.partes.invalida(partesMaximas(estado?.comensales)));
    setOcupado(true);
    setError(null);
    try {
      await dividir({ qrId, token, partes: n });
      setCambiandoDivision(false);
    } catch (e) {
      setError(mensajeDeError(e, erroresApi));
    } finally {
      setOcupado(false);
    }
  }

  async function confirmar() {
    if (enCurso.current || cotizacion === null || errorPropina !== null) return;
    enCurso.current = true;
    setOcupado(true);
    setError(null);
    try {
      // One key per intent, reused by retries and double taps; a changed choice is a new intent.
      const firma = `${medio}|${forma}|${montoLibre ?? ""}|${personaId ?? ""}|${seleccionClave}|${propinaCentavos}|${cotizacion.monto}`;
      if (clave.current?.firma !== firma) clave.current = { firma, valor: nuevaClave() };
      const comun = {
        qrId,
        token,
        clave: clave.current.valor,
        ...detalleDeForma(forma, { personaId, seleccion }),
        ...(forma === "monto" && montoLibre !== null ? { monto: montoLibre } : {}),
        propina: propinaCentavos,
        montoConfirmado: cotizacion.monto,
      };
      // Mercado Pago keeps its flow; efectivo / tarjeta ask the waiter to collect (S15), same key reuse and S13 handling.
      const r = medio === "mercadopago" ? await pagar(comun) : await pedirPago({ ...comun, medio });
      if (!r.ok) {
        // S13: nothing was charged; show the new amount and ask to confirm it again.
        setCotizacion({ monto: r.monto, propina: 0, total: r.monto, recortado: false });
        setAviso(t.saldoCambio(formatearPesos(r.monto)));
        return;
      }
      clave.current = null;
      setAviso(null);
      setAvisoItems(null);
      setSeleccion({});
      setPersonaId(null);
      setResultado(null);
      if (medio === "mercadopago") {
        redirigido.current = false;
        setIniciado(true);
        guardarPago(r.pagoId);
      }
      setAbierto(false);
      // The state of the payment shows at the top of the page.
      requestAnimationFrame(irArriba);
    } catch (e) {
      // S6 §9: an item was taken between the quote and the payment: nothing was charged; drop it and ask to confirm again.
      const tomados = quitarTomadosDeError(e, seleccion, cuenta);
      if (tomados !== null && tomados.quitados.length > 0) {
        setSeleccion(tomados.seleccion);
        setAvisoItems(tomados.nombres.length > 0 ? t.items.quitados(tomados.nombres.join(", ")) : t.items.quitadosSinNombre);
      } else {
        setError(mensajeDeError(e, erroresApi));
      }
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  }

  async function cancelarPagoMp(pagoMpId: string) {
    if (cancelandoMp) return;
    setCancelandoMp(true);
    setError(null);
    try {
      // Keep the id on the device so the final state (cancelled, or charged after all) is shown once it is no longer open.
      guardarPago(pagoMpId);
      await cancelarMiPagoMp({ qrId, token, pagoId: pagoMpId as Id<"payments"> });
    } catch (e) {
      setError(mensajeDeError(e, erroresApi));
    } finally {
      setCancelandoMp(false);
    }
  }

  async function cancelarPedido(p: PedidoPropio) {
    if (cancelando) return;
    setCancelando(true);
    setError(null);
    try {
      canceladoPorMi.current = true;
      await cancelarMiPedido({ qrId, token, pagoId: p.pagoId as Id<"payments"> });
    } catch (e) {
      canceladoPorMi.current = false;
      setError(mensajeDeError(e, erroresApi));
    } finally {
      setCancelando(false);
    }
  }

  function terminarPago() {
    olvidarPago();
    setIniciado(false);
  }

  function abrir() {
    if (pagoTerminado) terminarPago();
    setPaso("que");
    setAbierto(true);
    setResultado(null);
    setAviso(null);
    setAvisoItems(null);
    setError(null);
    setCambiandoDivision(false);
  }

  function elegirForma(f: FormaDiner) {
    setForma(f);
    setAviso(null);
    setAvisoItems(null);
    setError(null);
    // «Soy …» preselects "lo mío" (a convenience: the person id is what is sent, never an identity).
    if (f === "persona" && personaId === null && cuenta) {
      const deben = personasQueDeben(cuenta);
      setPersonaId(personaInicial(soyVigente(soyGuardado, deben), deben));
    }
  }

  const faltaTexto = formatearPesos(vista.tipo === "pagable" || vista.tipo === "en_curso" ? vista.falta : 0);
  const totalAPagar = cotizacion === null ? 0 : cotizacion.monto + propinaCentavos;
  const formas = formasParaElegir({ conNombres: (cuenta?.porPersona?.personas.length ?? 0) > 0, conPartes: puedeDividirEnPartes(estado ?? null) });
  const sabeQuienEs = cuenta != null && soyVigente(soyGuardado, personasQueDeben(cuenta)) !== null;
  const conMasFormas = masFormas || formas.mas.includes(forma);
  const propioEnCurso = pagoMp !== null || pedidoMozo !== null || (vistaPago !== null && vistaPago.tipo !== "cargando" && !pagoTerminado);
  const avisosDelPago = (
    <>
      {aviso !== null && (
        <p role="alert" className="font-semibold text-danger">
          {aviso}
        </p>
      )}
      {(avisoItems ?? avisoPersona) !== null && (
        <p role="alert" className="font-semibold text-danger">
          {avisoItems ?? avisoPersona}
        </p>
      )}
      {errorCotizacion !== null && (
        <p role="alert" className="font-semibold text-danger">
          {errorCotizacion}
        </p>
      )}
      <Avisos error={error} hecho={null} />
    </>
  );

  return (
    <>
      {pagoMp !== null && mostrarPagoMp && (
        <section aria-label={t.pagoMp.titulo} className={`${tarjeta} flex flex-col gap-3`}>
          <h2 role="status" className="font-semibold">
            {t.pagoMp.titulo}
          </h2>
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="text-text-muted">{t.pagoMp.total}</span>
            <span className="whitespace-nowrap text-2xl font-semibold tabular-nums">{formatearPesos(pagoMp.total)}</span>
          </p>
          <p className="text-sm text-text-muted">{t.pagoMp.detalle(formatearPesos(pagoMp.monto), formatearPesos(pagoMp.propina))}</p>
          {pagoMp.procesando && <p role="status" className="text-text-muted">{t.pagoMp.procesando}</p>}
          {pagoMp.sinCheckout === "preparando" && <p role="status" className="text-text-muted">{t.pagoMp.preparando}</p>}
          {pagoMp.sinCheckout === "no_responde" && <p role="alert" className="font-semibold text-danger">{t.pagoMp.noResponde}</p>}
          {pagoMp.sinCheckout === "vencido" && <p role="alert" className="font-semibold text-danger">{t.pagoMp.vencido}</p>}
          {pagoMp.cancelando && <p role="status" className="text-text-muted">{t.pagoMp.cancelandoEnMp}</p>}
          {pagoMp.rechazo !== null && (
            <p role="alert" className="font-semibold text-danger">
              {pagoMp.rechazo}
            </p>
          )}
          {pagoMp.seguirUrl !== null && !pagoMp.cancelando && (
            <a href={pagoMp.seguirUrl} className={`${botonPrincipal} min-h-12 w-full sm:w-auto sm:self-start`}>
              {t.pagoMp.seguir}
              <span aria-hidden="true">→</span>
            </a>
          )}
          <button
            type="button"
            className={`${botonSecundario} min-h-12 w-full sm:w-auto sm:self-start`}
            disabled={!pagoMp.puedeCancelar || cancelandoMp}
            onClick={() => cancelarPagoMp(pagoMp.pagoId)}
          >
            {cancelandoMp || pagoMp.cancelando ? t.pagoMp.cancelando : t.pagoMp.cancelar}
          </button>
          <p className="text-sm text-text-muted">{t.pagoMp.cambiar}</p>
          <Avisos error={error} hecho={null} />
        </section>
      )}

      {vistaPago !== null && vistaPago.tipo !== "cargando" && (pagoMp === null || iniciado) && (
        <div className={`${tarjeta} flex flex-col gap-3`}>
          <EstadoDelPago vista={vistaPago} total={pago ? formatearPesos(pago.total) : ""} iniciado={iniciado} alTerminar={terminarPago} ocupado={ocupado || cancelandoMp} />
        </div>
      )}
      {vistaPago !== null && vistaPago.tipo === "aprobado" && pagoId !== null && (pagoMp === null || iniciado) && (
        <ReciboDeMiPagoMesa qrId={qrId} token={token} pagoId={pagoId} config={CONFIG_RECIBO} />
      )}

      {pedidoMozo !== null && (
        <section aria-label={t.pedido.titulo} className={`${tarjeta} flex flex-col gap-3`}>
          <h2 role="status" className="font-semibold">
            {t.pedido.titulo}
          </h2>
          <p>{t.pedido.medio(pedidoMozo.medio)}</p>
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="text-text-muted">{t.pedido.total}</span>
            <span className="whitespace-nowrap text-2xl font-semibold tabular-nums">{formatearPesos(pedidoMozo.total)}</span>
          </p>
          <p className="text-sm text-text-muted">{t.pedido.detalle(formatearPesos(pedidoMozo.monto), formatearPesos(pedidoMozo.propina))}</p>
          <p className="text-sm text-text-muted">{t.pedido.espera}</p>
          <button type="button" className={`${botonSecundario} min-h-12 w-full sm:w-auto sm:self-start`} disabled={cancelando} onClick={() => cancelarPedido(pedidoMozo)}>
            {cancelando ? t.pedido.cancelando : t.pedido.cancelar}
          </button>
          <Avisos error={error} hecho={null} />
        </section>
      )}

      {pedidoMozo === null && resultado !== null && (
        <>
          <div className={`${tarjeta} flex flex-col gap-3`}>
            <p role="status" className={`font-semibold ${resultado.tipo === "cobrado" ? "text-success" : ""}`}>
              {resultado.tipo === "cobrado" ? t.pedido.cobrado(resultado.total) : t.pedido.cancelado}
            </p>
            <button type="button" className={`${botonSecundario} min-h-12 w-full sm:w-auto sm:self-start`} disabled={ocupado || cancelando || cancelandoMp} onClick={() => setResultado(null)}>
              {t.pedido.listo}
            </button>
          </div>
          {resultado.tipo === "cobrado" && <ReciboDeMiPagoMesa qrId={qrId} token={token} pagoId={resultado.pagoId} config={CONFIG_RECIBO} />}
        </>
      )}

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-4 lg:order-last">
          {extras}
          {vista.tipo !== "cargando" && vista.tipo !== "sin_saldo" && (
            // On the phone it sits behind the bottom nav (z-40), which covers its lower padding: no gap whatever the nav measures.
            <section
              aria-label={t.titulo}
              className="fixed inset-x-0 bottom-0 z-30 mx-auto w-full max-w-3xl border-t border-rule bg-bg pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:static lg:order-first lg:rounded-2xl lg:border lg:pb-0"
            >
              <div className="flex min-h-20 items-center justify-between gap-4 px-4 py-3">
                {vista.tipo === "pagada" ? (
                  <p role="status" className="font-semibold text-success">
                    {t.pagada}
                  </p>
                ) : (
                  <>
                    <div className="flex min-w-0 flex-col">
                      <span className="text-sm text-text-muted">{t.falta}</span>
                      <span className="cifras text-2xl leading-tight font-semibold whitespace-nowrap">{faltaTexto}</span>
                      {division.tipo === "fija" && <span className="text-sm text-text-muted">{t.partes.faltan(division.faltan, division.partes)}</span>}
                    </div>
                    {propioEnCurso ? (
                      <button type="button" className={`${botonSecundario} shrink-0 px-4!`} onClick={irArriba}>
                        {t.verPago}
                      </button>
                    ) : vista.tipo === "en_curso" ? (
                      <p role="status" className="max-w-[55%] text-sm text-text-muted">
                        {t.enCurso}
                      </p>
                    ) : (
                      <button type="button" className={`${botonPrincipal} min-h-14 shrink-0 px-8! text-lg`} aria-haspopup="dialog" disabled={!puedePagar || ocupado || cancelando || cancelandoMp} onClick={abrir}>
                        {t.boton}
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          )}
        </div>
        {children}
      </div>

      {abierto && puedePagar && (
        <HojaOpciones etiqueta={t.titulo} alCerrar={() => !ocupado && setAbierto(false)}>
          <div className="flex flex-col gap-5 px-2 pt-2">
            <div className="flex items-center justify-between gap-3">
              <h2 ref={tituloPaso} tabIndex={-1} className="cartel text-2xl outline-none">
                {paso === "que" ? t.formas.titulo : t.medios.titulo}
              </h2>
              <button type="button" className="min-h-11 shrink-0 px-2 font-semibold text-text-muted hover:text-text" disabled={ocupado} onClick={() => (paso === "que" ? setAbierto(false) : irAPaso("que"))}>
                {paso === "que" ? t.cerrar : t.volver}
              </button>
            </div>

            {paso === "que" ? (
              <>
                <div role="group" aria-label={t.formas.titulo} className="flex flex-col gap-2">
                  {[...formas.aLaVista, ...(conMasFormas ? formas.mas : [])].map((f) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={forma === f}
                      disabled={ocupado}
                      onClick={() => elegirForma(f)}
                      className={`${forma === f ? botonSeleccionado : botonSecundario} min-h-14 justify-between! px-4! text-left`}
                    >
                      {f === "persona" && sabeQuienEs ? t.formas.mio : t.formas[f]}
                      {f === "todo" && <span className="cifras whitespace-nowrap">{formatearPesos(disponible)}</span>}
                    </button>
                  ))}
                  {!conMasFormas && formas.mas.length > 0 && (
                    <button type="button" className="min-h-11 self-start px-1 font-semibold text-primary underline-offset-4 hover:underline" onClick={() => setMasFormas(true)}>
                      {t.formas.mas}
                    </button>
                  )}
                </div>
                {forma === "persona" && (cuenta ? <ElegirPersona cuenta={cuenta} personaId={personaId} alElegir={setPersonaId} deshabilitado={ocupado} /> : <p className="text-text-muted">{t.cargando}</p>)}
                {forma === "items" && (cuenta ? <ElegirItems cuenta={cuenta} seleccion={seleccion} alCambiar={setSeleccion} deshabilitado={ocupado} /> : <p className="text-text-muted">{t.cargando}</p>)}
                {forma === "partes" && (
                  <div className="flex flex-col gap-2">
                    {division.tipo === "fija" && !cambiandoDivision ? (
                      <>
                        <p className="font-semibold">{t.partes.dividida(division.partes)}</p>
                        <p className="text-text-muted">{division.libres > 0 ? t.partes.unaParte : t.partes.agotadas}</p>
                        {division.puedeCambiar ? (
                          <button type="button" className="min-h-11 self-start font-semibold text-primary underline-offset-4 hover:underline" onClick={() => setCambiandoDivision(true)}>
                            {t.partes.cambiar}
                          </button>
                        ) : (
                          <p className="text-sm text-text-muted">{t.partes.noSeCambia}</p>
                        )}
                      </>
                    ) : (
                      <>
                        <label className={etiqueta}>
                          {t.partes.cuantos}
                          <input
                            type="number"
                            inputMode="numeric"
                            min={2}
                            max={partesMaximas(estado?.comensales)}
                            step={1}
                            className={campo}
                            value={participantes}
                            onChange={(e) => setParticipantes(e.target.value)}
                          />
                        </label>
                        <p className="text-sm text-text-muted">{t.partes.ayuda(partesMaximas(estado?.comensales), estado?.comensales !== undefined)}</p>
                      </>
                    )}
                  </div>
                )}

                {forma === "monto" && (
                  <label className={etiqueta}>
                    {t.monto.etiqueta}
                    <input type="text" inputMode="decimal" className={campo} placeholder="$" value={textoMonto} onChange={(e) => setTextoMonto(e.target.value)} />
                    <span className="font-normal">{t.monto.ayuda}</span>
                  </label>
                )}

                {avisosDelPago}
              </>
            ) : (
              <>
                <fieldset className="flex flex-col gap-2">
                  <legend className="sr-only">{t.medios.titulo}</legend>
                  <div className="grid grid-cols-3 gap-2">
                    {MEDIOS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={medio === m}
                        disabled={ocupado}
                        onClick={() => {
                          setMedio(m);
                          setError(null);
                        }}
                        className={`${medio === m ? botonSeleccionado : botonSecundario} min-h-14 px-1! text-center text-[0.94rem] leading-tight`}
                      >
                        {t.medios[m]}
                      </button>
                    ))}
                  </div>
                  {medio !== "mercadopago" && <p className="text-sm text-text-muted">{t.medios.ayudaMozo}</p>}
                </fieldset>

                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 font-semibold">{t.propina.titulo}</legend>
                  <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-2">
                    {PROPINAS_SUGERIDAS.map((pct) => {
                      const activa = propina.tipo === "pct" && propina.pct === pct;
                      return (
                        <button
                          key={pct}
                          type="button"
                          aria-pressed={activa}
                          onClick={() => setPropina({ tipo: "pct", pct })}
                          className={`${activa ? botonSeleccionado : botonSecundario} min-h-14 px-1! text-[0.94rem] leading-tight`}
                        >
                          {pct === 0 ? t.propina.sin : t.propina.pct(pct)}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      aria-pressed={propina.tipo === "libre"}
                      onClick={() => setPropina({ tipo: "libre", texto: "" })}
                      className={`${propina.tipo === "libre" ? botonSeleccionado : botonSecundario} min-h-14 px-1! text-[0.94rem] leading-tight`}
                    >
                      {t.propina.otra}
                    </button>
                  </div>
                  {propina.tipo === "libre" && (
                    <label className={etiqueta}>
                      {t.propina.etiquetaLibre}
                      <input
                        type="text"
                        inputMode="decimal"
                        className={campo}
                        placeholder="$"
                        value={propina.texto}
                        onChange={(e) => setPropina({ tipo: "libre", texto: e.target.value })}
                      />
                    </label>
                  )}
                  <p className="text-sm text-text-muted">{t.propina.ayuda}</p>
                  {errorPropina !== null && (
                    <p role="alert" className="font-semibold text-danger">
                      {errorPropina}
                    </p>
                  )}
                </fieldset>

                {cotizacion !== null && (
                  <dl className="flex flex-col gap-1.5 border-t border-rule pt-4">
                    <Fila nombre={t.formas[forma]} valor={formatearPesos(cotizacion.monto)} />
                    {propinaCentavos > 0 && <Fila nombre={t.resumen.propina} valor={formatearPesos(propinaCentavos)} />}
                    <Fila nombre={t.resumen.total} valor={formatearPesos(totalAPagar)} fuerte />
                  </dl>
                )}
                {cotizacion?.recortado && <p className="text-sm font-semibold">{t.recortado(formatearPesos(cotizacion.monto))}</p>}
                {avisosDelPago}
              </>
            )}
          </div>

          {/* The next step is always on sight, however long the list above is. */}
          <div className="sticky bottom-0 -mx-3 mt-5 flex items-center justify-between gap-4 border-t border-rule bg-bg px-5 pt-3 pb-1">
            {paso === "medio" ? (
              <button type="button" className={`${botonPrincipal} min-h-14 w-full px-3!`} disabled={ocupado || cotizacion === null || errorPropina !== null} onClick={confirmar}>
                {ocupado
                  ? medio === "mercadopago"
                    ? t.iniciando
                    : t.pidiendo
                  : cotizacion === null
                    ? errorCotizacion !== null
                      ? t.sinMonto
                      : t.calculando
                    : medio === "mercadopago"
                      ? (aviso !== null ? t.confirmarNuevo : t.confirmar)(formatearPesos(totalAPagar))
                      : aviso !== null
                        ? t.pedirNuevo(formatearPesos(totalAPagar))
                        : t.pedirMozo(formatearPesos(totalAPagar), medio)}
              </button>
            ) : eligiendoDivision ? (
              <button type="button" className={`${botonPrincipal} min-h-14 w-full px-3!`} disabled={ocupado} onClick={fijarDivision}>
                {ocupado ? t.partes.dividiendo : t.partes.dividir(Number(participantes) || 0)}
              </button>
            ) : (
              <>
                {cotizacion !== null && (
                  <p className="flex min-w-0 flex-col">
                    <span className="text-sm text-text-muted">{t.aPagar}</span>
                    <span className="cifras text-xl leading-tight font-semibold whitespace-nowrap">{formatearPesos(cotizacion.monto)}</span>
                  </p>
                )}
                <button type="button" className={`${botonPrincipal} ml-auto min-h-14 shrink-0`} disabled={ocupado || cotizacion === null} onClick={() => irAPaso("medio")}>
                  {t.continuar}
                </button>
              </>
            )}
          </div>
        </HojaOpciones>
      )}
    </>
  );
}

/** The state of the diner's own payment is the first thing under the title. */
const irArriba = () => window.scrollTo({ top: 0 });

function Fila({ nombre, valor, fuerte = false }: { nombre: string; valor: string; fuerte?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${fuerte ? "text-lg " : ""}${fuerte ? "font-semibold" : "text-text-muted"}`}>
      <dt>{nombre}</dt>
      <dd className="whitespace-nowrap tabular-nums">{valor}</dd>
    </div>
  );
}

function EstadoDelPago({ vista, total, iniciado, alTerminar, ocupado }: { vista: VistaPago; total: string; iniciado: boolean; alTerminar: () => void; ocupado: boolean }) {
  switch (vista.tipo) {
    case "aprobado":
      return (
        <>
          <p role="status" className="font-semibold text-success">
            {t.pago.aprobado(total)}
          </p>
          <button type="button" className={`${botonSecundario} min-h-12 w-full sm:w-auto sm:self-start`} disabled={ocupado} onClick={alTerminar}>
            {t.pago.listo}
          </button>
        </>
      );
    case "no_aprobado":
    case "no_responde":
      return (
        <>
          <p role="alert" className="font-semibold text-danger">
            {vista.tipo === "no_aprobado" ? t.pago.noAprobado : t.pago.noResponde}
          </p>
          <button type="button" className={`${botonPrincipal} min-h-12 w-full sm:w-auto sm:self-start`} disabled={ocupado} onClick={alTerminar}>
            {t.pago.reintentar}
          </button>
        </>
      );
    case "redirigir":
      return (
        <>
          <p role="status" className="font-semibold">
            {iniciado ? t.pago.redirigiendo : t.pago.procesando}
          </p>
          <a href={vista.url} className={`${botonPrincipal} min-h-12 w-full sm:w-auto sm:self-start`}>
            {t.pago.seguir}
            <span aria-hidden="true">→</span>
          </a>
        </>
      );
    case "procesando":
      return (
        <p role="status" className="font-semibold">
          {t.pago.procesando}
        </p>
      );
    default:
      return (
        <p role="status" className="font-semibold">
          {t.pago.preparando}
        </p>
      );
  }
}

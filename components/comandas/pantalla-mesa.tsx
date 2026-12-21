"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_CUENTA } from "@/bars/la-cautiva/textos-cuenta";
import { TEXTOS_COBRO_MESA } from "@/bars/la-cautiva/textos-cobro-mesa";
import { TEXTOS_COMANDAS as t } from "@/bars/la-cautiva/textos-comandas";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, botonSeleccionado, campo, etiqueta, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { ANombreDe } from "@/components/comandas/a-nombre-de";
import { CambiarComensales } from "@/components/comandas/cambiar-comensales";
import { EtiquetaLibre } from "@/components/cuenta/etiqueta-libre";
import { ProductoCargable } from "@/components/comandas/producto-cargable";
import { useMinuto } from "@/components/comandas/use-minuto";
import { AsignarMesa } from "@/components/cuenta/asignar-mesa";
import { CobrarMesa } from "@/components/cuenta/cobrar-mesa";
import { CobrosManualesMesa } from "@/components/cuenta/cobros-manuales-mesa";
import { PagosMpDeMesa } from "@/components/cuenta/pagos-mp-de-mesa";
import { PedidosDePagoMesa } from "@/components/cuenta/pedidos-de-pago-mesa";
import { CerrarMesaPagada, EstadoCobroMesa } from "@/components/cuenta/estado-cobro-mesa";
import { TicketCuenta } from "@/components/cuenta/ticket-cuenta";
import { AccionDescuento, ListaDescuentos } from "@/components/comandas/descuentos-mesa";
import { AnfitrionMesa } from "@/components/comandas/anfitrion-mesa";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { mensajeDeError } from "@/lib/acceso/errores";
import { buscarProductos } from "@/lib/carta/buscar";
import { formatearPesos } from "@/lib/carta/dinero";
import { pedidosDePago, pestanaInicial, resumenDeMesa } from "@/lib/cobro-mesa/cobro-mesa";
import { rellenar } from "@/lib/acceso/personal";
import { puedeDescontarItem } from "@/lib/descuentos/descuentos";
import { alternarOpcion, opcionesElegidas, reglaGrupo, type Seleccion } from "@/lib/carta/seleccion";
import {
  agregarItem,
  cambiarCantidad,
  cambiarNotas,
  cargaDelEnvio,
  COMANDA_VACIA,
  envioConfirmado,
  envioRechazado,
  esRechazoDelServidor,
  iniciarEnvio,
  ordenarItems,
  quitarItem,
  seleccionCompleta,
  type Comanda,
  type ItemComanda,
  type PersonaDeItem,
} from "@/lib/comandas/comanda";
import { agregarLibre, alternarPorLaLibre, cambiarCantidadLibre, libresDelEnvio, puedeAlternarPorLaLibre, quitarLibre } from "@/lib/comandas/libre";
import { claveAlmacen, leerComanda, serializarComanda } from "@/lib/comandas/persistencia";

type DatosMesa = NonNullable<FunctionReturnType<typeof api.comandas.mesa>>;
type Producto = FunctionReturnType<typeof api.cartaPublica.carta>[number]["productos"][number];
type Pestana = "cargar" | "items" | "cuenta";

const NOTA_MAX = 140;
const CANTIDAD_MAX = 99;
/** Send messages stay next to the sticky button, over the products: they need their own card. */
const avisoEnvio = "papel px-4 py-3 font-semibold text-danger";

/** S2: `/mozo/mesa/[id]`: load the table's orders and follow their items. */
export function PantallaMesa({ mesaId, copy }: { mesaId: string; copy: BarCopy }) {
  const datos = useQuery(api.comandas.mesa, { mesaId });
  const volver = (
    <Link href="/mozo" className="inline-flex min-h-11 items-center self-start font-sans font-semibold text-primary underline underline-offset-4">
      ← {t.volver}
    </Link>
  );

  if (datos === undefined) {
    return (
      <div className="flex flex-col gap-5">
        {volver}
        <p role="status" className="text-text-muted">{t.cargando}</p>
      </div>
    );
  }
  if (datos === null) {
    return (
      <div className="flex flex-col gap-5">
        {volver}
        <Vacio {...t.noEncontrada} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {volver}
      <h1 className="cartel text-4xl">{t.mesa(datos.mesa.numero)}</h1>
      {datos.sesion === null ? (
        <Vacio {...t.sinSesion} />
      ) : (
        <PanelMesa datos={datos} sessionId={datos.sesion._id} comensales={datos.sesion.comensales} copy={copy} />
      )}
    </div>
  );
}

function PanelMesa({ datos, sessionId, comensales, copy }: { datos: DatosMesa; sessionId: string; comensales: number; copy: BarCopy }) {
  const puedeCambiarComensales = (useAcceso()?.permisos ?? []).includes("tables.open");
  // S16: the llamado shortcut opens on Cuenta (`?pestana=cuenta`); mounted only on the client, so reading the URL is safe.
  const [pestana, setPestana] = useState<Pestana>(() => (typeof window === "undefined" ? "cargar" : pestanaInicial(window.location.search)));
  const [aviso, setAviso] = useState<string | null>(null);
  // pago-por-items S2: the name chosen in "A nombre de" stays chosen for the next items (and across tabs and sends).
  const [destino, setDestino] = useState<PersonaDeItem | null>(null);
  const [nuevas, setNuevas] = useState<PersonaDeItem[]>([]);
  // Only mounted once the query has answered on the client, so reading storage here is safe.
  const [comanda, setComanda] = useState<Comanda>(() =>
    typeof window === "undefined" ? COMANDA_VACIA : leerComanda(window.localStorage.getItem(claveAlmacen(sessionId))),
  );

  function cambiar(c: Comanda) {
    setComanda(c);
    try {
      window.localStorage.setItem(claveAlmacen(sessionId), serializarComanda(c));
    } catch {
      // Private mode or full storage: the comanda still works in memory.
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <CambiarComensales mesaId={datos.mesa._id} comensales={comensales} puedeCambiar={puedeCambiarComensales} copy={copy} />
      <div role="tablist" className="grid grid-cols-3 gap-2">
        {(["cargar", "items", "cuenta"] as const).map((p) => (
          <button
            key={p}
            type="button"
            role="tab"
            aria-selected={pestana === p}
            onClick={() => setPestana(p)}
            className={`${pestana === p ? botonSeleccionado : botonSecundario} min-h-12`}
          >
            {p === "cuenta" ? TEXTOS_CUENTA.pestana : t.pestanas[p]}
          </button>
        ))}
      </div>
      {aviso && pestana === "items" && <p role="status" className="font-semibold text-success">{aviso}</p>}
      {pestana === "cargar" ? (
        <Cargador
          mesaId={datos.mesa._id as Id<"tables">}
          comanda={comanda}
          cambiar={cambiar}
          copy={copy}
          destino={destino}
          nuevas={nuevas}
          comensales={comensales}
          libres={datos.libres}
          libreEnMesa={datos.items.some((i) => i.libre?.rol === "cobro" && !i.anulado)}
          elegirDestino={setDestino}
          agregarNombre={(p) => setNuevas((n) => [...n, p])}
          alEnviar={() => {
            setAviso(t.cargar.enviado);
            setPestana("items");
          }}
        />
      ) : pestana === "items" ? (
        <ItemsMesa mesaId={datos.mesa._id} items={datos.items} copy={copy} />
      ) : (
        <CuentaMesa mesaId={datos.mesa._id} sessionId={sessionId} copy={copy} />
      )}
    </div>
  );
}

/** cuenta-en-vivo S1 S10 / pago-en-mesa S10 S12: la cuenta, cómo viene el pago y, con `payments.register`, el cobro. */
function CuentaMesa({ mesaId, sessionId, copy }: { mesaId: string; sessionId: string; copy: BarCopy }) {
  const cuenta = useQuery(api.comandas.cuenta, { mesaId });
  const permisos = useAcceso()?.permisos ?? [];
  const estado = useQuery(api.pagosMesa.estadoDeMesa, permisos.includes("payments.register") ? { mesaId } : "skip");
  const cobros = useQuery(api.pagosMesa.cobrosDeMesa, permisos.includes("payments.register") ? { mesaId } : "skip");
  const [cobrado, setCobrado] = useState<number | null>(null);
  if (!cuenta) return <p role="status" className="text-text-muted">{TEXTOS_CUENTA.cargando}</p>;
  const resumen = resumenDeMesa(estado ?? null);
  const pedidos = pedidosDePago(estado?.pedidos, cobros);
  return (
    <div className="flex flex-col gap-4">
      <PedidosDePagoMesa pedidos={pedidos} permisos={permisos} copy={copy} alCobrar={setCobrado} />
      <PagosMpDeMesa pagos={estado?.pagosMp} permisos={permisos} copy={copy} />
      {cobrado !== null && <Avisos error={null} hecho={TEXTOS_COBRO_MESA.cobrar.hecho(formatearPesos(cobrado))} />}
      <TicketCuenta cuenta={cuenta} textoPromo={copy.promosPanel.etiqueta} />
      {permisos.includes("orders.create") && <AsignarMesa mesaId={mesaId} cuenta={cuenta} copy={copy} />}
      {resumen && <EstadoCobroMesa resumen={resumen} pagado={cuenta.pagado} />}
      {resumen?.puedeCobrar && estado && <CobrarMesa mesaId={mesaId} estado={estado} copy={copy} alCobrar={setCobrado} cuenta={cuenta} />}
      {cobros && <CobrosManualesMesa cobros={cobros} permisos={permisos} copy={copy} />}
      {resumen && <CerrarMesaPagada sessionId={sessionId} resumen={resumen} permisos={permisos} copy={copy} />}
      <AccionDescuento mesaId={mesaId} copy={copy} />
      <AnfitrionMesa mesaId={mesaId} copy={copy} />
      <ListaDescuentos mesaId={mesaId} copy={copy} />
    </div>
  );
}

function ItemsMesa({ mesaId, items, copy }: { mesaId: string; items: DatosMesa["items"]; copy: BarCopy }) {
  const permisos = useAcceso()?.permisos ?? [];
  const puedeAnular = permisos.includes("orders.cancel");
  const entregar = useMutation(api.orders.entregarItem);
  const anular = useMutation(api.orders.anularItem);
  const accion = useAccion(copy.erroresApi);
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState("");

  if (items.length === 0) return <p className="text-text-muted">{t.items.vacio}</p>;
  return (
    <div className="flex flex-col gap-3">
      <Avisos error={accion.error} hecho={accion.hecho} />
      <ul className="flex flex-col gap-3">
        {ordenarItems(items).map((i) => (
          <li key={i._id} className={`${tarjeta} flex flex-col gap-2 ${i.estado === "listo" && !i.anulado ? "border-2 border-accent" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <span className="font-semibold">
                {i.cantidad} × {i.nombre}
              </span>
              <span className={i.anulado ? insignia : insigniaAcento}>{i.anulado ? t.items.anulado : (t.items.estados[i.estado] ?? i.estado)}</span>
            </div>
            {i.variantes.length > 0 && <p className="text-sm text-text-muted">{i.variantes.join(" · ")}</p>}
            {i.libre?.rol === "porLaLibre" && <EtiquetaLibre texto={copy.libre.porLaLibre} />}
            {i.notas && <p className="text-sm italic">{i.notas}</p>}
            {i.anulado && i.motivoAnulacion && <p className="text-sm text-text-muted">{i.motivoAnulacion}</p>}
            {!i.anulado && (
              <div className="flex flex-wrap gap-2">
                {i.estado === "listo" && (
                  <button
                    type="button"
                    className={`${botonPrincipal} min-h-12`}
                    disabled={accion.pendiente}
                    onClick={() => accion.correr(() => entregar({ itemId: i._id as Id<"orderItems"> }), t.items.hechoEntregado)}
                  >
                    {t.items.entregar}
                  </button>
                )}
                {puedeAnular && anulando !== i._id && (
                  <button
                    type="button"
                    className={botonPeligro}
                    disabled={accion.pendiente}
                    onClick={() => {
                      setAnulando(i._id);
                      setMotivo("");
                    }}
                  >
                    {t.items.anular}
                  </button>
                )}
              </div>
            )}
            {puedeDescontarItem(permisos, i) && <AccionDescuento mesaId={mesaId} itemId={i._id} copy={copy} />}
            {anulando === i._id && (
              <form
                className="flex flex-col gap-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (motivo.trim() === "") return;
                  const ok = await accion.correr(() => anular({ itemId: i._id as Id<"orderItems">, motivo: motivo.trim() }), t.items.hechoAnulado);
                  if (ok) setAnulando(null);
                }}
              >
                <label className={etiqueta}>
                  {t.items.motivo}
                  <input className={campo} value={motivo} maxLength={500} onChange={(e) => setMotivo(e.target.value)} />
                </label>
                <div className="flex gap-3">
                  <button type="submit" className={botonPeligro} disabled={motivo.trim() === "" || accion.pendiente}>
                    {t.items.confirmarAnular}
                  </button>
                  <button type="button" className={botonSecundario} onClick={() => setAnulando(null)}>
                    {t.items.cancelar}
                  </button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Cargador({
  mesaId,
  comanda,
  cambiar,
  copy,
  alEnviar,
  destino,
  nuevas,
  comensales,
  libres,
  libreEnMesa,
  elegirDestino,
  agregarNombre,
}: {
  mesaId: Id<"tables">;
  comanda: Comanda;
  cambiar: (c: Comanda) => void;
  copy: BarCopy;
  alEnviar: () => void;
  destino: PersonaDeItem | null;
  nuevas: PersonaDeItem[];
  /** promo-libre: the table's people (default quantity of the libre), the libres open now and whether the table already has a live libre item. */
  comensales: number;
  libres: DatosMesa["libres"];
  libreEnMesa: boolean;
  elegirDestino: (p: PersonaDeItem | null) => void;
  agregarNombre: (p: PersonaDeItem) => void;
}) {
  const carta = useQuery(api.cartaPublica.carta, {});
  const cuenta = useQuery(api.comandas.cuenta, { mesaId });
  // promos-2x1-claro S4: the products with a 2x1 that applies to an item loaded now.
  const minuto = useMinuto();
  const conDosPorUno = new Set(useQuery(api.promos.dosPorUnoActivos, { minuto }) ?? []);
  // S2: the people already on the table (the bill lists them only once there are some).
  const existentes: PersonaDeItem[] = (cuenta?.porPersona?.personas ?? []).map((p) => ({ id: p.id, nombre: p.nombre }));
  // A name typed before and now created by a send is the same person: use its id.
  const persona = destino === null ? undefined : (existentes.find((p) => p.nombre.trim().toLowerCase() === destino.nombre.trim().toLowerCase()) ?? destino);
  const enviar = useMutation(api.comandas.enviar);
  const sinConexion = useAvisoConexion();
  const [consulta, setConsulta] = useState("");
  const [eligiendo, setEligiendo] = useState<Producto | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const enCurso = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const bloqueada = comanda.clave !== null;
  // A new line goes last: keep it in view inside the comanda's own scroll.
  const lista = useRef<HTMLDivElement>(null);
  const lineas = comanda.items.length;
  const lineasAntes = useRef(lineas);
  useEffect(() => {
    if (lineas > lineasAntes.current) lista.current?.scrollTo({ top: lista.current.scrollHeight });
    lineasAntes.current = lineas;
  }, [lineas]);

  async function hacerEnvio() {
    if (enCurso.current || (comanda.items.length === 0 && (comanda.libres ?? []).length === 0)) return;
    enCurso.current = true;
    setPendiente(true);
    setError(null);
    const c = iniciarEnvio(comanda);
    cambiar(c); // persisted before the call: a reload keeps the same key
    try {
      const libresEnvio = libresDelEnvio(c);
      await enviar({
        mesaId,
        clave: c.clave!,
        items: cargaDelEnvio(c) as FunctionArgs<typeof api.comandas.enviar>["items"],
        ...(libresEnvio.length > 0 ? { libres: libresEnvio as FunctionArgs<typeof api.comandas.enviar>["libres"] } : {}),
      });
      cambiar(envioConfirmado());
      alEnviar();
    } catch (e) {
      if (esRechazoDelServidor(e)) {
        cambiar(envioRechazado(c));
        setError(mensajeDeError(e, copy.erroresApi));
      }
      // Anything else: not confirmed; keep the key and the lock so the retry sends the same thing.
    } finally {
      enCurso.current = false;
      setPendiente(false);
    }
  }

  // promo-libre S2: "Va por la libre" is offered only with a libre on the table (live item or in this comanda) and on a product it covers.
  const hayLibre = libreEnMesa || (comanda.libres ?? []).length > 0;
  const categoriaDe = new Map((carta ?? []).flatMap((c) => c.productos.map((p) => [p._id as string, c._id as string] as const)));
  const categorias = (carta ?? [])
    .map((c) => ({ ...c, productos: buscarProductos(c.productos, consulta) }))
    .filter((c) => c.productos.length > 0);

  return (
    <div className="flex flex-col gap-4">
      {!bloqueada && (
        <>
          <ANombreDe existentes={existentes} nuevas={nuevas} destino={persona ?? null} alElegir={elegirDestino} alAgregarNombre={agregarNombre} />
          <label className={etiqueta}>
            {t.cargar.buscar}
            <input className={campo} type="search" value={consulta} onChange={(e) => setConsulta(e.target.value)} />
            <span className="font-normal">{t.cargar.buscarAyuda}</span>
          </label>
        </>
      )}

      {/* Between the search and the products, so loading never means scrolling to the end; long comandas scroll inside. */}
      <section aria-label={t.cargar.comanda} className={`${tarjeta} flex flex-col gap-3`}>
        <h2 className="cartel text-xl">{t.cargar.comanda}</h2>
        {comanda.items.length === 0 && (comanda.libres ?? []).length === 0 && <p className="text-text-muted">{t.cargar.comandaVacia}</p>}
        <div ref={lista} className="-mx-1 flex max-h-[35dvh] flex-col gap-3 overflow-y-auto overscroll-contain px-1">
          {(comanda.libres ?? []).length > 0 && (
            <ul className="flex flex-col gap-3">
              {(comanda.libres ?? []).map((l) => (
                <li key={l.id} className="flex flex-col gap-2 border-b border-rule pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{rellenar(copy.libre.comanda.linea, { nombre: l.nombre, monto: formatearPesos(l.precio) })}</span>
                    {!bloqueada && (
                      <button type="button" className={botonSecundario} onClick={() => cambiar(quitarLibre(comanda, l.id, libreEnMesa))}>
                        {copy.libre.comanda.quitar}
                      </button>
                    )}
                  </div>
                  {l.persona && <p className="text-sm font-semibold text-primary">{t.cargar.paraNombre(l.persona.nombre)}</p>}
                  <div className="flex items-center gap-3">
                    <button type="button" aria-label={t.cargar.menos} className={`${botonSecundario} min-h-12 min-w-12`} disabled={bloqueada || l.cantidad <= 1} onClick={() => cambiar(cambiarCantidadLibre(comanda, l.id, -1))}>
                      −
                    </button>
                    <span className="cifras min-w-8 text-center text-xl" aria-label={copy.libre.comanda.personas}>{l.cantidad}</span>
                    <button type="button" aria-label={t.cargar.mas} className={`${botonSecundario} min-h-12 min-w-12`} disabled={bloqueada || l.cantidad >= CANTIDAD_MAX} onClick={() => cambiar(cambiarCantidadLibre(comanda, l.id, 1))}>
                      +
                    </button>
                    <span className="text-sm text-text-muted">{rellenar(copy.libre.comanda.paraPersonas, { n: l.cantidad })}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <ul className="flex flex-col gap-3">
            {comanda.items.map((i) => (
              <li key={i.id} className="flex flex-col gap-2 border-b border-rule pb-3 last:border-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{i.nombre}</span>
                  {!bloqueada && (
                    <button type="button" className={botonSecundario} onClick={() => cambiar(quitarItem(comanda, i.id))}>
                      {t.cargar.quitar}
                    </button>
                  )}
                </div>
                {i.variantes.length > 0 && <p className="text-sm text-text-muted">{i.variantes.join(" · ")}</p>}
                {i.persona && <p className="text-sm font-semibold text-primary">{t.cargar.paraNombre(i.persona.nombre)}</p>}
                {puedeAlternarPorLaLibre(i, libres, i.productId, categoriaDe.get(i.productId) ?? "", hayLibre) && (
                  <label className="flex min-h-12 items-center gap-3 font-semibold">
                    <input type="checkbox" className="size-5 accent-primary" checked={i.porLaLibre === true} disabled={bloqueada} onChange={() => cambiar(alternarPorLaLibre(comanda, i.id))} />
                    <span>{copy.libre.comanda.va}</span>
                    <span className="text-sm font-normal text-text-muted">{copy.libre.comanda.vaAyuda}</span>
                  </label>
                )}
                {i.porLaLibre === true && <EtiquetaLibre texto={copy.libre.porLaLibre} />}
                <div className="flex items-center gap-3">
                  <button type="button" aria-label={t.cargar.menos} className={`${botonSecundario} min-h-12 min-w-12`} disabled={bloqueada || i.cantidad <= 1} onClick={() => cambiar(cambiarCantidad(comanda, i.id, -1))}>
                    −
                  </button>
                  <span className="cifras min-w-8 text-center text-xl" aria-label={t.cargar.cantidad}>{i.cantidad}</span>
                  <button type="button" aria-label={t.cargar.mas} className={`${botonSecundario} min-h-12 min-w-12`} disabled={bloqueada || i.cantidad >= CANTIDAD_MAX} onClick={() => cambiar(cambiarCantidad(comanda, i.id, 1))}>
                    +
                  </button>
                </div>
                {bloqueada ? (
                  i.notas && <p className="text-sm italic">{i.notas}</p>
                ) : (
                  <input
                    className={campo}
                    aria-label={t.cargar.notas}
                    placeholder={t.cargar.notasEjemplo}
                    maxLength={NOTA_MAX}
                    value={i.notas}
                    onChange={(e) => cambiar(cambiarNotas(comanda, i.id, e.target.value))}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {!bloqueada && (
        <>
          {libres.length > 0 && (
            <section aria-label={copy.libre.comanda.titulo} className={`${tarjeta} flex flex-col gap-2`}>
              <h2 className="cartel text-xl">{copy.libre.comanda.titulo}</h2>
              <ul className="flex flex-col gap-2">
                {libres.map((l) => (
                  <li key={l.promoId} className="flex items-center justify-between gap-3">
                    <span className="font-semibold">{rellenar(copy.libre.comanda.linea, { nombre: l.nombre, monto: formatearPesos(l.valor) })}</span>
                    <button
                      type="button"
                      className={botonSecundario}
                      onClick={() => cambiar(agregarLibre(comanda, { promoId: l.promoId, nombre: l.nombre, precio: l.valor, cantidad: Math.max(1, comensales), ...(persona ? { persona } : {}) }))}
                    >
                      {copy.libre.comanda.cargar}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {eligiendo && (
            <ElegirVariantes
              key={eligiendo._id}
              producto={eligiendo}
              copy={copy}
              cancelar={() => setEligiendo(null)}
              agregar={(item) => {
                cambiar(agregarItem(comanda, { ...item, ...(persona ? { persona } : {}) }));
                setEligiendo(null);
              }}
            />
          )}
          {carta === undefined ? (
            <p role="status" className="text-text-muted">{t.cargando}</p>
          ) : categorias.length === 0 ? (
            <p className="text-text-muted">{t.cargar.sinResultados}</p>
          ) : (
            categorias.map((c) => (
              <section key={c._id} aria-label={c.nombre} className="flex flex-col gap-2">
                <h2 className="cartel text-xl">{c.nombre}</h2>
                <ul className="flex flex-col gap-2">
                  {c.productos.map((p) => (
                    <li key={p._id}>
                      <ProductoCargable
                        producto={p}
                        avisoDosPorUno={conDosPorUno.has(p._id) ? copy.comensal.hoy.promos.dosPorUno : null}
                        alElegir={() =>
                          p.tieneVariantes
                            ? setEligiendo({ ...p }) // a new object each tap: tapping it again brings the open chooser back into view
                            : cambiar(agregarItem(comanda, { productId: p._id, nombre: p.nombre, opciones: [], variantes: [], cantidad: 1, notas: "", ...(persona ? { persona } : {}) }))
                        }
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}

      <div className="sticky bottom-3 z-20 flex flex-col gap-2">
        {sinConexion && <p role="status" className={avisoEnvio}>{t.cargar.sinConexion}</p>}
        {bloqueada && !pendiente && <p role="alert" className={avisoEnvio}>{t.cargar.noConfirmado}</p>}
        {error && <p role="alert" className={avisoEnvio}>{error}</p>}
        <button
          type="button"
          className={`${botonPrincipal} min-h-14 text-lg shadow-lg`}
          disabled={pendiente || (comanda.items.length === 0 && (comanda.libres ?? []).length === 0)}
          onClick={hacerEnvio}
        >
          {pendiente ? t.cargar.enviando : bloqueada ? t.cargar.reintentar : t.cargar.enviar(comanda.items.reduce((n, i) => n + i.cantidad, 0) + (comanda.libres ?? []).reduce((n, l) => n + l.cantidad, 0))}
        </button>
      </div>
    </div>
  );
}

function ElegirVariantes({
  producto,
  copy,
  cancelar,
  agregar,
}: {
  producto: Producto;
  copy: BarCopy;
  cancelar: () => void;
  agregar: (item: Omit<ItemComanda, "id">) => void;
}) {
  const plato = useQuery(api.cartaPublica.plato, { productId: producto._id });
  const [seleccion, setSeleccion] = useState<Seleccion>({});
  const [cantidad, setCantidad] = useState(1);
  const [notas, setNotas] = useState("");
  const regla = copy.comensal.carta.plato.regla;
  // The chooser opens above the products: bring it into view on each tap, once its options are loaded.
  const cuadro = useRef<HTMLElement>(null);
  const cargado = plato !== undefined;
  useEffect(() => {
    if (cargado) cuadro.current?.scrollIntoView({ block: "start" });
  }, [producto, cargado]);

  if (plato === undefined) return <p role="status" className="text-text-muted">{t.cargando}</p>;
  if (plato === null) return <p className="text-text-muted">{t.cargar.sinResultados}</p>;

  const completa = seleccionCompleta(plato.grupos, seleccion);
  const ids = opcionesElegidas(seleccion, plato.grupos);
  const nombres = plato.grupos.flatMap((g) => g.opciones.filter((o) => ids.includes(o._id)).map((o) => o.nombre));

  return (
    <section ref={cuadro} aria-label={plato.nombre} className={`${tarjeta} flex scroll-mt-4 flex-col gap-4 border-2 border-primary`}>
      <h2 className="cartel text-2xl">{plato.nombre}</h2>
      {plato.grupos.map((grupo) => {
        const actuales = seleccion[grupo._id] ?? [];
        const tipo = grupo.maximo === 1 ? "radio" : "checkbox";
        return (
          <fieldset key={grupo._id} className="flex flex-col gap-2">
            <legend className="mb-1 flex w-full flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold">{grupo.nombre}</span>
              <span className="text-sm text-text-muted">{reglaGrupo(grupo, regla)}</span>
            </legend>
            {grupo.opciones.map((o) => {
              const elegida = actuales.includes(o._id);
              const lleno = tipo === "checkbox" && !elegida && actuales.length >= grupo.maximo;
              return (
                <label key={o._id} className="flex min-h-12 items-center gap-3 rounded-xl border border-rule px-3 has-[:checked]:border-primary has-[:checked]:ring-2 has-[:checked]:ring-primary/25">
                  <input
                    type={tipo}
                    name={grupo._id}
                    checked={elegida}
                    disabled={lleno}
                    onChange={() => setSeleccion((s) => alternarOpcion(s, grupo, o._id))}
                    onClick={() => {
                      // A checked radio fires no change event: let an optional single group clear it.
                      if (tipo === "radio" && elegida) setSeleccion((s) => alternarOpcion(s, grupo, o._id));
                    }}
                    className="size-5 accent-primary"
                  />
                  <span className="flex-1">{o.nombre}</span>
                  {o.precioAdicional > 0 && <span className="cifras text-sm">+ {formatearPesos(o.precioAdicional)}</span>}
                </label>
              );
            })}
          </fieldset>
        );
      })}
      <div className="flex items-center gap-3">
        <button type="button" aria-label={t.cargar.menos} className={`${botonSecundario} min-h-12 min-w-12`} disabled={cantidad <= 1} onClick={() => setCantidad((n) => n - 1)}>
          −
        </button>
        <span className="cifras min-w-8 text-center text-xl" aria-label={t.cargar.cantidad}>{cantidad}</span>
        <button type="button" aria-label={t.cargar.mas} className={`${botonSecundario} min-h-12 min-w-12`} disabled={cantidad >= CANTIDAD_MAX} onClick={() => setCantidad((n) => n + 1)}>
          +
        </button>
      </div>
      <label className={etiqueta}>
        {t.cargar.notas}
        <input className={campo} maxLength={NOTA_MAX} placeholder={t.cargar.notasEjemplo} value={notas} onChange={(e) => setNotas(e.target.value)} />
      </label>
      {!completa && <p className="text-sm text-text-muted">{t.cargar.incompleto}</p>}
      <div className="flex gap-3">
        <button
          type="button"
          className={`${botonPrincipal} flex-1`}
          disabled={!completa || !plato.disponible}
          onClick={() => agregar({ productId: plato._id, nombre: plato.nombre, opciones: ids, variantes: nombres, cantidad, notas })}
        >
          {t.cargar.agregar}
        </button>
        <button type="button" className={botonSecundario} onClick={cancelar}>
          {t.cargar.cancelar}
        </button>
      </div>
    </section>
  );
}

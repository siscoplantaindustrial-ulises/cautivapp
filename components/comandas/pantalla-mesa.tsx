"use client";

import Link from "next/link";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BarCopy } from "@/bars";
import { TEXTOS_CUENTA } from "@/bars/la-cautiva/textos-cuenta";
import { TEXTOS_COBRO_MESA } from "@/bars/la-cautiva/textos-cobro-mesa";
import { TEXTOS_COMANDAS as t } from "@/bars/la-cautiva/textos-comandas";
import { TEXTOS_SIN_CONEXION as tsc } from "@/bars/la-cautiva/textos-sin-conexion";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, botonSeleccionado, campo, etiqueta, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { useAvisoConexion } from "@/components/conexion/use-aviso-conexion";
import { ANombreDe } from "@/components/comandas/a-nombre-de";
import { CambiarComensales } from "@/components/comandas/cambiar-comensales";
import { ReferenciaDeMesa } from "@/components/mozo-mesas/referencia-mesa";
import { EtiquetaLibre } from "@/components/cuenta/etiqueta-libre";
import { Frecuentes } from "@/components/comandas/frecuentes";
import { HojaOpciones } from "@/components/comandas/hoja-opciones";
import { ProductoCargable } from "@/components/comandas/producto-cargable";
import { useMinuto } from "@/components/comandas/use-minuto";
import { SelectorMotivo } from "@/components/motivos/selector-motivo";
import { MOTIVOS_ANULAR } from "@/lib/motivos/motivos";
import { AsignarMesa } from "@/components/cuenta/asignar-mesa";
import { CobrarMesa } from "@/components/cuenta/cobrar-mesa";
import { CobrosManualesMesa } from "@/components/cuenta/cobros-manuales-mesa";
import { PagosMpDeMesa } from "@/components/cuenta/pagos-mp-de-mesa";
import { PedidosDePagoMesa } from "@/components/cuenta/pedidos-de-pago-mesa";
import { CerrarMesaPagada, EstadoCobroMesa } from "@/components/cuenta/estado-cobro-mesa";
import { TicketCuenta } from "@/components/cuenta/ticket-cuenta";
import { AccionDescuento, ListaDescuentos } from "@/components/comandas/descuentos-mesa";
import { AgregarComodin } from "@/components/comandas/agregar-comodin";
import { AnfitrionMesa } from "@/components/comandas/anfitrion-mesa";
import { PorEnviarDeMesa, ProblemasDeEnvio } from "@/components/sin-conexion/cola-del-mozo";
import { useConsulta, useConsultaViva } from "@/components/sin-conexion/use-consulta";
import { Vacio } from "@/components/vacio";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buscarProductos } from "@/lib/carta/buscar";
import { formatearPesos } from "@/lib/carta/dinero";
import { pedidosDePago, pestanaInicial, resumenDeMesa } from "@/lib/cobro-mesa/cobro-mesa";
import { rellenar } from "@/lib/acceso/personal";
import { puedeDescontarItem } from "@/lib/descuentos/descuentos";
import { alternarOpcion, opcionesElegidas, reglaGrupo, type Seleccion } from "@/lib/carta/seleccion";
import {
  agregarItem,
  alternarMedia,
  cambiarCantidad,
  cambiarNotas,
  COMANDA_VACIA,
  nuevaClave,
  ordenarItems,
  quitarItem,
  seleccionCompleta,
  type Comanda,
  type ItemComanda,
  type PersonaDeItem,
} from "@/lib/comandas/comanda";
import { agregarLibre, alternarPorLaLibre, cambiarCantidadLibre, puedeAlternarPorLaLibre, quitarLibre } from "@/lib/comandas/libre";
import { anotarUsos, masCargados, usosGuardados } from "@/lib/comandas/frecuentes";
import { repetirItems, sePuedeRepetir, ultimaRonda } from "@/lib/comandas/repetir";
import { claveAlmacen, leerComanda } from "@/lib/comandas/persistencia";
import { useClaveLeida } from "@/lib/sin-conexion/almacen";
import { guardarBorrador } from "@/lib/sin-conexion/borrador";
import { comandasDeSesion, encolar, esSesionLocal, marcarIntentado, nuevaComanda } from "@/lib/sin-conexion/cola";
import { vistaConApertura } from "@/lib/sin-conexion/mesas";
import { navegarSinRed } from "@/lib/sin-conexion/rutas";
import { actualizarCola, devolverAComanda, encolarYEsperar, useCola } from "@/lib/sin-conexion/store";

type DatosMesa = NonNullable<FunctionReturnType<typeof api.comandas.mesa>>;
type Producto = FunctionReturnType<typeof api.cartaPublica.carta>[number]["productos"][number];
type Pestana = "cargar" | "items" | "cuenta";

const NOTA_MAX = 140;
const CANTIDAD_MAX = 99;
/** modo-offline: how long the waiter waits for the answer; after that the comanda goes out by itself. */
const ESPERA_ENVIO_MS = 4000;
/** Send messages stay next to the sticky button, over the products: they need their own card. */
const avisoEnvio = "papel px-4 py-3 font-semibold text-danger";

/** With connection a table opens on the server in an instant: the notice only shows if it takes longer. */
const AVISO_LOCAL_MS = 1500;

const ANCHA = "(min-width: 64rem)";
function suscribirAncho(cb: () => void) {
  const m = window.matchMedia(ANCHA);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
/** The `lg` layout, with the comanda in its own column. */
const useEnColumna = () => useSyncExternalStore(suscribirAncho, () => window.matchMedia(ANCHA).matches, () => false);

function AvisoMesaLocal() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setVisible(true), AVISO_LOCAL_MS);
    return () => window.clearTimeout(id);
  }, []);
  return visible ? <p role="status" className="font-semibold">{tsc.mesa.local}</p> : null;
}

/** S2: `/mozo/mesa/[id]`: load the table's orders and follow their items. */
export function PantallaMesa({ mesaId, copy }: { mesaId: string; copy: BarCopy }) {
  const cola = useCola();
  const datos = vistaConApertura(useConsulta(api.comandas.mesa, { mesaId }), mesaId, useConsulta(api.salon.mesas, {}), cola);
  const volver = (
    <Link href="/mozo" onNavigate={(e) => navegarSinRed("/mozo", e)} className="inline-flex min-h-11 items-center self-start font-sans font-semibold text-primary underline underline-offset-4">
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
    <div className="flex flex-col gap-5 lg:gap-4">
      <div className="flex flex-col gap-5 lg:flex-row-reverse lg:items-center lg:justify-end lg:gap-6">
        <h1 className="cartel text-4xl">{t.mesa(datos.mesa.numero)}</h1>
        {volver}
      </div>
      {datos.sesion === null ? (
        <>
          <ProblemasDeEnvio mesaId={mesaId} sesionDe={() => null} alCorregir={() => undefined} />
          <Vacio {...t.sinSesion} />
        </>
      ) : (
        <PanelMesa key={datos.sesion._id} datos={datos} sessionId={datos.sesion._id} comensales={datos.sesion.comensales} copy={copy} />
      )}
    </div>
  );
}

function PanelMesa({ datos, sessionId, comensales, copy }: { datos: DatosMesa; sessionId: string; comensales: number | null; copy: BarCopy }) {
  const sinConexion = useAvisoConexion();
  // modo-offline: a table opened on this device that the server does not know yet: it only takes comandas.
  const local = esSesionLocal(sessionId);
  const permisos = useAcceso()?.permisos ?? [];
  const puedeCargar = permisos.includes("orders.create");
  const puedeCambiarComensales = permisos.includes("tables.open") && !local && !sinConexion;
  // S16: the llamado shortcut opens on Cuenta (`?pestana=cuenta`); mounted only on the client, so reading the URL is safe.
  const [pestana, setPestana] = useState<Pestana>(() => (typeof window === "undefined" ? "cargar" : pestanaInicial(window.location.search)));
  const { _id: mesaId, numero } = datos.mesa;
  const [ultimoEnvio, setUltimoEnvio] = useState<"confirmado" | "guardado" | null>(null);
  // pago-por-items S2: the name chosen in "A nombre de" stays chosen for the next items (and across tabs and sends).
  const [destino, setDestino] = useState<PersonaDeItem | null>(null);
  const [nuevas, setNuevas] = useState<PersonaDeItem[]>([]);
  const comanda = useClaveLeida(claveAlmacen(sessionId), leerComanda);
  const cambiar = (c: Comanda) => guardarBorrador(sessionId, c);

  // agilidad: "Otra" and "Repetir la última ronda" fill the comanda with what is still for sale; nothing is sent by itself.
  const carta = useConsulta(api.cartaPublica.carta, {});
  const cuenta = useConsulta(api.comandas.cuenta, puedeCargar ? { mesaId: datos.mesa._id } : "skip");
  const [repetido, setRepetido] = useState<{ sumado: boolean; sinSumar: string[] } | null>(null);
  // The bill is only needed to repeat for the same person: without it (offline, a table not visited yet) the rest still repeats.
  const sabeDeQuien = cuenta !== undefined || datos.items.every((i) => i.personaId == null);
  const puedeRepetir = puedeCargar && carta !== undefined && sabeDeQuien && comanda.clave === null;
  const ronda = ultimaRonda(datos.items);
  function repetir(items: DatosMesa["items"]) {
    const disponibles = new Set<string>((carta ?? []).flatMap((c) => c.productos.filter((p) => p.disponible).map((p) => p._id)));
    const r = repetirItems(comanda, items, disponibles, cuenta?.porPersona?.personas ?? []);
    if (r.comanda !== comanda) cambiar(r.comanda);
    setRepetido({ sumado: r.sinSumar.length < items.length, sinSumar: r.sinSumar });
  }
  const unidades = comanda.items.reduce((n, i) => n + i.cantidad, 0) + (comanda.libres ?? []).reduce((n, l) => n + l.cantidad, 0);

  // "Guardada" only while it waits: then its items are on the list, or `ProblemasDeEnvio` says what happened.
  const espera = comandasDeSesion(useCola(), sessionId).length > 0;
  const aviso = ultimoEnvio === "confirmado" ? t.cargar.enviado : ultimoEnvio === "guardado" && espera ? tsc.comanda.guardada : null;

  // A comanda locked by a send that nobody confirmed (stored by an earlier version of the app): the queue takes it, same key.
  useEffect(() => {
    if (comanda.clave === null) return;
    const { clave, items, libres = [] } = comanda;
    actualizarCola((c) => marcarIntentado(encolar(c, nuevaComanda({ clave, mesaId, numero, sessionId, creadoEn: Date.now(), items, libres })), clave));
    guardarBorrador(sessionId, COMANDA_VACIA);
  }, [comanda, mesaId, numero, sessionId]);

  return (
    <div className="flex flex-col gap-4 lg:gap-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-start lg:gap-x-8">
        <ReferenciaDeMesa mesaId={datos.mesa._id} referencia={datos.sesion?.referencia ?? null} puedeCambiar={puedeCambiarComensales} copy={copy} />
        <CambiarComensales mesaId={datos.mesa._id} comensales={comensales} puedeCambiar={puedeCambiarComensales} copy={copy} />
        <div role="tablist" className="grid grid-cols-3 gap-2 lg:ml-auto lg:flex">
          {(["cargar", "items", "cuenta"] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={pestana === p}
              onClick={() => {
                setPestana(p);
                setRepetido(null);
              }}
              className={`${pestana === p ? botonSeleccionado : botonSecundario} min-h-12 max-lg:px-2 max-lg:leading-tight`}
            >
              {p === "cuenta" ? TEXTOS_CUENTA.pestana : t.pestanas[p]}
              {p === "cargar" && unidades > 0 && ` (${unidades})`}
            </button>
          ))}
        </div>
      </div>
      {local && <AvisoMesaLocal />}
      <ProblemasDeEnvio mesaId={mesaId} sesionDe={() => sessionId} alCorregir={() => setPestana("cargar")} />
      {aviso && pestana === "items" && <p role="status" className="font-semibold text-success">{aviso}</p>}
      {pestana === "cargar" && ronda.length > 0 && (
        <button type="button" className={`${botonSecundario} min-h-12 lg:self-start`} disabled={!puedeRepetir} onClick={() => repetir(ronda)}>
          ↻ {t.repetir.ronda}
        </button>
      )}
      {repetido !== null && pestana !== "cuenta" && (
        <div role="status" className="flex flex-col gap-2 font-semibold">
          {repetido.sumado && <p className="text-success">{t.repetir.sumado}</p>}
          {repetido.sinSumar.length > 0 && <p className="text-danger">{t.repetir.sinSumar(repetido.sinSumar.join(", "))}</p>}
        </div>
      )}
      {pestana === "cargar" ? (
        <Cargador
          mesaId={datos.mesa._id as Id<"tables">}
          numero={numero}
          sessionId={sessionId}
          borrador={comanda}
          cambiar={cambiar}
          copy={copy}
          destino={destino}
          nuevas={nuevas}
          comensales={comensales}
          libres={datos.libres}
          libreEnMesa={datos.items.some((i) => i.libre?.rol === "cobro" && !i.anulado)}
          elegirDestino={setDestino}
          agregarNombre={(p) => setNuevas((n) => [...n, p])}
          alEnviar={(confirmada) => {
            setRepetido(null);
            setUltimoEnvio(confirmada ? "confirmado" : "guardado");
            setPestana("items");
          }}
        />
      ) : pestana === "items" ? (
        <>
          <PorEnviarDeMesa sessionId={sessionId} alEditar={() => setPestana("cargar")} />
          {sinConexion && !local && <p role="status" className="text-text-muted">{tsc.necesitaRed}</p>}
          {!local && (
            <fieldset disabled={sinConexion} className="contents">
              <ItemsMesa
                mesaId={datos.mesa._id}
                items={datos.items}
                copy={copy}
                repetir={
                  puedeRepetir
                    ? (i) => {
                        setUltimoEnvio(null);
                        repetir([{ ...i, cantidad: 1 }]);
                      }
                    : null
                }
              />
            </fieldset>
          )}
          {puedeCargar && unidades > 0 && (
            <button
              type="button"
              className={`${botonPrincipal} sticky bottom-3 z-20 min-h-14 text-lg shadow-lg lg:self-start`}
              onClick={() => {
                setPestana("cargar");
                setRepetido(null);
              }}
            >
              {t.repetir.irAComanda} ({unidades})
            </button>
          )}
        </>
      ) : (
        !local && (
          <>
            {sinConexion && <p role="alert" className="font-semibold text-danger">{tsc.cuentaVieja}</p>}
            <fieldset disabled={sinConexion} className="contents">
              <CuentaMesa mesaId={datos.mesa._id} sessionId={sessionId} copy={copy} />
            </fieldset>
          </>
        )
      )}
    </div>
  );
}

/** cuenta-en-vivo S1 S10 / pago-en-mesa S10 S12: la cuenta, cómo viene el pago y, con `payments.register`, el cobro. */
function CuentaMesa({ mesaId, sessionId, copy }: { mesaId: string; sessionId: string; copy: BarCopy }) {
  const cuenta = useConsulta(api.comandas.cuenta, { mesaId });
  const permisos = useAcceso()?.permisos ?? [];
  const estado = useConsultaViva(api.pagosMesa.estadoDeMesa, permisos.includes("payments.register") ? { mesaId } : "skip");
  const cobros = useConsultaViva(api.pagosMesa.cobrosDeMesa, permisos.includes("payments.register") ? { mesaId } : "skip");
  const [cobrado, setCobrado] = useState<number | null>(null);
  if (!cuenta) return <p role="status" className="text-text-muted">{TEXTOS_CUENTA.cargando}</p>;
  const resumen = resumenDeMesa(estado ?? null);
  const pedidos = pedidosDePago(estado?.pedidos, cobros);
  return (
    // On a computer the bill stays on the left and everything that charges it on the right.
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,1fr)_30rem]">
      <div className="flex flex-col gap-4 empty:hidden lg:col-span-2">
        <PedidosDePagoMesa pedidos={pedidos} permisos={permisos} copy={copy} alCobrar={setCobrado} />
        <PagosMpDeMesa pagos={estado?.pagosMp} permisos={permisos} copy={copy} />
        {cobrado !== null && <Avisos error={null} hecho={TEXTOS_COBRO_MESA.cobrar.hecho(formatearPesos(cobrado))} />}
      </div>
      <div className="flex flex-col gap-4">
        <TicketCuenta cuenta={cuenta} textoPromo={copy.promosPanel.etiqueta} />
        {permisos.includes("orders.create") && <AgregarComodin mesaId={mesaId as Id<"tables">} copy={copy} />}
        {permisos.includes("orders.create") && <AsignarMesa mesaId={mesaId} cuenta={cuenta} copy={copy} />}
      </div>
      <div className="flex flex-col gap-4">
        {resumen && <EstadoCobroMesa resumen={resumen} pagado={cuenta.pagado} />}
        {resumen?.puedeCobrar && estado && <CobrarMesa mesaId={mesaId} estado={estado} copy={copy} alCobrar={setCobrado} cuenta={cuenta} />}
        {cobros && <CobrosManualesMesa cobros={cobros} permisos={permisos} copy={copy} />}
        {resumen && <CerrarMesaPagada sessionId={sessionId} resumen={resumen} permisos={permisos} copy={copy} />}
        <AccionDescuento mesaId={mesaId} copy={copy} />
        <AnfitrionMesa mesaId={mesaId} copy={copy} />
        <ListaDescuentos mesaId={mesaId} copy={copy} />
      </div>
    </div>
  );
}

function ItemsMesa({
  mesaId,
  items,
  copy,
  repetir,
}: {
  mesaId: string;
  items: DatosMesa["items"];
  copy: BarCopy;
  /** Adds one more unit of the item to the comanda; null while it can not. */
  repetir: ((item: DatosMesa["items"][number]) => void) | null;
}) {
  const permisos = useAcceso()?.permisos ?? [];
  const puedeAnular = permisos.includes("orders.cancel");
  const entregar = useMutation(api.orders.entregarItem);
  const anular = useMutation(api.orders.anularItem);
  const accion = useAccion(copy.erroresApi);
  const [anulando, setAnulando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState<string | null>(null);

  if (items.length === 0) return <p className="text-text-muted">{t.items.vacio}</p>;
  return (
    <div className="flex flex-col gap-3">
      <Avisos error={accion.error} hecho={accion.hecho} />
      <ul className="flex flex-col gap-3 lg:grid lg:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] lg:items-start">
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
                {repetir !== null && sePuedeRepetir(i) && (
                  <button type="button" aria-label={t.items.otraDe(i.nombre)} className={`${botonSecundario} min-h-12`} onClick={() => repetir(i)}>
                    + {t.items.otra}
                  </button>
                )}
                {puedeAnular && anulando !== i._id && (
                  <button
                    type="button"
                    className={botonPeligro}
                    disabled={accion.pendiente}
                    onClick={() => {
                      setAnulando(i._id);
                      setMotivo(null);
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
                  if (motivo === null) return;
                  const ok = await accion.correr(() => anular({ itemId: i._id as Id<"orderItems">, motivo }), t.items.hechoAnulado);
                  if (ok) setAnulando(null);
                }}
              >
                <SelectorMotivo motivos={MOTIVOS_ANULAR} legend={t.items.motivo} onChange={setMotivo} />
                <div className="flex gap-3">
                  <button type="submit" className={botonPeligro} disabled={motivo === null || accion.pendiente}>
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
  numero,
  sessionId,
  borrador,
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
  numero: number;
  sessionId: string;
  /** What is being loaded, as kept on the device. */
  borrador: Comanda;
  cambiar: (c: Comanda) => void;
  copy: BarCopy;
  /** Queued: `confirmada` says whether the kitchen already has it. */
  alEnviar: (confirmada: boolean) => void;
  destino: PersonaDeItem | null;
  nuevas: PersonaDeItem[];
  /** promo-libre: the table's people (default quantity of the libre), the libres open now and whether the table already has a live libre item. */
  comensales: number | null;
  libres: DatosMesa["libres"];
  libreEnMesa: boolean;
  elegirDestino: (p: PersonaDeItem | null) => void;
  agregarNombre: (p: PersonaDeItem) => void;
}) {
  const carta = useConsulta(api.cartaPublica.carta, {});
  const cuenta = useConsulta(api.comandas.cuenta, { mesaId });
  // promos-2x1-claro S4: the products with a 2x1 that applies to an item loaded now.
  const minuto = useMinuto();
  const conDosPorUno = new Set(useConsultaViva(api.promos.dosPorUnoActivos, { minuto }) ?? []);
  // S2: the people already on the table (the bill lists them only once there are some).
  const existentes: PersonaDeItem[] = (cuenta?.porPersona?.personas ?? []).map((p) => ({ id: p.id, nombre: p.nombre }));
  // A name typed before and now created by a send is the same person: use its id.
  const persona = destino === null ? undefined : (existentes.find((p) => p.nombre.trim().toLowerCase() === destino.nombre.trim().toLowerCase()) ?? destino);
  const sinConexion = useAvisoConexion();
  const [consulta, setConsulta] = useState("");
  /** Category filter; a search looks in the whole carta. */
  const [categoria, setCategoria] = useState<string | null>(null);
  const [eligiendo, setEligiendo] = useState<Producto | null>(null);
  // "Se terminó": while it is on, tapping a product marks it sold out (or back on sale) instead of loading it.
  const puedeAgotar = (useAcceso()?.permisos ?? []).includes("products.availability") && !sinConexion;
  const [marcandoAgotados, setMarcandoAgotados] = useState(false);
  const agotando = marcandoAgotados && puedeAgotar;
  const marcarAgotado = useMutation(api.disponibilidad.marcarAgotado);
  const marcarDisponible = useMutation(api.disponibilidad.marcarDisponible);
  const agotar = useAccion(copy.erroresApi);
  const enColumna = useEnColumna();
  // Read once per visit, so the row does not move under the thumb.
  const [usos] = useState(() => (typeof window === "undefined" ? {} : usosGuardados()));
  const inicioLista = useRef<HTMLDivElement>(null);
  const seccionComanda = useRef<HTMLElement>(null);
  // modo-offline: the comanda whose answer is being waited for; it is already in the queue, and the device's draft is empty.
  const [enVuelo, setEnVuelo] = useState<Comanda | null>(null);
  const comanda = enVuelo ?? borrador;
  const enCurso = useRef(false);
  const enPantalla = useRef(true);
  useEffect(() => {
    enPantalla.current = true;
    return () => {
      enPantalla.current = false;
    };
  }, []);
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
    if (enCurso.current || (borrador.items.length === 0 && (borrador.libres ?? []).length === 0)) return;
    enCurso.current = true;
    setError(null);
    const { items, libres: libresComanda = [] } = borrador;
    const pendiente = nuevaComanda({ clave: nuevaClave(), mesaId, numero, sessionId, creadoEn: Date.now(), items, libres: libresComanda });
    setEnVuelo({ ...borrador, clave: pendiente.clave });
    // Queued (stored) first and only then off the draft: a reload in between never loses it.
    const respuesta = encolarYEsperar(pendiente, sinConexion || esSesionLocal(sessionId) ? 0 : ESPERA_ENVIO_MS);
    cambiar(COMANDA_VACIA);
    const r = await respuesta;
    if (r.tipo !== "rechazada") anotarUsos(items);
    // The waiter went elsewhere: a rejection waits for them in "hay que revisar" instead of going back unseen.
    if (!enPantalla.current) return;
    if (r.tipo === "rechazada") {
      devolverAComanda(pendiente, sessionId);
      setError(r.error);
    }
    enCurso.current = false;
    setEnVuelo(null);
    if (r.tipo !== "rechazada") alEnviar(r.tipo === "confirmada");
  }

  // promo-libre S2: "Va por la libre" is offered only with a libre on the table (live item or in this comanda) and on a product it covers.
  const conMedia = new Set((carta ?? []).flatMap((c) => c.productos.filter((p) => p.mediaPorcion).map((p) => p._id as string)));
  const hayLibre = libreEnMesa || (comanda.libres ?? []).length > 0;
  const categoriaDe = new Map((carta ?? []).flatMap((c) => c.productos.map((p) => [p._id as string, c._id as string] as const)));
  const buscando = consulta.trim() !== "";
  const categorias = (carta ?? [])
    .filter((c) => categoria === null || buscando || c._id === categoria)
    .map((c) => ({ ...c, productos: buscarProductos(c.productos, consulta) }))
    .filter((c) => c.productos.length > 0);
  const frecuentes = buscando || categoria !== null ? [] : masCargados((carta ?? []).flatMap((c) => c.productos), usos);

  const vacia = comanda.items.length === 0 && (comanda.libres ?? []).length === 0;
  const unidades = comanda.items.reduce((n, i) => n + i.cantidad, 0) + (comanda.libres ?? []).reduce((n, l) => n + l.cantidad, 0);
  /** Units of each product already in the comanda, to show them on its card. */
  const enComanda = new Map<string, number>();
  for (const i of comanda.items) enComanda.set(i.productId, (enComanda.get(i.productId) ?? 0) + i.cantidad);

  function elegir(p: Producto) {
    // A new object each tap: tapping it again brings the open chooser back into view.
    if (p.tieneVariantes) setEligiendo({ ...p });
    else cambiar(agregarItem(comanda, { productId: p._id, nombre: p.nombre, opciones: [], variantes: [], cantidad: 1, notas: "", ...(persona ? { persona } : {}) }));
  }

  function alternarAgotado(p: Producto) {
    void (p.disponible
      ? agotar.correr(() => marcarAgotado({ productId: p._id, hastaNuevoAviso: false }), t.seTermino.hecho(p.nombre))
      : agotar.correr(() => marcarDisponible({ productId: p._id }), t.seTermino.vuelve(p.nombre)));
  }

  function filtrar(id: string | null) {
    setCategoria(id);
    setConsulta("");
    // The chips stay stuck on top: from the middle of a long list, the new one starts at its first product.
    requestAnimationFrame(() => {
      const inicio = inicioLista.current;
      if (inicio !== null && inicio.getBoundingClientRect().top < 0) inicio.scrollIntoView({ block: "start" });
    });
  }

  /** Send button and its messages: at the foot of the comanda on a computer, stuck to the bottom of the screen on the phone. */
  const envio = (clase: string) => (
    <div className={clase}>
      {error && <p role="alert" className={avisoEnvio}>{error}</p>}
      <div className="flex gap-2">
        {!vacia && (
          <button
            type="button"
            aria-label={t.cargar.verComandaEtiqueta}
            className={`${botonSecundario} min-h-14 shrink-0 shadow-lg lg:hidden`}
            onClick={() => seccionComanda.current?.scrollIntoView({ block: "start" })}
          >
            {t.cargar.verComanda}
          </button>
        )}
        <button type="button" className={`${botonPrincipal} min-h-14 flex-1 px-3 text-lg shadow-lg`} disabled={bloqueada || vacia} onClick={hacerEnvio}>
          {bloqueada ? t.cargar.enviando : sinConexion ? tsc.comanda.enviar(unidades) : t.cargar.enviar(unidades)}
        </button>
      </div>
    </div>
  );

  const elector = !bloqueada && eligiendo !== null ? (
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
  ) : null;

  return (
    // On a computer: products on the left, and the comanda (with the options of the tapped product above it) fixed on the right.
    <div className={`flex flex-col gap-4 ${bloqueada ? "lg:max-w-2xl" : "lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-8 xl:grid-cols-[minmax(0,1fr)_27rem]"}`}>
      {!bloqueada && (
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-start-1 xl:flex-row-reverse xl:items-start xl:justify-end xl:gap-8 xl:*:min-w-0 xl:*:flex-1">
          <ANombreDe existentes={existentes} nuevas={nuevas} destino={persona ?? null} alElegir={elegirDestino} alAgregarNombre={agregarNombre} />
          <label className={etiqueta}>
            {t.cargar.buscar}
            <input className={campo} type="search" placeholder={t.cargar.buscarAyuda} value={consulta} onChange={(e) => setConsulta(e.target.value)} />
          </label>
        </div>
      )}

      {/* Between the search and the products, so loading never means scrolling to the end; long comandas scroll inside. */}
      <div className="flex flex-col gap-4 lg:sticky lg:top-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:-m-1 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto lg:p-1 lg:[scrollbar-width:thin]">
        <section ref={seccionComanda} aria-label={t.cargar.comanda} className={`${tarjeta} flex shrink-0 scroll-mt-4 flex-col gap-3`}>
          <h2 className="cartel text-xl">{t.cargar.comanda}</h2>
          {vacia && <p className="text-text-muted">{t.cargar.comandaVacia}</p>}
          <div ref={lista} className="-mx-1 flex max-h-[35dvh] flex-col gap-3 overflow-y-auto overscroll-contain px-1 lg:max-h-[max(14rem,calc(100dvh-15rem))]">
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
                  {(conMedia.has(i.productId) || i.media === true) && (
                    <CasillaMedia marcada={i.media === true} deshabilitada={bloqueada} alCambiar={() => cambiar(alternarMedia(comanda, i.id))} />
                  )}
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
          {envio("hidden flex-col gap-2 lg:flex")}
        </section>
        {/* In the fixed column on a computer; on the phone, a sheet over the carta, which keeps its scroll. */}
        {elector !== null && (enColumna ? elector : (
          <HojaOpciones etiqueta={eligiendo?.nombre ?? ""} alCerrar={() => setEligiendo(null)}>
            {elector}
          </HojaOpciones>
        ))}
      </div>

      {!bloqueada && (
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-2">
          {puedeAgotar && !agotando && (
            <button
              type="button"
              className="min-h-11 self-start px-1 font-semibold text-primary underline-offset-4 hover:underline"
              onClick={() => {
                setEligiendo(null);
                setMarcandoAgotados(true);
              }}
            >
              {t.seTermino.abrir}
            </button>
          )}
          {agotando && (
            <section aria-label={t.seTermino.abrir} className={`${tarjeta} sticky top-0 z-20 flex flex-col gap-2 border-2 border-danger py-3!`}>
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold">{t.seTermino.ayuda}</p>
                <button type="button" className={`${botonPrincipal} shrink-0`} onClick={() => setMarcandoAgotados(false)}>
                  {t.seTermino.listo}
                </button>
              </div>
              <Avisos error={agotar.error} hecho={agotar.hecho} />
            </section>
          )}
          {!agotando && <Frecuentes productos={frecuentes} cantidades={enComanda} alElegir={elegir} />}
          <div ref={inicioLista} className="-mb-4" />
          {(carta ?? []).length > 1 && (
            // One row that scrolls sideways on the phone; all of them in view on a computer.
            <div
              role="group"
              aria-label={t.cargar.categorias}
              className={`${agotando ? "" : "sticky top-0 z-10"} -mx-2 flex gap-2 rounded-b-xl bg-bg/95 p-2 backdrop-blur max-lg:overflow-x-auto max-lg:[scrollbar-width:none] lg:flex-wrap`}
            >
              {[{ _id: null, nombre: t.cargar.todas }, ...(carta ?? [])].map((c) => (
                <button
                  key={c._id ?? "todas"}
                  type="button"
                  aria-pressed={!buscando && categoria === c._id}
                  onClick={() => filtrar(c._id)}
                  className={`${!buscando && categoria === c._id ? botonSeleccionado : botonSecundario} min-h-11 shrink-0 rounded-full px-4 whitespace-nowrap`}
                >
                  {c.nombre}
                </button>
              ))}
            </div>
          )}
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
                      onClick={() => cambiar(agregarLibre(comanda, { promoId: l.promoId, nombre: l.nombre, precio: l.valor, cantidad: Math.max(1, comensales ?? 1), ...(persona ? { persona } : {}) }))}
                    >
                      {copy.libre.comanda.cargar}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {carta === undefined ? (
            <p role="status" className="text-text-muted">{t.cargando}</p>
          ) : categorias.length === 0 ? (
            <p className="text-text-muted">{t.cargar.sinResultados}</p>
          ) : (
            categorias.map((c) => (
              <section key={c._id} aria-label={c.nombre} className="flex flex-col gap-2">
                <h2 className="cartel text-xl">{c.nombre}</h2>
                <ul className="flex flex-col gap-2 lg:grid lg:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] lg:gap-3">
                  {c.productos.map((p) => (
                    <li key={p._id}>
                      <ProductoCargable
                        producto={p}
                        cantidad={enComanda.get(p._id) ?? 0}
                        avisoDosPorUno={conDosPorUno.has(p._id) ? copy.comensal.hoy.promos.dosPorUno : null}
                        agotando={agotando}
                        ocupado={agotar.pendiente}
                        alElegir={() => (agotando ? alternarAgotado(p) : elegir(p))}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      )}

      {/* With nothing to send it stays at the end of the page: stuck, it would only cover products. */}
      {envio(`${vacia ? "" : "sticky bottom-3 z-20"} flex flex-col gap-2 lg:hidden`)}
    </div>
  );
}

function CasillaMedia({ marcada, deshabilitada, alCambiar }: { marcada: boolean; deshabilitada?: boolean; alCambiar: () => void }) {
  return (
    <label className="flex min-h-12 items-center gap-3 font-semibold">
      <input type="checkbox" className="size-5 accent-primary" checked={marcada} disabled={deshabilitada} onChange={alCambiar} />
      <span>{t.cargar.mediaPorcion}</span>
      <span className="text-sm font-normal text-text-muted">{t.cargar.mediaPorcionAyuda}</span>
    </label>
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
  // Every product's variants at once: they are on the device before the connection drops, and the chooser opens at once.
  const grupos = useConsulta(api.comandas.variantes, {})?.find((v) => v.productId === producto._id)?.grupos;
  const plato = grupos === undefined ? undefined : { ...producto, grupos };
  const [seleccion, setSeleccion] = useState<Seleccion>({});
  const [cantidad, setCantidad] = useState(1);
  const [notas, setNotas] = useState("");
  const [media, setMedia] = useState(false);
  const regla = copy.comensal.carta.plato.regla;
  // On a computer it opens at the top of the fixed column: only that column scrolls, never the page.
  const cuadro = useRef<HTMLElement>(null);
  const cargado = plato !== undefined;
  useEffect(() => {
    if (cargado && window.matchMedia(ANCHA).matches) cuadro.current?.parentElement?.scrollTo({ top: 0 });
  }, [producto, cargado]);

  if (plato === undefined) return <p role="status" className="text-text-muted">{t.cargando}</p>;

  const completa = seleccionCompleta(plato.grupos, seleccion);
  const ids = opcionesElegidas(seleccion, plato.grupos);
  const nombres = plato.grupos.flatMap((g) => g.opciones.filter((o) => ids.includes(o._id)).map((o) => o.nombre));

  return (
    <section ref={cuadro} aria-label={plato.nombre} className={`${tarjeta} flex shrink-0 scroll-mt-4 flex-col gap-4 border-2 border-primary lg:order-first`}>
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
      {plato.mediaPorcion && <CasillaMedia marcada={media} alCambiar={() => setMedia((m) => !m)} />}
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
      {/* Always in view, however many options the product has. */}
      <div className="sticky bottom-0 -mx-5 -mb-5 flex gap-3 rounded-b-2xl bg-surface px-5 py-3">
        <button
          type="button"
          className={`${botonPrincipal} flex-1`}
          disabled={!completa || !plato.disponible}
          onClick={() => agregar({ productId: plato._id, nombre: plato.nombre, opciones: ids, variantes: nombres, cantidad, notas, ...(media && plato.mediaPorcion ? { media: true } : {}) })}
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

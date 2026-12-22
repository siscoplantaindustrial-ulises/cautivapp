"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Component, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ConvexError } from "convex/values";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatearPesos } from "@/lib/carta/dinero";
import { CLAVE_TOKENS, guardarToken, leerTokens } from "@/lib/takeaway/almacen";
import { lineasNoDisponibles, totalCarrito } from "@/lib/takeaway/carrito";
import { RUTA_TAKEAWAY, rutaSeguimiento } from "@/lib/takeaway/rutas";
import { etiquetaEstado, franjaEtiqueta } from "@/lib/takeaway/seguimiento";
import { campo, tarjeta } from "@/components/acceso/estilos";
import { Guarda } from "@/components/guarda";
import { Esquinas } from "@/components/ornamentos/esquinas";
import { Grabado } from "@/components/ornamentos/grabado";
import { botonPrincipal } from "@/components/pagina-aviso";
import { EleccionPago, type MedioPago } from "@/components/pagos/eleccion-pago";
import { botonCantidad } from "./estilos";
import { useCarrito } from "./use-carrito";

export function mensajeDeError(error: unknown): string {
  if (error instanceof ConvexError) {
    const data: unknown = error.data;
    if (typeof data === "object" && data !== null) {
      const { message } = data as { message?: unknown };
      if (typeof message === "string" && message !== "") return message;
    }
  }
  return "No pudimos completar la operación. Probá de nuevo en un momento.";
}

/** Swallows a failing prefill (e.g. the account row does not exist yet): the form just stays empty. */
class SinError extends Component<{ children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  render() {
    return this.state.fallo ? null : this.props.children;
  }
}

/** S3: reads the signed-in customer's data once and hands it to the form. */
function Precarga({ onDatos }: { onDatos: (d: { nombre: string; telefono: string | null }) => void }) {
  const yo = useQuery(api.customers.me, {});
  const entregado = useRef(false);
  useEffect(() => {
    if (yo && !entregado.current) {
      entregado.current = true;
      onDatos({ nombre: yo.nombre, telefono: yo.telefono });
    }
  }, [yo, onDatos]);
  return null;
}

/** S2 S3 S4 S5 S13: cart review, contact data, pickup choice and confirmation. */
export function Checkout({ zona }: { zona: string }) {
  const router = useRouter();
  const { carrito, cambiarCantidad, quitar, vaciar } = useCarrito();
  const estado = useQuery(api.takeaway.estado, {});
  const cartaViva = useQuery(api.cartaPublica.carta, {});
  const confirmar = useMutation(api.takeaway.confirmar);
  const pagoDisponible = useQuery(api.pagosOnline.disponible, {}) === true;
  const { isAuthenticated } = useConvexAuth();

  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [redSocial, setRedSocial] = useState("");
  const [retiro, setRetiro] = useState("ya"); // "ya" or the franja timestamp
  const [pago, setPago] = useState<MedioPago>("al_retirar");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Fills only fields the customer has not typed in yet.
  const precargar = useCallback((d: { nombre: string; telefono: string | null }) => {
    setNombre((n) => (n === "" ? d.nombre : n));
    setTelefono((t) => (t === "" ? (d.telefono ?? "") : t));
  }, []);

  const vivo =
    cartaViva === undefined
      ? null
      : new Map(cartaViva.flatMap((c) => c.productos.map((p) => [p._id as string, p.disponible] as const)));
  const agotadas = vivo === null ? [] : lineasNoDisponibles(carrito, vivo);
  const cerrado = estado !== undefined && (!estado.abierto || estado.pausado);
  const franjaValida = retiro === "ya" || (estado?.franjas.includes(Number(retiro)) ?? false);
  const online = pagoDisponible && pago === "online";
  const puede =
    estado !== undefined && !cerrado && carrito.length > 0 && agotadas.length === 0 && franjaValida && !enviando;

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!puede) return;
    setEnviando(true);
    setError(null);
    try {
      const { token } = await confirmar({
        items: carrito.map((l) => ({
          productId: l.productId as Id<"products">,
          opciones: l.opciones as Id<"modifierOptions">[],
          cantidad: l.cantidad,
          ...(l.notas === "" ? {} : { notas: l.notas }),
        })),
        nombre,
        ...(telefono.trim() === "" ? {} : { telefono }),
        ...(redSocial.trim() === "" ? {} : { redSocial }),
        ...(pagoDisponible ? { pago } : {}),
        retiro: retiro === "ya" ? { tipo: "lo_antes_posible" } : { tipo: "franja", en: Number(retiro) },
      });
      try {
        window.localStorage.setItem(CLAVE_TOKENS, guardarToken(window.localStorage.getItem(CLAVE_TOKENS), token));
      } catch {
        // The link is still in the URL we navigate to.
      }
      vaciar();
      router.push(rutaSeguimiento(token));
    } catch (err) {
      setError(mensajeDeError(err));
      setEnviando(false);
    }
  }

  return (
    <div data-ancho={carrito.length > 0 ? "" : undefined} className="flex flex-col gap-8">
      {isAuthenticated && (
        <SinError>
          <Precarga onDatos={precargar} />
        </SinError>
      )}
      <h1 className="cartel text-5xl">Tu pedido</h1>

      {estado !== undefined && cerrado && (
        <p role="status" className="rounded-xl bg-accent px-3 py-2 font-semibold text-on-accent">
          {estado.pausado
            ? "Take away en pausa por el momento. Probá de nuevo en un rato."
            : "Take away cerrado por ahora. Volvé a intentar en el horario de atención."}
        </p>
      )}

      {carrito.length === 0 ? (
        <div className={`${tarjeta} relative flex flex-col items-start gap-4 overflow-hidden pb-20`}>
          <Grabado variante="rancho" className="absolute inset-x-0 bottom-0 opacity-25" />
          <p className="cartel relative text-2xl">Todavía no pediste nada</p>
          <p className="relative font-serif text-lg text-text-muted italic">Elegí algo de la carta de take away y agregalo al pedido.</p>
          <Link href={RUTA_TAKEAWAY} className={`${botonPrincipal} relative`}>
            Ver la carta
            <span aria-hidden="true">→</span>
          </Link>
        </div>
      ) : (
        // On a computer: what was ordered on the left; data, pickup and total on the right.
        <form onSubmit={enviar} className="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:items-start lg:gap-12">
          <ul className="flex flex-col gap-3 lg:sticky lg:top-4">
            {carrito.map((l) => {
              const agotada = agotadas.includes(l);
              return (
                <li key={l.id} className={`${tarjeta} flex flex-col gap-3 p-4`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-display text-xl leading-tight">{l.nombre}</p>
                    <p className="cifras font-sans font-bold text-primary">{formatearPesos(l.precioUnitario * l.cantidad)}</p>
                  </div>
                  {l.variantes.length > 0 && <p className="text-sm text-text-muted">{l.variantes.join(" · ")}</p>}
                  {l.notas !== "" && <p className="text-sm text-text-muted">Nota: {l.notas}</p>}
                  {agotada && (
                    <p role="alert" className="rounded-xl bg-danger px-3 py-2 text-sm font-semibold text-bg">
                      “{l.nombre}” está agotado. Quitalo para poder confirmar.
                    </p>
                  )}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-label={`Menos ${l.nombre}`}
                      onClick={() => cambiarCantidad(l.id, l.cantidad - 1)}
                      className={botonCantidad}
                    >
                      −
                    </button>
                    <span className="cifras w-8 text-center font-bold">{l.cantidad}</span>
                    <button
                      type="button"
                      aria-label={`Más ${l.nombre}`}
                      onClick={() => cambiarCantidad(l.id, l.cantidad + 1)}
                      className={botonCantidad}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => quitar(l.id)}
                      className="ml-auto min-h-11 px-3 font-semibold text-danger underline underline-offset-4"
                    >
                      Quitar
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex flex-col gap-8">
            <fieldset className="flex flex-col gap-4">
              <legend className="cartel mb-2 text-2xl">Tus datos</legend>
              <label className="flex flex-col gap-2">
                <span className="font-semibold">Nombre</span>
                <input
                  required
                  autoComplete="name"
                  minLength={2}
                  maxLength={60}
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className={campo}
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="font-semibold">
                  Teléfono <span className="font-normal text-text-muted">(opcional)</span>
                </span>
                <input
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="Ej.: 11 2345 6789"
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  className={campo}
                />
              </label>
              <label className="flex flex-col gap-2">
                <span className="font-semibold">
                  Usuario de Instagram o Facebook <span className="font-normal text-text-muted">(opcional)</span>
                </span>
                <input
                  autoComplete="off"
                  autoCapitalize="none"
                  maxLength={100}
                  placeholder="Ej.: @lacautiva"
                  value={redSocial}
                  onChange={(e) => setRedSocial(e.target.value)}
                  className={campo}
                />
              </label>
              <p className="text-sm text-text-muted">Dejanos al menos uno si querés que podamos contactarte por tu pedido.</p>
            </fieldset>

            <label className="flex flex-col gap-2">
              <span className="cartel text-2xl">Retiro</span>
              <select value={retiro} onChange={(e) => setRetiro(e.target.value)} className={campo}>
                <option value="ya">
                  Lo antes posible{estado !== undefined && ` (~${estado.preparacionMinutos} min)`}
                </option>
                {estado?.franjas.map((f) => (
                  <option key={f} value={f}>
                    {franjaEtiqueta(f, zona)}
                  </option>
                ))}
              </select>
            </label>

            {pagoDisponible && <EleccionPago valor={pago} onCambio={setPago} />}

            <Guarda />

            {/* Ticket: kraft paper, corner flourishes and dashed separators. */}
            <div className="kraft relative flex flex-col gap-3 p-6">
              <Esquinas />
              <p className="rotulo text-center">{online ? "Total a pagar online" : "Total a pagar al retirar"}</p>
              <p className="cifras border-y border-dashed border-ornament/70 py-3 text-center font-sans text-4xl font-bold text-primary">
                {formatearPesos(totalCarrito(carrito))}
              </p>
              <p className="text-center font-serif text-base text-text-muted italic">
                {online
                  ? "Te llevamos a Mercado Pago para pagar. El pedido entra a la cocina cuando se aprueba el pago."
                  : "Pagás al retirar, en el local."}
              </p>
          </div>

          {error !== null && (
            <p role="alert" className="rounded-xl bg-danger px-3 py-2 font-semibold text-bg">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!puede}
            className={`${botonPrincipal} min-h-14 text-lg`}
          >
            {enviando ? "Confirmando…" : online ? "Confirmar y pagar" : "Confirmar pedido"}
            {!enviando && <span aria-hidden="true">→</span>}
          </button>
          </div>
        </form>
      )}

      <PedidosGuardados />
    </div>
  );
}

function PedidoGuardado({ token, indice }: { token: string; indice: number }) {
  const s = useQuery(api.takeaway.seguimiento, { token });
  if (s === null) return null;
  return (
    <li className="py-1">
      <Link href={rutaSeguimiento(token)} className="papel flex min-h-12 items-center justify-between gap-3 px-4 py-2">
        <span className="font-semibold">Pedido {indice + 1}</span>
        <span className="text-sm text-text-muted">{s === undefined ? "…" : etiquetaEstado(s.estado)}</span>
      </Link>
    </li>
  );
}

/** S6: the links saved in this browser (last 10). */
function PedidosGuardados() {
  const crudo = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return window.localStorage.getItem(CLAVE_TOKENS);
      } catch {
        return null;
      }
    },
    () => null,
  );
  const tokens = useMemo(() => leerTokens(crudo), [crudo]);
  if (tokens.length === 0) return null;
  return (
    <section aria-labelledby="titulo-guardados" className="flex flex-col gap-3">
      <h2 id="titulo-guardados" className="cartel text-3xl">
        Tus pedidos
      </h2>
      <ul>
        {tokens.map((t, i) => (
          <PedidoGuardado key={t} token={t} indice={i} />
        ))}
      </ul>
    </section>
  );
}

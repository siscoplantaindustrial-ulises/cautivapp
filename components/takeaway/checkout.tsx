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
import { EleccionPago, type MedioPago } from "@/components/pagos/eleccion-pago";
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

const campo = "min-h-11 rounded-md border border-rule bg-surface px-3";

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
        telefono,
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
    <div className="flex flex-col gap-8">
      {isAuthenticated && (
        <SinError>
          <Precarga onDatos={precargar} />
        </SinError>
      )}
      <h1 className="cartel text-5xl">Tu pedido</h1>

      {estado !== undefined && cerrado && (
        <p role="status" className="rounded-md bg-danger px-3 py-2 font-semibold text-bg">
          {estado.pausado
            ? "Take away en pausa por el momento. Probá de nuevo en un rato."
            : "Take away cerrado por ahora. Volvé a intentar en el horario de atención."}
        </p>
      )}

      {carrito.length === 0 ? (
        <div className="flex flex-col items-start gap-4 rounded-lg border border-rule bg-surface p-5">
          <p className="cartel text-2xl">Todavía no pediste nada</p>
          <p className="text-text-muted">Elegí algo de la carta de take away y agregalo al pedido.</p>
          <Link href={RUTA_TAKEAWAY} className="flex min-h-11 items-center rounded-md bg-primary px-4 font-semibold text-on-primary">
            Ver la carta
          </Link>
        </div>
      ) : (
        <form onSubmit={enviar} className="flex flex-col gap-8">
          <ul className="flex flex-col gap-1">
            {carrito.map((l) => {
              const agotada = agotadas.includes(l);
              return (
                <li key={l.id} className="flex flex-col gap-3 border-b border-rule py-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-semibold">{l.nombre}</p>
                    <p className="cifras font-bold">{formatearPesos(l.precioUnitario * l.cantidad)}</p>
                  </div>
                  {l.variantes.length > 0 && <p className="text-sm text-text-muted">{l.variantes.join(" · ")}</p>}
                  {l.notas !== "" && <p className="text-sm text-text-muted">Nota: {l.notas}</p>}
                  {agotada && (
                    <p role="alert" className="rounded-md bg-danger px-3 py-2 text-sm font-semibold text-bg">
                      “{l.nombre}” está agotado. Quitalo para poder confirmar.
                    </p>
                  )}
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      aria-label={`Menos ${l.nombre}`}
                      onClick={() => cambiarCantidad(l.id, l.cantidad - 1)}
                      className="size-11 rounded-md border border-rule font-bold"
                    >
                      −
                    </button>
                    <span className="cifras w-8 text-center font-bold">{l.cantidad}</span>
                    <button
                      type="button"
                      aria-label={`Más ${l.nombre}`}
                      onClick={() => cambiarCantidad(l.id, l.cantidad + 1)}
                      className="size-11 rounded-md border border-rule font-bold"
                    >
                      +
                    </button>
                    <button
                      type="button"
                      onClick={() => quitar(l.id)}
                      className="ml-auto min-h-11 px-3 font-semibold underline underline-offset-4"
                    >
                      Quitar
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-2 text-xl font-bold">Tus datos</legend>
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
              <span className="font-semibold">Teléfono</span>
              <input
                required
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                placeholder="Ej.: 11 2345 6789"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                className={campo}
              />
            </label>
          </fieldset>

          <label className="flex flex-col gap-2">
            <span className="text-xl font-bold">Retiro</span>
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

          <div className="flex flex-col gap-2 rounded-lg border border-rule bg-surface p-5">
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-semibold">{online ? "Total a pagar online" : "Total a pagar al retirar"}</span>
              <span className="cifras text-2xl font-bold">{formatearPesos(totalCarrito(carrito))}</span>
            </p>
            <p className="text-sm text-text-muted">
              {online
                ? "Te llevamos a Mercado Pago para pagar. El pedido entra a la cocina cuando se aprueba el pago."
                : "Pagás al retirar, en el local."}
            </p>
          </div>

          {error !== null && (
            <p role="alert" className="rounded-md bg-danger px-3 py-2 font-semibold text-bg">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!puede}
            className="min-h-14 rounded-md bg-primary px-4 text-lg font-bold text-on-primary disabled:opacity-50"
          >
            {enviando ? "Confirmando…" : online ? "Confirmar y pagar" : "Confirmar pedido"}
          </button>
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
    <li>
      <Link href={rutaSeguimiento(token)} className="flex min-h-11 items-center justify-between gap-3 border-b border-rule py-2">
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
      <h2 id="titulo-guardados" className="cartel border-b-2 border-primary pb-1 text-3xl">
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

"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useId, useState } from "react";
import { api } from "@/convex/_generated/api";
import { campo } from "@/components/acceso/estilos";
import { formatearPesos } from "@/lib/carta/dinero";
import { armarPedido, cantidadMaxima, horarioTexto } from "@/lib/viandas/viandas";
import { EleccionPago, type MedioPago } from "@/components/pagos/eleccion-pago";
import { mensajeDeError } from "./error";

type Dia = FunctionReturnType<typeof api.viandas.menus>[number];
type Plato = Dia["platos"][number];

/** S3 S7 S13: order form of one plato (guarnición, cantidad, teléfono when the profile has none). */
export function FormPedido({ dia, plato, telefonoPerfil }: { dia: Dia; plato: Plato; telefonoPerfil: string | null }) {
  const pedir = useMutation(api.viandas.pedir);
  const pagoDisponible = useQuery(api.pagosOnline.disponible, {}) === true;
  const [pago, setPago] = useState<MedioPago>("al_retirar");
  const nombre = useId();
  const [guarnicion, setGuarnicion] = useState("");
  const [cantidad, setCantidad] = useState(1);
  const [telefono, setTelefono] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState(false);
  const [enviando, setEnviando] = useState(false);

  const maxima = cantidadMaxima(plato.disponibles);
  const necesitaTelefono = telefonoPerfil === null || telefonoPerfil.trim() === "";
  const online = pagoDisponible && pago === "online";
  const bloqueado = !dia.abierto || plato.disponibles === 0;
  const puede =
    !bloqueado &&
    !enviando &&
    (plato.guarniciones.length === 0 || guarnicion !== "") &&
    Number.isInteger(cantidad) &&
    cantidad >= 1 &&
    cantidad <= maxima &&
    (!necesitaTelefono || telefono.trim() !== "");

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!puede) return;
    setEnviando(true);
    setError(null);
    setHecho(false);
    try {
      await pedir({
        ...armarPedido({
          platoId: plato._id,
          guarnicion,
          cantidad,
          telefono: necesitaTelefono ? telefono : "",
        }),
        ...(pagoDisponible ? { pago } : {}),
      });
      setHecho(true);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setEnviando(false);
    }
  }

  if (bloqueado) {
    return (
      <p role="status" className="font-semibold text-danger">
        {dia.abierto ? "Agotado" : "Ya cerraron los pedidos para este día."}
      </p>
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      {plato.guarniciones.length > 0 && (
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 font-semibold">Guarnición</legend>
          {plato.guarniciones.map((g) => (
            <label key={g} className="flex min-h-11 items-center gap-3">
              <input
                type="radio"
                name={`${nombre}-guarnicion`}
                value={g}
                checked={guarnicion === g}
                onChange={() => setGuarnicion(g)}
              />
              {g}
            </label>
          ))}
        </fieldset>
      )}
      <label className="flex flex-col gap-1 font-semibold">
        Cantidad
        <input
          type="number"
          min={1}
          max={maxima}
          step={1}
          inputMode="numeric"
          value={cantidad}
          onChange={(e) => setCantidad(Number(e.target.value))}
          className={campo}
        />
      </label>
      {necesitaTelefono && (
        <label className="flex flex-col gap-1 font-semibold">
          Teléfono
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
      )}
      {pagoDisponible && <EleccionPago valor={pago} onCambio={setPago} />}
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-semibold">Total</span>
        <span className="cifras text-xl font-bold">{formatearPesos(plato.precio * Math.max(cantidad, 0))}</span>
      </p>
      <p className="text-sm text-text-muted">
        {horarioTexto(dia)}.{" "}
        {online
          ? "Te llevamos a Mercado Pago para pagar. La vianda se confirma cuando se aprueba el pago."
          : "Pago al retirar, en el local."}
      </p>
      {error !== null && (
        <p role="alert" className="rounded-md bg-danger px-3 py-2 font-semibold text-bg">
          {error}
        </p>
      )}
      {hecho && (
        <p role="status" className="rounded-md border border-primary px-3 py-2 font-semibold">
          {online
            ? "¡Listo! Tu vianda espera el pago. La ves abajo en Mis viandas para pagarla."
            : "¡Listo! Tu vianda está confirmada. La ves abajo en Mis viandas."}
        </p>
      )}
      <button
        type="submit"
        disabled={!puede}
        className="min-h-12 rounded-md bg-primary px-4 font-bold text-on-primary disabled:opacity-50"
      >
        {enviando ? "Confirmando…" : "Confirmar vianda"}
      </button>
    </form>
  );
}

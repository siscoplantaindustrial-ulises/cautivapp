"use client";

import Link from "next/link";
import { useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { botonPrincipal, tarjeta } from "@/components/acceso/estilos";
import { RUTA_INGRESO } from "@/lib/acceso/clerk";
import { formatearPesos } from "@/lib/carta/dinero";
import { useAhora } from "@/lib/viandas/ahora";
import { diaRotulo } from "@/lib/viandas/viandas";
import { Limite } from "./error";
import { FormPedido } from "./form-pedido";
import { MisViandas } from "./mis-viandas";

type Dia = FunctionReturnType<typeof api.viandas.menus>[number];
type Plato = Dia["platos"][number];

/** S3 S6 S7 S13: today's and tomorrow's viandas, the order form and "Mis viandas". */
export function Viandas({ zona }: { zona: string }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const menus = useQuery(api.viandas.menus, {});
  const ahora = useAhora();
  const [elegido, setElegido] = useState<string | null>(null);

  const dia = menus?.find((m) => m.fecha === elegido) ?? menus?.[0];

  return (
    <div className="flex flex-col gap-8">
      <h1 className="cartel text-5xl">Viandas</h1>

      {menus === undefined || isLoading ? (
        <p role="status" className="text-text-muted">
          Cargando…
        </p>
      ) : menus.length === 0 ? (
        <p className={`${tarjeta} text-text-muted`}>Todavía no hay viandas cargadas para hoy ni para mañana.</p>
      ) : (
        <>
          <div role="tablist" aria-label="Día" className="flex gap-2">
            {menus.map((m) => (
              <button
                key={m.fecha}
                type="button"
                role="tab"
                aria-selected={m.fecha === dia?.fecha}
                onClick={() => setElegido(m.fecha)}
                className={`min-h-11 flex-1 rounded-md border px-3 font-semibold ${
                  m.fecha === dia?.fecha ? "border-primary bg-primary text-on-primary" : "border-rule"
                }`}
              >
                {(ahora === null ? null : diaRotulo(m.fecha, ahora, zona)) ?? m.etiqueta}
                <span className="block text-sm font-normal">{m.etiqueta}</span>
              </button>
            ))}
          </div>
          {dia !== undefined && <DiaMenu key={dia.fecha} dia={dia} autenticado={isAuthenticated} />}
        </>
      )}

      {isAuthenticated && (
        <Limite fallback={null}>
          <MisViandas />
        </Limite>
      )}
    </div>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <p className={`${tarjeta} flex flex-col items-start gap-3`}>{children}</p>;
}

function DiaMenu({ dia, autenticado }: { dia: Dia; autenticado: boolean }) {
  return (
    <section aria-label={dia.etiqueta} className="flex flex-col gap-4">
      <p className="text-text-muted">
        {dia.abierto ? `Pedí hasta las ${dia.cierre}.` : "Ya cerraron los pedidos para este día."}
      </p>
      {autenticado ? (
        <Limite fallback={<AvisoCuenta />}>
          <PlatosConCuenta dia={dia} />
        </Limite>
      ) : (
        <>
          <Aviso>
            <span>Para pedir una vianda necesitás una cuenta.</span>
            <Link href={RUTA_INGRESO} className={botonPrincipal}>
              Ingresar
            </Link>
          </Aviso>
          <ul className="flex flex-col gap-4">
            {dia.platos.map((p) => (
              <li key={p._id} className={`${tarjeta} flex flex-col gap-1`}>
                <Cabecera plato={p} />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function AvisoCuenta() {
  return (
    <Aviso>
      <span>Para pedir una vianda tenés que registrarte en tu cuenta.</span>
      <Link href="/cuenta" className={botonPrincipal}>
        Ir a Mi cuenta
      </Link>
    </Aviso>
  );
}

function PlatosConCuenta({ dia }: { dia: Dia }) {
  const yo = useQuery(api.customers.me, {});
  if (yo === undefined) {
    return (
      <p role="status" className="text-text-muted">
        Cargando…
      </p>
    );
  }
  if (yo === null) return <AvisoCuenta />;
  return (
    <ul className="flex flex-col gap-4">
      {dia.platos.map((p) => (
        <li key={p._id} className={`${tarjeta} flex flex-col gap-3`}>
          <Cabecera plato={p} />
          <FormPedido dia={dia} plato={p} telefonoPerfil={yo.telefono} />
        </li>
      ))}
    </ul>
  );
}

function Cabecera({ plato }: { plato: Plato }) {
  return (
    <>
      <p className="flex items-baseline justify-between gap-3">
        <span className="text-lg font-bold">{plato.nombre}</span>
        <span className="cifras font-bold">{formatearPesos(plato.precio)}</span>
      </p>
      {plato.descripcion !== undefined && <p className="text-sm text-text-muted">{plato.descripcion}</p>}
      <p className="text-sm text-text-muted">{plato.disponibles > 0 ? `Quedan ${plato.disponibles}` : "Agotado"}</p>
    </>
  );
}

"use client";

import Link from "next/link";
import { useConvexAuth, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { botonPrincipal, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Grabado } from "@/components/ornamentos/grabado";
import { Portada } from "@/components/portada";
import { RUTA_INGRESO } from "@/lib/acceso/clerk";
import { formatearPesos } from "@/lib/carta/dinero";
import { useAhora } from "@/lib/viandas/ahora";
import { diaRotulo, horarioTexto } from "@/lib/viandas/viandas";
import type { ConfigRecibo } from "@/lib/recibos/pdf";
import { Limite } from "./error";
import { FormPedido } from "./form-pedido";
import { MisViandas } from "./mis-viandas";

type Dia = FunctionReturnType<typeof api.viandas.menus>[number];
type Plato = Dia["platos"][number];

/** S3 S6 S7 S13: today's and tomorrow's viandas, the order form and "Mis viandas". */
export function Viandas({ zona, foto, recibo }: { zona: string; foto?: string; recibo: ConfigRecibo }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const menus = useQuery(api.viandas.menus, {});
  const ahora = useAhora();
  const [elegido, setElegido] = useState<string | null>(null);

  const dia = menus?.find((m) => m.fecha === elegido) ?? menus?.[0];

  return (
    <div data-ancho className="flex flex-col gap-8">
      <Portada foto={foto} titulo="Viandas" nivel={1} />

      {menus === undefined || isLoading ? (
        <p role="status" className="text-text-muted">
          Cargando…
        </p>
      ) : menus.length === 0 ? (
        <div className={`${tarjeta} relative overflow-hidden pb-20`}>
          <Grabado variante="rancho" className="absolute inset-x-0 bottom-0 opacity-25" />
          <p className="relative font-serif text-lg text-text-muted italic">Todavía no hay viandas cargadas para hoy ni para mañana.</p>
        </div>
      ) : (
        <>
          <div role="tablist" aria-label="Día" className="flex gap-2 lg:max-w-xl">
            {menus.map((m) => (
              <button
                key={m.fecha}
                type="button"
                role="tab"
                aria-selected={m.fecha === dia?.fecha}
                onClick={() => setElegido(m.fecha)}
                className={`min-h-12 flex-1 rounded-full border px-4 font-sans font-semibold transition ${
                  m.fecha === dia?.fecha ? "border-on-seleccion bg-seleccion text-on-seleccion shadow-md" : "border-rule bg-surface text-text"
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
          <MisViandas recibo={recibo} />
        </Limite>
      )}
    </div>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <div className={`${tarjeta} flex flex-col items-start gap-3`}>{children}</div>;
}

function DiaMenu({ dia, autenticado }: { dia: Dia; autenticado: boolean }) {
  return (
    <section aria-label={dia.etiqueta} className="flex flex-col gap-4">
      <p className="font-serif text-lg text-text-muted italic">
        {horarioTexto(dia)}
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
              <span aria-hidden="true">→</span>
            </Link>
          </Aviso>
          <ul className="flex flex-col gap-4 lg:grid lg:grid-cols-2 xl:grid-cols-3">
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
        <span aria-hidden="true">→</span>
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
    <ul className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start xl:grid-cols-3">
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
        <span className="cartel text-2xl">{plato.nombre}</span>
        <span className="cifras font-sans font-bold text-primary">{formatearPesos(plato.precio)}</span>
      </p>
      {plato.descripcion !== undefined && (
        <p className="font-serif text-lg leading-snug text-text-muted italic">{plato.descripcion}</p>
      )}
      <p className="self-start">
        <span className={plato.disponibles > 0 ? insigniaAcento : insignia}>
          {plato.disponibles > 0 ? `Quedan ${plato.disponibles}` : "Agotado"}
        </span>
      </p>
    </>
  );
}

"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { SinAcceso } from "@/components/acceso/sin-acceso";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, insignia, insigniaAcento, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { EstadoPromo } from "@/convex/_lib/promos";
import { accionesDeEstado, agruparPorEstado, sePuedeEditar } from "@/lib/promos-panel/formulario";
import { etiquetaDias, etiquetaValorPromo, usosTexto } from "@/lib/promos-panel/etiquetas";
import { FormularioPromo } from "./formulario-promo";

type Textos = BarCopy["promosPanel"];
export type PromoFila = FunctionReturnType<typeof api.promos.listar>[number];

const rellenar = (plantilla: string, valores: Record<string, string | number>) =>
  Object.entries(valores).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), plantilla);

/** `/panel/promos`: promos por estado, alta y edición con vista previa, y cambios de estado (`promos.manage`). */
export function PantallaPromos({ textos: t, mensajes, sinAcceso }: { textos: Textos; mensajes: MensajesApi; sinAcceso: BarCopy["acceso"]["sinAcceso"] }) {
  const permisos = useAcceso()?.permisos ?? [];
  const [editando, setEditando] = useState<PromoFila | "nueva" | null>(null);
  if (!permisos.includes("promos.manage")) {
    return <SinAcceso titulo={sinAcceso.titulo} texto={t.sinAcceso} enlace={{ href: "/", label: sinAcceso.volver }} />;
  }
  return (
    <div className="flex max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <h1 className="cartel text-4xl">{t.titulo}</h1>
      {editando === null ? (
        <Lista t={t} mensajes={mensajes} onNueva={() => setEditando("nueva")} onEditar={setEditando} />
      ) : (
        <FormularioPromo
          key={editando === "nueva" ? "nueva" : editando.id}
          promo={editando === "nueva" ? null : editando}
          t={t}
          mensajes={mensajes}
          verCarta={permisos.includes("products.read")}
          onTerminar={() => setEditando(null)}
        />
      )}
    </div>
  );
}

function Lista({ t, mensajes, onNueva, onEditar }: { t: Textos; mensajes: MensajesApi; onNueva: () => void; onEditar: (p: PromoFila) => void }) {
  const promos = useQuery(api.promos.listar, {});
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm text-text-muted">{t.intro}</p>
      <div>
        <button type="button" className={botonPrincipal} onClick={onNueva}>
          {t.nueva}
        </button>
      </div>
      {promos === undefined ? (
        <p role="status" className="text-text-muted">
          {t.cargando}
        </p>
      ) : promos.length === 0 ? (
        <p role="status" className="text-text-muted">
          {t.vacio}
        </p>
      ) : (
        agruparPorEstado(promos)
          .filter((g) => g.promos.length > 0)
          .map((g) => (
            <section key={g.estado} aria-labelledby={`promos-${g.estado}`} className="flex flex-col gap-3">
              <h2 id={`promos-${g.estado}`} className="text-2xl font-bold">
                {t.estados[g.estado]} <span className="text-base font-semibold text-text-muted">({g.promos.length})</span>
              </h2>
              <ul className="flex flex-col gap-4">
                {g.promos.map((p) => (
                  <FilaPromo key={p.id} p={p} t={t} mensajes={mensajes} onEditar={onEditar} />
                ))}
              </ul>
            </section>
          ))
      )}
    </div>
  );
}

function FilaPromo({ p, t, mensajes, onEditar }: { p: PromoFila; t: Textos; mensajes: MensajesApi; onEditar: (p: PromoFila) => void }) {
  const cambiarEstado = useMutation(api.promos.cambiarEstado);
  const accion = useAccion(mensajes);
  const eliminar = useMutation(api.promos.eliminar);
  const [confirmando, setConfirmando] = useState<Confirmacion>(null);
  const cubre =
    p.alcance === "cuenta"
      ? t.cubre.cuenta
      : p.alcance === "producto"
        ? rellenar(t.cubre.productos, { n: p.productIds.length })
        : rellenar(t.cubre.categorias, { n: p.categoryIds.length });
  return (
    <li className={`${tarjeta} flex min-w-0 flex-col gap-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="cartel min-w-0 text-xl [overflow-wrap:anywhere]">{p.nombre}</p>
        <span className={p.estado === "activa" ? insigniaAcento : insignia}>{t.estados[p.estado]}</span>
      </div>
      <p className="font-sans text-xl font-bold tabular-nums">
        {/* promo-libre: placeholder until T2 adds the real "Libre" copy and form. */}
        {p.tipo === "libre" ? `Libre · ${etiquetaValorPromo("monto", p.valor)} por persona` : `${t.tipos[p.tipo]} · ${etiquetaValorPromo(p.tipo, p.valor)}`}
      </p>
      <dl className="grid gap-1 text-sm break-words text-text-muted">
        <div>{cubre}</div>
        <div>{rellenar(t.vigencia, { desde: p.vigenciaDesde, hasta: p.vigenciaHasta })}</div>
        <div>
          {etiquetaDias(p.dias, t.dias)} · {rellenar(t.horario, { desde: p.horaDesde, hasta: p.horaHasta })}
        </div>
        <div data-testid="usos-promo">{usosTexto(p.usosUsados, p.limiteUsos, t.usosConTope, t.usosSinTope)}</div>
      </dl>
      <AccionesPromo
        estado={p.estado as EstadoPromo}
        t={t}
        pendiente={accion.pendiente}
        confirmando={confirmando}
        onPedir={setConfirmando}
        onPausarReanudar={(destino, a) => accion.correr(() => cambiarEstado({ promoId: p.id, estado: destino }), t.hecho[a])}
        onVencer={async () => {
          if (await accion.correr(() => cambiarEstado({ promoId: p.id, estado: "vencida" }), t.hecho.vencer)) setConfirmando(null);
        }}
        onBorrar={async () => {
          if (await accion.correr(() => eliminar({ promoId: p.id }), t.hecho.borrar)) setConfirmando(null);
        }}
        onEditar={() => onEditar(p)}
      />
      <Avisos error={accion.error} hecho={accion.hecho} />
    </li>
  );
}

export type Confirmacion = "vencer" | "borrar" | null;

/**
 * Acciones de una promo: pausar, reanudar, dar por vencida y editar según el estado (S11), y borrar en todos (S14). Vencer y
 * borrar piden confirmación. No hay "activar": guardar la promo ya la activa (L10).
 */
export function AccionesPromo({
  estado,
  t,
  pendiente,
  confirmando,
  onPedir,
  onPausarReanudar,
  onVencer,
  onBorrar,
  onEditar,
}: {
  estado: EstadoPromo;
  t: Textos;
  pendiente: boolean;
  confirmando: Confirmacion;
  onPedir: (c: Confirmacion) => void;
  onPausarReanudar: (destino: EstadoPromo, accion: "pausar" | "reanudar") => void;
  onVencer: () => void;
  onBorrar: () => void;
  onEditar: () => void;
}) {
  if (confirmando !== null) {
    const borrar = confirmando === "borrar";
    return (
      <div className="flex flex-col gap-3">
        <p className="font-semibold">{borrar ? t.acciones.confirmarBorrar : t.acciones.confirmarVencer}</p>
        <div className="flex flex-wrap gap-3">
          <button type="button" className={botonPeligro} disabled={pendiente} onClick={borrar ? onBorrar : onVencer}>
            {borrar ? t.acciones.siBorrar : t.acciones.si}
          </button>
          <button type="button" className={botonSecundario} onClick={() => onPedir(null)}>
            {t.acciones.volver}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-3">
      {accionesDeEstado(estado).map((a) =>
        a.accion === "vencer" ? (
          <button key={a.accion} type="button" className={botonPeligro} disabled={pendiente} onClick={() => onPedir("vencer")}>
            {t.acciones.vencer}
          </button>
        ) : (
          <button key={a.accion} type="button" className={botonPrincipal} disabled={pendiente} onClick={() => onPausarReanudar(a.destino, a.accion as "pausar" | "reanudar")}>
            {t.acciones[a.accion as "pausar" | "reanudar"]}
          </button>
        ),
      )}
      {sePuedeEditar(estado) && (
        <button type="button" className={botonSecundario} onClick={onEditar}>
          {t.acciones.editar}
        </button>
      )}
      <button type="button" className={botonPeligro} disabled={pendiente} onClick={() => onPedir("borrar")}>
        {t.acciones.borrar}
      </button>
    </div>
  );
}

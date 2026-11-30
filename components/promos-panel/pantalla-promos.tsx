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
  const [venciendo, setVenciendo] = useState(false);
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
        {t.tipos[p.tipo]} · {etiquetaValorPromo(p.tipo, p.valor)}
      </p>
      <dl className="grid gap-1 text-sm break-words text-text-muted">
        <div>{cubre}</div>
        <div>{rellenar(t.vigencia, { desde: p.vigenciaDesde, hasta: p.vigenciaHasta })}</div>
        <div>
          {etiquetaDias(p.dias, t.dias)} · {rellenar(t.horario, { desde: p.horaDesde, hasta: p.horaHasta })}
        </div>
        <div data-testid="usos-promo">{usosTexto(p.usosUsados, p.limiteUsos, t.usosConTope, t.usosSinTope)}</div>
      </dl>
      {venciendo ? (
        <div className="flex flex-col gap-3">
          <p className="font-semibold">{t.acciones.confirmarVencer}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={async () => {
                if (await accion.correr(() => cambiarEstado({ promoId: p.id, estado: "vencida" }), t.hecho.vencer)) setVenciendo(false);
              }}
            >
              {t.acciones.si}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setVenciendo(false)}>
              {t.acciones.volver}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {accionesDeEstado(p.estado as EstadoPromo).map((a) =>
            a.accion === "vencer" ? (
              <button key={a.accion} type="button" className={botonPeligro} disabled={accion.pendiente} onClick={() => setVenciendo(true)}>
                {t.acciones.vencer}
              </button>
            ) : (
              <button
                key={a.accion}
                type="button"
                className={botonPrincipal}
                disabled={accion.pendiente}
                onClick={() => accion.correr(() => cambiarEstado({ promoId: p.id, estado: a.destino }), t.hecho[a.accion])}
              >
                {t.acciones[a.accion]}
              </button>
            ),
          )}
          {sePuedeEditar(p.estado as EstadoPromo) && (
            <button type="button" className={botonSecundario} onClick={() => onEditar(p)}>
              {t.acciones.editar}
            </button>
          )}
        </div>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </li>
  );
}

"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { TEXTOS_CUENTA as t } from "@/bars/la-cautiva/textos-cuenta";
import { tarjeta } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { Chips } from "@/components/cuenta/chips";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Cuenta } from "@/convex/_lib/cuenta";
import { formatearPesos } from "@/lib/carta/dinero";
import { mensajeDeError } from "@/lib/acceso/errores";
import { itemsAsignables } from "@/lib/cuenta/cuenta";
import { TODOS, conjuntoTrasToque, elegidasDeItem } from "@/lib/mesa-comensal/pedidos";

type Persona = { id: string; nombre: string };

/**
 * S2 S3 S11: who ordered one item. A chip per name (tap = in or out of the set) plus «De todos» (the empty set). The chips
 * wrap, so a table of 10 names stays usable on a phone.
 */
export function SelectorPedido({
  item,
  personas,
  personaIds,
  deshabilitado,
  alElegir,
}: {
  item: string;
  personas: readonly Persona[];
  personaIds: readonly string[];
  deshabilitado: boolean;
  alElegir: (toque: string) => void;
}) {
  return (
    <Chips
      etiqueta={t.pedidos.grupo(item)}
      opciones={[{ id: TODOS, texto: t.pedidos.deTodos }, ...personas.map((p) => ({ id: p.id, texto: p.nombre }))]}
      elegidas={elegidasDeItem(personaIds)}
      alElegir={alElegir}
      deshabilitado={deshabilitado}
    />
  );
}

/** L16 L18: «1 × Gaseosa · pidió Ana»: who ordered it (kept when reassigned), muted and inline; nothing extra when unknown. */
export function LineaPedido({ cantidad, nombre, opciones, pidio }: { cantidad: number; nombre: string; opciones: readonly string[]; pidio?: string }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="font-semibold">
        {cantidad} × {nombre}
        {pidio !== undefined && <span className="font-normal text-text-muted"> · {t.pedidos.pidio(pidio)}</span>}
      </span>
      {opciones.length > 0 && <span className="text-sm text-text-muted">{opciones.join(" · ")}</span>}
    </div>
  );
}

/**
 * pago-por-items T4 (S2 S3 S11): the «Pedidos» section, before the bill: everything ordered and who ordered each thing.
 * One tap sends the item's full new set with the set the screen showed as `esperado`; if somebody else changed it meanwhile
 * the server answers CONFLICT, its message is shown and the live bill refreshes the chips. A paid, partly paid or in-process
 * item shows its people read-only. The name form (`nombres`) sits at the top.
 */
export function PedidosComensal({ qrId, token, cuenta, personas, nombres, erroresApi }: { qrId: string; token: string; cuenta: Cuenta; personas: readonly Persona[]; nombres: React.ReactNode; erroresApi: MensajesApi }) {
  const asignar = useMutation(api.personas.asignarComensalConjunto);
  const [ocupados, setOcupados] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const items = itemsAsignables(cuenta);
  const nombreDe = (id: string) => personas.find((p) => p.id === id)?.nombre ?? "";

  async function elegir(itemId: string, actuales: readonly string[], toque: string) {
    setOcupados((o) => [...o, itemId]);
    setError(null);
    try {
      await asignar({
        qrId,
        token,
        itemId: itemId as Id<"orderItems">,
        personaIds: conjuntoTrasToque(actuales, toque) as Id<"sessionPersons">[],
        esperado: [...actuales] as Id<"sessionPersons">[],
      });
    } catch (e) {
      setError(mensajeDeError(e, erroresApi));
    } finally {
      setOcupados((o) => o.filter((x) => x !== itemId));
    }
  }

  return (
    <section aria-label={t.pedidos.titulo} className={`${tarjeta} flex flex-col gap-4`}>
        <h2 className="cartel text-2xl">{t.pedidos.titulo}</h2>
        {nombres}
        {items.length === 0 ? (
          <p className="font-serif text-lg text-text-muted italic">{t.pedidos.sinItems}</p>
        ) : (
          <>
            <p className="text-sm text-text-muted">{personas.length === 0 ? t.pedidos.sinNombres : t.pedidos.ayuda}</p>
            <Avisos error={error} hecho={null} />
            <ul className="flex flex-col">
              {items.map((i) => (
                <li key={i.itemId} className="flex flex-col gap-2 border-b border-dashed border-rule py-3 last:border-0">
                  <div className="flex items-start justify-between gap-3">
                    <LineaPedido cantidad={i.cantidad} nombre={i.nombre} opciones={i.opciones} pidio={i.pedidoPor} />
                    <span className="cifras shrink-0">{formatearPesos(i.neto)}</span>
                  </div>
                  {i.bloqueado ? (
                    <p className="flex flex-col gap-1 text-sm text-text-muted">
                      <span className="font-semibold text-text">{i.personaIds.length === 0 ? t.pedidos.deTodos : i.personaIds.map(nombreDe).join(", ")}</span>
                      <span>🔒 {t.pedidos.bloqueado}</span>
                    </p>
                  ) : personas.length === 0 ? (
                    <span className="text-sm font-semibold">{t.pedidos.deTodos}</span>
                  ) : (
                    <SelectorPedido item={i.nombre} personas={personas} personaIds={i.personaIds} deshabilitado={ocupados.includes(i.itemId)} alElegir={(toque) => elegir(i.itemId, i.personaIds, toque)} />
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
  );
}

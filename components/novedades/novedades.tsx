"use client";

import { useState } from "react";
import { TEXTOS_NOVEDADES as t, VERSION_NOVEDADES, type Novedad } from "@/bars/la-cautiva/textos-novedades";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPrincipal, tarjeta } from "@/components/acceso/estilos";
import { HojaOpciones } from "@/components/comandas/hoja-opciones";
import { useAlmacenado } from "@/lib/cocina/almacen";

export type PantallaConNovedades = keyof typeof t.pantallas;

export const novedadesPara = (pantalla: PantallaConNovedades, permisos: readonly string[]): readonly Novedad[] =>
  (t.pantallas[pantalla] as readonly Novedad[]).filter((n) => n.permiso === undefined || permisos.includes(n.permiso));

export function ContenidoNovedades({ novedades, alCerrar }: { novedades: readonly Novedad[]; alCerrar: () => void }) {
  return (
    <section className={`${tarjeta} flex flex-col gap-4`}>
      <h2 className="cartel text-2xl">{t.titulo}</h2>
      <ul className="flex flex-col gap-3">
        {novedades.map((n) => (
          <li key={n.titulo} className="flex flex-col border-t border-rule pt-3">
            <span className="font-semibold">{n.titulo}</span>
            <span className="text-sm">{n.texto}</span>
          </li>
        ))}
      </ul>
      <div className="sticky bottom-0 -mx-5 -mb-5 flex rounded-b-2xl bg-surface px-5 py-3">
        <button type="button" className={`${botonPrincipal} flex-1`} onClick={alCerrar}>
          {t.entendido}
        </button>
      </div>
    </section>
  );
}

/** Once per screen and device, only for whoever is signed in. */
export function Novedades({ pantalla }: { pantalla: PantallaConNovedades }) {
  const acceso = useAcceso();
  const [visto, guardar] = useAlmacenado(`novedades.${VERSION_NOVEDADES}.${pantalla}`);
  // Also in memory: if the browser refuses to store it (private mode), it still closes.
  const [cerrado, setCerrado] = useState(false);
  if (acceso === null || cerrado || visto !== null) return null;
  const novedades = novedadesPara(pantalla, acceso.permisos);
  if (novedades.length === 0) return null;
  const cerrar = () => {
    setCerrado(true);
    guardar("1");
  };
  return (
    <HojaOpciones etiqueta={t.titulo} alCerrar={cerrar}>
      <ContenidoNovedades novedades={novedades} alCerrar={cerrar} />
    </HojaOpciones>
  );
}

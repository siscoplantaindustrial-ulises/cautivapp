"use client";

import { useAction, useMutation } from "convex/react";
import type { ChangeEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { botonSecundario } from "@/components/acceso/estilos";
import { rellenar } from "@/lib/acceso/personal";
import { TIPOS_FOTO, validarFoto } from "@/lib/carta/foto";
import { reducirFoto } from "@/lib/carta/reducir-foto";
import type { Producto } from "./tipos";
import { AvisosCarta, useAccionCarta } from "./use-accion-carta";

/** S7: miniatura y subida (URL de subida → POST → asignar). La foto es opcional: la carta anda sin ella. */
export function FotoProducto({ producto, copy }: { producto: Producto; copy: BarCopy }) {
  const t = copy.carta.foto;
  const generarUrl = useMutation(api.fotos.generarUrlSubida);
  const asignar = useAction(api.fotos.asignarFoto);
  const accion = useAccionCarta(copy.erroresApi, copy.carta.sobrescribio);

  async function elegir(e: ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const archivo = input.files?.[0];
    input.value = "";
    if (!archivo) return;
    const mal = validarFoto(archivo);
    if (mal) {
      accion.fallar(mal === "tipo" ? t.tipoInvalido : t.muyGrande);
      return;
    }
    let aSubir: Blob;
    try {
      aSubir = await reducirFoto(archivo);
    } catch {
      accion.fallar(t.noProcesada);
      return;
    }
    await accion.correr(async () => {
      const url = await generarUrl({});
      const respuesta = await fetch(url, { method: "POST", headers: { "Content-Type": aSubir.type || archivo.type }, body: aSubir });
      if (!respuesta.ok) throw new Error("subida");
      const { storageId } = (await respuesta.json()) as { storageId: Id<"_storage"> };
      await asignar({ productId: producto._id, storageId });
    }, t.hecho);
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      {producto.fotoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- URL firmada de Convex Storage, sin dominio fijo para next/image
        <img
          src={producto.fotoUrl}
          alt={rellenar(t.alt, { nombre: producto.nombre })}
          width={80}
          height={80}
          className="size-20 shrink-0 rounded-md border border-rule object-cover"
        />
      ) : (
        <div className="flex size-20 items-center justify-center rounded-md border border-dashed border-rule text-center text-xs text-text-muted">
          {t.sinFoto}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <label className={`${botonSecundario} cursor-pointer ${accion.pendiente ? "opacity-50" : ""}`}>
          {producto.fotoUrl ? t.cambiar : t.subir}
          <input type="file" accept={TIPOS_FOTO.join(",")} className="sr-only" disabled={accion.pendiente} onChange={elegir} />
        </label>
        {accion.pendiente && <p role="status">{t.subiendo}</p>}
        <AvisosCarta error={accion.error} hecho={accion.hecho} aviso={null} />
      </div>
    </div>
  );
}

"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { rellenar } from "@/lib/acceso/personal";
import { botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "./estilos";
import { contarPermisosVisibles } from "@/lib/acceso/permisos-visibles";
import { SelectorPermisos } from "./selector-permisos";
import { Avisos, useAccion } from "./use-accion";

type Textos = BarCopy["roles"];
type Rol = NonNullable<ReturnType<typeof useRoles>>[number];

function useRoles() {
  return useQuery(api.roles.list);
}

/** Panel > Roles: lista, alta y edición. El Dueño es de sistema: solo lectura. */
export function PantallaRoles({ textos, copy }: { textos: Textos; copy: BarCopy }) {
  const roles = useRoles();
  return (
    <>
      <header>
        <h1 className="cartel text-4xl">{textos.titulo}</h1>
        <p className="text-text-muted">{textos.intro}</p>
      </header>
      <Crear textos={textos} copy={copy} />
      {roles === undefined ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : (
        <ul className="flex flex-col border-t border-rule">
          {roles.map((rol) => (
            <FilaRol key={rol.roleId} rol={rol} textos={textos} copy={copy} />
          ))}
        </ul>
      )}
    </>
  );
}

function Crear({ textos, copy }: { textos: Textos; copy: BarCopy }) {
  const crear = useMutation(api.roles.create);
  const accion = useAccion(copy.erroresApi);
  const [clave, setClave] = useState("");
  const [nombre, setNombre] = useState("");
  const [permisos, setPermisos] = useState<string[]>([]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const ok = await accion.correr(() => crear({ clave, nombre, permisos }), textos.crear.hecho);
    if (ok) {
      setClave("");
      setNombre("");
      setPermisos([]);
    }
  }

  return (
    <form onSubmit={enviar} className={`${tarjeta} flex flex-col gap-4`}>
      <h2 className="cartel text-2xl">{textos.crear.titulo}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={etiqueta}>
          {textos.crear.nombre}
          <input required maxLength={60} className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label className={etiqueta}>
          {textos.crear.clave}
          <input
            required
            autoCapitalize="none"
            autoComplete="off"
            className={campo}
            value={clave}
            onChange={(e) => setClave(e.target.value)}
          />
          <span className="font-normal">{textos.crear.ayudaClave}</span>
        </label>
      </div>
      <SelectorPermisos
        legend={textos.crear.permisos}
        valor={permisos}
        onCambio={setPermisos}
        etiquetas={copy.permisos.etiquetas}
      />
      <Avisos error={accion.error} hecho={accion.hecho} />
      <div>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
          {textos.crear.accion}
        </button>
      </div>
    </form>
  );
}

function FilaRol({ rol, textos, copy }: { rol: Rol; textos: Textos; copy: BarCopy }) {
  const actualizar = useMutation(api.roles.update);
  const accion = useAccion(copy.erroresApi);
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(rol.nombre);
  const [permisos, setPermisos] = useState<string[]>(rol.permisos);

  async function guardar() {
    const ok = await accion.correr(
      () => actualizar({ roleId: rol.roleId as Id<"roles">, nombre, permisos }),
      textos.hecho.actualizado,
    );
    if (ok) setEditando(false);
  }

  return (
    <li className="flex flex-col gap-3 border-b border-rule py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <p className="flex-1 font-semibold">{rol.nombre}</p>
        <p className="text-sm text-text-muted">{rellenar(textos.cantidadPermisos, { cantidad: contarPermisosVisibles(rol.permisos) })}</p>
        {rol.sistema && <p className="rounded-full border border-rule px-3 py-1 text-sm">{textos.sistema}</p>}
        {!rol.sistema && !editando && (
          <button type="button" className={botonSecundario} onClick={() => setEditando(true)}>
            {textos.acciones.editar}
          </button>
        )}
      </div>

      {rol.sistema && (
        <>
          <p className="text-text-muted">{textos.sistemaAviso}</p>
          <SelectorPermisos legend={textos.crear.permisos} valor={rol.permisos} etiquetas={copy.permisos.etiquetas} soloLectura />
        </>
      )}

      {editando && (
        <div className="flex flex-col gap-3">
          <label className={etiqueta}>
            {textos.crear.nombre}
            <input required maxLength={60} className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </label>
          <SelectorPermisos
            legend={textos.crear.permisos}
            valor={permisos}
            onCambio={setPermisos}
            etiquetas={copy.permisos.etiquetas}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={botonPrincipal} disabled={accion.pendiente} onClick={guardar}>
              {textos.acciones.guardar}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setEditando(false)}>
              {textos.acciones.cancelar}
            </button>
          </div>
        </div>
      )}

      <Avisos error={accion.error} hecho={accion.hecho} />
    </li>
  );
}

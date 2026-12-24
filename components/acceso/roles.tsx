"use client";

import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { botonFila, EncabezadoPanel, filaPanel, PanelLateral, pantallaPanel, PiePanel } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { mensajeDeError } from "@/lib/acceso/errores";
import { contarPermisosVisibles } from "@/lib/acceso/permisos-visibles";
import { rellenar } from "@/lib/acceso/personal";
import { botonPrincipal, botonSecundario, campo, etiqueta } from "./estilos";
import { SelectorPermisos } from "./selector-permisos";
import { Avisos, useAccion } from "./use-accion";

type Textos = BarCopy["roles"];
type Rol = NonNullable<ReturnType<typeof useRoles>>[number];

function useRoles() {
  return useQuery(api.roles.list);
}

/** Panel > Roles: lista; alta y edición en el panel lateral. El Dueño es de sistema: solo lectura. */
export function PantallaRoles({ textos, copy }: { textos: Textos; copy: BarCopy }) {
  const roles = useRoles();
  /** Id del rol abierto en el panel lateral, o "nuevo". */
  const [abierto, setAbierto] = useState<string | null>(null);
  // El resultado se lee en la pantalla: el panel se desmonta al cerrarse.
  const [aviso, setAviso] = useState<{ error: string | null; hecho: string | null }>({ error: null, hecho: null });
  const rol = roles?.find((r) => r.roleId === abierto);

  function abrir(id: string) {
    setAviso({ error: null, hecho: null });
    setAbierto(id);
  }

  const formulario = {
    textos,
    copy,
    onCerrar: () => setAbierto(null),
    onHecho: (hecho: string) => setAviso({ error: null, hecho }),
    onFalloCerrado: (error: string) => setAviso({ error, hecho: null }),
  };

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={textos.titulo}>
        <button type="button" className={botonPrincipal} onClick={() => abrir("nuevo")}>
          {textos.crear.titulo}
        </button>
      </EncabezadoPanel>
      <Avisos error={aviso.error} hecho={aviso.hecho} />
      {roles === undefined ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : (
        <ul className="flex flex-col border-t border-rule">
          {roles.map((r) => (
            <li key={r.roleId} className={`${filaPanel} flex min-h-14 items-center gap-4`}>
              <button type="button" className={`${botonFila} flex-1`} onClick={() => abrir(r.roleId)}>
                <span className="block font-semibold [overflow-wrap:anywhere]">{r.nombre}</span>
                {r.sistema && <span className="block text-sm text-text-muted">{textos.sistema}</span>}
              </button>
              <p className="flex-none text-sm text-text-muted">
                {rellenar(textos.cantidadPermisos, { cantidad: contarPermisosVisibles(r.permisos) })}
              </p>
            </li>
          ))}
        </ul>
      )}
      {(abierto === "nuevo" || rol) && (
        <PanelLateral titulo={rol?.nombre ?? textos.crear.titulo} cerrar={textos.acciones.cerrar} alCerrar={() => setAbierto(null)}>
          {rol?.sistema ? (
            <div className="flex flex-col gap-4 p-5">
              <p className="text-text-muted">{textos.sistemaAviso}</p>
              <SelectorPermisos legend={textos.crear.permisos} valor={rol.permisos} etiquetas={copy.permisos.etiquetas} soloLectura />
            </div>
          ) : (
            <FormularioRol key={abierto} rol={rol} {...formulario} />
          )}
        </PanelLateral>
      )}
    </div>
  );
}

/** Crear (sin `rol`) o editar. Con error queda abierto y conserva lo escrito. */
function FormularioRol({
  rol,
  textos,
  copy,
  onCerrar,
  onHecho,
  onFalloCerrado,
}: {
  rol?: Rol;
  textos: Textos;
  copy: BarCopy;
  onCerrar: () => void;
  onHecho: (mensaje: string) => void;
  onFalloCerrado: (mensaje: string) => void;
}) {
  const crear = useMutation(api.roles.create);
  const actualizar = useMutation(api.roles.update);
  const accion = useAccion(copy.erroresApi);
  const [clave, setClave] = useState("");
  const [nombre, setNombre] = useState(rol?.nombre ?? "");
  const [permisos, setPermisos] = useState<string[]>(rol?.permisos ?? []);
  // Si se cierra mientras guarda, el resultado igual tiene que verse y no cerrar otro panel.
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const mensaje = rol ? textos.hecho.actualizado : textos.crear.hecho;
    const ok = await accion.correr(async () => {
      try {
        if (rol) await actualizar({ roleId: rol.roleId as Id<"roles">, nombre, permisos });
        else await crear({ clave, nombre, permisos });
      } catch (error) {
        if (!montado.current) onFalloCerrado(mensajeDeError(error, copy.erroresApi));
        throw error;
      }
    }, mensaje);
    if (!ok) return;
    onHecho(mensaje);
    if (montado.current) onCerrar();
  }

  return (
    <form onSubmit={enviar} className="flex flex-1 flex-col">
      <div className="flex flex-1 flex-col gap-5 p-5">
        <label className={etiqueta}>
          {textos.crear.nombre}
          <input required maxLength={60} className={campo} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        {!rol && (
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
        )}
        <SelectorPermisos
          legend={textos.crear.permisos}
          valor={permisos}
          onCambio={setPermisos}
          etiquetas={copy.permisos.etiquetas}
        />
      </div>
      <PiePanel avisos={<Avisos error={accion.error} hecho={null} />}>
        <button type="button" className={botonSecundario} onClick={onCerrar}>
          {textos.acciones.cancelar}
        </button>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
          {rol ? textos.acciones.guardar : textos.crear.accion}
        </button>
      </PiePanel>
    </form>
  );
}

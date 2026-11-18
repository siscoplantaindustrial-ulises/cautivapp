"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ordenarPersonal, rellenar } from "@/lib/acceso/personal";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "./estilos";
import { SelectorPermisos } from "./selector-permisos";
import { SelectorSectores } from "./selector-sectores";
import { Avisos, useAccion } from "./use-accion";

type Textos = BarCopy["usuarios"];
type Fila = NonNullable<ReturnType<typeof useFilas>>[number];

function useFilas() {
  const filas = useQuery(api.staff.list);
  return filas && ordenarPersonal(filas);
}

/** Panel > Usuarios: personal con estado y rol; invitar, cambiar rol, desactivar, permisos extra (RF1). */
export function PantallaUsuarios({ textos, copy }: { textos: Textos; copy: BarCopy }) {
  const filas = useFilas();
  const roles = useRoles();
  return (
    <>
      <header>
        <h1 className="text-3xl font-bold">{textos.titulo}</h1>
        <p className="text-text-muted">{textos.intro}</p>
      </header>
      {roles && <Invitar textos={textos} copy={copy} roles={roles} />}
      {filas === undefined || roles === undefined ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : filas.length === 0 ? (
        <p className="text-text-muted">{textos.vacio}</p>
      ) : (
        <ul className="flex flex-col border-t border-rule">
          {filas.map((fila) => (
            <FilaPersonal key={fila.membershipId} fila={fila} textos={textos} copy={copy} roles={roles} />
          ))}
        </ul>
      )}
    </>
  );
}

type Roles = NonNullable<ReturnType<typeof useRoles>>;
function useRoles() {
  return useQuery(api.roles.list);
}

function Invitar({ textos, copy, roles }: { textos: Textos; copy: BarCopy; roles: Roles }) {
  const invitar = useMutation(api.staff.invite);
  const accion = useAccion(copy.erroresApi);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState<string>("");
  const [extra, setExtra] = useState<string[]>([]);
  const elegido = roleId || roles[0]?.roleId || "";

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const ok = await accion.correr(
      () => invitar({ email, roleId: elegido as Id<"roles">, permisosExtra: extra }),
      textos.invitar.hecho,
    );
    if (ok) {
      setEmail("");
      setExtra([]);
    }
  }

  return (
    <form onSubmit={enviar} className={`${tarjeta} flex flex-col gap-4`}>
      <h2 className="text-xl font-bold">{textos.invitar.titulo}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={etiqueta}>
          {textos.invitar.email}
          <input
            type="email"
            required
            autoComplete="off"
            className={campo}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className={etiqueta}>
          {textos.invitar.rol}
          <select className={campo} value={elegido} onChange={(e) => setRoleId(e.target.value)}>
            {roles.map((r) => (
              <option key={r.roleId} value={r.roleId}>
                {r.nombre}
              </option>
            ))}
          </select>
        </label>
      </div>
      <SelectorPermisos
        legend={textos.invitar.permisosExtra}
        valor={extra}
        onCambio={setExtra}
        etiquetas={copy.permisos.etiquetas}
      />
      <Avisos error={accion.error} hecho={accion.hecho} />
      <div>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente || elegido === ""}>
          {textos.invitar.accion}
        </button>
      </div>
    </form>
  );
}

type Modo = "rol" | "permisos" | "sectores" | "desactivar" | "revocar" | null;

function FilaPersonal({
  fila,
  textos,
  copy,
  roles,
}: {
  fila: Fila;
  textos: Textos;
  copy: BarCopy;
  roles: Roles;
}) {
  const accion = useAccion(copy.erroresApi);
  const [modo, setModo] = useState<Modo>(null);
  const [roleId, setRoleId] = useState<string>(fila.roleId);
  const [extra, setExtra] = useState<string[]>(fila.permisosExtra);
  const cambiarRol = useMutation(api.staff.changeRole);
  const desactivar = useMutation(api.staff.deactivate);
  const reactivar = useMutation(api.staff.reactivate);
  const revocar = useMutation(api.staff.revokeInvitation);
  const permisosExtra = useMutation(api.staff.setExtraPermissions);
  const sectoresTodos = useQuery(api.staff.sectores);
  const fijarSectores = useMutation(api.staff.setSectors);
  const [sectoresSel, setSectoresSel] = useState<string[]>(fila.sectores);
  const nombresSectores = (sectoresTodos ?? []).filter((x) => fila.sectores.includes(x._id)).map((x) => x.nombre);
  const quien = fila.nombre ?? fila.email ?? "";
  const id = fila.membershipId;

  async function hacer(fn: () => Promise<unknown>, hecho: string) {
    if (await accion.correr(fn, hecho)) setModo(null);
  }

  return (
    <li className="flex flex-col gap-3 border-b border-rule py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{fila.nombre ?? textos.sinNombre}</p>
          <p className="truncate text-sm text-text-muted">{fila.email}</p>
        </div>
        <p className="text-sm font-semibold">{fila.rolNombre}</p>
        <p className="text-sm text-text-muted">
          {nombresSectores.length > 0 ? nombresSectores.join(", ") : textos.sectores.todos}
        </p>
        <p className="rounded-md border border-rule px-2 py-1 text-sm">{textos.estados[fila.estado]}</p>
      </div>

      {modo === null && (
        <div className="flex flex-wrap gap-2">
          {fila.estado === "activa" && (
            <>
              <button type="button" className={botonSecundario} onClick={() => setModo("rol")}>
                {textos.acciones.cambiarRol}
              </button>
              <button type="button" className={botonSecundario} onClick={() => setModo("permisos")}>
                {textos.acciones.permisos}
              </button>
              <button
                type="button"
                className={botonSecundario}
                onClick={() => {
                  setSectoresSel(fila.sectores);
                  setModo("sectores");
                }}
              >
                {textos.acciones.sectores}
              </button>
              <button type="button" className={botonPeligro} onClick={() => setModo("desactivar")}>
                {textos.acciones.desactivar}
              </button>
            </>
          )}
          {fila.estado === "desactivada" && (
            <button
              type="button"
              className={botonSecundario}
              disabled={accion.pendiente}
              onClick={() => hacer(() => reactivar({ membershipId: id }), textos.hecho.reactivada)}
            >
              {textos.acciones.reactivar}
            </button>
          )}
          {fila.estado === "invitada" && (
            <button type="button" className={botonPeligro} onClick={() => setModo("revocar")}>
              {textos.acciones.revocar}
            </button>
          )}
        </div>
      )}

      {modo === "rol" && (
        <div className="flex flex-wrap items-end gap-2">
          <label className={`${etiqueta} min-w-48`}>
            {copy.usuarios.invitar.rol}
            <select className={campo} value={roleId} onChange={(e) => setRoleId(e.target.value)}>
              {roles.map((r) => (
                <option key={r.roleId} value={r.roleId}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={botonPrincipal}
            disabled={accion.pendiente}
            onClick={() => hacer(() => cambiarRol({ membershipId: id, roleId: roleId as Id<"roles"> }), textos.hecho.rol)}
          >
            {textos.acciones.guardar}
          </button>
          <button type="button" className={botonSecundario} onClick={() => setModo(null)}>
            {textos.acciones.cancelar}
          </button>
        </div>
      )}

      {modo === "permisos" && (
        <div className="flex flex-col gap-3">
          <SelectorPermisos
            legend={textos.invitar.permisosExtra}
            valor={extra}
            onCambio={setExtra}
            etiquetas={copy.permisos.etiquetas}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={botonPrincipal}
              disabled={accion.pendiente}
              onClick={() => hacer(() => permisosExtra({ membershipId: id, permisos: extra }), textos.hecho.permisos)}
            >
              {textos.acciones.guardar}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setModo(null)}>
              {textos.acciones.cancelar}
            </button>
          </div>
        </div>
      )}

      {modo === "sectores" && (
        <div className="flex flex-col gap-3">
          {sectoresTodos === undefined ? (
            <p role="status" className="text-text-muted">
              {textos.sectores.cargando}
            </p>
          ) : (
            <SelectorSectores
              legend={textos.sectores.titulo}
              ayuda={textos.sectores.ayuda}
              sectores={sectoresTodos}
              valor={sectoresSel}
              onCambio={setSectoresSel}
            />
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={botonPrincipal}
              disabled={accion.pendiente || sectoresTodos === undefined}
              onClick={() =>
                hacer(
                  () => fijarSectores({ membershipId: id, sectores: sectoresSel as Id<"productionSectors">[] }),
                  textos.hecho.sectores,
                )
              }
            >
              {textos.acciones.guardar}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setModo(null)}>
              {textos.acciones.cancelar}
            </button>
          </div>
        </div>
      )}

      {modo === "desactivar" && (
        <div role="alertdialog" aria-label={rellenar(textos.confirmarDesactivar.pregunta, { nombre: quien })} className={`${tarjeta} flex flex-col gap-3`}>
          <p className="font-bold">{rellenar(textos.confirmarDesactivar.pregunta, { nombre: quien })}</p>
          <p className="text-text-muted">{textos.confirmarDesactivar.aviso}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={() => hacer(() => desactivar({ membershipId: id }), textos.hecho.desactivada)}
            >
              {textos.confirmarDesactivar.si}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setModo(null)}>
              {textos.acciones.cancelar}
            </button>
          </div>
        </div>
      )}

      {modo === "revocar" && (
        <div role="alertdialog" aria-label={rellenar(textos.confirmarRevocar.pregunta, { nombre: quien })} className={`${tarjeta} flex flex-col gap-3`}>
          <p className="font-bold">{rellenar(textos.confirmarRevocar.pregunta, { nombre: quien })}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={() => hacer(() => revocar({ membershipId: id }), textos.hecho.revocada)}
            >
              {textos.confirmarRevocar.si}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setModo(null)}>
              {textos.acciones.cancelar}
            </button>
          </div>
        </div>
      )}

      <Avisos error={accion.error} hecho={accion.hecho} />
    </li>
  );
}

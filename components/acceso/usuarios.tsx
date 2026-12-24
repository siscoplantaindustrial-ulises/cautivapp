"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import type { BarCopy } from "@/bars";
import {
  botonFila,
  botonTextoPeligro,
  EncabezadoPanel,
  Estado,
  filaPanel,
  PanelLateral,
  pantallaPanel,
  PiePanel,
  Ventana,
} from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ordenarPersonal, rellenar } from "@/lib/acceso/personal";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "./estilos";
import { SelectorPermisos } from "./selector-permisos";
import { SelectorSectores } from "./selector-sectores";
import { Avisos, useAccion } from "./use-accion";

type Textos = BarCopy["usuarios"];
type Fila = NonNullable<ReturnType<typeof useFilas>>[number];

function useFilas() {
  const filas = useQuery(api.staff.list);
  return filas && ordenarPersonal(filas);
}

type Roles = NonNullable<ReturnType<typeof useRoles>>;
function useRoles() {
  return useQuery(api.roles.list);
}

const TONOS = { activa: "bien", invitada: "atento", desactivada: "apagado" } as const;

/** Panel > Usuarios: personal con estado y rol; invitar, cambiar rol, desactivar, permisos extra (RF1). */
export function PantallaUsuarios({ textos, copy }: { textos: Textos; copy: BarCopy }) {
  const filas = useFilas();
  const roles = useRoles();
  // La fila tal como estaba al abrirla: si desaparece mientras tanto, el panel no se cierra solo y su error se ve.
  const [abierta, setAbierta] = useState<Fila | "nueva" | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);

  function abrir(cual: Fila | "nueva") {
    setHecho(null);
    setAbierta(cual);
  }
  const cerrar = () => setAbierta(null);
  function terminar(mensaje: string | null) {
    setHecho(mensaje);
    setAbierta(null);
  }

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={textos.titulo}>
        {roles && (
          <button type="button" className={botonPrincipal} onClick={() => abrir("nueva")}>
            {textos.nuevo}
          </button>
        )}
      </EncabezadoPanel>
      <Avisos error={null} hecho={hecho} />
      {filas === undefined || roles === undefined ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : filas.length === 0 ? (
        <p className="text-text-muted">{textos.vacio}</p>
      ) : (
        <ul className="flex flex-col border-t border-rule">
          {filas.map((fila) => (
            <li key={fila.membershipId} className={`${filaPanel} flex items-center gap-3`}>
              <button type="button" className={`${botonFila} min-h-11 flex-1`} onClick={() => abrir(fila)}>
                <span className="block truncate font-semibold">{fila.nombre ?? fila.email ?? textos.sinNombre}</span>
                <span className="block truncate text-sm text-text-muted">{fila.rolNombre}</span>
              </button>
              <Estado tono={TONOS[fila.estado]}>{textos.estados[fila.estado]}</Estado>
            </li>
          ))}
        </ul>
      )}
      {roles && abierta === "nueva" && (
        <Invitar textos={textos} copy={copy} roles={roles} onCerrar={cerrar} onHecho={terminar} />
      )}
      {roles && abierta !== null && abierta !== "nueva" && (
        <Persona
          key={abierta.membershipId}
          inicial={abierta}
          fila={filas?.find((f) => f.membershipId === abierta.membershipId) ?? abierta}
          textos={textos}
          copy={copy}
          roles={roles}
          onCerrar={cerrar}
          onHecho={terminar}
        />
      )}
    </div>
  );
}

interface Comunes {
  textos: Textos;
  copy: BarCopy;
  roles: Roles;
  onCerrar: () => void;
  onHecho: (mensaje: string | null) => void;
}

function CampoRol({
  textos,
  roles,
  valor,
  onCambio,
}: {
  textos: Textos;
  roles: Roles;
  valor: string;
  onCambio: (roleId: string) => void;
}) {
  return (
    <label className={etiqueta}>
      {textos.invitar.rol}
      <select className={campo} value={valor} onChange={(e) => onCambio(e.target.value)}>
        {roles.map((r) => (
          <option key={r.roleId} value={r.roleId}>
            {r.nombre}
          </option>
        ))}
      </select>
    </label>
  );
}

function PermisosExtra({
  textos,
  copy,
  valor,
  onCambio,
}: {
  textos: Textos;
  copy: BarCopy;
  valor: string[];
  onCambio: (permisos: string[]) => void;
}) {
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-text-muted">
        {textos.invitar.permisosExtra}
        {valor.length > 0 && ` · ${valor.length}`}
      </summary>
      {/* El panel es angosto: una sola columna, y el título ya lo dice el `summary`. */}
      <div className="[&_fieldset>div]:grid-cols-1 [&_legend]:sr-only">
        <SelectorPermisos
          legend={textos.invitar.permisosExtra}
          valor={valor}
          onCambio={onCambio}
          etiquetas={copy.permisos.etiquetas}
        />
      </div>
    </details>
  );
}

function Invitar({ textos, copy, roles, onCerrar, onHecho }: Comunes) {
  const invitar = useMutation(api.staff.invite);
  const accion = useAccion(copy.erroresApi);
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState<string>("");
  const [extra, setExtra] = useState<string[]>([]);
  const elegido = roleId || roles[0]?.roleId || "";
  // Mientras guarda no se cierra: el error se perdería.
  const cerrar = () => {
    if (!accion.pendiente) onCerrar();
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const ok = await accion.correr(
      () => invitar({ email, roleId: elegido as Id<"roles">, permisosExtra: extra }),
      textos.invitar.hecho,
    );
    if (ok) onHecho(textos.invitar.hecho);
  }

  return (
    <PanelLateral titulo={textos.nuevo} cerrar={textos.cerrar} alCerrar={cerrar}>
      <form onSubmit={enviar} className="flex flex-1 flex-col" aria-label={textos.nuevo}>
        <div className="flex flex-col gap-5 p-5">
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
          <CampoRol textos={textos} roles={roles} valor={elegido} onCambio={setRoleId} />
          <PermisosExtra textos={textos} copy={copy} valor={extra} onCambio={setExtra} />
        </div>
        <PiePanel avisos={<Avisos error={accion.error} hecho={null} />}>
          <button type="button" className={botonSecundario} onClick={cerrar}>
            {textos.acciones.cancelar}
          </button>
          <button type="submit" className={botonPrincipal} disabled={accion.pendiente || elegido === ""}>
            {textos.invitar.accion}
          </button>
        </PiePanel>
      </form>
    </PanelLateral>
  );
}

const distintos = (a: readonly string[], b: readonly string[]) => a.length !== b.length || a.some((x) => !b.includes(x));

function Persona({ inicial, fila, textos, copy, roles, onCerrar, onHecho }: Comunes & { inicial: Fila; fila: Fila }) {
  const accion = useAccion(copy.erroresApi);
  const cambiarRol = useMutation(api.staff.changeRole);
  const desactivar = useMutation(api.staff.deactivate);
  const reactivar = useMutation(api.staff.reactivate);
  const revocar = useMutation(api.staff.revokeInvitation);
  const permisosExtra = useMutation(api.staff.setExtraPermissions);
  const fijarSectores = useMutation(api.staff.setSectors);
  const sectoresTodos = useQuery(api.staff.sectores);
  // Lo último guardado: solo se manda lo que la persona cambió, no se pisa lo demás.
  const [base, setBase] = useState({
    roleId: inicial.roleId as string,
    extra: inicial.permisosExtra,
    sectores: inicial.sectores as string[],
  });
  const [roleId, setRoleId] = useState(base.roleId);
  const [extra, setExtra] = useState(base.extra);
  const [sectores, setSectores] = useState(base.sectores);
  const [confirmando, setConfirmando] = useState(false);
  const id = fila.membershipId;
  const titulo = fila.nombre ?? fila.email ?? textos.sinNombre;
  const cerrar = () => {
    if (!accion.pendiente) onCerrar();
  };

  async function hacer(fn: () => Promise<unknown>, hecho: string) {
    if (await accion.correr(fn, hecho)) onHecho(hecho);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const cambios = {
      extra: distintos(extra, base.extra),
      rol: roleId !== base.roleId,
      sectores: distintos(sectores, base.sectores),
    };
    if (!cambios.extra && !cambios.rol && !cambios.sectores) return onCerrar();
    await hacer(async () => {
      // Los permisos van primero: el servidor valida el rol nuevo junto con los extra ya guardados.
      if (cambios.extra) {
        await permisosExtra({ membershipId: id, permisos: extra });
        setBase((b) => ({ ...b, extra }));
      }
      if (cambios.rol) {
        await cambiarRol({ membershipId: id, roleId: roleId as Id<"roles"> });
        setBase((b) => ({ ...b, roleId }));
      }
      if (cambios.sectores) {
        await fijarSectores({ membershipId: id, sectores: sectores as Id<"productionSectors">[] });
        setBase((b) => ({ ...b, sectores }));
      }
    }, textos.hecho.guardado);
  }

  const esInvitacion = fila.estado === "invitada";
  const confirmacion = esInvitacion ? textos.confirmarRevocar : textos.confirmarDesactivar;
  const pregunta = rellenar(confirmacion.pregunta, { nombre: titulo });
  const resumen = (
    <div className="flex flex-col gap-1">
      {fila.nombre && fila.email && <p className="text-sm text-text-muted [overflow-wrap:anywhere]">{fila.email}</p>}
      <p>
        <Estado tono={TONOS[fila.estado]}>{textos.estados[fila.estado]}</Estado>
      </p>
    </div>
  );
  const retirar = (
    <div className="border-t border-rule pt-3">
      <button type="button" className={botonTextoPeligro} disabled={accion.pendiente} onClick={() => setConfirmando(true)}>
        {esInvitacion ? textos.acciones.revocar : textos.acciones.desactivar}
      </button>
    </div>
  );
  const avisos = <Avisos error={confirmando ? null : accion.error} hecho={null} />;

  return (
    <>
      <PanelLateral titulo={titulo} cerrar={textos.cerrar} alCerrar={cerrar}>
        {fila.estado === "activa" ? (
          <form onSubmit={guardar} className="flex flex-1 flex-col" aria-label={titulo}>
            <div className="flex flex-col gap-5 p-5">
              {resumen}
              <CampoRol textos={textos} roles={roles} valor={roleId} onCambio={setRoleId} />
              {sectoresTodos === undefined ? (
                <p role="status" className="text-text-muted">
                  {textos.sectores.cargando}
                </p>
              ) : (
                <SelectorSectores
                  legend={textos.sectores.titulo}
                  ayuda={textos.sectores.ayuda}
                  sectores={sectoresTodos}
                  valor={sectores}
                  onCambio={setSectores}
                />
              )}
              <PermisosExtra textos={textos} copy={copy} valor={extra} onCambio={setExtra} />
              {retirar}
            </div>
            <PiePanel avisos={avisos}>
              <button type="button" className={botonSecundario} onClick={cerrar}>
                {textos.acciones.cancelar}
              </button>
              <button type="submit" className={botonPrincipal} disabled={accion.pendiente}>
                {textos.acciones.guardar}
              </button>
            </PiePanel>
          </form>
        ) : (
          <div className="flex flex-col gap-5 p-5">
            {resumen}
            <p className="font-semibold">{fila.rolNombre}</p>
            {avisos}
            {esInvitacion ? (
              retirar
            ) : (
              <button
                type="button"
                className={botonSecundario}
                disabled={accion.pendiente}
                onClick={() => hacer(() => reactivar({ membershipId: id }), textos.hecho.reactivada)}
              >
                {textos.acciones.reactivar}
              </button>
            )}
          </div>
        )}
      </PanelLateral>
      {/* Fuera del panel: anidada, su Esc también lo cerraría. */}
      {confirmando && (
        <Ventana titulo={pregunta} alCerrar={() => !accion.pendiente && setConfirmando(false)}>
          {!esInvitacion && <p className="text-text-muted">{textos.confirmarDesactivar.aviso}</p>}
          <Avisos error={accion.error} hecho={null} />
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className={botonSecundario} disabled={accion.pendiente} onClick={() => setConfirmando(false)}>
              {textos.acciones.cancelar}
            </button>
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={() =>
                esInvitacion
                  ? hacer(() => revocar({ membershipId: id }), textos.hecho.revocada)
                  : hacer(() => desactivar({ membershipId: id }), textos.hecho.desactivada)
              }
            >
              {confirmacion.si}
            </button>
          </div>
        </Ventana>
      )}
    </>
  );
}

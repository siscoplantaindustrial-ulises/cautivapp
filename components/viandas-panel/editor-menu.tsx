"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { ConfiguracionViandas } from "./configuracion-viandas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { etiquetaDia } from "@/convex/_lib/viandas";
import {
  agregarGuarnicion,
  centavosATexto,
  convertirPlato,
  esEditable,
  hoyDelBar,
  moverFecha,
  precioTexto,
  quitarGuarnicion,
  type ValorPlato,
} from "@/lib/viandas-panel/logica";

type Semana = FunctionReturnType<typeof api.viandasMenu.semana>;
type Dia = Semana[number];
type Plato = Dia["platos"][number];

/** `/panel/viandas/menu`: horario de viandas (franja y cierre únicos, L20 L21) y platos por día, en vista de semana (S2, S11). */
export function EditorMenu({ zonaHoraria, mensajes }: { zonaHoraria: string; mensajes: MensajesApi }) {
  const acceso = useAcceso();
  const puedeEditar = acceso?.permisos.includes("products.write") ?? false;
  const [hoy] = useState(() => hoyDelBar(Date.now(), zonaHoraria));
  const [desde, setDesde] = useState(hoy);
  const semana = useQuery(api.viandasMenu.semana, { desde });

  return (
    <div className="flex flex-col gap-8 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="cartel text-4xl">Menú de viandas</h1>
        <Link href="/panel/viandas" className={botonSecundario}>
          Volver a la lista del día
        </Link>
      </div>
      {!puedeEditar && <p className="text-text-muted">Solo podés ver el menú: no tenés permiso para cargarlo.</p>}

      <ConfiguracionViandas mensajes={mensajes} />

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={botonSecundario} onClick={() => setDesde(moverFecha(desde, -7))}>
          Semana anterior
        </button>
        <p className="min-w-56 text-center text-lg font-bold" aria-live="polite">
          Desde {etiquetaDia(desde)}
        </p>
        <button type="button" className={botonSecundario} onClick={() => setDesde(moverFecha(desde, 7))}>
          Semana siguiente
        </button>
        {desde !== hoy && (
          <button type="button" className={botonSecundario} onClick={() => setDesde(hoy)}>
            Ir a hoy
          </button>
        )}
      </div>

      {semana === undefined ? (
        <p role="status" className="text-text-muted">
          Cargando menú…
        </p>
      ) : (
        <ul className="flex flex-col gap-8">
          {semana.map((dia) => (
            <DiaMenu key={dia.fecha} dia={dia} editable={puedeEditar && esEditable(dia.fecha, hoy)} hoy={hoy} mensajes={mensajes} />
          ))}
        </ul>
      )}
    </div>
  );
}

function DiaMenu({ dia, editable, hoy, mensajes }: { dia: Dia; editable: boolean; hoy: string; mensajes: MensajesApi }) {
  return (
    <li className="flex flex-col gap-6 papel p-5 sm:p-6">
      <h2 className="cartel text-2xl">
        {etiquetaDia(dia.fecha)}
        {dia.fecha === hoy ? " (hoy)" : ""}
        {!esEditable(dia.fecha, hoy) && <span className="ml-3 text-sm font-normal text-text-muted">Día pasado: solo lectura</span>}
      </h2>
      <section aria-label={`Platos del ${etiquetaDia(dia.fecha)}`} className="flex flex-col gap-4">
        <h3 className="text-lg font-bold">Platos</h3>
        {dia.platos.length === 0 ? (
          <p className="text-text-muted">Todavía no hay platos cargados.</p>
        ) : (
          <ul className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:items-start xl:grid-cols-3">
            {dia.platos.map((p) => (
              <FilaPlato key={`${p._id}-${JSON.stringify(p)}`} plato={p} editable={editable} mensajes={mensajes} />
            ))}
          </ul>
        )}
        {editable && <NuevoPlato fecha={dia.fecha} mensajes={mensajes} />}
      </section>
      {editable && dia.platos.length > 0 && <CopiarDia desde={dia.fecha} hoy={hoy} mensajes={mensajes} />}
    </li>
  );
}

function FilaPlato({ plato, editable, mensajes }: { plato: Plato; editable: boolean; mensajes: MensajesApi }) {
  const editar = useMutation(api.viandasMenu.editarPlato);
  const quitar = useMutation(api.viandasMenu.quitarPlato);
  const accion = useAccion(mensajes);
  const [editando, setEditando] = useState(false);
  const [confirmandoQuitar, setConfirmandoQuitar] = useState(false);
  const id: Id<"viandaPlatos"> = plato._id;

  if (editando) {
    return (
      <li className={tarjeta}>
        <FormularioPlato
          inicial={plato}
          textoGuardar="Guardar plato"
          mensajes={mensajes}
          onCancelar={() => setEditando(false)}
          onGuardar={async (valor) => {
            const ok = await accion.correr(() => editar({ platoId: id, ...valor }), "Plato guardado.");
            if (ok) setEditando(false);
            return ok;
          }}
          error={accion.error}
        />
      </li>
    );
  }
  return (
    <li className={`${tarjeta} flex flex-col gap-3`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-lg font-bold">{plato.nombre}</p>
        <p className="font-bold">{precioTexto(plato.precio)}</p>
      </div>
      {plato.descripcion && <p>{plato.descripcion}</p>}
      <p>
        <span className="font-semibold">Cupo:</span> {plato.cupo} · {plato.reservados} {plato.reservados === 1 ? "pedida" : "pedidas"}
      </p>
      <p>
        <span className="font-semibold">Guarniciones:</span> {plato.guarniciones.length === 0 ? "sin guarnición" : plato.guarniciones.join(", ")}
      </p>
      {editable && (
        <div className="mt-1 flex flex-wrap gap-3">
          <button type="button" className={botonSecundario} onClick={() => setEditando(true)}>
            Editar
          </button>
          <button
            type="button"
            className={botonPeligro}
            disabled={plato.reservados > 0 || accion.pendiente}
            title={plato.reservados > 0 ? "Ese plato ya tiene pedidos: no se puede quitar." : undefined}
            onClick={() => setConfirmandoQuitar(true)}
          >
            Quitar
          </button>
        </div>
      )}
      {editable && confirmandoQuitar && (
        <div role="alertdialog" aria-label={`¿Quitar ${plato.nombre} del menú?`} className={`${tarjeta} flex flex-col gap-3`}>
          <p className="font-bold">¿Quitar {plato.nombre} del menú de este día?</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className={botonPeligro}
              disabled={accion.pendiente}
              onClick={async () => {
                await accion.correr(() => quitar({ platoId: id }), "");
                setConfirmandoQuitar(false);
              }}
            >
              Quitar
            </button>
            <button type="button" className={botonSecundario} onClick={() => setConfirmandoQuitar(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
      <Avisos error={accion.error} hecho={accion.hecho} />
    </li>
  );
}

function NuevoPlato({ fecha, mensajes }: { fecha: string; mensajes: MensajesApi }) {
  const agregar = useMutation(api.viandasMenu.agregarPlato);
  const accion = useAccion(mensajes);
  const [abierto, setAbierto] = useState(false);
  // El formulario se remonta tras guardar para quedar en blanco.
  const [version, setVersion] = useState(0);

  if (!abierto) {
    return (
      <div>
        <button type="button" className={botonSecundario} onClick={() => setAbierto(true)}>
          Agregar plato
        </button>
      </div>
    );
  }
  return (
    <div className={tarjeta}>
      <FormularioPlato
        key={version}
        textoGuardar="Agregar plato"
        mensajes={mensajes}
        onCancelar={() => setAbierto(false)}
        onGuardar={async (valor) => {
          const ok = await accion.correr(() => agregar({ fecha, ...valor }), "Plato agregado.");
          if (ok) setVersion((v) => v + 1);
          return ok;
        }}
        error={accion.error}
        hecho={accion.hecho}
      />
    </div>
  );
}

function FormularioPlato({
  inicial,
  textoGuardar,
  onGuardar,
  onCancelar,
  error,
  hecho = null,
}: {
  inicial?: Plato;
  textoGuardar: string;
  mensajes: MensajesApi;
  onGuardar: (valor: ValorPlato) => Promise<boolean>;
  onCancelar: () => void;
  error: string | null;
  hecho?: string | null;
}) {
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? "");
  const [precio, setPrecio] = useState(inicial ? centavosATexto(inicial.precio) : "");
  const [cupo, setCupo] = useState(inicial ? String(inicial.cupo) : "");
  const [guarniciones, setGuarniciones] = useState<string[]>(inicial?.guarniciones ?? []);
  const [nueva, setNueva] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);

  function sumarGuarnicion() {
    setGuarniciones(agregarGuarnicion(guarniciones, nueva));
    setNueva("");
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setAviso(null);
        // Lo que quedó escrito en "Guarnición" sin confirmar también cuenta.
        const todas = agregarGuarnicion(guarniciones, nueva);
        const r = convertirPlato({ nombre, descripcion, precio, cupo, guarniciones: todas });
        if (!r.ok) {
          setAviso(r.mensaje);
          return;
        }
        await onGuardar(r.valor);
      }}
    >
      <label className={etiqueta}>
        Nombre
        <input className={campo} value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} required />
      </label>
      <label className={etiqueta}>
        Descripción (opcional)
        <input className={campo} value={descripcion} maxLength={300} onChange={(e) => setDescripcion(e.target.value)} />
      </label>
      <div className="flex flex-wrap gap-4">
        <label className={`${etiqueta} w-full sm:w-48`}>
          Precio (en pesos)
          <input className={campo} inputMode="decimal" maxLength={12} value={precio} placeholder="Ej: 6500" onChange={(e) => setPrecio(e.target.value)} required />
        </label>
        <label className={`${etiqueta} w-full sm:w-48`}>
          Cupo (viandas)
          <input className={campo} inputMode="numeric" maxLength={3} value={cupo} onChange={(e) => setCupo(e.target.value)} required />
        </label>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-semibold text-text-muted">Guarniciones permitidas</legend>
        {guarniciones.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {guarniciones.map((g, i) => (
              <li key={g} className="flex items-center gap-2 rounded-full border border-rule px-3 py-1">
                <span>{g}</span>
                <button type="button" aria-label={`Quitar guarnición ${g}`} className="font-bold text-danger" onClick={() => setGuarniciones(quitarGuarnicion(guarniciones, i))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <label className={`${etiqueta} w-full sm:w-64`}>
            Guarnición
            <input
              className={campo}
              value={nueva}
              maxLength={40}
              onChange={(e) => setNueva(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  sumarGuarnicion();
                }
              }}
            />
          </label>
          <button type="button" className={botonSecundario} onClick={sumarGuarnicion}>
            Agregar guarnición
          </button>
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={botonPrincipal}>
          {textoGuardar}
        </button>
        <button type="button" className={botonSecundario} onClick={onCancelar}>
          Cancelar
        </button>
      </div>
      <Avisos error={aviso ?? error} hecho={hecho} />
    </form>
  );
}

function CopiarDia({ desde, hoy, mensajes }: { desde: string; hoy: string; mensajes: MensajesApi }) {
  const copiar = useMutation(api.viandasMenu.copiarDia);
  const accion = useAccion(mensajes);
  const [abierto, setAbierto] = useState(false);
  const [hacia, setHacia] = useState("");

  if (!abierto) {
    return (
      <div>
        <button type="button" className={botonSecundario} onClick={() => setAbierto(true)}>
          Copiar a…
        </button>
      </div>
    );
  }
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await accion.correr(() => copiar({ desde, hacia }), `Menú copiado al ${etiquetaDia(hacia)}.`);
        if (ok) setAbierto(false);
      }}
    >
      <label className={`${etiqueta} max-w-64`}>
        Copiar este día al
        <input type="date" className={campo} min={hoy} value={hacia} onChange={(e) => setHacia(e.target.value)} required />
      </label>
      <p className="text-sm text-text-muted">Copia los platos, sin pedidos. El día elegido no puede tener platos cargados.</p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente || hacia === ""}>
          Copiar
        </button>
        <button type="button" className={botonSecundario} onClick={() => setAbierto(false)}>
          Cancelar
        </button>
      </div>
      <Avisos error={accion.error} hecho={null} />
    </form>
  );
}

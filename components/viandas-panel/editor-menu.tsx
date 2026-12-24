"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState } from "react";
import type { MensajesApi } from "@/bars";
import { useAcceso } from "@/components/acceso/contexto";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import {
  botonFila,
  botonTexto,
  botonTextoPeligro,
  EncabezadoPanel,
  Estado,
  filaPanel,
  PanelLateral,
  pantallaPanel,
  PestanasVista,
  PiePanel,
  Ventana,
} from "@/components/panel/piezas";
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
import { ConfiguracionViandas } from "./configuracion-viandas";

type Semana = FunctionReturnType<typeof api.viandasMenu.semana>;
type Dia = Semana[number];
type Plato = Dia["platos"][number];
type Vista = "semana" | "horario";

/** `/panel/viandas/menu`: platos por día en vista de semana (S2, S11) y, aparte, el horario (L20 L21). */
export function EditorMenu({ zonaHoraria, mensajes }: { zonaHoraria: string; mensajes: MensajesApi }) {
  const acceso = useAcceso();
  const puedeEditar = acceso?.permisos.includes("products.write") ?? false;
  const [hoy] = useState(() => hoyDelBar(Date.now(), zonaHoraria));
  const [desde, setDesde] = useState(hoy);
  const [vista, setVista] = useState<Vista>("semana");
  const semana = useQuery(api.viandasMenu.semana, { desde });
  const flecha = "flex size-11 flex-none items-center justify-center rounded-xl border border-rule";

  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo="Menú de viandas">
        <Link href="/panel/viandas" className={botonTexto}>
          Volver a la lista del día
        </Link>
      </EncabezadoPanel>
      {!puedeEditar && <p className="text-text-muted">Solo podés ver el menú: no tenés permiso para cargarlo.</p>}

      <PestanasVista<Vista>
        etiqueta="Vista"
        opciones={[
          { valor: "semana", texto: "Semana" },
          { valor: "horario", texto: "Horario" },
        ]}
        valor={vista}
        onCambio={setVista}
      />

      {/* Las dos quedan montadas: cambiar de vista no pierde lo que se venía escribiendo. */}
      <div hidden={vista !== "semana"}>
        <div className="flex flex-wrap items-center gap-3 border-b border-rule pb-3">
          <button type="button" className={flecha} aria-label="Semana anterior" onClick={() => setDesde(moverFecha(desde, -7))}>
            ‹
          </button>
          <p className="min-w-44 text-center font-bold" aria-live="polite">
            Desde {etiquetaDia(desde)}
          </p>
          <button type="button" className={flecha} aria-label="Semana siguiente" onClick={() => setDesde(moverFecha(desde, 7))}>
            ›
          </button>
          {desde !== hoy && (
            <button type="button" className={botonTexto} onClick={() => setDesde(hoy)}>
              Ir a hoy
            </button>
          )}
        </div>
        {semana === undefined ? (
          <p role="status" className="py-8 text-text-muted">
            Cargando menú…
          </p>
        ) : (
          <ul className="flex flex-col">
            {semana.map((dia) => (
              <FilaDia key={dia.fecha} dia={dia} hoy={hoy} puedeEditar={puedeEditar} mensajes={mensajes} />
            ))}
          </ul>
        )}
      </div>
      <div hidden={vista !== "horario"}>
        <ConfiguracionViandas mensajes={mensajes} />
      </div>
    </div>
  );
}

/**
 * Un día de la semana y su panel lateral. Las acciones viven acá, en la fila que no se desmonta:
 * si el panel se cierra antes de que responda el servidor, el error se lee igual.
 */
function FilaDia({ dia, hoy, puedeEditar, mensajes }: { dia: Dia; hoy: string; puedeEditar: boolean; mensajes: MensajesApi }) {
  const agregar = useMutation(api.viandasMenu.agregarPlato);
  const editar = useMutation(api.viandasMenu.editarPlato);
  const quitar = useMutation(api.viandasMenu.quitarPlato);
  const guardado = useAccion(mensajes);
  const quitado = useAccion(mensajes);
  const copiado = useAccion(mensajes);
  const [abierto, setAbierto] = useState(false);
  /** Id del plato que se está editando, "nuevo", o `null` para ver la lista. */
  const [formulario, setFormulario] = useState<Id<"viandaPlatos"> | "nuevo" | null>(null);
  const [aQuitar, setAQuitar] = useState<Plato | null>(null);
  const [copiando, setCopiando] = useState(false);

  const pasado = !esEditable(dia.fecha, hoy);
  const editable = puedeEditar && !pasado;
  const nombreDia = `${etiquetaDia(dia.fecha)}${dia.fecha === hoy ? " (hoy)" : ""}`;
  const enEdicion = dia.platos.find((p) => p._id === formulario);

  function cerrar() {
    setAbierto(false);
    setFormulario(null);
    setAQuitar(null);
    setCopiando(false);
  }

  return (
    <li className={`${filaPanel} grid gap-x-6 gap-y-1 md:grid-cols-[14rem_minmax(0,1fr)] md:items-start`}>
      <div>
        <button type="button" aria-label={`Abrir ${nombreDia}`} className={`${botonFila} min-h-11`} onClick={() => setAbierto(true)}>
          <span className="block font-bold first-letter:uppercase">{nombreDia}</span>
          {pasado && <span className="block text-sm text-text-muted">Día pasado: solo lectura</span>}
        </button>
      </div>
      {dia.platos.length === 0 ? (
        <p className="md:py-2.5">
          <Estado tono="apagado">Sin platos</Estado>
        </p>
      ) : (
        <ul className="flex min-w-0 flex-col gap-2 md:py-2.5">
          {dia.platos.map((p) => (
            <li key={p._id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-0.5 sm:grid-cols-[minmax(0,1fr)_7rem_11rem]">
              <span className="min-w-0 [overflow-wrap:anywhere]">{p.nombre}</span>
              <span className="cifras text-right font-bold">{precioTexto(p.precio)}</span>
              <span className="col-span-2 sm:col-span-1">
                <EstadoPlato plato={p} pasado={pasado} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {!abierto && (
        <div className="col-span-full">
          <Avisos error={guardado.error ?? quitado.error ?? copiado.error} hecho={null} />
        </div>
      )}

      {abierto && (
        <PanelLateral titulo={nombreDia} cerrar="Cerrar" alCerrar={cerrar}>
          {editable && (formulario === "nuevo" || enEdicion) ? (
            <FormularioPlato
              // Si otra persona cambia el plato se parte de lo nuevo; un pedido que entra no borra lo escrito.
              key={enEdicion ? JSON.stringify({ ...enEdicion, reservados: 0 }) : "nuevo"}
              inicial={enEdicion}
              textoGuardar={enEdicion ? "Guardar plato" : "Agregar plato"}
              pendiente={guardado.pendiente}
              error={guardado.error}
              onCancelar={() => setFormulario(null)}
              onGuardar={async (valor) => {
                const ok = enEdicion
                  ? await guardado.correr(() => editar({ platoId: enEdicion._id, ...valor }), "Plato guardado.")
                  : await guardado.correr(() => agregar({ fecha: dia.fecha, ...valor }), "Plato agregado.");
                if (ok) setFormulario(null);
              }}
            />
          ) : (
            <>
              <div className="flex flex-col px-5 py-2">
                {pasado && <p className="py-2 text-sm text-text-muted">Día pasado: solo lectura</p>}
                {dia.platos.length === 0 ? (
                  <p className="py-6 text-text-muted">Todavía no hay platos cargados.</p>
                ) : (
                  <ul className="flex flex-col">
                    {dia.platos.map((p) => (
                      <li key={p._id} className="flex flex-col gap-1 border-b border-rule py-4">
                        <div className="flex items-baseline justify-between gap-4">
                          <p className="min-w-0 text-lg font-bold [overflow-wrap:anywhere]">{p.nombre}</p>
                          <p className="cifras font-bold">{precioTexto(p.precio)}</p>
                        </div>
                        {p.descripcion && <p className="text-text-muted">{p.descripcion}</p>}
                        <p className="text-sm text-text-muted">
                          Guarniciones: {p.guarniciones.length === 0 ? "sin guarnición" : p.guarniciones.join(", ")}
                        </p>
                        <EstadoPlato plato={p} pasado={pasado} />
                        {editable && (
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button type="button" className={botonSecundario} aria-label={`Editar ${p.nombre}`} onClick={() => setFormulario(p._id)}>
                              Editar
                            </button>
                            <button
                              type="button"
                              className={botonTextoPeligro}
                              aria-label={`Quitar ${p.nombre}`}
                              disabled={p.reservados > 0 || quitado.pendiente}
                              title={p.reservados > 0 ? "Ese plato ya tiene pedidos: no se puede quitar." : undefined}
                              onClick={() => setAQuitar(p)}
                            >
                              Quitar
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {editable && dia.platos.length > 0 && (
                  <button type="button" className={`${botonTexto} self-start`} onClick={() => setCopiando(true)}>
                    Copiar a…
                  </button>
                )}
              </div>
              {editable && (
                <PiePanel avisos={<Avisos error={guardado.error ?? quitado.error} hecho={copiado.hecho ?? guardado.hecho} />}>
                  <button type="button" className={`${botonPrincipal} w-full`} onClick={() => setFormulario("nuevo")}>
                    Agregar plato
                  </button>
                </PiePanel>
              )}
            </>
          )}
        </PanelLateral>
      )}

      {/* Fuera del panel: así el Esc de la ventana no cierra también el panel. */}
      {editable && aQuitar && (
        <Ventana titulo={`¿Quitar ${aQuitar.nombre} del menú de este día?`} alCerrar={() => setAQuitar(null)}>
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" className={botonSecundario} onClick={() => setAQuitar(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className={botonPeligro}
              disabled={quitado.pendiente}
              onClick={async () => {
                await quitado.correr(() => quitar({ platoId: aQuitar._id }), "");
                setAQuitar(null);
              }}
            >
              Quitar
            </button>
          </div>
        </Ventana>
      )}
      {editable && copiando && (
        <Ventana titulo="Copiar a…" alCerrar={() => setCopiando(false)}>
          <CopiarDia desde={dia.fecha} hoy={hoy} accion={copiado} onListo={() => setCopiando(false)} />
        </Ventana>
      )}
    </li>
  );
}

function EstadoPlato({ plato, pasado }: { plato: Plato; pasado: boolean }) {
  const completo = plato.reservados >= plato.cupo;
  return (
    <Estado tono={pasado ? "apagado" : completo ? "atento" : "bien"}>
      {plato.reservados} de {plato.cupo} {plato.reservados === 1 ? "pedida" : "pedidas"}
      {completo && !pasado ? " · completo" : ""}
    </Estado>
  );
}

function FormularioPlato({
  inicial,
  textoGuardar,
  pendiente,
  error,
  onGuardar,
  onCancelar,
}: {
  inicial?: Plato;
  textoGuardar: string;
  pendiente: boolean;
  error: string | null;
  onGuardar: (valor: ValorPlato) => Promise<void>;
  onCancelar: () => void;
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
      aria-label={textoGuardar}
      className="flex flex-1 flex-col"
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
      <div className="flex flex-col gap-5 p-5">
        <label className={etiqueta}>
          Nombre
          <input className={campo} value={nombre} maxLength={60} onChange={(e) => setNombre(e.target.value)} required autoFocus={!inicial} />
        </label>
        <label className={etiqueta}>
          Descripción (opcional)
          <input className={campo} value={descripcion} maxLength={300} onChange={(e) => setDescripcion(e.target.value)} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={etiqueta}>
            Precio (en pesos)
            <input className={`${campo} cifras`} inputMode="decimal" maxLength={12} value={precio} placeholder="Ej: 6500" onChange={(e) => setPrecio(e.target.value)} required />
          </label>
          <label className={etiqueta}>
            Cupo (viandas)
            <input className={`${campo} cifras`} inputMode="numeric" maxLength={3} value={cupo} onChange={(e) => setCupo(e.target.value)} required />
          </label>
        </div>
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1.5 text-sm font-semibold text-text-muted">Guarniciones permitidas</legend>
          {guarniciones.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {guarniciones.map((g, i) => (
                <li key={g} className="flex min-h-11 items-center rounded-full border border-rule pl-4">
                  <span>{g}</span>
                  <button
                    type="button"
                    aria-label={`Quitar guarnición ${g}`}
                    className="size-11 rounded-full font-bold text-danger"
                    onClick={() => setGuarniciones(quitarGuarnicion(guarniciones, i))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label className={etiqueta}>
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
          <button type="button" className={`${botonTexto} self-start`} onClick={sumarGuarnicion}>
            + Agregar guarnición
          </button>
        </fieldset>
      </div>
      <PiePanel avisos={<Avisos error={aviso ?? error} hecho={null} />}>
        <button type="button" className={botonSecundario} onClick={onCancelar}>
          Cancelar
        </button>
        <button type="submit" className={botonPrincipal} disabled={pendiente}>
          {textoGuardar}
        </button>
      </PiePanel>
    </form>
  );
}

function CopiarDia({
  desde,
  hoy,
  accion,
  onListo,
}: {
  desde: string;
  hoy: string;
  accion: ReturnType<typeof useAccion>;
  onListo: () => void;
}) {
  const copiar = useMutation(api.viandasMenu.copiarDia);
  const [hacia, setHacia] = useState("");

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await accion.correr(() => copiar({ desde, hacia }), `Menú copiado al ${etiquetaDia(hacia)}.`);
        if (ok) onListo();
      }}
    >
      <label className={etiqueta}>
        Copiar este día al
        <input type="date" className={campo} min={hoy} value={hacia} onChange={(e) => setHacia(e.target.value)} required />
      </label>
      <p className="text-sm text-text-muted">Copia los platos, sin pedidos. El día elegido no puede tener platos cargados.</p>
      <Avisos error={accion.error} hecho={null} />
      <div className="flex flex-wrap justify-between gap-2">
        <button type="button" className={botonSecundario} onClick={onListo}>
          Cancelar
        </button>
        <button type="submit" className={botonPrincipal} disabled={accion.pendiente || hacia === ""}>
          Copiar
        </button>
      </div>
    </form>
  );
}

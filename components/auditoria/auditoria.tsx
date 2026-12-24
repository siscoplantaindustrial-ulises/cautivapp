"use client";

import { usePaginatedQuery, useQuery } from "convex/react";
import { Component, Fragment, useMemo, useState, type ReactNode } from "react";
import type { TextosAuditoria } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { AUDIT_ACCIONES, AUDIT_ENTIDADES, isAuditAccion } from "@/convex/_lib/auditCatalog";
import { botonSecundario, campo } from "@/components/acceso/estilos";
import {
  botonFila,
  botonTexto,
  EncabezadoPanel,
  EncabezadoSeccion,
  filaPanel,
  PanelLateral,
  pantallaPanel,
} from "@/components/panel/piezas";
import { formatearFecha, filasDetalle, type TextosDetalle } from "@/lib/auditoria/formato";
import { rangoDeFechas } from "@/lib/auditoria/rango";

const TAMANO_PAGINA = 25;

type Fila = NonNullable<ReturnType<typeof usePaginatedQuery<typeof api.audit.list>>["results"]>[number];

interface Props {
  textos: TextosAuditoria;
  estados: Record<string, string>;
  permisos: Record<string, string>;
  zonaHoraria: string;
}

/** Panel > Auditoría: registro paginado, agrupado por día, con filtros por fecha, usuario, acción y entidad (RF2, S12). */
export function PantallaAuditoria(props: Props) {
  return (
    <div className={pantallaPanel}>
      <EncabezadoPanel titulo={props.textos.titulo} />
      <Limite textos={props.textos}>
        {(reintentar) => <Registro key={reintentar} {...props} />}
      </Limite>
    </div>
  );
}

/** A failing query throws while rendering: show the screen's error state instead of the generic one. */
class Limite extends Component<
  { textos: TextosAuditoria; children: (intento: number) => ReactNode },
  { fallo: boolean; intento: number }
> {
  state = { fallo: false, intento: 0 };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  render() {
    if (!this.state.fallo) return this.props.children(this.state.intento);
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="font-semibold text-danger">{this.props.textos.error}</p>
        <button
          type="button"
          className={botonSecundario}
          onClick={() => this.setState((s) => ({ fallo: false, intento: s.intento + 1 }))}
        >
          {this.props.textos.reintentar}
        </button>
      </div>
    );
  }
}

function Registro({ textos, estados, permisos, zonaHoraria }: Props) {
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [userId, setUserId] = useState("");
  const [accion, setAccion] = useState("");
  const [entidad, setEntidad] = useState("");
  /** En el celular los filtros arrancan plegados. */
  const [desplegados, setDesplegados] = useState(false);
  // Los registros no cambian: la fila elegida se puede guardar entera.
  const [abierta, setAbierta] = useState<Fila | null>(null);

  const rango = useMemo(() => rangoDeFechas(desde, hasta, zonaHoraria), [desde, hasta, zonaHoraria]);
  const { results, status, loadMore } = usePaginatedQuery(
    api.audit.list,
    rango.invalido
      ? "skip"
      : {
          ...(rango.desde !== undefined && { desde: rango.desde }),
          ...(rango.hasta !== undefined && { hasta: rango.hasta }),
          ...(userId !== "" && { userId: userId as Id<"users"> }),
          ...(isAuditAccion(accion) && { accion }),
          ...(AUDIT_ENTIDADES.includes(entidad as (typeof AUDIT_ENTIDADES)[number]) && {
            entidad: entidad as (typeof AUDIT_ENTIDADES)[number],
          }),
        },
    { initialNumItems: TAMANO_PAGINA },
  );

  // Usuarios del filtro: todo el personal con membresía (audit:actores), no solo los vistos.
  const usuarios = useQuery(api.audit.actores) ?? [];

  const detalle: TextosDetalle = useMemo(
    () => ({
      claves: textos.claves,
      valores: { ...estados, ...permisos },
      si: textos.detalle.si,
      no: textos.detalle.no,
      sinValor: textos.detalle.sinValor,
    }),
    [textos, estados, permisos],
  );

  const puestos = [desde, hasta, userId, accion, entidad].filter((v) => v !== "").length;
  function limpiar() {
    setDesde("");
    setHasta("");
    setUserId("");
    setAccion("");
    setEntidad("");
  }

  const quien = (fila: Fila) => (fila.userId === null ? textos.sistema : (fila.actorNombre ?? textos.sinNombre));
  const queHizo = (fila: Fila) => (isAuditAccion(fila.accion) ? textos.acciones[fila.accion] : fila.accion);
  const fechaInput = `${campo} min-w-0 flex-1 lg:w-36 lg:flex-none lg:text-sm`;
  const lista = `${campo} lg:w-0 lg:min-w-28 lg:flex-1 lg:text-sm`;
  const rotulo = "flex items-center gap-2 text-sm font-semibold text-text-muted";

  return (
    <>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 lg:hidden">
          <button
            type="button"
            className={botonSecundario}
            aria-expanded={desplegados}
            aria-controls="auditoria-filtros"
            onClick={() => setDesplegados((v) => !v)}
          >
            {textos.filtros.titulo}
            {puestos > 0 && ` (${puestos})`}
          </button>
          {puestos > 0 && (
            <button type="button" className={botonTexto} onClick={limpiar}>
              {textos.filtros.limpiar}
            </button>
          )}
        </div>
        <form
          id="auditoria-filtros"
          className={`${desplegados ? "flex" : "hidden"} flex-col gap-2 lg:flex lg:flex-row lg:flex-wrap lg:items-center`}
          aria-label={textos.filtros.titulo}
          onSubmit={(e) => e.preventDefault()}
        >
          <label className={rotulo}>
            <span className="w-12 flex-none lg:w-auto">{textos.filtros.desde}</span>
            <input type="date" className={fechaInput} value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className={rotulo}>
            <span className="w-12 flex-none lg:w-auto">{textos.filtros.hasta}</span>
            <input type="date" className={fechaInput} value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
          </label>
          <select className={lista} aria-label={textos.filtros.usuario} value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">{textos.filtros.todosUsuarios}</option>
            {usuarios.map(({ userId: id, nombre }) => (
              <option key={id} value={id}>
                {nombre}
              </option>
            ))}
          </select>
          <select className={lista} aria-label={textos.filtros.accion} value={accion} onChange={(e) => setAccion(e.target.value)}>
            <option value="">{textos.filtros.todasAcciones}</option>
            {AUDIT_ACCIONES.map((a) => (
              <option key={a} value={a}>
                {textos.acciones[a]}
              </option>
            ))}
          </select>
          <select className={lista} aria-label={textos.filtros.entidad} value={entidad} onChange={(e) => setEntidad(e.target.value)}>
            <option value="">{textos.filtros.todasEntidades}</option>
            {AUDIT_ENTIDADES.map((x) => (
              <option key={x} value={x}>
                {textos.entidades[x]}
              </option>
            ))}
          </select>
          {puestos > 0 && (
            <button type="button" className={`${botonTexto} hidden lg:inline-flex`} onClick={limpiar}>
              {textos.filtros.limpiar}
            </button>
          )}
        </form>
        {/* Fuera del formulario: con los filtros plegados el error se tiene que ver igual. */}
        {rango.invalido && (
          <p role="alert" className="font-semibold text-danger">
            {textos.filtros.rangoInvalido}
          </p>
        )}
      </div>

      {rango.invalido ? null : status === "LoadingFirstPage" ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : results.length === 0 ? (
        <p className="text-text-muted">{textos.vacio}</p>
      ) : (
        <div className="flex flex-col gap-6">
          {porDia(results, zonaHoraria).map(({ clave, titulo, anio, filas }) => (
            <section key={clave} aria-labelledby={`auditoria-${clave}`}>
              <EncabezadoSeccion id={`auditoria-${clave}`} titulo={titulo} detalle={anio} />
              <ul>
                {filas.map((fila) => (
                  <li key={fila.id} className={`${filaPanel} flex gap-3 ${fila.id === abierta?.id ? "bg-text/5" : ""}`}>
                    <span className="cifras flex-none text-text-muted">{formatearFecha(fila.fecha, zonaHoraria).slice(11, 16)}</span>
                    <button type="button" className={`${botonFila} flex-1 [overflow-wrap:anywhere]`} onClick={() => setAbierta(fila)}>
                      <span className="font-semibold">{quien(fila)}</span>
                      <span className="text-text-muted"> · {queHizo(fila)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {status === "CanLoadMore" && (
            <div>
              <button type="button" className={botonSecundario} onClick={() => loadMore(TAMANO_PAGINA)}>
                {textos.masResultados}
              </button>
            </div>
          )}
          {status === "LoadingMore" && (
            <p role="status" className="text-text-muted">
              {textos.cargandoMas}
            </p>
          )}
          {status === "Exhausted" && <p className="text-sm text-text-muted">{textos.fin}</p>}
        </div>
      )}

      {abierta && (
        <PanelLateral titulo={queHizo(abierta)} cerrar={textos.detalle.cerrar} alCerrar={() => setAbierta(null)}>
          <div className="flex flex-col gap-5 p-5">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 [overflow-wrap:anywhere]">
              <Dato nombre={textos.campos.fecha}>{formatearFecha(abierta.fecha, zonaHoraria)}</Dato>
              <Dato nombre={textos.campos.usuario}>{quien(abierta)}</Dato>
              <Dato nombre={textos.campos.entidad}>
                {(textos.entidades as Record<string, string>)[abierta.entidad] ?? abierta.entidad}
              </Dato>
              {abierta.motivo !== null && <Dato nombre={textos.campos.motivo}>{abierta.motivo}</Dato>}
              {abierta.autorizadoPorNombre !== null && (
                <Dato nombre={textos.campos.autorizadoPor}>{abierta.autorizadoPorNombre}</Dato>
              )}
            </dl>
            <Valores titulo={textos.detalle.antes} valor={abierta.antes} textos={textos} detalle={detalle} />
            <Valores titulo={textos.detalle.despues} valor={abierta.despues} textos={textos} detalle={detalle} />
          </div>
        </PanelLateral>
      )}
    </>
  );
}

/** Agrupa las filas (ya vienen de la más nueva a la más vieja) por día del reloj del bar. */
function porDia(filas: Fila[], zona: string) {
  const formato = new Intl.DateTimeFormat("es-AR", { timeZone: zona, weekday: "long", day: "numeric", month: "long" });
  const dias: { clave: string; titulo: string; anio: string; filas: Fila[] }[] = [];
  for (const fila of filas) {
    const fecha = formatearFecha(fila.fecha, zona).slice(0, 10);
    const clave = fecha.replaceAll("/", "-");
    const ultimo = dias.at(-1);
    if (ultimo?.clave === clave) {
      ultimo.filas.push(fila);
      continue;
    }
    const texto = formato.format(fila.fecha).replace(",", "");
    dias.push({ clave, titulo: texto.charAt(0).toUpperCase() + texto.slice(1), anio: fecha.slice(6), filas: [fila] });
  }
  return dias;
}

function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-text-muted">{nombre}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Valores({
  titulo,
  valor,
  textos,
  detalle,
}: {
  titulo: string;
  valor: unknown;
  textos: TextosAuditoria;
  detalle: TextosDetalle;
}) {
  const filas = filasDetalle(valor, detalle);
  return (
    <section className="border-t border-rule pt-4">
      <h3 className="mb-2 font-bold">{titulo}</h3>
      {filas.length === 0 ? (
        <p className="text-text-muted">{textos.detalle.sinDatos}</p>
      ) : (
        <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1 [overflow-wrap:anywhere]">
          {filas.map((f, i) => (
            <Fragment key={`${f.clave}-${i}`}>
              {f.clave !== "" && <dt className="text-text-muted">{f.clave}</dt>}
              <dd className={f.clave === "" ? "col-span-2" : ""}>{f.texto}</dd>
            </Fragment>
          ))}
        </dl>
      )}
    </section>
  );
}

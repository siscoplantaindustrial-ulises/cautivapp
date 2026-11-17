"use client";

import { usePaginatedQuery } from "convex/react";
import { Component, Fragment, useMemo, useState, type ReactNode } from "react";
import type { TextosAuditoria } from "@/bars";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { AUDIT_ACCIONES, AUDIT_ENTIDADES, isAuditAccion } from "@/convex/_lib/auditCatalog";
import { botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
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

/** Panel > Auditoría: registro paginado con filtros por fecha, usuario, acción y entidad (RF2, S12). */
export function PantallaAuditoria(props: Props) {
  return (
    <>
      <header>
        <h1 className="text-3xl font-bold">{props.textos.titulo}</h1>
        <p className="text-text-muted">{props.textos.intro}</p>
      </header>
      <Limite textos={props.textos}>
        {(reintentar) => <Registro key={reintentar} {...props} />}
      </Limite>
    </>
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
      <div role="alert" className={`${tarjeta} flex flex-col items-start gap-3`}>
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
  const [vistos, setVistos] = useState<ReadonlyMap<string, string>>(new Map());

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

  // Usuarios del filtro: `staff:list` pide users.manage (y no trae userId), así que
  // las opciones salen de los actores ya vistos en los registros cargados.
  const nuevos = results.filter((f) => f.userId !== null && !vistos.has(f.userId));
  if (nuevos.length > 0) {
    const siguiente = new Map(vistos);
    for (const f of nuevos) siguiente.set(f.userId as string, f.actorNombre ?? textos.sinNombre);
    setVistos(siguiente);
  }
  const usuarios = [...vistos].sort((a, b) => a[1].localeCompare(b[1], "es"));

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

  const hayFiltros = desde !== "" || hasta !== "" || userId !== "" || accion !== "" || entidad !== "";
  function limpiar() {
    setDesde("");
    setHasta("");
    setUserId("");
    setAccion("");
    setEntidad("");
  }

  return (
    <>
      <form className={`${tarjeta} flex flex-col gap-3`} aria-label={textos.filtros.titulo} onSubmit={(e) => e.preventDefault()}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className={etiqueta}>
            {textos.filtros.desde}
            <input type="date" className={campo} value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className={etiqueta}>
            {textos.filtros.hasta}
            <input type="date" className={campo} value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} />
          </label>
          <label className={etiqueta}>
            {textos.filtros.usuario}
            <select className={campo} value={userId} onChange={(e) => setUserId(e.target.value)}>
              <option value="">{textos.filtros.todos}</option>
              {usuarios.map(([id, nombre]) => (
                <option key={id} value={id}>
                  {nombre}
                </option>
              ))}
            </select>
          </label>
          <label className={etiqueta}>
            {textos.filtros.accion}
            <select className={campo} value={accion} onChange={(e) => setAccion(e.target.value)}>
              <option value="">{textos.filtros.todas}</option>
              {AUDIT_ACCIONES.map((a) => (
                <option key={a} value={a}>
                  {textos.acciones[a]}
                </option>
              ))}
            </select>
          </label>
          <label className={etiqueta}>
            {textos.filtros.entidad}
            <select className={campo} value={entidad} onChange={(e) => setEntidad(e.target.value)}>
              <option value="">{textos.filtros.todas}</option>
              {AUDIT_ENTIDADES.map((x) => (
                <option key={x} value={x}>
                  {textos.entidades[x]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-sm text-text-muted">{textos.filtros.usuariosAyuda}</p>
        {rango.invalido && (
          <p role="alert" className="font-semibold text-danger">
            {textos.filtros.rangoInvalido}
          </p>
        )}
        {hayFiltros && (
          <div>
            <button type="button" className={botonSecundario} onClick={limpiar}>
              {textos.filtros.limpiar}
            </button>
          </div>
        )}
      </form>

      {rango.invalido ? null : status === "LoadingFirstPage" ? (
        <p role="status" className="text-text-muted">
          {textos.cargando}
        </p>
      ) : results.length === 0 ? (
        <p className="text-text-muted">{textos.vacio}</p>
      ) : (
        <>
          <div className="overflow-x-auto border-t border-rule">
            <table className="w-full min-w-[56rem] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-rule text-text-muted">
                  <th scope="col" className="py-2 pr-3 font-semibold">{textos.columnas.fecha}</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">{textos.columnas.usuario}</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">{textos.columnas.accion}</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">{textos.columnas.entidad}</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">{textos.columnas.motivo}</th>
                  <th scope="col" className="py-2 pr-3 font-semibold">{textos.columnas.autorizadoPor}</th>
                  <th scope="col" className="py-2 font-semibold">
                    <span className="sr-only">{textos.detalle.ver}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {results.map((fila) => (
                  <FilaRegistro key={fila.id} fila={fila} textos={textos} detalle={detalle} zona={zonaHoraria} />
                ))}
              </tbody>
            </table>
          </div>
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
        </>
      )}
    </>
  );
}

function FilaRegistro({
  fila,
  textos,
  detalle,
  zona,
}: {
  fila: Fila;
  textos: TextosAuditoria;
  detalle: TextosDetalle;
  zona: string;
}) {
  const [abierta, setAbierta] = useState(false);
  const idDetalle = `auditoria-${fila.id}`;
  const accion = isAuditAccion(fila.accion) ? textos.acciones[fila.accion] : fila.accion;
  const entidad = (textos.entidades as Record<string, string>)[fila.entidad] ?? fila.entidad;
  const celda = "py-2 pr-3 align-top";
  return (
    <Fragment>
      <tr className="border-b border-rule">
        <td className={`${celda} whitespace-nowrap tabular-nums`}>{formatearFecha(fila.fecha, zona)}</td>
        <td className={celda}>{fila.userId === null ? textos.sistema : (fila.actorNombre ?? textos.sinNombre)}</td>
        <td className={celda}>{accion}</td>
        <td className={celda}>{entidad}</td>
        <td className={celda}>{fila.motivo ?? textos.detalle.sinValor}</td>
        <td className={celda}>{fila.autorizadoPorNombre ?? textos.detalle.sinValor}</td>
        <td className="py-1 align-top">
          <button
            type="button"
            className={`${botonSecundario} whitespace-nowrap`}
            aria-expanded={abierta}
            aria-controls={idDetalle}
            onClick={() => setAbierta((v) => !v)}
          >
            {abierta ? textos.detalle.ocultar : textos.detalle.ver}
          </button>
        </td>
      </tr>
      {abierta && (
        <tr id={idDetalle} className="border-b border-rule">
          <td colSpan={7} className="py-3">
            <div className="grid gap-4 sm:grid-cols-2">
              <Valores titulo={textos.detalle.antes} valor={fila.antes} textos={textos} detalle={detalle} />
              <Valores titulo={textos.detalle.despues} valor={fila.despues} textos={textos} detalle={detalle} />
            </div>
          </td>
        </tr>
      )}
    </Fragment>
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
    <section className={tarjeta}>
      <h3 className="mb-2 font-bold">{titulo}</h3>
      {filas.length === 0 ? (
        <p className="text-text-muted">{textos.detalle.sinDatos}</p>
      ) : (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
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

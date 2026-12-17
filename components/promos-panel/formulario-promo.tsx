"use client";

import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type FormEvent, type ReactNode } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "@/components/acceso/estilos";
import { Avisos } from "@/components/acceso/use-accion";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { mensajeDeError } from "@/lib/acceso/errores";
import { formatearPesos } from "@/lib/carta/dinero";
import { alternar, camposDeTipo, convertirPromo, formDePromo, formVacio, type FormPromo, type ValorPromo } from "@/lib/promos-panel/formulario";
import { textoEjemplo, textoGuardar, textoLibre } from "@/lib/promos-panel/etiquetas";
import type { PromoFila } from "./pantalla-promos";

type Textos = BarCopy["promosPanel"];
type Resultado = FunctionReturnType<typeof api.promos.vistaPreviaPromo>;
type Aviso = Resultado["avisos"][number];

const TIPOS = ["porcentaje", "monto", "dosPorUno", "libre"] as const;
// De lunes a domingo; los valores son los del servidor (0 = domingo).
const DIAS_ORDEN = [1, 2, 3, 4, 5, 6, 0];

const conIds = (v: ValorPromo) => ({
  ...v,
  productIds: v.productIds as Id<"products">[] | undefined,
  categoryIds: v.categoryIds as Id<"categories">[] | undefined,
});

/** Alta y edición de una promo (S1 S11): valida lo evidente, muestra la vista previa y los avisos que no bloquean. */
export function FormularioPromo({
  promo,
  t,
  mensajes,
  verCarta,
  onTerminar,
}: {
  promo: PromoFila | null;
  t: Textos;
  mensajes: MensajesApi;
  /** `products.read`: sin él no se pueden listar productos ni categorías para elegir. */
  verCarta: boolean;
  onTerminar: () => void;
}) {
  const f = t.formulario;
  const convex = useConvex();
  const crear = useMutation(api.promos.crear);
  const actualizar = useMutation(api.promos.actualizar);
  const productos = useQuery(api.products.listar, verCarta ? {} : "skip");
  const categorias = useQuery(api.categories.listar, verCarta ? {} : "skip");
  const [form, setForm] = useState<FormPromo>(() => (promo === null ? formVacio() : formDePromo(promo)));
  const [error, setError] = useState<string | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const [vista, setVista] = useState<Resultado | null>(null);
  const [montoLibre, setMontoLibre] = useState<number | null>(null);
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const cambiar = (parte: Partial<FormPromo>) => setForm((x) => ({ ...x, ...parte }));
  const campos = camposDeTipo(form.tipo);
  // La libre no se arma con toda la cuenta: al elegirla, un alcance "cuenta" pasa a productos.
  const elegirTipo = (tipo: FormPromo["tipo"]) => cambiar({ tipo, ...(tipo === "libre" && form.alcance === "cuenta" ? { alcance: "producto" as const } : {}) });

  async function cargarVista(valor: ValorPromo) {
    const v = await convex.query(api.promos.vistaPreviaPromo, {
      ...conIds(valor),
      ...(promo === null ? {} : { promoId: promo.id }),
    });
    setVista(v);
    setMontoLibre(valor.tipo === "libre" ? (valor.valor ?? 0) : null);
    return v;
  }

  async function verVista() {
    setError(null);
    setHecho(null);
    const r = convertirPromo(form);
    if (!r.ok) return setError(r.mensaje);
    setPendiente(true);
    try {
      const v = await cargarVista(r.valor);
      setAvisos(v.avisos);
    } catch (e) {
      setError(mensajeDeError(e, mensajes));
    } finally {
      setPendiente(false);
    }
  }

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setHecho(null);
    const r = convertirPromo(form);
    if (!r.ok) return setError(r.mensaje);
    setPendiente(true);
    try {
      // S11: la vista previa y los avisos se muestran junto al resultado de guardar.
      await cargarVista(r.valor);
      const res = promo === null ? await crear(conIds(r.valor)) : await actualizar({ promoId: promo.id, ...conIds(r.valor) });
      setAvisos(res.avisos);
      setHecho(promo === null || promo.estado === "borrador" ? f.guardada : f.actualizada);
    } catch (err) {
      setError(mensajeDeError(err, mensajes));
    } finally {
      setPendiente(false);
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" aria-label={promo === null ? f.tituloNueva : f.tituloEditar}>
      <h2 className="text-2xl font-bold">{promo === null ? f.tituloNueva : f.tituloEditar}</h2>
      <div className={`${tarjeta} flex flex-col gap-4`}>
        <label className={etiqueta}>
          {f.nombre}
          <input className={campo} autoComplete="off" maxLength={80} placeholder={f.nombreEjemplo} value={form.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className={etiqueta}>{f.tipo}</legend>
          <div className="flex flex-wrap gap-2">
            {TIPOS.map((x) => (
              <Opcion key={x} activa={form.tipo === x} onClick={() => elegirTipo(x)}>
                {t.tiposSelector[x]}
              </Opcion>
            ))}
          </div>
        </fieldset>
        {!campos.valor ? (
          <p className="text-sm text-text-muted">{f.dosPorUnoAyuda}</p>
        ) : (
          <label className={etiqueta}>
            {form.tipo === "porcentaje" ? f.valorPorcentaje : form.tipo === "libre" ? f.valorLibre : f.valorMonto}
            <input className={campo} inputMode="decimal" value={form.valor} onChange={(e) => cambiar({ valor: e.target.value })} />
          </label>
        )}
        {form.tipo === "libre" && <p className="text-sm text-text-muted">{f.libreAyuda}</p>}
        <fieldset className="flex flex-col gap-2">
          <legend className={etiqueta}>{f.alcance}</legend>
          <div className="flex flex-wrap gap-2">
            {campos.alcances.map((x) => (
              <Opcion key={x} activa={form.alcance === x} onClick={() => cambiar({ alcance: x })}>
                {t.alcances[x]}
              </Opcion>
            ))}
          </div>
        </fieldset>
        {form.alcance === "cuenta" && <p className="text-sm text-text-muted">{f.cuentaAyuda}</p>}
        {form.alcance !== "cuenta" && !verCarta && <p className="text-sm font-semibold text-text-muted">{f.sinPermisoCarta}</p>}
        {form.alcance === "producto" && verCarta && (
          <Selector
            titulo={f.productos}
            vacio={f.sinProductos}
            cargando={t.cargando}
            opciones={productos?.map((p) => ({ id: p._id, nombre: `${p.nombre} · ${formatearPesos(p.precio)}` }))}
            elegidos={form.productIds}
            alAlternar={(id) => cambiar({ productIds: alternar(form.productIds, id) })}
          />
        )}
        {form.alcance === "categoria" && verCarta && (
          <Selector
            titulo={f.categorias}
            vacio={f.sinProductos}
            cargando={t.cargando}
            opciones={categorias?.map((c) => ({ id: c._id, nombre: c.nombre }))}
            elegidos={form.categoryIds}
            alAlternar={(id) => cambiar({ categoryIds: alternar(form.categoryIds, id) })}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={etiqueta}>
            {f.desde}
            <input type="date" className={campo} value={form.vigenciaDesde} onChange={(e) => cambiar({ vigenciaDesde: e.target.value })} />
          </label>
          <label className={etiqueta}>
            {f.hasta}
            <input type="date" className={campo} value={form.vigenciaHasta} onChange={(e) => cambiar({ vigenciaHasta: e.target.value })} />
          </label>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className={etiqueta}>{f.dias}</legend>
          <div className="flex flex-wrap gap-2">
            {DIAS_ORDEN.map((d) => (
              <Opcion key={d} activa={form.dias.includes(d)} onClick={() => cambiar({ dias: alternar(form.dias, d) })}>
                {t.dias[d]}
              </Opcion>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={etiqueta}>
            {f.horaDesde}
            <input type="time" step={60} className={`${campo} tabular-nums`} value={form.horaDesde} onChange={(e) => cambiar({ horaDesde: e.target.value })} />
          </label>
          <label className={etiqueta}>
            {f.horaHasta}
            <input type="time" step={60} className={`${campo} tabular-nums`} value={form.horaHasta} onChange={(e) => cambiar({ horaHasta: e.target.value })} />
          </label>
        </div>
        {campos.limite && (
          <label className={etiqueta}>
            {f.limite}
            <input className={campo} inputMode="numeric" maxLength={7} value={form.limiteUsos} onChange={(e) => cambiar({ limiteUsos: e.target.value })} />
            <span className="text-xs font-normal">{f.limiteAyuda}</span>
          </label>
        )}
      </div>
      {vista !== null && <VistaPrevia vista={vista} t={t} tipo={form.tipo} libre={montoLibre === null ? undefined : { monto: montoLibre }} />}
      <Avisos error={error} hecho={hecho} />
      <AvisosPromo avisos={avisos} t={t} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={botonPrincipal} disabled={pendiente}>
          {pendiente ? f.guardando : textoGuardar(f, promo?.estado ?? null)}
        </button>
        <button type="button" className={botonSecundario} disabled={pendiente} onClick={verVista}>
          {f.verVistaPrevia}
        </button>
        <button type="button" className={botonSecundario} onClick={onTerminar}>
          {f.cancelar}
        </button>
      </div>
    </form>
  );
}

function Opcion({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      onClick={onClick}
      className={`min-h-12 rounded-full px-4 text-sm font-semibold transition ${activa ? "border border-on-seleccion bg-seleccion text-on-seleccion" : "border border-rule bg-surface text-text"}`}
    >
      {children}
    </button>
  );
}

function Selector({
  titulo,
  vacio,
  cargando,
  opciones,
  elegidos,
  alAlternar,
}: {
  titulo: string;
  vacio: string;
  cargando: string;
  opciones: { id: string; nombre: string }[] | undefined;
  elegidos: readonly string[];
  alAlternar: (id: string) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={etiqueta}>{titulo}</legend>
      {opciones === undefined ? (
        <p role="status" className="text-sm text-text-muted">
          {cargando}
        </p>
      ) : opciones.length === 0 ? (
        <p className="text-sm text-text-muted">{vacio}</p>
      ) : (
        <ul className="flex max-h-64 flex-col overflow-y-auto rounded-xl border border-rule">
          {opciones.map((o) => (
            <li key={o.id} className="border-b border-rule last:border-0">
              <label className="flex min-h-12 items-center gap-3 px-3">
                <input type="checkbox" className="size-5" checked={elegidos.includes(o.id)} onChange={() => alAlternar(o.id)} />
                <span className="min-w-0 [overflow-wrap:anywhere]">{o.nombre}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}

/** S11 "vista previa al guardar": precios de ejemplo de cada producto que alcanza la promo. */
export function VistaPrevia({ vista, t, tipo, libre }: { vista: Pick<Resultado, "ejemplos">; t: Textos; tipo: FormPromo["tipo"]; libre?: { monto: number } }) {
  const p = t.vistaPrevia;
  return (
    <section aria-label={p.titulo} className={`${tarjeta} flex flex-col gap-3`}>
      <h3 className="text-xl font-bold">{p.titulo}</h3>
      <p className="text-sm text-text-muted">{p.ayuda}</p>
      {libre !== undefined && (
        <div className="flex flex-col gap-1">
          <p className="font-semibold">{textoLibre(p.libreResumen, libre.monto)}</p>
          <p className="text-sm">{p.libreRegla}</p>
        </div>
      )}
      {vista.ejemplos.length === 0 ? (
        <p role="status">{p.vacio}</p>
      ) : (
        <ul className="flex max-h-72 flex-col gap-3 overflow-y-auto">
          {vista.ejemplos.map((e) => (
            <li key={e.productId} className="flex flex-col text-sm">
              <span className="font-semibold">{e.nombre}</span>
              {libre !== undefined ? (
                <span className="cifras">{textoEjemplo(p.libreEjemplo, e.precioLista, 0)}</span>
              ) : (
                <>
                  <span className="cifras">{textoEjemplo(tipo === "dosPorUno" ? p.dosPorUnoUna : p.unaUnidad, e.precioLista, e.precioUnaUnidad)}</span>
                  <span className="cifras">{textoEjemplo(tipo === "dosPorUno" ? p.dosPorUnoDos : p.dosUnidades, e.totalDosUnidadesLista, e.totalDosUnidades)}</span>
                  {e.gratis && <span className="font-semibold text-danger">{p.gratis}</span>}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** S11 "aviso al guardar": no bloquea, pero se ve. El texto viene del servidor, ya en español. */
export function AvisosPromo({ avisos, t }: { avisos: readonly { codigo: string; mensaje: string }[]; t: Textos }) {
  if (avisos.length === 0) return null;
  return (
    <div role="alert" data-testid="avisos-promo" className={`${tarjeta} flex flex-col gap-2 border-danger`}>
      <p className="font-semibold text-danger">{t.avisos.titulo}</p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {avisos.map((a, i) => (
          <li key={`${a.codigo}-${i}`}>{a.mensaje}</li>
        ))}
      </ul>
    </div>
  );
}

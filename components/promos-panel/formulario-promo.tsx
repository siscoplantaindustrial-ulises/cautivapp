"use client";

import { useConvex, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta } from "@/components/acceso/estilos";
import { Avisos, useAccion } from "@/components/acceso/use-accion";
import { botonTexto, botonTextoPeligro, Fichas, PanelLateral, PiePanel, Ventana } from "@/components/panel/piezas";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { EstadoPromo } from "@/convex/_lib/promos";
import { mensajeDeError } from "@/lib/acceso/errores";
import { formatearPesos } from "@/lib/carta/dinero";
import { accionesDeEstado, alternar, camposDeTipo, convertirPromo, formDePromo, formVacio, sePuedeEditar, type FormPromo, type ValorPromo } from "@/lib/promos-panel/formulario";
import { textoEjemplo, textoGuardar, textoLibre, usosTexto } from "@/lib/promos-panel/etiquetas";
import type { PromoFila } from "./pantalla-promos";
import { ResumenPromo } from "./resumen-promo";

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

export type Confirmacion = "vencer" | "borrar";

/**
 * Panel lateral de una promo: alta y edición (S1 S11) con dar por vencida y borrar (S14) al final. Una vencida no se
 * edita: muestra qué era y deja borrarla.
 */
export function EditorPromo({
  promo,
  t,
  mensajes,
  verCarta,
  onCerrar,
  onHecho,
}: {
  promo: PromoFila | null;
  t: Textos;
  mensajes: MensajesApi;
  /** `products.read`: sin él no se pueden listar productos ni categorías para elegir. */
  verCarta: boolean;
  onCerrar: () => void;
  /** La promo se venció o se borró: el panel se cierra y el aviso queda en la pantalla. */
  onHecho: (texto: string) => void;
}) {
  const cambiarEstado = useMutation(api.promos.cambiarEstado);
  const eliminar = useMutation(api.promos.eliminar);
  const accion = useAccion(mensajes);
  const [confirmando, setConfirmando] = useState<Confirmacion | null>(null);
  const [guardando, setGuardando] = useState(false);
  // Con un guardado en vuelo no se cierra: su error se perdería.
  const cerrar = () => {
    if (!guardando) onCerrar();
  };

  async function confirmar() {
    if (promo === null) return;
    const borrar = confirmando === "borrar";
    const ok = await accion.correr(
      () => (borrar ? eliminar({ promoId: promo.id }) : cambiarEstado({ promoId: promo.id, estado: "vencida" })),
      "",
    );
    if (ok) onHecho(borrar ? t.hecho.borrar : t.hecho.vencer);
  }

  const acciones = promo !== null && <AccionesPromo estado={promo.estado as EstadoPromo} t={t} onPedir={setConfirmando} />;

  return (
    <>
      <PanelLateral titulo={promo === null ? t.formulario.tituloNueva : promo.nombre} cerrar={t.formulario.cerrar} alCerrar={cerrar}>
        {promo !== null && !sePuedeEditar(promo.estado as EstadoPromo) ? (
          <div className="flex flex-col gap-5 p-5">
            <ResumenPromo p={promo} t={t} />
            {/* Con tope, el resumen ya muestra los usos. */}
            {promo.tipo !== "libre" && promo.limiteUsos === null && (
              <p className="text-sm text-text-muted">{usosTexto(promo.usosUsados, null, t.usosConTope, t.usosSinTope)}</p>
            )}
            {acciones}
          </div>
        ) : (
          <FormularioPromo promo={promo} t={t} mensajes={mensajes} verCarta={verCarta} onGuardando={setGuardando} onCerrar={cerrar}>
            {acciones}
          </FormularioPromo>
        )}
      </PanelLateral>
      {/* Hermana del panel, no hija: Esc acá no debe cerrar también el panel. */}
      {promo !== null && confirmando !== null && (
        <Ventana
          titulo={`${t.acciones[confirmando]}: ${promo.nombre}`}
          alCerrar={() => {
            if (!accion.pendiente) setConfirmando(null);
          }}
        >
          <ConfirmacionPromo confirmando={confirmando} t={t} pendiente={accion.pendiente} onConfirmar={confirmar} onVolver={() => setConfirmando(null)} />
          <Avisos error={accion.error} hecho={null} />
        </Ventana>
      )}
    </>
  );
}

/** Dar por vencida (solo desde `activa`, S11) y borrar (en todos los estados, S14). Las dos piden confirmación. */
export function AccionesPromo({ estado, t, onPedir }: { estado: EstadoPromo; t: Textos; onPedir: (c: Confirmacion) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-3">
      {accionesDeEstado(estado).some((a) => a.accion === "vencer") && (
        <button type="button" className={botonTexto} onClick={() => onPedir("vencer")}>
          {t.acciones.vencer}
        </button>
      )}
      <button type="button" className={`${botonTextoPeligro} ml-auto`} onClick={() => onPedir("borrar")}>
        {t.acciones.borrar}
      </button>
    </div>
  );
}

export function ConfirmacionPromo({
  confirmando,
  t,
  pendiente,
  onConfirmar,
  onVolver,
}: {
  confirmando: Confirmacion;
  t: Textos;
  pendiente: boolean;
  onConfirmar: () => void;
  onVolver: () => void;
}) {
  const borrar = confirmando === "borrar";
  return (
    <>
      <p className="font-semibold">{borrar ? t.acciones.confirmarBorrar : t.acciones.confirmarVencer}</p>
      <div className="flex flex-wrap justify-between gap-2">
        <button type="button" className={botonSecundario} disabled={pendiente} onClick={onVolver}>
          {t.acciones.volver}
        </button>
        <button type="button" className={botonPeligro} disabled={pendiente} onClick={onConfirmar}>
          {borrar ? t.acciones.siBorrar : t.acciones.si}
        </button>
      </div>
    </>
  );
}

function FormularioPromo({
  promo,
  t,
  mensajes,
  verCarta,
  onGuardando,
  onCerrar,
  children,
}: {
  promo: PromoFila | null;
  t: Textos;
  mensajes: MensajesApi;
  verCarta: boolean;
  onGuardando: (v: boolean) => void;
  onCerrar: () => void;
  children: ReactNode;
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
  // El alta no se cierra al guardar (quedan a la vista los avisos), pero guardar de nuevo la duplicaría.
  const creada = promo === null && hecho !== null;
  const resultado = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (vista !== null) resultado.current?.scrollIntoView({ block: "nearest" });
  }, [vista]);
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
    onGuardando(true);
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
      onGuardando(false);
    }
  }

  const horas = (
    <div className="grid grid-cols-2 gap-4">
      <label className={etiqueta}>
        {f.horaDesde}
        <input type="time" step={60} className={`${campo} tabular-nums`} value={form.horaDesde} onChange={(e) => cambiar({ horaDesde: e.target.value })} />
      </label>
      <label className={etiqueta}>
        {f.horaHasta}
        <input type="time" step={60} className={`${campo} tabular-nums`} value={form.horaHasta} onChange={(e) => cambiar({ horaHasta: e.target.value })} />
      </label>
    </div>
  );

  return (
    <form onSubmit={enviar} className="flex flex-1 flex-col" aria-label={promo === null ? f.tituloNueva : f.tituloEditar}>
      <div className="flex flex-1 flex-col gap-5 p-5">
        {promo !== null && promo.tipo !== "libre" && (
          <p className="text-sm text-text-muted" data-testid="usos-promo">
            {usosTexto(promo.usosUsados, promo.limiteUsos, t.usosConTope, t.usosSinTope)}
          </p>
        )}
        <fieldset disabled={creada} className="flex min-w-0 flex-col gap-5">
          <label className={etiqueta}>
            {f.nombre}
            <input className={campo} autoComplete="off" maxLength={80} placeholder={f.nombreEjemplo} value={form.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} />
          </label>
          <label className={etiqueta}>
            {f.tipo}
            <select className={campo} value={form.tipo} onChange={(e) => elegirTipo(e.target.value as FormPromo["tipo"])}>
              {TIPOS.map((x) => (
                <option key={x} value={x}>
                  {t.tiposSelector[x]}
                </option>
              ))}
            </select>
          </label>
          {!campos.valor ? (
            <p className="text-sm text-text-muted">{f.dosPorUnoAyuda}</p>
          ) : (
            <label className={etiqueta}>
              {form.tipo === "porcentaje" ? f.valorPorcentaje : form.tipo === "libre" ? f.valorLibre : f.valorMonto}
              <input className={campo} inputMode="decimal" value={form.valor} onChange={(e) => cambiar({ valor: e.target.value })} />
            </label>
          )}
          {form.tipo === "libre" && <p className="text-sm text-text-muted">{f.libreAyuda}</p>}
          <label className={etiqueta}>
            {f.alcance}
            <select className={campo} value={form.alcance} onChange={(e) => cambiar({ alcance: e.target.value as FormPromo["alcance"] })}>
              {campos.alcances.map((x) => (
                <option key={x} value={x}>
                  {t.alcances[x]}
                </option>
              ))}
            </select>
          </label>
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
          <Fichas
            leyenda={f.dias}
            opciones={DIAS_ORDEN.map((d) => ({ valor: String(d), texto: t.dias[d] }))}
            elegidas={form.dias.map(String)}
            onAlternar={(d) => cambiar({ dias: alternar(form.dias, Number(d)) })}
          />
          {horas}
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
          {campos.limite && (
            <details open={promo !== null && promo.limiteUsos !== null}>
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-text-muted hover:text-primary">{f.masOpciones}</summary>
              <label className={etiqueta}>
                {f.limite}
                <input className={campo} inputMode="numeric" maxLength={7} value={form.limiteUsos} onChange={(e) => cambiar({ limiteUsos: e.target.value })} />
                <span className="text-xs font-normal">{f.limiteAyuda}</span>
              </label>
            </details>
          )}
        </fieldset>
        {!creada && (
          <button type="button" className={botonSecundario} disabled={pendiente} onClick={verVista}>
            {f.verVistaPrevia}
          </button>
        )}
        <div ref={resultado} className="flex scroll-mb-32 flex-col gap-5 empty:hidden">
          <AvisosPromo avisos={avisos} t={t} />
          {vista !== null && <VistaPrevia vista={vista} t={t} tipo={form.tipo} libre={montoLibre === null ? undefined : { monto: montoLibre }} />}
        </div>
        {children}
      </div>
      <PiePanel avisos={<Avisos error={error} hecho={hecho} />}>
        {creada ? (
          <button type="button" className={`${botonPrincipal} ml-auto`} onClick={onCerrar}>
            {f.cerrar}
          </button>
        ) : (
          <>
            <button type="button" className={botonSecundario} disabled={pendiente} onClick={onCerrar}>
              {f.cancelar}
            </button>
            <button type="submit" className={botonPrincipal} disabled={pendiente}>
              {pendiente ? f.guardando : textoGuardar(f, promo?.estado ?? null)}
            </button>
          </>
        )}
      </PiePanel>
    </form>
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
    <section aria-label={p.titulo} className="flex flex-col gap-3 border-t border-rule pt-4">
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
    <div role="alert" data-testid="avisos-promo" className="flex flex-col gap-2 rounded-xl border border-danger p-4">
      <p className="font-semibold text-danger">{t.avisos.titulo}</p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {avisos.map((a, i) => (
          <li key={`${a.codigo}-${i}`}>{a.mensaje}</li>
        ))}
      </ul>
    </div>
  );
}

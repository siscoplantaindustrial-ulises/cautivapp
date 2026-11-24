"use client";

import { useAuth, useClerk } from "@clerk/nextjs";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { BarCopy, MensajesApi } from "@/bars";
import { api } from "@/convex/_generated/api";
import { pedirBaja } from "@/app/(comensal)/cuenta/acciones";
import { Esquinas } from "@/components/ornamentos/esquinas";
import { Grabado } from "@/components/ornamentos/grabado";
import { MisRecibos } from "@/components/recibos/lista-recibos";
import type { ConfigRecibo } from "@/lib/recibos/pdf";
import { RUTA_INGRESO } from "@/lib/acceso/clerk";
import { mensajeDeError } from "@/lib/acceso/errores";
import { rellenar } from "@/lib/acceso/personal";
import { botonPeligro, botonPrincipal, botonSecundario, campo, etiqueta, tarjeta } from "./estilos";
import { asegurarUsuario, olvidarSesiones, type DatosPropios } from "./sesion";
import { Avisos, useAccion } from "./use-accion";

type Textos = BarCopy["cuenta"];
type Cliente = NonNullable<FunctionReturnType<typeof api.customers.me>>;

interface Props {
  /** Clerk activo: sin esto (build de CI e2e) no hay sesión y solo se ofrece ingresar. */
  activo: boolean;
  textos: Textos;
  idioma: string;
  erroresApi: MensajesApi;
  /** recibo-pdf S3: data to print the receipts listed here. */
  recibo: ConfigRecibo;
}

/** Mi cuenta del comensal (RF3, R6, R7): invitación a ingresar, registro, datos propios y baja. */
export function Cuenta(props: Props) {
  return props.activo ? <ConSesion {...props} /> : <SinSesion textos={props.textos} />;
}

function SinSesion({ textos }: { textos: Textos }) {
  return (
    <section className={`${tarjeta} relative flex flex-col items-start gap-3 overflow-hidden pb-24`}>
      <Grabado variante="llanura" className="absolute inset-x-0 bottom-0 opacity-25" />
      <h2 className="cartel relative text-3xl">{textos.sinSesion.titulo}</h2>
      <p className="relative font-serif text-lg text-text-muted italic">{textos.sinSesion.texto}</p>
      <Link href={RUTA_INGRESO} className={`${botonPrincipal} relative`}>
        {textos.sinSesion.accion}
        <span aria-hidden="true">→</span>
      </Link>
    </section>
  );
}

function Cargando({ mensaje }: { mensaje: string }) {
  return (
    <p role="status" className="text-text-muted">
      {mensaje}
    </p>
  );
}

type Asegurado = { userId: string } & ({ datos: DatosPropios } | { error: string });
type EstadoBaja = "no" | "curso" | "error";

function ConSesion(props: Props) {
  const { textos, erroresApi } = props;
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { userId } = useAuth();
  const { signOut } = useClerk();
  const router = useRouter();
  const ensure = useMutation(api.users.ensureUser);
  const [asegurado, setAsegurado] = useState<Asegurado | null>(null);
  const [baja, setBaja] = useState<EstadoBaja>("no");

  useEffect(() => {
    if (!isAuthenticated || !userId) return;
    let vigente = true;
    asegurarUsuario(userId, () => ensure({})).then(
      (datos) => {
        if (vigente) setAsegurado({ userId, datos });
      },
      (error: unknown) => {
        if (vigente) setAsegurado({ userId, error: mensajeDeError(error, erroresApi) });
      },
    );
    return () => {
      vigente = false;
    };
  }, [isAuthenticated, userId, ensure, erroresApi]);

  async function darDeBaja() {
    // Sin Perfil montado: tras la baja la fila de users ya no existe y `customers.me` fallaría.
    setBaja("curso");
    let respuesta: Awaited<ReturnType<typeof pedirBaja>>;
    try {
      respuesta = await pedirBaja();
    } catch {
      respuesta = { ok: false };
    }
    if (!respuesta.ok) {
      setBaja("error");
      return;
    }
    olvidarSesiones();
    try {
      await signOut({ redirectUrl: "/" });
    } catch {
      router.replace("/");
    }
  }

  if (isLoading) return <Cargando mensaje={textos.cargando} />;
  if (!isAuthenticated) return <SinSesion textos={textos} />;
  if (baja === "curso") return <Cargando mensaje={textos.baja.enCurso} />;
  if (baja === "error") {
    return (
      <section className={`${tarjeta} flex flex-col items-start gap-3`}>
        <p role="alert" className="font-semibold text-danger">
          {textos.baja.error}
        </p>
        <button type="button" className={botonPeligro} onClick={() => void darDeBaja()}>
          {textos.baja.confirmarAccion}
        </button>
      </section>
    );
  }
  if (asegurado === null || asegurado.userId !== userId) return <Cargando mensaje={textos.cargando} />;
  const salir = (
    <button
      type="button"
      className={`${botonSecundario} self-start`}
      onClick={() => {
        olvidarSesiones();
        void signOut({ redirectUrl: "/" });
      }}
    >
      {textos.salir}
    </button>
  );
  if ("error" in asegurado) {
    return (
      <>
        <p role="alert" className="font-semibold text-danger">
          {asegurado.error}
        </p>
        {salir}
      </>
    );
  }
  return (
    <>
      <Perfil {...props} esPersonal={asegurado.datos.estado !== null} onBaja={() => void darDeBaja()} />
      {salir}
    </>
  );
}

function Perfil({
  textos,
  idioma,
  erroresApi,
  recibo,
  esPersonal,
  onBaja,
}: Props & { esPersonal: boolean; onBaja: () => void }) {
  const cliente = useQuery(api.customers.me);
  if (cliente === undefined) return <Cargando mensaje={textos.cargando} />;
  if (cliente === null) return <Registro textos={textos} erroresApi={erroresApi} />;
  return (
    <>
      <Datos cliente={cliente} textos={textos} idioma={idioma} erroresApi={erroresApi} />
      <MisRecibos config={recibo} />
      <Baja textos={textos} esPersonal={esPersonal} onConfirmar={onBaja} />
    </>
  );
}

function Registro({ textos, erroresApi }: { textos: Textos; erroresApi: MensajesApi }) {
  const t = textos.registro;
  const politica = useQuery(api.customers.currentPolicy);
  const registrar = useMutation(api.customers.register);
  const accion = useAccion(erroresApi);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [acepta, setAcepta] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!politica || !acepta) return;
    const tel = telefono.trim();
    await accion.correr(
      () =>
        registrar({
          nombre,
          ...(tel !== "" && { telefono: tel }),
          politicaVersion: politica.version,
        }),
      t.hecho,
    );
  }

  return (
    <form onSubmit={enviar} className={`${tarjeta} flex flex-col gap-4`}>
      <h2 className="cartel text-3xl">{t.titulo}</h2>
      <p className="text-text-muted">{t.texto}</p>
      <label className={etiqueta}>
        {t.nombre}
        <input
          className={campo}
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          required
          maxLength={100}
          autoComplete="name"
        />
      </label>
      <label className={etiqueta}>
        {t.telefono}
        <input
          className={campo}
          type="tel"
          value={telefono}
          onChange={(e) => setTelefono(e.target.value)}
          autoComplete="tel"
        />
        <span className="font-normal">{t.telefonoAyuda}</span>
      </label>
      <div className="flex flex-col gap-1">
        {/* Pendiente: sin texto legal todavía, el enlace es un marcador (ver copy). */}
        <span className="text-text-muted underline">{t.politicaEnlace}</span>
        <span className="text-sm text-text-muted">{t.politicaPendiente}</span>
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-1 size-5 accent-primary"
            checked={acepta}
            onChange={(e) => setAcepta(e.target.checked)}
            required
          />
          <span>{politica ? rellenar(t.acepto, { version: politica.version }) : "…"}</span>
        </label>
      </div>
      <Avisos error={accion.error} hecho={accion.hecho} />
      <button
        type="submit"
        className={botonPrincipal}
        disabled={!acepta || !politica || accion.pendiente || nombre.trim() === ""}
      >
        {t.accion}
      </button>
    </form>
  );
}

function Datos({
  cliente,
  textos,
  idioma,
  erroresApi,
}: {
  cliente: Cliente;
  textos: Textos;
  idioma: string;
  erroresApi: MensajesApi;
}) {
  const t = textos.datos;
  const actualizar = useMutation(api.customers.update);
  const accion = useAccion(erroresApi);
  const [editando, setEditando] = useState(false);
  const [nombre, setNombre] = useState(cliente.nombre);
  const [telefono, setTelefono] = useState(cliente.telefono ?? "");

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const tel = telefono.trim();
    const cambiaTelefono = tel !== "" && tel !== (cliente.telefono ?? "");
    const ok = await accion.correr(
      () => actualizar({ nombre, ...(cambiaTelefono && { telefono: tel }) }),
      t.hecho,
    );
    if (ok) setEditando(false);
  }

  const fecha = new Date(cliente.consentimiento.fecha).toLocaleDateString(idioma);
  return (
    <section className="kraft relative flex flex-col gap-3 p-6">
      <Esquinas />
      <h2 className="cartel text-3xl">{t.titulo}</h2>
      {editando ? (
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <label className={etiqueta}>
            {t.nombre}
            <input
              className={campo}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              required
              maxLength={100}
            />
          </label>
          <label className={etiqueta}>
            {t.telefono}
            <input
              className={campo}
              type="tel"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
            />
          </label>
          <Avisos error={accion.error} hecho={null} />
          <div className="flex gap-3">
            <button
              type="submit"
              className={botonPrincipal}
              disabled={accion.pendiente || nombre.trim() === ""}
            >
              {t.guardar}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setEditando(false)}>
              {t.cancelar}
            </button>
          </div>
        </form>
      ) : (
        <>
          <dl className="flex flex-col gap-2">
            <Fila nombre={t.nombre} valor={cliente.nombre} />
            <Fila nombre={t.telefono} valor={cliente.telefono ?? t.sinTelefono} />
            <Fila nombre={t.email} valor={cliente.email ?? "—"} />
          </dl>
          <p className="text-sm text-text-muted">
            {rellenar(t.consentimiento, { version: cliente.consentimiento.version, fecha })}
          </p>
          <Avisos error={null} hecho={accion.hecho} />
          <button
            type="button"
            className={`${botonSecundario} self-start`}
            onClick={() => {
              setNombre(cliente.nombre);
              setTelefono(cliente.telefono ?? "");
              setEditando(true);
            }}
          >
            {t.editar}
          </button>
        </>
      )}
    </section>
  );
}

function Fila({ nombre, valor }: { nombre: string; valor: string }) {
  return (
    <div className="flex flex-col">
      <dt className="rotulo">{nombre}</dt>
      <dd className="font-sans text-lg font-semibold">{valor}</dd>
    </div>
  );
}

function Baja({
  textos,
  esPersonal,
  onConfirmar,
}: {
  textos: Textos;
  esPersonal: boolean;
  onConfirmar: () => void;
}) {
  const t = textos.baja;
  const [confirmando, setConfirmando] = useState(false);
  return (
    <section className={`${tarjeta} flex flex-col gap-3`}>
      <h2 className="cartel text-3xl">{t.titulo}</h2>
      {confirmando ? (
        <div role="alertdialog" aria-labelledby="baja-titulo" className="flex flex-col gap-3">
          <p id="baja-titulo" className="font-bold">
            {t.confirmarTitulo}
          </p>
          <p>{t.confirmarTexto}</p>
          {esPersonal && <p className="text-text-muted">{t.confirmarPersonal}</p>}
          <div className="flex flex-wrap gap-3">
            <button type="button" className={botonPeligro} onClick={onConfirmar}>
              {t.confirmarAccion}
            </button>
            <button type="button" className={botonSecundario} onClick={() => setConfirmando(false)}>
              {t.cancelar}
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-text-muted">{t.texto}</p>
          <button type="button" className={`${botonPeligro} self-start`} onClick={() => setConfirmando(true)}>
            {t.accion}
          </button>
        </>
      )}
    </section>
  );
}

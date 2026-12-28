/**
 * Contract every establishment under `bars/<bar>/` must fulfil.
 * Components never hard-code brand names, colors or copy: they read them from here.
 */

import type { AuditAccion, AuditEntidad } from "../convex/_lib/auditCatalog";
import type { Etiqueta } from "../convex/_lib/carta";
import type { Permission } from "../convex/_lib/catalog";

export type Clima = "dia" | "noche";

/** Semantic color tokens. Components only know these names, never the values. */
export type ColorToken =
  | "bg"
  | "surface"
  | "text"
  | "text-muted"
  | "primary"
  | "on-primary"
  | "accion"
  | "on-accion"
  | "danger"
  | "success"
  | "info"
  | "ornament"
  | "accent"
  | "on-accent"
  | "barra"
  | "on-barra"
  | "seleccion"
  | "on-seleccion"
  | "tarjeta"
  | "on-tarjeta"
  | "danger-tarjeta"
  | "success-tarjeta"
  | "info-tarjeta"
  | "on-tarjeta-muted";

export type Paleta = Record<ColorToken, `#${string}`>;

export interface BarIdentity {
  /** Folder name under `bars/` and value of `BAR_ID`. */
  id: string;
  nombre: string;
  /** Short initials for the typographic logotype used until there is a real logo. */
  iniciales: string;
  /** IANA time zone of the tenant. The clima is computed with it, never with the device's. */
  zonaHoraria: string;
  idioma: string;
  moneda: string;
  /** Printed on receipts (recibo-pdf S1) only when set; the owner provides them. */
  direccion?: string;
  cuit?: string;
  telefono?: string;
}

/** Ambience photo slots (rediseno-ui S11). Public paths; the files may be missing, nothing breaks without them. */
export type FotoAmbiente = "portada" | "carta" | "mesa" | "reservas" | "takeAway" | "bodegon" | "parrilla";

export interface BarTheme {
  /** Fixed climas (rediseno-ui S4): día is the page default; noche paints the Portada photo band. */
  colores: Record<Clima, Paleta>;
  /** Ambience photos as public paths (`/bars/<bar>/fotos/<slot>.jpg`). */
  fotos: Record<FotoAmbiente, string>;
  /** Transparent moon-style mark (PNG, square, tight crop). `app/icon.tsx` and `app/apple-icon.tsx` paint it on the night background. */
  icono: string;
}

export type Icono =
  | "olla"
  | "carta"
  | "mesa"
  | "pedir"
  | "cuenta"
  | "inicio"
  | "salon"
  | "pedidos"
  | "pagos"
  | "reservas"
  | "caja"
  | "qr"
  | "promos"
  | "puntos"
  | "clientes"
  | "stock"
  | "reportes"
  | "usuarios"
  | "roles"
  | "auditoria"
  | "opiniones"
  | "configuracion"
  | "llamados";

export interface NavItem {
  label: string;
  href: string;
  icono?: Icono;
  /** False while the screen does not exist yet: rendered as a disabled item. */
  disponible: boolean;
  /** Permission that enables the item (docs/arquitectura.md matrix). No `permiso`: every active member sees it. */
  permiso?: Permission;
  /** Heading it goes under in the panel; items of the same group are consecutive. */
  grupo?: string;
}

/** Codes of the access layer (convex/_lib/errors.ts) plus a catch-all, with a fallback message each. */
export type MensajesApi = Record<
  "UNAUTHENTICATED" | "NOT_FOUND" | "FORBIDDEN" | "CONFLICT" | "INVALID_INPUT" | "INVALID_TRANSITION" | "INTERNAL" | "otro",
  string
>;

export interface TextosPermisos {
  /** One label per catalog permission: adding a permission without a label does not compile. */
  etiquetas: Record<Permission, string>;
}

export interface TextosUsuarios {
  titulo: string;
  cargando: string;
  vacio: string;
  estados: Record<"invitada" | "activa" | "desactivada", string>;
  sinNombre: string;
  nuevo: string;
  /** Accessible name of the panel's ✕. */
  cerrar: string;
  invitar: {
    email: string;
    rol: string;
    permisosExtra: string;
    accion: string;
    hecho: string;
  };
  acciones: {
    desactivar: string;
    reactivar: string;
    revocar: string;
    guardar: string;
    cancelar: string;
  };
  confirmarDesactivar: { pregunta: string; aviso: string; si: string };
  confirmarRevocar: { pregunta: string; si: string };
  hecho: { guardado: string; desactivada: string; reactivada: string; revocada: string };
  /** cocina-y-barra S14: sectors a member prepares; none marked = every sector. */
  sectores: { titulo: string; ayuda: string; cargando: string };
}

/** cocina-y-barra: the kitchen/bar queue (`/cocina`). `{minutos}` is replaced. */
export interface TextosCocina {
  titulo: string;
  permiso: Permission;
  vacio: { titulo: string; texto: string };
  cargando: string;
  sector: { etiqueta: string; todos: string };
  canales: Record<"mesa" | "takeaway" | "vianda", string>;
  estadosPedido: Record<"pendiente" | "aceptado" | "en_preparacion", string>;
  estadosItem: Record<"pendiente" | "en_preparacion" | "listo" | "entregado", string>;
  acciones: { preparar: string; listo: string };
  hace: string;
  recien: string;
  demorado: string;
  anulado: string;
  agregado: string;
  nota: string;
  sonido: { activar: string; silenciar: string };
  pedidoNuevo: string;
}

/** cocina-y-barra S6: orders ready and not delivered yet, for the floor and the counter. */
/** Avisos (S2, S5, S6): suscripción push de este dispositivo y preferencia de avisos. */
export interface TextosAvisos {
  titulo: string;
  cargando: string;
  dispositivo: { activo: string; inactivo: string };
  activar: string;
  desactivar: string;
  administrar: string;
  ocultar: string;
  activado: string;
  desactivado: string;
  permisoNegado: string;
  suscripcionIncompleta: string;
  soporte: Record<"sin-soporte" | "sin-configurar" | "bloqueado", string>;
  preferencias: { titulo: string; push: string; guardado: string };
}

export interface TextosListos {
  titulo: string;
  cantidad: string;
  vacio: string;
  entregar: string;
  hecho: string;
  cargando: string;
}

export interface TextosLlamados {
  /** Botón "Voy" bajo la mesa que llama (cierra todos sus llamados activos). */
  voy: string;
  hecho: string;
  sonido: { activar: string; silenciar: string };
  nuevo: string;
}

export interface TextosRoles {
  titulo: string;
  cargando: string;
  sistema: string;
  sistemaAviso: string;
  cantidadPermisos: string;
  crear: { titulo: string; clave: string; ayudaClave: string; nombre: string; permisos: string; accion: string; hecho: string };
  acciones: { guardar: string; cancelar: string; cerrar: string };
  hecho: { actualizado: string };
}

/** Panel > Auditoría (RF2). One label per catalog action and entity: a new one without label does not compile. */
export interface TextosAuditoria {
  titulo: string;
  cargando: string;
  vacio: string;
  error: string;
  reintentar: string;
  sistema: string;
  sinNombre: string;
  filtros: {
    titulo: string;
    desde: string;
    hasta: string;
    usuario: string;
    accion: string;
    entidad: string;
    todosUsuarios: string;
    todasAcciones: string;
    todasEntidades: string;
    limpiar: string;
    rangoInvalido: string;
  };
  campos: { fecha: string; usuario: string; entidad: string; motivo: string; autorizadoPor: string };
  detalle: { cerrar: string; antes: string; despues: string; sinDatos: string; si: string; no: string; sinValor: string };
  masResultados: string;
  cargandoMas: string;
  fin: string;
  acciones: Record<AuditAccion, string>;
  entidades: Record<AuditEntidad, string>;
  /** Labels of the fields stored in `antes` / `después`. */
  claves: Record<string, string>;
}

/** Panel > Carta (carta-admin). Los textos con {llaves} se rellenan con rellenar(). */
export interface TextosCarta {
  titulo: string;
  cargando: string;
  soloLectura: string;
  buscar: { etiqueta: string; placeholder: string; sinResultados: string };
  /** Aviso S14: alguien más editó lo mismo y quedó la versión de quien guardó. */
  sobrescribio: string;
  comunes: { guardar: string; cancelar: string; eliminar: string; cerrar: string };
  categorias: {
    titulo: string;
    vacia: string;
    nombre: string;
    crear: string;
    renombrar: string;
    nueva: string;
    menu: string;
    opciones: string;
    subir: string;
    bajar: string;
    activar: string;
    desactivar: string;
    eliminar: string;
    inactiva: string;
    confirmarEliminar: string;
    noVacia: string;
    hecho: { creada: string; renombrada: string; activada: string; desactivada: string; eliminada: string };
  };
  productos: {
    resultados: string;
    cantidad: { uno: string; otros: string };
    ordenar: string;
    finOrden: string;
    abrir: string;
    cambiarEstado: string;
    /** Accessible name of the available / sold out switch of a row. */
    interruptor: string;
    editar: string;
    cambiarPrecio: string;
    precioNuevo: string;
    precioGuardado: string;
    datos: string;
    vacio: string;
    nuevo: string;
    inactivo: string;
    sinSectores: string;
    sinDescripcion: string;
    activar: string;
    desactivar: string;
    eliminar: string;
    subirA: string;
    bajarA: string;
    form: {
      tituloNuevo: string;
      tituloEditar: string;
      nombre: string;
      descripcion: string;
      precio: string;
      precioAyuda: string;
      precioInvalido: string;
      categoria: string;
      etiquetas: string;
      sectores: string;
      mediaPorcion: string;
      mediaPorcionAyuda: string;
      crear: string;
    };
    etiquetas: Record<Etiqueta, string>;
    confirmarEliminar: { pregunta: string; aviso: string; si: string };
    hecho: { creado: string; guardado: string; activado: string; desactivado: string; eliminado: string };
  };
  disponibilidad: {
    disponible: string;
    agotadoHoy: string;
    hastaNuevoAviso: string;
    estadoDisponible: string;
    estadoAgotadoHasta: string;
    estadoHastaNuevoAviso: string;
    hecho: { disponible: string; agotado: string };
  };
  variantes: {
    titulo: string;
    cargando: string;
    vacio: string;
    nuevoGrupo: string;
    editar: string;
    listo: string;
    editarGrupo: string;
    resumen: { obligatorio: string; opcional: string; rango: string };
    sinCargo: string;
    inactiva: string;
    grupo: { nombre: string; obligatorio: string; minimo: string; maximo: string; crear: string; confirmarEliminar: string };
    opcion: { nombre: string; precioAdicional: string; activa: string; agregar: string; adicionalInvalido: string; sinOpciones: string };
    numeroInvalido: string;
    hecho: { grupoCreado: string; grupoGuardado: string; grupoEliminado: string; opcionCreada: string; opcionGuardada: string; opcionEliminada: string };
  };
  foto: {
    titulo: string;
    subir: string;
    cambiar: string;
    sinFoto: string;
    subiendo: string;
    alt: string;
    tipoInvalido: string;
    muyGrande: string;
    noProcesada: string;
    hecho: string;
  };
  aumento: {
    abrir: string;
    titulo: string;
    porcentaje: string;
    ayudaPorcentaje: string;
    porcentajeInvalido: string;
    alcance: string;
    todaLaCarta: string;
    calcular: string;
    vistaPrevia: string;
    sinProductos: string;
    columnas: { producto: string; antes: string; despues: string };
    sinCambios: string;
    confirmar: string;
    cancelar: string;
    conflicto: string;
    hecho: string;
    cargando: string;
  };
}

/** Mi cuenta del comensal (RF3, R6, R7). Los textos con {llaves} se rellenan con rellenar(). */
export interface TextosCuenta {
  cargando: string;
  /** Cerrar la sesión desde Mi cuenta. */
  salir: string;
  sinSesion: { titulo: string; texto: string; accion: string };
  registro: {
    titulo: string;
    texto: string;
    nombre: string;
    telefono: string;
    telefonoAyuda: string;
    acepto: string;
    /** Pendiente: todavía no existe el texto legal de la política (ver docs/features/roles-y-acceso.md §14). */
    politicaEnlace: string;
    politicaPendiente: string;
    accion: string;
    hecho: string;
  };
  datos: {
    titulo: string;
    nombre: string;
    telefono: string;
    sinTelefono: string;
    email: string;
    consentimiento: string;
    editar: string;
    guardar: string;
    cancelar: string;
    hecho: string;
  };
  baja: {
    titulo: string;
    texto: string;
    accion: string;
    confirmarTitulo: string;
    confirmarTexto: string;
    confirmarPersonal: string;
    confirmarAccion: string;
    cancelar: string;
    enCurso: string;
    error: string;
  };
}

/** Panel > QR de la carta (carta-publica, S5). */
export interface TextosQr {
  titulo: string;
  instruccion: string;
  llamado: string;
  imprimir: string;
  descargar: string;
  noDescargado: string;
  copiar: string;
  copiado: string;
  noCopiado: string;
  urlEtiqueta: string;
  cargando: string;
  qrAlt: string;
}

/** Diner-facing carta (carta-publica): the Carta and Plato screens. */
export interface TextosCartaPublica {
  /** Accessible name of the quick jump by category. */
  categorias: string;
  agotado: string;
  cargando: string;
  /** S11: no connection and nothing loaded yet. */
  sinConexion: { titulo: string; texto: string; reintentar: string };
  /** S11: connection lost while the carta is already on screen. */
  desactualizada: string;
  plato: {
    volver: string;
    noEncontrado: { titulo: string; texto: string };
    /** Placeholders: exacto {cantidad}; hasta {maximo}; entre {minimo} {maximo}. */
    regla: { exacto: string; hasta: string; entre: string; obligatorio: string };
    total: string;
    incompleto: string;
    agotado: string;
    /** "{precio}" */
    mediaPorcion: string;
  };
}

/** Receipt PDF and its download buttons (recibo-pdf). Los textos con {llaves} se rellenan con rellenar(). */
export interface TextosRecibos {
  titulo: string;
  tituloDevolucion: string;
  /** recibo-mesa S5: heading of the full-bill receipt of a table. */
  tituloCuenta: string;
  /** recibo-mesa S5: label of the block listing what was paid per medio. */
  pagos: string;
  /** {numero} */
  numero: string;
  /** {numero} of the receipt being refunded. */
  devolucionDe: string;
  montoDevuelto: string;
  /** {valor} */
  direccion: string;
  cuit: string;
  telefono: string;
  fecha: string;
  canal: string;
  canales: Record<"takeaway" | "viandas", string>;
  /** Canal of a table receipt. {mesa} */
  canalMesa: string;
  /** Rows of a table receipt, printed only when the receipt has them. */
  promo: string;
  descuento: string;
  pagadoAntes: string;
  propina: string;
  columnas: { descripcion: string; precio: string };
  total: string;
  medio: string;
  estado: string;
  operacion: string;
  /** Known payment methods and states; anything else is printed as stored. */
  medios: Record<string, string>;
  estados: Record<string, string>;
  leyenda: string;
  gracias: string;
  /** Download buttons and lists. {numero} */
  ui: {
    titulo: string;
    descargar: string;
    descargando: string;
    reintentar: string;
    error: string;
    recibo: string;
    devolucion: string;
    /** recibo-mesa S5: {numero} */
    cuenta: string;
    /** recibo-mesa S5: heading of the full-bill receipt on the diner's table screen. */
    mesaCuentaTitulo: string;
    reimprimir: string;
    sinRecibos: string;
    cargando: string;
    /** Diner's table screen (recibo-mesa S6). */
    mesaTitulo: string;
    mesaEsperando: string;
    mesaMisRecibos: string;
  };
}

/** Reservas del comensal (reservas S1 S3 S4 S5): `/reservar` y `/reserva/<token>`. Los textos con {llaves} se rellenan con rellenar(). */
export interface TextosReservas {
  titulo: string;
  subtitulo: string;
  cargando: string;
  /** Mensaje genérico cuando el error no trae uno del servidor. */
  errorGenerico: string;
  form: {
    fecha: string;
    hora: string;
    /** `{desde}`, `{hasta}`. */
    horaAyuda: string;
    /** S13: el grupo entra esa noche. Nunca se muestra cuántas mesas quedan. */
    hayLugar: string;
    /** S13: `{n}` personas no entran esa noche. */
    sinLugarPara: string;
    cerrada: string;
    elegirFecha: string;
    personas: string;
    personasAyuda: string;
    nombre: string;
    telefono: string;
    telefonoAyuda: string;
    observaciones: string;
    observacionesAyuda: string;
    reservar: string;
    reservando: string;
  };
  /** `alternativa`: `{fecha}` (noche donde el grupo entra, sin conteos). */
  sinCupo: { titulo: string; texto: string; cercanas: string; sinAlternativas: string; alternativa: string; elegir: string };
  hecho: {
    titulo: string;
    texto: string;
  };
  detalle: {
    titulo: string;
    cargando: string;
    fecha: string;
    hora: string;
    personas: string;
    nombre: string;
    observaciones: string;
    estado: string;
    guardaEnlace: string;
    enlaceParaQue: string;
    enlaceSinEnlace: string;
    enlaceAbrir: string;
    enlaceCompactoTitulo: string;
    copiar: string;
    compartir: string;
    copiado: string;
    noCopiado: string;
    cancelar: string;
    confirmarTitulo: string;
    confirmarTexto: string;
    confirmarSi: string;
    confirmarNo: string;
    cancelando: string;
    cancelada: string;
    noCancelable: string;
    nuevaReserva: string;
  };
  /** S9: aviso opcional el día de la reserva (push sin cuenta, atado a este enlace). */
  avisos: {
    titulo: string;
    ayuda: string;
    activar: string;
    activando: string;
    activo: string;
    desactivar: string;
    desactivando: string;
    bloqueado: string;
    permisoNegado: string;
    suscripcionIncompleta: string;
  };
  noEncontrada: { titulo: string; texto: string; accion: string };
}

/** Mozo: reserva de la mesa y beneficio del anfitrión (reservas S6 S10). Los textos con {llaves} se rellenan con rellenar(). */
export interface TextosReservasMesa {
  /** Selector al abrir la mesa o con la mesa abierta. */
  elegir: {
    titulo: string;
    ayuda: string;
    sinReserva: string;
    opcion: string;
    asociar: string;
    asociando: string;
    hecho: string;
  };
  /** Reserva ya asociada. */
  asociada: { vinculo: string; quitar: string; quitando: string; hecho: string; quitada: string };
  anfitrion: {
    titulo: string;
    ayuda: string;
    anfitrionEs: string;
    presentes: string;
    presentesAyuda: string;
    presentesInvalido: string;
    items: string;
    item: string;
    sinItems: string;
    sinElegir: string;
    aplicar: string;
    aplicando: string;
    aplicado: string;
    yaAplicado: string;
    cargando: string;
  };
}

/** `/panel/promos` (promos S1 S9 S11 RF2): lista plana, panel lateral, vista previa, avisos y la etiqueta que ve el personal en la cuenta. */
export interface TextosPromosPanel {
  titulo: string;
  intro: string;
  cargando: string;
  sinAcceso: string;
  vacio: string;
  nueva: string;
  /** Nombre accesible de la fila, que abre la promo; `{nombre}`. */
  abrir: string;
  /** Las vencidas quedan plegadas al final de la lista. */
  vencidas: string;
  /** En la fila, cuando corre los siete días. */
  todosLosDias: string;
  /** Estado de cada fila. */
  estados: Record<"borrador" | "activa" | "pausada" | "vencida", string>;
  tipos: Record<"porcentaje" | "monto" | "dosPorUno" | "libre", string>;
  /** Nombre del tipo en el selector del formulario. */
  tiposSelector: Record<"porcentaje" | "monto" | "dosPorUno" | "libre", string>;
  /** Promo libre (promo-libre): `{monto}` es lo que paga cada persona. */
  libre: { porPersona: string };
  alcances: Record<"producto" | "categoria" | "cuenta", string>;
  /** Índice 0 = domingo, como el servidor. */
  dias: string[];
  /** `{desde}`, `{hasta}`. */
  vigencia: string;
  horario: string;
  /** `{usados}`, `{tope}`: unidades bonificadas contra el límite. */
  usosConTope: string;
  usosSinTope: string;
  /** `{n}` productos o categorías incluidos. */
  cubre: { cuenta: string; productos: string; categorias: string };
  acciones: Record<"pausar" | "reanudar" | "vencer" | "borrar", string> & {
    confirmarVencer: string;
    /** S14: se borra en cualquier estado. */
    confirmarBorrar: string;
    si: string;
    siBorrar: string;
    volver: string;
  };
  hecho: { pausar: string; reanudar: string; vencer: string; borrar: string };
  formulario: {
    tituloNueva: string;
    tituloEditar: string;
    /** Nombre del ✕ del panel y botón después de un alta. */
    cerrar: string;
    /** Título plegado de los campos opcionales. */
    masOpciones: string;
    nombre: string;
    nombreEjemplo: string;
    tipo: string;
    valorPorcentaje: string;
    valorMonto: string;
    valorLibre: string;
    dosPorUnoAyuda: string;
    libreAyuda: string;
    alcance: string;
    productos: string;
    categorias: string;
    cuentaAyuda: string;
    sinPermisoCarta: string;
    sinProductos: string;
    desde: string;
    hasta: string;
    dias: string;
    horaDesde: string;
    horaHasta: string;
    limite: string;
    limiteAyuda: string;
    verVistaPrevia: string;
    /** Alta: la promo sale activa al guardar (L10). */
    guardar: string;
    /** Edición de una promo que ya estaba activa o pausada: conserva su estado. */
    guardarCambios: string;
    guardando: string;
    cancelar: string;
    guardada: string;
    actualizada: string;
  };
  vistaPrevia: {
    titulo: string;
    ayuda: string;
    vacio: string;
    /** `{lista}`, `{promo}`. */
    unaUnidad: string;
    /** `{lista}`, `{promo}`. */
    dosUnidades: string;
    /** 2x1, 1 unidad: `{promo}`. */
    dosPorUnoUna: string;
    /** 2x1, 2 unidades: `{promo}`, `{lista}`. */
    dosPorUnoDos: string;
    gratis: string;
    /** Libre: `{monto}` por persona. */
    libreResumen: string;
    libreRegla: string;
    /** Libre, por producto: `{lista}` precio de carta, `{promo}` por la libre. */
    libreEjemplo: string;
  };
  /** Los avisos que no bloquean vienen del servidor, ya en español. */
  avisos: { titulo: string };
  /** RF2: lo que ve el personal bajo un ítem de la cuenta. `{nombre}`, `{monto}`. */
  etiqueta: string;
}

/** `/panel/reservas` (reservas S2 S6 S7): agenda, reserva telefónica y configuración. */
export interface TextosReservasPanel {
  titulo: string;
  cargando: string;
  sinAcceso: string;
  pestanas: { etiqueta: string; agenda: string; mes: string; configuracion: string };
  /** Vista del mes: calendario con mesas por día, totales y exportación a CSV. */
  mes: {
    anterior: string;
    siguiente: string;
    /** Nombres en minúscula, de enero a diciembre. */
    meses: string[];
    /** De lunes a domingo. */
    diasSemana: string[];
    /** `{dia}`, `{mes}`, `{mesas}` (ya con "1 mesa"/"N mesas"). */
    diaConReservas: string;
    /** `{dia}`, `{mes}`. */
    diaSinReservas: string;
    vacio: string;
    totales: { mesas: string; personas: string; llegaron: string; noSePresentaron: string; canceladas: string };
    exportar: string;
    exportando: string;
    errorExportar: string;
    /** `{mes}` ("YYYY-MM"). */
    archivo: string;
    /** Encabezados del CSV: fecha, hora, nombre, teléfono, personas, mesas, estado, origen. */
    encabezados: string[];
    origenes: { publico: string; staff: string };
  };
  agenda: {
    dia: string;
    anterior: string;
    siguiente: string;
    hoy: string;
    vacio: string;
    /** `{desde}`, `{hasta}`. */
    horario: string;
    /** `{ocupadas}`, `{mesas}`: mesas ocupadas / total de la noche. */
    ocupacion: string;
    /** `{n}` mesas libres. */
    libres: string;
    personas: { uno: string; otros: string };
    /** Mesas que ocupa una reserva; `otros` con `{n}`. */
    mesasReserva: { una: string; otras: string };
    observaciones: string;
    /** `{nombre}`: nombre accesible del menú de la fila. */
    opciones: string;
    estados: Record<"pendiente" | "confirmada" | "rechazada" | "cancelada" | "finalizada" | "no_presentada", string>;
    /** `llegadaDe` y `confirmarCancelar` con `{nombre}`; `llamar` con `{telefono}`. */
    acciones: { llegada: string; llegadaDe: string; noPresentada: string; llamar: string; cancelar: string; confirmarCancelar: string; si: string; volver: string };
    hecho: { llegada: string; noPresentada: string; cancelada: string };
  };
  nueva: {
    titulo: string;
    fecha: string;
    hora: string;
    /** `{desde}`, `{hasta}`. */
    horaAyuda: string;
    /** El grupo entra esa noche (el panel puede ver los conteos en la agenda). */
    hayLugar: string;
    /** `{n}` personas no entran esa noche. */
    sinLugarPara: string;
    cerrada: string;
    elegirFecha: string;
    personas: string;
    nombre: string;
    telefono: string;
    observaciones: string;
    cancelar: string;
    /** Nombre accesible del botón ✕ del panel. */
    cerrar: string;
    guardar: string;
    guardada: string;
    alternativas: string;
    /** `{fecha}`. */
    alternativa: string;
    usarAlternativa: string;
  };
  config: {
    titulo: string;
    horario: { titulo: string; desde: string; hasta: string };
    cupo: { titulo: string; mesas: string; personasPorMesa: string; personasPorMesaAyuda: string };
    ajustes: { titulo: string; toleranciaMin: string; ventanaDias: string; limitePorTelefono: string };
    guardar: string;
    guardada: string;
  };
}

/** promos S12: the diner's Hoy section (mesa channel only: the diner sees nothing else of promos). */
export interface TextosHoyPromos {
  titulo: string;
  vacio: string;
  /** "20 % off": {valor} is the percentage. */
  porcentaje: string;
  /** "$ 500 off": {monto} is the formatted amount. */
  monto: string;
  dosPorUno: string;
  /** "$ 15.000 por persona": {monto} is the formatted amount of the libre. */
  libre: string;
  cuenta: string;
  /** "de 20 a 23 h": {desde} and {hasta}. */
  ventana: string;
  soloSalon: string;
}

/** promo-libre T3: la libre en la comanda del mozo, la cuenta y la cocina. {llaves} se rellenan con rellenar(). */
export interface TextosLibre {
  /** Etiqueta de un ítem cargado «por la libre» (comanda, cuenta, cocina y barra). */
  porLaLibre: string;
  /** {monto} por persona: lo que paga cada uno por la libre. */
  porPersona: string;
  comanda: {
    titulo: string;
    /** {nombre} y {monto}: la libre que se puede cargar. */
    linea: string;
    personas: string;
    cargar: string;
    quitar: string;
    /** {n} personas. */
    paraPersonas: string;
    /** El interruptor de cada ítem elegible. */
    va: string;
    vaAyuda: string;
  };
}

export interface BarCopy {
  marca: {
    lema: string;
    descripcion: string;
  };
  comensal: {
    nav: NavItem[];
    vacio: Record<"carta" | "mesa" | "pedir" | "cuenta", { titulo: string; texto: string }>;
    /** S4 (carta-publica): the Hoy screen. The próximo show section only appears once one is loaded. */
    hoy: {
      vianda: { titulo: string; vacio: string };
      /** S12 (promos): the promos that apply today. `ventana` takes {desde} and {hasta}; `off` follows the amount. */
      promos: TextosHoyPromos;
      verCarta: string;
    };
    carta: TextosCartaPublica;
  };
  /** `cargando` and `vacio` are what /mozo shows before and without active tables (e2e RF1). */
  mozo: { titulo: string; permiso: Permission; nav: NavItem[]; cargando: string; vacio: { titulo: string; texto: string } };
  cocina: TextosCocina;
  listos: TextosListos;
  llamados: TextosLlamados;
  avisos: TextosAvisos;
  panel: {
    titulo: string;
    nav: NavItem[];
    vacio: { titulo: string; texto: string };
    paraRevisar: string;
    /** Accessible name of the Panel | Mozo | Cocina switcher. */
    areas: string;
    /** panel-mobile-y-pagos S1: the "Más" button and sheet of the phone bottom bar. */
    mas: { etiqueta: string; titulo: string; cerrar: string };
  };
  promosPanel: TextosPromosPanel;
  libre: TextosLibre;
  reservasPanel: TextosReservasPanel;
  reservasMesa: TextosReservasMesa;
  reservas: TextosReservas;
  acceso: {
    ingresar: { titulo: string; texto: string; sinConfigurar: string };
    cerrarSesion: string;
    verificando: string;
    sinSesion: { titulo: string; texto: string; accion: string };
    sinAcceso: { titulo: string; texto: string; volver: string };
    errorIngreso: string;
    continuando: string;
  };
  cuenta: TextosCuenta;
  recibos: TextosRecibos;
  erroresApi: MensajesApi;
  permisos: TextosPermisos;
  usuarios: TextosUsuarios;
  roles: TextosRoles;
  auditoria: TextosAuditoria;
  /** Quejas y reseñas: anonymous form of the diner and its list in the panel. */
  opiniones: {
    titulo: string;
    /** Link from other diner screens. */
    enlace: string;
    campo: string;
    anonimo: string;
    enviar: string;
    enviando: string;
    gracias: string;
    otra: string;
    panel: { nota: string; cargando: string; vacio: string; mas: string };
  };
  carta: TextosCarta;
  qr: TextosQr;
  conexion: { sinConexion: string; detalle: string };
  errores: {
    noEncontradoTitulo: string;
    noEncontradoTexto: string;
    errorTitulo: string;
    errorTexto: string;
    reintentar: string;
    volverAlInicio: string;
  };
}

export interface Bar {
  bar: BarIdentity;
  theme: BarTheme;
  copy: BarCopy;
}

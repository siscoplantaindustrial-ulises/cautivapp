import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { codigoRevisionValidator, medioValidator, paymentEstadoValidator } from "./_lib/pagos";

/**
 * Data model (docs/modelo-datos.md). One bar per repo (ADR-008): no tenant anywhere.
 */
export default defineSchema({
  /** Who signs in. Created and updated by `users:ensureUser` (ADR-007, E1). */
  users: defineTable({
    tokenIdentifier: v.string(),
    /** Lowercase. */
    email: v.string(),
    nombre: v.string(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  /**
   * Staff: link between a user and a role. An invitation is a membership
   * `invitada` with a normalized `email` and no `userId` (ADR-007, E2).
   */
  memberships: defineTable({
    userId: v.optional(v.id("users")),
    email: v.optional(v.string()),
    roleId: v.id("roles"),
    permisosExtra: v.array(v.string()),
    estado: v.union(v.literal("invitada"), v.literal("activa"), v.literal("desactivada")),
    /** cocina-y-barra S14: sectors whose items this member prepares; absent or empty = all. */
    sectores: v.optional(v.array(v.id("productionSectors"))),
  })
    .index("by_user", ["userId"])
    .index("by_email", ["email"])
    .index("by_role", ["roleId"]),

  /** Sets of permissions. `dueno` is a system role and is not editable (ADR-007, E6). */
  roles: defineTable({
    clave: v.string(),
    nombre: v.string(),
    permisos: v.array(v.string()),
    sistema: v.boolean(),
  }).index("by_clave", ["clave"]),

  /**
   * Registered customer (RF3). Independent of staff membership: a user may have a
   * customer profile, a membership, both or neither. Anonymizing (R7) keeps the row
   * (payments and audit reference it) and blanks only personal fields; `anonimizadoEn`
   * marks it and `userId` is dropped so the profile can never be reached again.
   */
  customers: defineTable({
    userId: v.optional(v.id("users")),
    nombre: v.string(),
    telefono: v.optional(v.string()),
    email: v.optional(v.string()),
    /** Privacy policy accepted at registration (R6). Not personal data: kept on anonymizing. */
    consentimiento: v.object({ version: v.string(), fecha: v.number() }),
    actualizadoEn: v.number(),
    anonimizadoEn: v.optional(v.number()),
  }).index("by_user", ["userId"]),

  /**
   * Audit ledger (docs/features/auditoria.md). Insert-only: nothing patches or deletes
   * it (R1); written only by `_lib/audit.ts`, in the same transaction as the audited
   * action (R2). `userId` is absent for system/CLI actions. `accion` and `entidad` are
   * checked against the closed catalog (`_lib/auditCatalog.ts`) when written, so a
   * retired action never invalidates old rows. `antes`/`despues` are plain snapshots
   * with no secrets. `fecha` is the server time (ms). Always read paginated; each
   * index ends in `fecha` so every filter combines with the date range.
   */
  auditLog: defineTable({
    userId: v.optional(v.id("users")),
    accion: v.string(),
    entidad: v.string(),
    entidadId: v.string(),
    antes: v.any(),
    despues: v.any(),
    motivo: v.optional(v.string()),
    autorizadoPor: v.optional(v.id("users")),
    fecha: v.number(),
  })
    .index("by_fecha", ["fecha"])
    .index("by_user", ["userId", "fecha"])
    .index("by_accion", ["accion", "fecha"])
    .index("by_entidad", ["entidad", "fecha"]),
  /**
   * Settings of the only bar (ADR-008): a single row. No settings screen yet, so reading
   * goes through `getConfiguracion` (`_lib/configuracion.ts`), which falls back to the
   * L2 defaults when the row does not exist. `cierreDia` is "HH:MM" in `zonaHoraria`;
   * `redondeoCentavos` is the unit of the mass-increase rounding.
   */
  configuracion: defineTable({
    zonaHoraria: v.string(),
    moneda: v.string(),
    redondeoCentavos: v.number(),
    cierreDia: v.string(),
    /** cocina-y-barra R4: minutes after which an item in the queue is late (default 20). */
    demoraMinutos: v.optional(v.number()),
    /**
     * take-away S4 S9: franjas per day of the week (`dia` 0 = domingo), pause and minutes.
     * Read through `getTakeAway` (`_lib/takeaway.ts`); absent = closed with the defaults.
     */
    takeAway: v.optional(
      v.object({
        horario: v.array(v.object({ dia: v.number(), desde: v.string(), hasta: v.string() })),
        pausado: v.boolean(),
        preparacionMinutos: v.number(),
        anticipacionMinutos: v.number(),
      }),
    ),
    /**
     * viandas S2 (L20, L21): the single pickup franja and hora de cierre of every day,
     * "HH:MM". Read through `getViandas` (`_lib/viandas.ts`); absent = 11:00 and 12:00–14:00.
     */
    viandas: v.optional(
      v.object({
        cierre: v.string(),
        retiro: v.object({ desde: v.string(), hasta: v.string() }),
      }),
    ),
    /**
     * descuentos-puntuales S10 R2: the per-role limit of a discount. `activo` is the global
     * switch (absent = off); each entry limits a role by its `clave`, by percentage and/or by
     * amount in cents. Read through `getLimitesDescuento` (`_lib/configuracion.ts`).
     */
    limitesDescuento: v.optional(
      v.object({
        activo: v.boolean(),
        roles: v.array(v.object({ rol: v.string(), porcentajeMax: v.optional(v.number()), montoMax: v.optional(v.number()) })),
      }),
    ),
    /**
     * reservas S2 S13 (L14, L16): ONE nightly window, the same every day: `desde`..`hasta` ("HH:MM", both
     * inclusive) and the cupo in TABLES per night (`mesas`, `personasPorMesa`), plus tolerance, window in
     * days and per-phone limit. Read through `getReservas` (`_lib/reservas.ts`); a missing field = default
     * 20:00, 22:00, 15 mesas, 2 per mesa, 15 min, 30 days, 2. `franjas` (T1-T3 weekday franjas) and `cupo`
     * (T8, people per night) are LEGACY: kept optional only so a deployment that still holds the old
     * shape validates; they are never read and the next save of the settings drops them.
     */
    reservas: v.optional(
      v.object({
        desde: v.optional(v.string()),
        hasta: v.optional(v.string()),
        mesas: v.optional(v.number()),
        personasPorMesa: v.optional(v.number()),
        cupo: v.optional(v.number()),
        franjas: v.optional(v.array(v.object({ dia: v.number(), hora: v.string(), cupo: v.number() }))),
        toleranciaMin: v.number(),
        ventanaDias: v.number(),
        limitePorTelefono: v.number(),
      }),
    ),
  }),

  /**
   * reservas S1-S5 S7 S8 (ADR-012): a table booking. `fecha` "YYYY-MM-DD" and `hora` "HH:MM" are in the
   * bar's zone; `hora` is the minute the diner chose inside the nightly window and `inicioMs` that moment (UTC). `telefono` is normalized like take away. `token` is the
   * unguessable key of the diner's own link (the only way to read or cancel without an account).
   */
  reservations: defineTable({
    fecha: v.string(),
    hora: v.string(),
    inicioMs: v.number(),
    personas: v.number(),
    /**
     * reservas S13: tables the party holds, fixed when booking (ceil(personas / personasPorMesa of that
     * moment)) so a later change of `personasPorMesa` never re-prices a promised reservation. Absent on
     * reservations from before T9: read as ceil(personas / current personasPorMesa).
     */
    mesas: v.optional(v.number()),
    nombre: v.string(),
    telefono: v.string(),
    observaciones: v.optional(v.string()),
    estado: v.union(
      v.literal("pendiente"),
      v.literal("confirmada"),
      v.literal("rechazada"),
      v.literal("cancelada"),
      v.literal("finalizada"),
      v.literal("no_presentada"),
    ),
    token: v.string(),
    origen: v.union(v.literal("publico"), v.literal("staff")),
    /** Staff member who loaded a phone booking. */
    creadaPor: v.optional(v.id("users")),
    llegadaEn: v.optional(v.number()),
    canceladaEn: v.optional(v.number()),
    noPresentadaEn: v.optional(v.number()),
  })
    .index("by_fecha_hora", ["fecha", "hora"])
    .index("by_telefono", ["telefono"])
    .index("by_token", ["token"]),

  /** Production sectors (cocina, parrilla, barra by default, L2). Seeded idempotently. */
  productionSectors: defineTable({ nombre: v.string() }).index("by_nombre", ["nombre"]),

  /**
   * mesas-y-sesiones S1 (L2): salon sectors (Salón, Vereda, Patio…), managed in the panel.
   * Unrelated to `productionSectors`. `nombreClave` is the lowercase name, unique.
   */
  salonSectors: defineTable({
    nombre: v.string(),
    nombreClave: v.string(),
    activo: v.boolean(),
    // eliminar-entidades S5: soft delete, same shape as `promos`.
    eliminada: v.optional(v.boolean()),
    eliminadaEn: v.optional(v.number()),
    eliminadaPor: v.optional(v.id("users")),
  }).index("by_nombre_clave", ["nombreClave"]),

  /**
   * mesas-y-sesiones S1 + S7: the bar's tables. `qrId` is the random id printed in the
   * table's QR (R1: never the number). `estado` (libre/ocupada) is derived from the open
   * session, never stored.
   */
  tables: defineTable({
    numero: v.number(),
    sectorId: v.optional(v.id("salonSectors")),
    qrId: v.string(),
    activa: v.boolean(),
    // eliminar-entidades S5: soft delete, same shape as `promos`.
    eliminada: v.optional(v.boolean()),
    eliminadaEn: v.optional(v.number()),
    eliminadaPor: v.optional(v.id("users")),
  })
    .index("by_numero", ["numero"])
    .index("by_qr", ["qrId"]),

  /**
   * mesas-y-sesiones S8 (R2, R9): one seating of a table. The 6-digit code is stored only as
   * `codigoHash` = sha256(`codigoSal` + code) (R2); it is shown to staff once, on open or
   * regenerate. `fallidos` counts wrong codes since the last lock or regeneration;
   * five lock joining until `bloqueadaHasta` (R4).
   */
  tableSessions: defineTable({
    tableId: v.id("tables"),
    estado: v.union(v.literal("abierta"), v.literal("cerrada")),
    /** Absent = nobody said how many they are: names and equal parts then go up to their own maximum. */
    comensales: v.optional(v.number()),
    /** Optional note to find the table at a glance besides its number (e.g. "Cordero"); trimmed, at most REFERENCIA_MAX characters. */
    referencia: v.optional(v.string()),
    /** Absent = a diner opened it by scanning the QR of a free table (ADR-003, 29/12/2026). */
    abiertaPor: v.optional(v.id("users")),
    abiertaEn: v.number(),
    cerradaPor: v.optional(v.id("users")),
    cerradaEn: v.optional(v.number()),
    motivoCierre: v.optional(v.string()),
    /**
     * pago-en-mesa S3 (ADR-010): equal-parts split of the table. Only the number of parts and how
     * many were paid; each part = allocate(saldo restante, partes restantes). Absent = not split.
     */
    division: v.optional(v.object({ partes: v.number(), pagadas: v.number() })),
    /** reservas S6 (T5): the reservation of the party that sits here; one reservation links at most one session. */
    reservaId: v.optional(v.id("reservations")),
    /** modo-offline: the waiter's client key of the opening; a retry returns this session instead of "ya está abierta". */
    claveApertura: v.optional(v.string()),
    /**
     * R15: the key a new device needs once the table has consumption. Readable, because the diners inside and the
     * waiter see it; replaced when a device is revoked and erased on closing. Absent on older sessions until it is needed.
     */
    clave: v.optional(v.string()),
    /** R15: wrong keys since `desde`; over the limit nobody new enters until the window ends. */
    clavesFallidas: v.optional(v.object({ cantidad: v.number(), desde: v.number() })),
  })
    .index("by_clave_apertura", ["claveApertura"])
    .index("by_table_estado", ["tableId", "estado"])
    .index("by_estado", ["estado"])
    .index("by_reserva", ["reservaId"]),

  /**
   * mesas-y-sesiones S11 (R5, L11): a diner device's access to one session.
   * Only the sha256 of the random token is stored. Created `activo` when the QR is
   * scanned; `vencido` when the session closes (R7) or the same device enters again; `revocado` by
   * staff, which keeps the device out until allowed again (`resueltoPor`/`resueltoEn`).
   * `pendiente` and `rechazado` only on rows from when a waiter approved each entry.
   */
  tableAccesses: defineTable({
    sessionId: v.id("tableSessions"),
    tokenHash: v.string(),
    dispositivo: v.string(),
    estado: v.union(
      v.literal("pendiente"),
      v.literal("activo"),
      v.literal("rechazado"),
      v.literal("revocado"),
      v.literal("vencido"),
    ),
    creadoEn: v.number(),
    resueltoPor: v.optional(v.id("users")),
    resueltoEn: v.optional(v.number()),
    finalizadoEn: v.optional(v.number()),
  })
    .index("by_token_hash", ["tokenHash"])
    .index("by_session", ["sessionId"])
    .index("by_session_estado", ["sessionId", "estado"]),

  /**
   * pago-por-items S2 (L4): a person of a table session, a label and not a user account. `nombre` is
   * trimmed, 1-30 chars; `nombreClave` (lowercase) is unique per session. Never deleted;
   * closing the table renames everyone to "Persona N" (mesas-y-sesiones R13).
   */
  sessionPersons: defineTable({
    sessionId: v.id("tableSessions"),
    nombre: v.string(),
    nombreClave: v.string(),
    creadoEn: v.number(),
  })
    .index("by_session", ["sessionId"])
    .index("by_session_nombre", ["sessionId", "nombreClave"]),

  /**
   * llamar-mozo S1 S3 S7 S9: a diner's call to the waiter. `estado`: `activo` -> `atendido`
   * (staff "Voy" on the table closes it), or `activo` -> `cancelado` (diner, or the table closing). `texto`
   * only for motivo "otro" (<= 80). `origen` "dispositivo" is reserved for the future
   * physical button; only "pantalla" is created today (`accesoId` = the diner access).
   * S7: "Voy" is the attended time: `atendidoPor`/`atendidoEn` plus the derived `msHastaVoy` for reports.
   */
  waiterCalls: defineTable({
    sessionId: v.id("tableSessions"),
    tableId: v.id("tables"),
    motivo: v.union(
      v.literal("pedir_cuenta"),
      v.literal("quiero_pedir"),
      v.literal("necesito_algo"),
      v.literal("otro"),
    ),
    texto: v.optional(v.string()),
    origen: v.union(v.literal("pantalla"), v.literal("dispositivo")),
    estado: v.union(
      v.literal("activo"),
      v.literal("atendido"),
      v.literal("cancelado"),
    ),
    accesoId: v.optional(v.id("tableAccesses")),
    /**
     * pago-en-mesa S16: this call announces a diner's efectivo / tarjeta payment request (motivo
     * `otro`, texto "Quiere pagar con ..."); it is resolved when the request is confirmed or cancelled.
     */
    pagoId: v.optional(v.id("payments")),
    creadoEn: v.number(),
    msHastaVoy: v.optional(v.number()),
    atendidoPor: v.optional(v.id("users")),
    atendidoEn: v.optional(v.number()),
    canceladoEn: v.optional(v.number()),
  })
    .index("by_session_estado", ["sessionId", "estado"])
    .index("by_acceso", ["accesoId", "creadoEn"])
    .index("by_pago", ["pagoId"]),

  /**
   * promos S1-S4 S6-S8 S10 S11 (ADR-013): an automatic promotion, always for the mesa channel and never
   * stacked with another promo. `tipo`: `porcentaje` (`valor` 1-100), `monto` (`valor` = cents off EACH unit,
   * same unit as prices) or `dosPorUno` (`valor` 0: every second unit of the same product is free).
   * `alcance`: `producto` (`productIds`), `categoria` (`categoryIds`) or `cuenta` (any item). `vigenciaDesde`/
   * `vigenciaHasta` are "YYYY-MM-DD" in the bar's `zonaHoraria`, both days inclusive; `dias` are weekdays
   * (0 = domingo); `horaDesde`/`horaHasta` are "HH:MM" in the same zone, the end minute inclusive.
   * `limiteUsos` (optional) caps the bonified UNITS over the whole validity; `usosUsados` counts them (T2).
   * `estado` (S11): created `activa` (saving activates, L10); `activa` -> `pausada` <-> `activa`; `activa` -> `vencida`.
   * `borrador` stays in the union only for legacy rows: nothing produces it any more.
   * promo-libre (ADR-013): `libre` is a fixed amount PER PERSON (`valor`, cents) over `producto`/`categoria` products, with no
   * usage limit. The automatic engine never applies it: it is loaded as an item (`orderItems.libre`, rol `cobro`) and
   * eligible products are then loaded "por la libre" at $0 by the waiter.
   * `eliminada` (S14, L11b): soft delete in any state; the row stays for the snapshots and usage counts of the items that
   * hold it, and the panel, the engine and Hoy ignore it.
   */
  /** Physical ESP32 gateways. Only a SHA-256 digest of the bearer secret is stored. */
  waiterDevices: defineTable({
    nombre: v.string(), secretoHash: v.string(), activo: v.boolean(),
    creadoEn: v.number(), ultimoUsoEn: v.optional(v.number()),
  }).index("by_secreto_hash", ["secretoHash"]),

  /** Kitchen printer bridge (a PC of the bar). Only a SHA-256 digest of the bearer secret is stored. */
  printDevices: defineTable({
    nombre: v.string(), secretoHash: v.string(), activo: v.boolean(), creadoEn: v.number(),
    /** Items of these production sectors go on paper. */
    sectores: v.array(v.id("productionSectors")),
    ultimoUsoEn: v.optional(v.number()),
    /** What the bridge last reported about the printer (no paper, unreachable); absent = fine. */
    error: v.optional(v.string()),
  }).index("by_secreto_hash", ["secretoHash"]),

  /** One ticket to print: which items of which order. The text is rendered when the bridge asks. */
  printJobs: defineTable({
    orderId: v.id("orders"),
    tipo: v.union(v.literal("comanda"), v.literal("anulacion")),
    itemIds: v.array(v.id("orderItems")),
    impreso: v.boolean(),
    impresoEn: v.optional(v.number()),
    reimpresion: v.optional(v.boolean()),
    creadoEn: v.number(),
  })
    .index("by_order", ["orderId"])
    .index("by_creado", ["creadoEn"])
    .index("by_impreso", ["impreso", "creadoEn"]),

  /** One RF remote is assigned to one table. */
  waiterRemotes: defineTable({
    nombre: v.string(), tableId: v.id("tables"), activo: v.boolean(), creadoEn: v.number(),
  }).index("by_table", ["tableId"]),

  /** Full RF code -> remote button mapping. */
  waiterRemoteButtons: defineTable({
    remoteId: v.id("waiterRemotes"),
    boton: v.union(v.literal("A"), v.literal("B"), v.literal("C"), v.literal("D")),
    codigo: v.string(),
    motivo: v.union(v.literal("pedir_cuenta"), v.literal("quiero_pedir"), v.literal("necesito_algo"), v.literal("otro")),
    activo: v.boolean(), ultimoEventoEn: v.optional(v.number()),
  }).index("by_remote", ["remoteId"]).index("by_codigo", ["codigo"]),

  /** Guided RF remote pairing (2-minute window): codes arriving from an authenticated gateway are captured A -> D. */
  waiterPairings: defineTable({
    nombre: v.string(), tableId: v.id("tables"), remotoId: v.optional(v.id("waiterRemotes")),
    iniciadoEn: v.number(), expiraEn: v.number(),
    estado: v.union(v.literal("activo"), v.literal("completo"), v.literal("cancelado")),
    capturas: v.array(v.object({ boton: v.union(v.literal("A"), v.literal("B"), v.literal("C"), v.literal("D")), codigo: v.string() })),
    aviso: v.optional(v.string()),
  }).index("by_estado", ["estado"]),

  promos: defineTable({
    nombre: v.string(),
    tipo: v.union(v.literal("porcentaje"), v.literal("monto"), v.literal("dosPorUno"), v.literal("libre")),
    valor: v.number(),
    alcance: v.union(v.literal("producto"), v.literal("categoria"), v.literal("cuenta")),
    productIds: v.optional(v.array(v.id("products"))),
    categoryIds: v.optional(v.array(v.id("categories"))),
    vigenciaDesde: v.string(),
    vigenciaHasta: v.string(),
    dias: v.array(v.number()),
    horaDesde: v.string(),
    horaHasta: v.string(),
    limiteUsos: v.optional(v.number()),
    usosUsados: v.number(),
    estado: v.union(v.literal("borrador"), v.literal("activa"), v.literal("pausada"), v.literal("vencida")),
    eliminada: v.optional(v.boolean()),
    eliminadaEn: v.optional(v.number()),
    eliminadaPor: v.optional(v.id("users")),
    creadoPor: v.id("users"),
    creadoEn: v.number(),
    actualizadoPor: v.id("users"),
    actualizadoEn: v.number(),
  }).index("by_estado", ["estado"]),

  /**
   * Carta (docs/features/carta-admin.md). Prices are integer cents > 0 (R1). `version`
   * counts edits by `actualizar`: an update that carries a stale version still wins but
   * reports `sobrescribio` (S14). `orden` is 1-based within its scope.
   */
  categories: defineTable({
    nombre: v.string(),
    orden: v.number(),
    activa: v.boolean(),
    version: v.number(),
    // eliminar-entidades S5: soft delete, same shape as `promos`.
    eliminada: v.optional(v.boolean()),
    eliminadaEn: v.optional(v.number()),
    eliminadaPor: v.optional(v.id("users")),
  }).index("by_orden", ["orden"]),

  /**
   * `agotadoHasta`: unset = available; a timestamp (ms) = sold out until then; the
   * `SIN_VENCIMIENTO` sentinel = until further notice (S5, R6). `fotoId` is a Convex
   * File Storage id. `modelo3dId` is only a field for now.
   */
  products: defineTable({
    categoryId: v.id("categories"),
    nombre: v.string(),
    descripcion: v.optional(v.string()),
    precio: v.number(),
    etiquetas: v.array(
      v.union(v.literal("sin TACC"), v.literal("vegetariano"), v.literal("clásico de la casa")),
    ),
    sectores: v.array(v.id("productionSectors")),
    fotoId: v.optional(v.id("_storage")),
    modelo3dId: v.optional(v.string()),
    controlaStock: v.boolean(),
    /** The dish can be ordered as half a portion, at half its price. */
    mediaPorcion: v.optional(v.boolean()),
    activo: v.boolean(),
    agotadoHasta: v.optional(v.number()),
    orden: v.number(),
    version: v.number(),
    // eliminar-entidades S5: soft delete, same shape as `promos`.
    eliminada: v.optional(v.boolean()),
    eliminadaEn: v.optional(v.number()),
    eliminadaPor: v.optional(v.id("users")),
  })
    .index("by_category_orden", ["categoryId", "orden"])
    .index("by_foto", ["fotoId"]),

  modifierGroups: defineTable({
    productId: v.id("products"),
    nombre: v.string(),
    obligatorio: v.boolean(),
    minimo: v.number(),
    maximo: v.number(),
    version: v.number(),
  }).index("by_product", ["productId"]),

  modifierOptions: defineTable({
    groupId: v.id("modifierGroups"),
    nombre: v.string(),
    precioAdicional: v.number(),
    activa: v.boolean(),
    version: v.number(),
  }).index("by_group", ["groupId"]),

  /**
   * Pedidos (docs/features/pedidos-core.md): one model for mesa, take away and vianda.
   * Amounts are never stored here: totals are computed on read from the items (L6).
   * `sessionId`, `customerId`, `retiroEn` and `formaDePagoElegida` arrive as optional
   * fields with mesas-y-sesiones and take-away (L4). Never deleted (R5): a cancelled
   * order keeps its `motivoCancelacion`.
   */
  orders: defineTable({
    canal: v.union(v.literal("mesa"), v.literal("takeaway"), v.literal("vianda")),
    estado: v.union(
      v.literal("pendiente"),
      v.literal("aceptado"),
      v.literal("en_preparacion"),
      v.literal("listo"),
      v.literal("entregado"),
      v.literal("cancelado"),
    ),
    /** Staff member who created it; absent for public take away orders (take-away S1). */
    creadoPor: v.optional(v.id("users")),
    motivoCancelacion: v.optional(v.string()),
    /**
     * take-away S3 S4 S5 S6: customer data and pickup of a public order. `token` is the
     * random tracking token (R4); `telefono` is optional and normalized ("+54" + 10 digits,
     * R6); `redSocial` is an optional Instagram or Facebook user, another way to reach them.
     */
    takeAway: v.optional(
      v.object({
        token: v.string(),
        nombre: v.string(),
        telefono: v.optional(v.string()),
        redSocial: v.optional(v.string()),
        retiroEn: v.number(),
        loAntesPosible: v.boolean(),
        /**
         * pagos-mercadopago L11: `online` orders stay out of every staff queue until their
         * payment is approved (`pagoAprobadoEn`); `al_retirar` orders enter right away.
         */
        pago: v.union(v.literal("al_retirar"), v.literal("online")),
        pagoAprobadoEn: v.optional(v.number()),
        /** T4: cash collected at pickup (no payments table yet, cobros L3). */
        cobradoEn: v.optional(v.number()),
        cobradoPor: v.optional(v.id("users")),
        /** R5: open past the end of the bar day of its pickup; staff must resolve it. */
        revision: v.optional(v.boolean()),
      }),
    ),
    /**
     * viandas S3 S10: a vianda order of a customer with an account. It keeps its own
     * snapshot of plato, guarnición and unit price in cents (R7), not `orderItems`
     * (platos are viandas' own catalog, L3). `token` is the random key the customer
     * uses to cancel it; `fecha`/`franja` are the bar's calendar day and pickup franja.
     */
    vianda: v.optional(
      v.object({
        token: v.string(),
        customerId: v.id("customers"),
        nombre: v.string(),
        telefono: v.string(),
        fecha: v.string(),
        franja: v.object({ desde: v.string(), hasta: v.string() }),
        platoId: v.id("viandaPlatos"),
        plato: v.string(),
        guarnicion: v.optional(v.string()),
        cantidad: v.number(),
        precioUnitario: v.number(),
        /** pagos-mercadopago L11: see `takeAway.pago`. */
        pago: v.union(v.literal("al_retirar"), v.literal("online")),
        pagoAprobadoEn: v.optional(v.number()),
        /** T3: cash collected at pickup (no payments table yet, cobros L3). */
        cobradoEn: v.optional(v.number()),
        cobradoPor: v.optional(v.id("users")),
      }),
    ),
    /** mesas-y-sesiones S14: the table session of a mesa order (filled by comandas-mozo). */
    sessionId: v.optional(v.id("tableSessions")),
    /** comandas-mozo S8 S11: the waiter's client key of one "Enviar"; a retry returns this order. */
    claveEnvio: v.optional(v.string()),
    /** modo-offline: when the waiter took it, only for a comanda that waited without connection. Shown to the kitchen, never used for prices. */
    tomadaEn: v.optional(v.number()),
  })
    .index("by_estado", ["estado"])
    .index("by_session", ["sessionId"])
    .index("by_clave_envio", ["claveEnvio"])
    .index("by_takeaway_token", ["takeAway.token"])
    .index("by_takeaway_telefono", ["takeAway.telefono"])
    .index("by_vianda_token", ["vianda.token"])
    .index("by_vianda_customer", ["vianda.customerId"])
    .index("by_vianda_fecha", ["vianda.fecha"]),

  /**
   * R2: a snapshot of the product and its variants at ordering time, never a live
   * reference for name or price (carta-admin R5). `productId` only links back for
   * "has sales" (carta-admin R4). `precioUnitario` = base + options, in cents.
   * `anulado` is the item's terminal state besides `estadoPreparacion` (§8).
   */
  orderItems: defineTable({
    orderId: v.id("orders"),
    /** Absent on the libre item (promo-libre) and on the ítem comodín (`comandas:agregarComodin`): they are not menu products. */
    productId: v.optional(v.id("products")),
    nombre: v.string(),
    descripcion: v.optional(v.string()),
    variantes: v.array(
      v.object({
        grupoId: v.id("modifierGroups"),
        grupo: v.string(),
        opcionId: v.id("modifierOptions"),
        opcion: v.string(),
        precioAdicional: v.number(),
      }),
    ),
    precioUnitario: v.number(),
    /** Half a portion: `precioUnitario` is already the half and `nombre` says so. */
    media: v.optional(v.boolean()),
    cantidad: v.number(),
    notas: v.optional(v.string()),
    sectores: v.array(v.id("productionSectors")),
    estadoPreparacion: v.union(
      v.literal("pendiente"),
      v.literal("en_preparacion"),
      v.literal("listo"),
      v.literal("entregado"),
    ),
    anulado: v.boolean(),
    /** cocina-y-barra RF3: added to an open order after it was created (`orders:agregarItems`). */
    agregado: v.optional(v.boolean()),
    motivoAnulacion: v.optional(v.string()),
    /**
     * pago-por-items S2 S3: the people of the session this item is assigned to (stable order is the
     * person's creation order, not this list's). Absent or empty = "sin asignar" / "de la mesa".
     */
    personaIds: v.optional(v.array(v.id("sessionPersons"))),
    /**
     * pago-por-items L18: who ordered the item, set once when it is loaded "a nombre de" a person and never changed by
     * reassigning (`personaIds`). Absent on older items and on items loaded without a name.
     */
    pedidoPor: v.optional(v.id("sessionPersons")),
    /**
     * promos S9 (ADR-013): the promo applied when this item was loaded at a table (mesa channel only), as a
     * snapshot: the promo expiring, pausing or changing later never alters it (R4). `descuentoPorUnidad` is
     * the discount of each unit in cents (length = `cantidad`); the item's price with promo is its list
     * subtotal minus `descuentoTotal`. `unidadesBonificadas` is what it added to the promo's `usosUsados`.
     */
    promo: v.optional(
      v.object({
        promoId: v.id("promos"),
        nombre: v.string(),
        tipo: v.union(v.literal("porcentaje"), v.literal("monto"), v.literal("dosPorUno")),
        valor: v.number(),
        descuentoPorUnidad: v.array(v.number()),
        descuentoTotal: v.number(),
        unidadesBonificadas: v.number(),
      }),
    ),
    /**
     * promos S6 (L3c): the 2x1 promos that applied (active, in their window, covering the product) when this item
     * was loaded, even when its unit had no pair yet. They are the units a later unit of the same product pairs
     * with, and what is recomputed when a unit is voided.
     */
    promosDosPorUno: v.optional(v.array(v.id("promos"))),
    /**
     * promo-libre (ADR-013, L3b L3c): `cobro` is the libre item itself (price per person, quantity = people); `porLaLibre` is an
     * eligible product the waiter marked "va por la libre": stored at `precioUnitario` 0. `promoId` and `nombre` are the snapshot of
     * the libre; the promo changing, pausing or expiring later never alters the item (R4). Such items get no other promo.
     */
    libre: v.optional(v.object({ promoId: v.id("promos"), nombre: v.string(), rol: v.union(v.literal("cobro"), v.literal("porLaLibre")) })),
  })
    .index("by_order", ["orderId"])
    .index("by_product", ["productId"]),

  /**
   * descuentos-puntuales S1-S6: a discount on a table session's bill (`sesion`) or on one bill
   * line (`item`). The money is never stored: it is computed on read from `tipo`/`valor` and the
   * items it affects (`itemsAfectados`, frozen when it was applied: the unpaid, non-voided items
   * for `sesion`, the one item for `item`), split with `allocate`. Only `aplicado` counts.
   * `estado` (§8): `pendiente_aprobacion` -> `aplicado` | `rechazado` (per-role limit, T2);
   * `aplicado` -> `anulado`. Never deleted. `idempotencyKey` is the client's send key (R5).
   */
  discounts: defineTable({
    sessionId: v.id("tableSessions"),
    alcance: v.union(v.literal("sesion"), v.literal("item")),
    orderItemId: v.optional(v.id("orderItems")),
    itemsAfectados: v.array(v.id("orderItems")),
    tipo: v.union(v.literal("porcentaje"), v.literal("monto")),
    valor: v.number(),
    origen: v.union(v.literal("promo"), v.literal("manual"), v.literal("anfitrion"), v.literal("cupon")),
    estado: v.union(
      v.literal("aplicado"),
      v.literal("pendiente_aprobacion"),
      v.literal("rechazado"),
      v.literal("anulado"),
    ),
    motivo: v.string(),
    aplicadoPor: v.id("users"),
    autorizadoPor: v.id("users"),
    idempotencyKey: v.string(),
    creadoEn: v.number(),
    anuladoPor: v.optional(v.id("users")),
    anuladoEn: v.optional(v.number()),
    motivoAnulacion: v.optional(v.string()),
    /** S10: who approved or rejected a `pendiente_aprobacion` discount, when, and the optional motivo. */
    resueltoPor: v.optional(v.id("users")),
    resueltoEn: v.optional(v.number()),
    motivoResolucion: v.optional(v.string()),
  })
    .index("by_session", ["sessionId"])
    .index("by_estado", ["estado"])
    .index("by_idempotency_key", ["idempotencyKey"]),

  /**
   * avisos RF1: one row per device (browser push endpoint). A device belongs to the
   * last user who subscribed it. Expired subscriptions are deleted (§9).
   */
  pushSubscriptions: defineTable({
    userId: v.id("users"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    creadoEn: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_endpoint", ["endpoint"]),

  /**
   * avisos §8: one push aviso to one recipient. `clave` identifies the
   * event; (clave, userId) is unique (R2). `intentos` counts send attempts: the first
   * plus up to 3 retries.
   */
  notificationDeliveries: defineTable({
    clave: v.string(),
    /** Staff/customer recipient. Absent on a diner reminder, which targets `reservaId` instead (reservas S9). */
    userId: v.optional(v.id("users")),
    /** Reservation whose diner device receives this aviso (no account); (clave, reservaId) is unique. */
    reservaId: v.optional(v.id("reservations")),
    titulo: v.string(),
    cuerpo: v.string(),
    url: v.optional(v.string()),
    estado: v.union(v.literal("pendiente"), v.literal("enviado"), v.literal("fallido")),
    intentos: v.number(),
    creadoEn: v.number(),
    actualizadoEn: v.number(),
  })
    .index("by_clave_user", ["clave", "userId"])
    .index("by_clave_reserva", ["clave", "reservaId"]),

  /**
   * reservas S9: the diner's push device for one reservation, keyed by the reservation (the link token
   * is the only way to create or remove it). At most one row per reservation.
   */
  reservationPushSubscriptions: defineTable({
    reservaId: v.id("reservations"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    creadoEn: v.number(),
  }).index("by_reserva", ["reservaId"]),

  /** avisos §2, RF2: push preference per user; no row = push on. */
  notificationPrefs: defineTable({
    userId: v.id("users"),
    push: v.boolean(),
  }).index("by_user", ["userId"]),

  /**
   * viandas S2 (docs/features/viandas.md): one row per calendar day of the bar with a
   * menu. `fecha` is "YYYY-MM-DD"; `cierre` and the pickup `franjas` (sorted, fixed,
   * entered by hand, L2) are "HH:MM" on that day. Platos and guarniciones are viandas'
   * own catalog, not the carta (L3).
   */
  viandaMenus: defineTable({
    fecha: v.string(),
  }).index("by_fecha", ["fecha"]),

  /**
   * viandas S2 S8: a plato of one day. `precio` in integer cents; `cupo` counts viandas
   * (units) and `reservados` the units of its non-cancelled orders, updated in the same
   * transaction that creates or cancels an order (R3, R5).
   */
  viandaPlatos: defineTable({
    menuId: v.id("viandaMenus"),
    nombre: v.string(),
    descripcion: v.optional(v.string()),
    precio: v.number(),
    cupo: v.number(),
    reservados: v.number(),
    guarniciones: v.array(v.string()),
    orden: v.number(),
  }).index("by_menu", ["menuId"]),

  /**
   * pagos-mercadopago (ADR-004): one payment attempt or one manual payment of an order.
   * `monto` in integer cents, ARS. `estado` follows the closed transitions of S12
   * (`_lib/pagos.ts`). Online attempts carry their own random `externalReference` and
   * `idempotencyKey` (S3, S11). One attempt = one Mercado Pago order (Orders API, L23):
   * `mpOrderId` (`ORD…`) is stored when the order is created; `mpPaymentId` is the id of the
   * Mercado Pago resource whose verified read settled the row (now the order id; R1, R3), set only
   * from the API; `mpTransaccionId` (`PAY…`) is the transaction that carries the money, stored
   * when an approval is applied (refunds need it). `revision`
   * flags a payment the owner must look at (R5). Never deleted: refunds reference it (R7).
   */
  payments: defineTable({
    orderId: v.id("orders"),
    monto: v.number(),
    moneda: v.literal("ARS"),
    medio: medioValidator,
    estado: paymentEstadoValidator,
    idempotencyKey: v.string(),
    externalReference: v.optional(v.string()),
    mpOrderId: v.optional(v.string()),
    checkoutUrl: v.optional(v.string()),
    mpPaymentId: v.optional(v.string()),
    mpTransaccionId: v.optional(v.string()),
    /** Online attempts: when an attempt still `pending` expires (S9). */
    venceEn: v.optional(v.number()),
    /** L11 (S8): why Mercado Pago could not create the order (name kept: stored data); the attempt stays `created`. */
    falloPreferencia: v.optional(v.string()),
    /** `codigo`: the cause (closed set); absent on rows written before it existed. */
    revision: v.optional(v.object({ motivo: v.string(), en: v.number(), codigo: v.optional(codigoRevisionValidator) })),
    /** R8: who loaded a manual payment. */
    registradoPor: v.optional(v.id("users")),
    /** pago-en-mesa S11: who annulled a manual table payment, when and why (`estado` is `annulled`). */
    anuladoPor: v.optional(v.id("users")),
    anuladoEn: v.optional(v.number()),
    motivoAnulacion: v.optional(v.string()),
    /**
     * pago-en-mesa (ADR-010): a payment of the whole table session. `orderId` stays the anchor
     * (an order of the session) so refunds and Mercado Pago code keep working by order; the rows
     * with `sessionId` are NOT per-order payments: their coverage of each order is derived.
     */
    sessionId: v.optional(v.id("tableSessions")),
    /** The balance hold this payment consumes (session payments). */
    balanceHoldId: v.optional(v.id("balanceHolds")),
    /**
     * pago-en-mesa S15 S17: the diner access that asked to pay with efectivo / tarjeta (a payment request,
     * pending until the waiter confirms or anyone cancels), or (T10, S19) that started a Mercado Pago payment
     * of the table (one open per access). A request is told apart by its `medio`.
     */
    accesoId: v.optional(v.id("tableAccesses")),
    /**
     * pago-en-mesa T10 (S19): a cancel of this pending Mercado Pago payment was asked at `en`; the order is
     * cancelled at Mercado Pago first. `rechazo` is why it did not end cancelled (already charged, no answer).
     */
    cancelacion: v.optional(v.object({ en: v.number(), rechazo: v.optional(v.string()) })),
    /** R7: the tip, in cents, kept apart from `monto` (never part of the sale nor of the saldo). */
    propina: v.optional(v.number()),
    /**
     * recibo-mesa: what the payer chose (table payments), so the receipt can tell a full bill from a loose amount
     * (both are plain amount payments for the coverage). Absent on rows written before it and on late approvals.
     */
    forma: v.optional(v.union(v.literal("todo"), v.literal("partes"), v.literal("monto"), v.literal("persona"), v.literal("items"))),
    /** recibo-pdf: the receipt issued for this payment once settled. */
    reciboId: v.optional(v.id("recibos")),
    creadoEn: v.number(),
    actualizadoEn: v.number(),
  })
    .index("by_order", ["orderId"])
    .index("by_session", ["sessionId"])
    // pago-en-mesa S5: a diner's retry of the same start finds its payment by the client key.
    .index("by_idempotency_key", ["idempotencyKey"])
    .index("by_external_reference", ["externalReference"])
    .index("by_mp_payment", ["mpPaymentId"])
    .index("by_mp_order", ["mpOrderId"])
    .index("by_estado", ["estado"])
    // T7 (S8): bounded reads of due `pending` attempts and idle `processing`/`created` ones.
    .index("by_estado_vence", ["estado", "venceEn"])
    .index("by_estado_actualizado", ["estado", "actualizadoEn"])
    // recibo-pdf S12: settled payments still without a receipt (retried by the reconciliation).
    .index("by_estado_recibo", ["estado", "reciboId", "actualizadoEn"]),

  /**
   * pago-en-mesa S5 (R4, ADR-010): a reservation of table saldo while a payment is in course.
   * `activa` → `consumida` (the payment was approved) | `liberada` (it failed or expired, after
   * checking the real payment state, R5). `monto` in cents, never above the saldo disponible when
   * created. `parte`: it is one equal part of the split. `venceEn`: when it may be looked at for
   * release; it never frees by time alone.
   */
  balanceHolds: defineTable({
    sessionId: v.id("tableSessions"),
    monto: v.number(),
    estado: v.union(v.literal("activa"), v.literal("consumida"), v.literal("liberada")),
    parte: v.optional(v.boolean()),
    paymentId: v.optional(v.id("payments")),
    creadoEn: v.number(),
    venceEn: v.number(),
    resueltaEn: v.optional(v.number()),
  })
    // Concurrency check: the active holds of one session.
    .index("by_session_estado", ["sessionId", "estado"])
    // Expiry sweep: active holds past `venceEn`.
    .index("by_estado_vence", ["estado", "venceEn"])
    .index("by_payment", ["paymentId"]),

  /**
   * pago-por-items T2 (ADR-011, S5 S6): what a table payment covers of ONE item, kept next to its balance hold.
   * `reservada` (the hold is active) → `pagada` (the payment was approved) | `liberada` (it failed, was cancelled or
   * expired, or the approved payment was annulled). Only `reservada` and `pagada` count: R1, the active units of an
   * item never exceed `UNIDAD` (lcm 1..30, so any 1/2..1/10 fraction and any 1/m share is a whole number of units).
   * `monto` is the exact amount in cents this payment pays for the item (R2); the shares of an item add up to its net.
   * `numerador`/`denominador`: what the payer picked (a person's share is 1/m). `personaId`: set when it was bought
   * as a person's share. A payment with no rows is an amount payment (todo, partes, monto).
   */
  itemCoverage: defineTable({
    sessionId: v.id("tableSessions"),
    itemId: v.id("orderItems"),
    holdId: v.id("balanceHolds"),
    paymentId: v.optional(v.id("payments")),
    personaId: v.optional(v.id("sessionPersons")),
    numerador: v.number(),
    denominador: v.number(),
    unidades: v.number(),
    monto: v.number(),
    estado: v.union(v.literal("reservada"), v.literal("pagada"), v.literal("liberada")),
    creadoEn: v.number(),
    resueltaEn: v.optional(v.number()),
  })
    .index("by_session_estado", ["sessionId", "estado"])
    .index("by_hold", ["holdId"]),

  /**
   * S7 R7: a refund is a new movement that references its payment and never deletes it.
   * `pending` refunds reserve their amount until Mercado Pago answers.
   */
  refunds: defineTable({
    paymentId: v.id("payments"),
    monto: v.number(),
    motivo: v.string(),
    estado: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
    idempotencyKey: v.string(),
    mpRefundId: v.optional(v.string()),
    /** T6: why Mercado Pago has not confirmed it yet (kept `pending`, T7 retries) or rejected it. */
    error: v.optional(v.string()),
    /** T6: how many times it was sent to Mercado Pago and failed transiently. */
    intentos: v.optional(v.number()),
    registradoPor: v.id("users"),
    /** recibo-pdf: the receipt issued for this refund once approved. */
    reciboId: v.optional(v.id("recibos")),
    creadoEn: v.number(),
    actualizadoEn: v.number(),
  })
    .index("by_payment", ["paymentId"])
    // T7 (S8): pending refunds under the retry cap.
    .index("by_estado_intentos", ["estado", "intentos"])
    // recibo-pdf S12: approved refunds still without a receipt.
    .index("by_estado_recibo", ["estado", "reciboId", "actualizadoEn"]),

  /**
   * recibo-pdf S1 S5 S9 S10: an immutable internal receipt (not an invoice) of one settled
   * payment (`tipo: "pago"`) or one approved refund (`tipo: "devolucion"`, which points at the
   * receipt it refunds). Everything the PDF shows is copied here when it is issued; it is never
   * recomputed from the carta nor edited afterwards. `numero` is the global correlative.
   */
  recibos: defineTable({
    numero: v.number(),
    /** recibo-mesa S5: `cuenta` is the full bill of a table session (no payment of its own: `sessionId`, `pagos`). */
    tipo: v.union(v.literal("pago"), v.literal("devolucion"), v.literal("cuenta")),
    paymentId: v.optional(v.id("payments")),
    /** recibo-mesa S5: the session of a `cuenta` receipt; at most one per session, ever (immutable, also after a refund). */
    sessionId: v.optional(v.id("tableSessions")),
    refundId: v.optional(v.id("refunds")),
    /** Refund receipts: the payment receipt they refund (S10). */
    reciboOriginalId: v.optional(v.id("recibos")),
    orderId: v.id("orders"),
    /** Vianda orders: the customer who ordered (reads of "mis recibos"). */
    customerId: v.optional(v.id("customers")),
    emitidoEn: v.number(),
    canal: v.union(v.literal("takeaway"), v.literal("viandas"), v.literal("mesa")),
    /** recibo-mesa: the table number when `canal` is `mesa` (snapshot, so the PDF prints "Mesa N"). */
    mesa: v.optional(v.number()),
    /** Mercado Pago transaction/order id for online payments; the receipt number for manual ones. */
    operacion: v.string(),
    /** Absent on a `cuenta` receipt, which lists `pagos` instead. */
    medio: v.optional(medioValidator),
    /** recibo-mesa S5: a `cuenta` receipt: what was paid per medio (amounts incl. tips, net of refunds at issue time; no payer or device). */
    pagos: v.optional(v.array(v.object({ medio: medioValidator, monto: v.number() }))),
    /** Payment state at issue time. */
    estadoPago: paymentEstadoValidator,
    lineas: v.array(
      v.object({
        nombre: v.string(),
        variantes: v.array(v.string()),
        cantidad: v.number(),
        precioUnitario: v.number(),
        total: v.number(),
      }),
    ),
    total: v.number(),
    /** recibo-mesa: the tip, in cents, when the payment had one. Part of `total`, not of `lineas`. */
    propina: v.optional(v.number()),
    /** recibo-mesa: staff discounts and promos, in cents, when the lines are listed at their price (full-bill payment). Taken off `lineas`. */
    descuento: v.optional(v.number()),
    promo: v.optional(v.number()),
    /**
     * recibo-mesa L5: on a full-bill payment that settles what is left after earlier payments of the table, what those had
     * already paid (their `monto` without tips, net of their refunds, as the saldo counts it). Absent when there were none:
     * lines − descuento − promo − pagadoAntes + propina = total.
     */
    pagadoAntes: v.optional(v.number()),
    /** Refund receipts: the amount returned by this refund. */
    montoDevuelto: v.optional(v.number()),
  })
    .index("by_numero", ["numero"])
    .index("by_payment", ["paymentId"])
    .index("by_session", ["sessionId"])
    .index("by_refund", ["refundId"])
    .index("by_order", ["orderId"])
    .index("by_customer", ["customerId"]),

  /** recibo-pdf S5: the single-row counter of receipt numbers, bumped inside the issuing mutation. */
  recibosContador: defineTable({ ultimo: v.number() }),

  /**
   * S4: every webhook delivery, valid or not (R4), as a ledger. `recursoId` is the
   * notified payment id; processing is idempotent by it (R3). `fallido` events are
   * retried by the reconciliation (S8).
   */
  webhookEvents: defineTable({
    proveedor: v.literal("mercadopago"),
    requestId: v.optional(v.string()),
    tipo: v.optional(v.string()),
    recursoId: v.optional(v.string()),
    firmaValida: v.boolean(),
    payload: v.string(),
    estado: v.union(
      v.literal("recibido"),
      v.literal("procesado"),
      v.literal("rechazado"),
      v.literal("ignorado"),
      v.literal("fallido"),
    ),
    error: v.optional(v.string()),
    intentos: v.number(),
    recibidoEn: v.number(),
    procesadoEn: v.optional(v.number()),
  })
    .index("by_recurso", ["proveedor", "recursoId"])
    .index("by_estado", ["estado"])
    // T7 (S8): bounded reads of what the reconciliation retries or purges.
    .index("by_estado_intentos", ["estado", "intentos"])
    .index("by_estado_recibido", ["estado", "recibidoEn"]),

  /**
   * Venta rápida (docs: odd/tasks/venta-rapida.md): the bar counter used after table service.
   * One shift ("turno") is open at a time (`abrir` enforces it); closed shifts are history.
   * `lineas` snapshot name, category and unit price (cents) when the product first enters the
   * shift, so a later menu change never alters it. `acciones` is the ordered log of the adds
   * still in effect (one productId per unit), which `deshacer` walks back. `total` and
   * `cantidadItems` are kept in step with `lineas` on every write and frozen on close.
   */
  ventaRapidaTurnos: defineTable({
    estado: v.union(v.literal("abierto"), v.literal("cerrado")),
    abiertoEn: v.number(),
    abiertoPor: v.id("users"),
    cerradoEn: v.optional(v.number()),
    cerradoPor: v.optional(v.id("users")),
    lineas: v.array(
      v.object({
        // Exactly one of productId / atajoId (T7: atajos are sold like products).
        productId: v.optional(v.id("products")),
        atajoId: v.optional(v.id("ventaRapidaAtajos")),
        nombre: v.string(),
        categoria: v.string(),
        precioUnitario: v.number(),
        cantidad: v.number(),
      }),
    ),
    acciones: v.array(v.union(v.id("products"), v.id("ventaRapidaAtajos"))),
    total: v.number(),
    cantidadItems: v.number(),
  }).index("by_estado_abiertoEn", ["estado", "abiertoEn"]),

  /**
   * Venta rápida atajos (T7, S12): shortcut items only the bar counter sees ("Fernet 2x1"),
   * with their own price in integer cents. Deliberately NOT in `products`: nothing else (carta
   * pública, comandas, take away, viandas, promos, aumento) reads this table. `orden` is the
   * creation order. Sold lines snapshot nombre and precio, as with products.
   */
  ventaRapidaAtajos: defineTable({
    nombre: v.string(),
    precio: v.number(),
    activo: v.boolean(),
    orden: v.number(),
    // eliminar-entidades S5: soft delete, same shape as `promos` (past shifts keep the atajo's lines as snapshots).
    eliminada: v.optional(v.boolean()),
    eliminadaEn: v.optional(v.number()),
    eliminadaPor: v.optional(v.id("users")),
  }).index("by_orden", ["orden"]),

  /**
   * Quejas y reseñas: anonymous. Only the text; never add anything that identifies the diner
   * (user, table, device, IP): the screen promises it.
   */
  opiniones: defineTable({ texto: v.string() }),
});

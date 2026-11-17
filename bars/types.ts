/**
 * Contract every establishment under `bars/<bar>/` must fulfil.
 * Components never hard-code brand names, colors or copy: they read them from here.
 */

export type Clima = "dia" | "noche";

/** Semantic color tokens. Components only know these names, never the values. */
export type ColorToken =
  | "bg"
  | "surface"
  | "text"
  | "text-muted"
  | "primary"
  | "on-primary"
  | "danger"
  | "success"
  | "info"
  | "ornament";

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
}

export interface BarTheme {
  colores: Record<Clima, Paleta>;
  /** Local times ("HH:MM", tenant time zone) when each clima starts. */
  horario: { dia: string; noche: string };
}

export type Icono = "olla" | "carta" | "mesa" | "pedir" | "cuenta";

export interface NavItem {
  label: string;
  href: string;
  icono?: Icono;
  /** False while the screen does not exist yet: rendered as a disabled item. */
  disponible: boolean;
}

export interface BarCopy {
  marca: {
    lema: string;
    descripcion: string;
  };
  clima: {
    titulo: string;
    automatico: string;
    dia: string;
    noche: string;
  };
  comensal: {
    nav: NavItem[];
    vacio: Record<"hoy" | "carta" | "mesa" | "pedir" | "cuenta", { titulo: string; texto: string }>;
  };
  mozo: { titulo: string; nav: NavItem[]; vacio: { titulo: string; texto: string } };
  cocina: { titulo: string; vacio: { titulo: string; texto: string } };
  panel: { titulo: string; nav: NavItem[]; vacio: { titulo: string; texto: string } };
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

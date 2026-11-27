/** Formulario de la configuración de reservas (S2): franjas por día de la semana y ajustes, como texto. */

export type FilaFranja = { hora: string; cupo: string };
export type DiaForm = { dia: number; franjas: FilaFranja[] };
export type FormConfig = { dias: DiaForm[]; toleranciaMin: string; ventanaDias: string; limitePorTelefono: string };

export type ConfigReservas = {
  franjas: { dia: number; hora: string; cupo: number }[];
  toleranciaMin: number;
  ventanaDias: number;
  limitePorTelefono: number;
};
type Resultado = { ok: true; valor: ConfigReservas } | { ok: false; mensaje: string };

/** Lunes primero; `dia` 0 = domingo, como `takeAway.horario`. */
export const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0] as const;

const CUPO_MAX = 1000;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const NOMBRES = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

export function formDeConfig(c: ConfigReservas): FormConfig {
  return {
    dias: ORDEN_DIAS.map((dia) => ({
      dia,
      franjas: c.franjas
        .filter((f) => f.dia === dia)
        .sort((a, b) => a.hora.localeCompare(b.hora))
        .map((f) => ({ hora: f.hora, cupo: String(f.cupo) })),
    })),
    toleranciaMin: String(c.toleranciaMin),
    ventanaDias: String(c.ventanaDias),
    limitePorTelefono: String(c.limitePorTelefono),
  };
}

const mapDia = (f: FormConfig, dia: number, fn: (fr: FilaFranja[]) => FilaFranja[]): FormConfig => ({
  ...f,
  dias: f.dias.map((d) => (d.dia === dia ? { ...d, franjas: fn(d.franjas) } : d)),
});

export const agregarFranja = (f: FormConfig, dia: number): FormConfig => mapDia(f, dia, (fr) => [...fr, { hora: "", cupo: "" }]);
export const quitarFranja = (f: FormConfig, dia: number, indice: number): FormConfig => mapDia(f, dia, (fr) => fr.filter((_, i) => i !== indice));
export const cambiarFranja = (f: FormConfig, dia: number, indice: number, parte: Partial<FilaFranja>): FormConfig =>
  mapDia(f, dia, (fr) => fr.map((x, i) => (i === indice ? { ...x, ...parte } : x)));

const entero = (texto: string): number => (/^\d+$/.test(texto.trim()) ? Number(texto.trim()) : NaN);
const enRango = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

/** Valida el formulario y arma lo que espera `guardarConfiguracion`; el servidor valida de nuevo. */
export function convertirConfig(f: FormConfig): Resultado {
  const franjas: ConfigReservas["franjas"] = [];
  for (const d of f.dias) {
    const vistas = new Set<string>();
    for (const fr of d.franjas) {
      const hora = fr.hora.trim();
      const donde = `En ${NOMBRES[d.dia]}`;
      if (!HORA.test(hora)) return { ok: false, mensaje: `${donde}: escribí la hora como HH:MM, por ejemplo 21:30.` };
      const cupo = entero(fr.cupo);
      if (!enRango(cupo, 1, CUPO_MAX)) {
        return { ok: false, mensaje: `${donde} (${hora}): el cupo es un número entero de personas, de 1 a ${CUPO_MAX}.` };
      }
      if (vistas.has(hora)) return { ok: false, mensaje: `${donde}: la hora ${hora} está repetida.` };
      vistas.add(hora);
      franjas.push({ dia: d.dia, hora, cupo });
    }
  }
  const toleranciaMin = entero(f.toleranciaMin);
  if (!enRango(toleranciaMin, 1, 240)) return { ok: false, mensaje: "La tolerancia de llegada va de 1 a 240 minutos." };
  const ventanaDias = entero(f.ventanaDias);
  if (!enRango(ventanaDias, 1, 365)) return { ok: false, mensaje: "La ventana para reservar va de 1 a 365 días." };
  const limitePorTelefono = entero(f.limitePorTelefono);
  if (!enRango(limitePorTelefono, 1, 20)) return { ok: false, mensaje: "El límite por teléfono va de 1 a 20 reservas activas." };
  return { ok: true, valor: { franjas, toleranciaMin, ventanaDias, limitePorTelefono } };
}

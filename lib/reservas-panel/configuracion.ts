/** Formulario de la configuración de reservas (S2, L14): la ventana nocturna, el cupo por noche y los ajustes, como texto. */

export type FormConfig = { desde: string; hasta: string; cupo: string; toleranciaMin: string; ventanaDias: string; limitePorTelefono: string };

export type ConfigReservas = {
  desde: string;
  hasta: string;
  cupo: number;
  toleranciaMin: number;
  ventanaDias: number;
  limitePorTelefono: number;
};
type Resultado = { ok: true; valor: ConfigReservas } | { ok: false; mensaje: string };

const CUPO_MAX = 1000;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function formDeConfig(c: ConfigReservas): FormConfig {
  return {
    desde: c.desde,
    hasta: c.hasta,
    cupo: String(c.cupo),
    toleranciaMin: String(c.toleranciaMin),
    ventanaDias: String(c.ventanaDias),
    limitePorTelefono: String(c.limitePorTelefono),
  };
}

const entero = (texto: string): number => (/^\d+$/.test(texto.trim()) ? Number(texto.trim()) : NaN);
const enRango = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

/** Valida el formulario y arma lo que espera `guardarConfiguracion`; el servidor valida de nuevo. */
export function convertirConfig(f: FormConfig): Resultado {
  const desde = f.desde.trim();
  const hasta = f.hasta.trim();
  if (!HORA.test(desde) || !HORA.test(hasta)) return { ok: false, mensaje: "Escribí \"desde\" y \"hasta\" como HH:MM, por ejemplo 20:00." };
  if (desde >= hasta) return { ok: false, mensaje: "La hora \"desde\" tiene que ser anterior a \"hasta\"." };
  const cupo = entero(f.cupo);
  if (!enRango(cupo, 1, CUPO_MAX)) return { ok: false, mensaje: `El cupo por noche es un número entero de personas, de 1 a ${CUPO_MAX}.` };
  const toleranciaMin = entero(f.toleranciaMin);
  if (!enRango(toleranciaMin, 1, 240)) return { ok: false, mensaje: "La tolerancia de llegada va de 1 a 240 minutos." };
  const ventanaDias = entero(f.ventanaDias);
  if (!enRango(ventanaDias, 1, 365)) return { ok: false, mensaje: "La ventana para reservar va de 1 a 365 días." };
  const limitePorTelefono = entero(f.limitePorTelefono);
  if (!enRango(limitePorTelefono, 1, 20)) return { ok: false, mensaje: "El límite por teléfono va de 1 a 20 reservas activas." };
  return { ok: true, valor: { desde, hasta, cupo, toleranciaMin, ventanaDias, limitePorTelefono } };
}

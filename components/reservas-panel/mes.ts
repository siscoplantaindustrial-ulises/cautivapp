/** Reglas puras de la vista del mes de reservas (reservas-historial S2 S4 S5). */

import type { BarCopy } from "@/bars";
import { neutralizarFormula } from "./csv";
import { rellenar } from "@/lib/acceso/personal";
import { hoyDelBar } from "@/lib/reservas-panel/agenda";

type Textos = BarCopy["reservasPanel"];

export type FilaExportada = { fecha: string; hora: string; nombre: string; telefono: string; personas: number; mesas: number; estado: string; origen: string };

/** Mes de hoy ("YYYY-MM") en la zona horaria del bar. */
export function mesDelBar(ms: number, zona: string): string {
  return hoyDelBar(ms, zona).slice(0, 7);
}

/** Mueve un mes "YYYY-MM" `n` meses (negativo = atrás); sin tope en ningún sentido. */
export function moverMes(mes: string, n: number): string {
  const indice = Number(mes.slice(0, 4)) * 12 + (Number(mes.slice(5, 7)) - 1) + n;
  const anio = Math.floor(indice / 12);
  return `${String(anio).padStart(4, "0")}-${String((indice % 12) + 1).padStart(2, "0")}`;
}

/** Semanas (lunes a domingo) del mes como fechas "YYYY-MM-DD"; `null` en los huecos del primer y último renglón. */
export function grillaDelMes(mes: string): (string | null)[][] {
  const anio = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  const dias = new Date(Date.UTC(anio, m, 0)).getUTCDate();
  const huecos = (new Date(Date.UTC(anio, m - 1, 1)).getUTCDay() + 6) % 7;
  const celdas: (string | null)[] = [
    ...Array<null>(huecos).fill(null),
    ...Array.from({ length: dias }, (_, i) => `${mes}-${String(i + 1).padStart(2, "0")}`),
  ];
  while (celdas.length % 7 !== 0) celdas.push(null);
  return Array.from({ length: celdas.length / 7 }, (_, i) => celdas.slice(i * 7, i * 7 + 7));
}

export function nombreDeArchivo(mes: string, t: Textos): string {
  return rellenar(t.mes.archivo, { mes });
}

/** Filas del CSV en el orden de `t.mes.encabezados`, con estado y origen en el idioma del panel. El nombre (texto libre del cliente) se neutraliza; el teléfono, validado como "+54" + 10 dígitos (convex/_lib/takeawayPedido.ts:54, usado en convex/_lib/reservas.ts:313), no puede ser fórmula pero se agrupa. */
export function filasDelCsv(filas: readonly FilaExportada[], t: Textos): string[][] {
  const estados: Record<string, string> = t.agenda.estados;
  const origenes: Record<string, string> = t.mes.origenes;
  return filas.map((f) => [f.fecha, f.hora, neutralizarFormula(f.nombre), formatearTelefono(f.telefono), String(f.personas), String(f.mesas), estados[f.estado] ?? f.estado, origenes[f.origen] ?? f.origen]);
}

/** "+541112345678" → "+54 11 1234-5678": con espacios y guion Excel lo guarda como texto en vez de número. Otro formato queda igual. */
export function formatearTelefono(telefono: string): string {
  return telefono.replace(/^\+54(\d{2})(\d{4})(\d{4})$/, "+54 $1 $2-$3");
}

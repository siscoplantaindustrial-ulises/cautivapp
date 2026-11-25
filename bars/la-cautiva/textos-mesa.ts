/** mesas-y-sesiones T5: diner copy for the table QR landing and `/mesa`. */
export const textosMesa = {
  cargando: "Cargando…",
  noEncontrada: { titulo: "Mesa no encontrada", texto: "Revisá que el QR esté completo o mirá la carta.", carta: "Ver la carta" },
  mesa: (numero: number) => `Mesa ${numero}`,
  pedir: {
    intro: "Para ver tu mesa, pedile ingreso al mozo.",
    boton: (numero: number) => `Pedir ingreso a la mesa ${numero}`,
    enviando: "Pidiendo ingreso…",
    error: "No pudimos pedir el ingreso. Probá de nuevo.",
    avisos: {
      rechazado: "El mozo no habilitó el ingreso",
      vencido: "El pedido venció",
      revocado: "Tu acceso a la mesa terminó",
    },
  },
  espera: {
    titulo: "Esperando que el mozo te habilite",
    aviso: (numero: number) => `Avisale al mozo que estás en la mesa ${numero}`,
  },
  sesion: {
    cargando: "Cargando tu mesa…",
    sector: (nombre: string) => `Sector: ${nombre}`,
    comensales: (n: number) => (n === 1 ? "1 comensal" : `${n} comensales`),
    pronto: "Acá vas a ver tus pedidos y la cuenta muy pronto.",
    carta: "Ver la carta",
    terminoTitulo: "Tu acceso a la mesa terminó",
    termino: "Tu acceso a la mesa terminó, escaneá el QR de nuevo",
  },
} as const;

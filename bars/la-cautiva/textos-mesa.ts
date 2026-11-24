/** mesas-y-sesiones T5: diner copy for the table QR landing and `/mesa`. */
export const textosMesa = {
  cargando: "Cargando…",
  noEncontrada: { titulo: "Mesa no encontrada", texto: "Revisá que el QR esté completo o mirá la carta.", carta: "Ver la carta" },
  mesa: (numero: number) => `Mesa ${numero}`,
  codigo: {
    intro: "Pedile el código de 6 números al mozo.",
    etiqueta: "Código de la mesa",
    entrar: "Entrar a la mesa",
    entrando: "Entrando…",
    formato: "El código tiene 6 números.",
    error: "No pudimos entrar a la mesa. Probá de nuevo.",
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

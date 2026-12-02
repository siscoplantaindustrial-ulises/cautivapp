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
    carta: "Ver la carta",
    terminoTitulo: "Tu acceso a la mesa terminó",
    termino: "Tu acceso a la mesa terminó, escaneá el QR de nuevo",
  },
  /** pago-por-items T4 (S2 S3): poner nombres y elegir «Soy …» desde el teléfono. */
  personas: {
    titulo: "Nombres de la mesa",
    ayuda: "Poné nombres para ver la cuenta por persona y pagar solo lo tuyo.",
    soyTitulo: "¿Quién sos?",
    soy: (nombre: string) => `Soy ${nombre}`,
    soyAyuda: "Solo te ahorra toques en este teléfono.",
    soyQuitar: "No soy nadie de la lista",
    nuevoPrimero: "¿Cómo te llamás?",
    nuevoOtro: "Agregar a otra persona",
    campo: "Nombre",
    ejemplo: "Ej.: María",
    agregar: "Agregar",
    agregando: "Agregando…",
    invalido: "Escribí un nombre de hasta 30 caracteres.",
  },
} as const;

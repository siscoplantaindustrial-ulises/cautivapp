/** mesas-y-sesiones T5: diner copy for the table QR landing and `/mesa`. */
export const textosMesa = {
  cargando: "Cargando…",
  noEncontrada: { titulo: "Mesa no encontrada", texto: "Revisá que el QR esté completo o mirá la carta.", carta: "Ver la carta" },
  mesa: (numero: number) => `Mesa ${numero}`,
  entrar: {
    entrando: (numero: number) => `Entrando a la mesa ${numero}…`,
    error: "No pudimos abrir tu mesa. Probá de nuevo.",
    reintentar: "Probar de nuevo",
    clave: "Clave de la mesa",
    claveAyuda: "Son 5 letras y números. La ven en «Mi mesa» los que ya están sentados.",
    claveEntrar: "Entrar",
  },
  sesion: {
    cargando: "Cargando tu mesa…",
    sector: (nombre: string) => `Sector: ${nombre}`,
    comensales: (n: number) => (n === 1 ? "1 comensal" : `${n} comensales`),
    carta: "Ver la carta",
    clave: "Clave de la mesa:",
    claveAyuda: "Pasásela solo a quien se sume a la mesa.",
    terminoTitulo: "Tu acceso a la mesa terminó",
    termino: "Tu acceso a la mesa terminó, escaneá el QR de nuevo",
  },
  /** «Mi mesa»: el desplegable con los nombres y quién pidió cada cosa. */
  dividir: {
    titulo: "Dividir por persona",
    sinNombres: "Poné los nombres y cada uno paga lo suyo",
  },
  recibos: { titulo: "Recibos" },
  llamar: { boton: "Llamar al mozo", cerrar: "Cerrar" },
  /** pago-por-items T4 (S2 S3): poner nombres y elegir «Soy …» desde el teléfono. */
  personas: {
    titulo: "Nombres de la mesa",
    soyTitulo: "¿Quién sos?",
    soyQuitar: "No soy nadie de la lista",
    nuevoPrimero: "¿Cómo te llamás?",
    nuevoOtro: "Agregar a otra persona",
    campo: "Nombre",
    ejemplo: "Ej.: María",
    agregar: "Agregar",
    agregarOtra: "+ Agregar a otra persona",
    agregando: "Agregando…",
    invalido: "Escribí un nombre de hasta 30 caracteres.",
  },
} as const;

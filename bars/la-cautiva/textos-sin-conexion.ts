/** Copy del modo sin conexión del mozo (docs/features/modo-offline.md). */
const comandas = (n: number) => (n === 1 ? "1 comanda" : `${n} comandas`);

export const TEXTOS_SIN_CONEXION = {
  /** Franja de arriba en /mozo. */
  banner: (hora: string | null) => `Seguí tomando pedidos: se mandan solos cuando vuelva.${hora === null ? "" : ` Ves datos de las ${hora}.`}`,
  porEnviar: {
    titulo: "Por enviar",
    resumen: (n: number) => `${comandas(n)} por enviar`,
    aperturas: (n: number) => (n === 1 ? "1 mesa por abrir" : `${n} mesas por abrir`),
    esperando: "Todavía no llegaron a la cocina. Salen solas cuando vuelva la conexión; si es urgente, avisá de palabra.",
    enviando: "Enviando…",
    tomada: (hora: string) => `Tomada a las ${hora}`,
    editar: "Volver a editar",
    intentada: "Ya se intentó mandar: se confirma sola, no la cargues de nuevo.",
  },
  problemas: {
    titulo: "No salió: hay que revisar",
    comanda: (numero: number) => `Mesa ${numero}`,
    apertura: (numero: number) => `Mesa ${numero}: no se pudo abrir`,
    fallida: "No pudimos confirmar si llegó. Al reintentar no se duplica.",
    corregir: "Pasar a la comanda",
    abrirPrimero: "Abrí la mesa para volver a cargarla.",
    reintentar: "Reintentar",
    descartar: "Descartar",
    confirmarDescartar: "¿Descartar esta comanda? Se pierde y la cocina no la recibe.",
    siDescartar: "Sí, descartar",
    noDescartar: "No, volver",
    entendido: "Entendido",
  },
  comanda: {
    guardada: "Comanda guardada. Sale sola cuando vuelva la conexión: no la cargues de nuevo.",
    enviar: (n: number) => `Guardar y mandar al volver (${n})`,
  },
  mesa: {
    abierta: (n: number) => `Mesa ${n} abierta en este celular. Se abre para todos cuando vuelva la conexión.`,
    local: "Abierta sin conexión: ya podés cargar pedidos. Cerrar, cobrar y el resto se habilitan cuando vuelva.",
    cancelar: "Cancelar la apertura",
  },
  /** Lo que sí necesita al servidor. */
  necesitaRed: "Sin conexión: entregar, anular, descontar y cobrar se habilitan cuando vuelva.",
  cuentaVieja: "Sin conexión: esta cuenta puede no estar al día. No la uses para cobrar.",
  salir: (n: number) => `Tenés ${n === 1 ? "1 envío" : `${n} envíos`} sin mandar en este celular. Si salís, quedan guardados hasta que alguien vuelva a entrar acá. ¿Salir igual?`,
  /** Cocina. */
  tomadaAntes: (hora: string) => `Tomada a las ${hora}, llegó tarde por la conexión`,
} as const;

/**
 * Copy of the close-table confirmation (blindaje-qa U3, mesas-y-sesiones S7). Kept next to the screen
 * because the bar copy (`bars/<bar>/textos-mozo-mesas.ts`) is outside this task.
 */
export const TEXTOS_CIERRE = {
  pregunta: "¿Cerrar la mesa?",
  sinPendientes: "Los celulares de la mesa dejan de ver la cuenta y los pagos, y se borran los nombres.",
  anulan: (n: number) =>
    n === 1
      ? "Hay 1 ítem sin preparar: se anula con motivo «mesa cerrada» y sale de la cocina."
      : `Hay ${n} ítems sin preparar: se anulan con motivo «mesa cerrada» y salen de la cocina.`,
  confirmar: "Sí, cerrar mesa",
  cancelar: "No, volver",
} as const;

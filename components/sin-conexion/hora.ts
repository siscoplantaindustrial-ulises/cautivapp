const formato = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false });

/** "21:04", with the device's clock and time zone. */
export const horaCorta = (ms: number): string => formato.format(ms);

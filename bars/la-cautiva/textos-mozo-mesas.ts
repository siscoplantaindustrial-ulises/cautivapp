import { copy } from "./copy";

/** Copy de `/mozo` (Mis mesas): mesas-y-sesiones T4/T10 (sin código: el mozo habilita el ingreso). */
export const TEXTOS_MOZO_MESAS = {
  titulo: "Mis mesas",
  // The section contract (`copy.mozo`) owns these: the e2e entry test checks them on /mozo.
  cargando: copy.mozo.cargando,
  sinMesas: copy.mozo.vacio,
  sinSector: "Sin sector",
  libre: "Libre",
  ocupada: "Ocupada",
  mesa: (n: number) => `Mesa ${n}`,
  comensales: (n: number) => (n === 1 ? "1 comensal" : `${n} comensales`),
  abiertaHace: (t: string) => `Abierta hace ${t}`,
  dispositivos: (n: number) => (n === 1 ? "1 dispositivo" : `${n} dispositivos`),
  quiereEntrar: (n: number) => (n === 1 ? "1 quiere entrar" : `${n} quieren entrar`),
  volver: "Volver a las mesas",
  pedidosDeLaMesa: "Pedidos de la mesa",
  listos: (n: number) => (n === 1 ? "1 listo" : `${n} listos`),
  abrir: {
    comensales: "Cantidad de comensales",
    ayuda: "Entre 1 y 50.",
    invalido: "Indicá una cantidad de comensales entre 1 y 50.",
    confirmar: "Abrir mesa",
  },
  pedidos: {
    titulo: "Pedidos de ingreso",
    sinPedidos: "No hay pedidos de ingreso.",
    pidioHace: (t: string) => `Pidió entrar ${t}`,
    aceptar: "Aceptar",
    rechazar: "Rechazar",
  },
  dispositivosTitulo: "Dispositivos",
  sinDispositivos: "Todavía no hay dispositivos en esta mesa.",
  estadosAcceso: {
    pendiente: "Esperando",
    activo: "Activo",
    rechazado: "Rechazado",
    revocado: "Revocado",
    vencido: "Vencido",
  },
  desdeHace: (t: string) => `Desde ${t}`,
  revocar: "Revocar",
  cerrar: {
    boton: "Cerrar mesa",
    motivo: "Motivo del cierre",
    motivoAyuda: "La mesa tiene saldo pendiente. Indicá el motivo para cerrarla.",
    confirmar: "Cerrar con motivo",
    cancelar: "Cancelar",
  },
  hechos: {
    abierta: (n: number) => `Mesa ${n} abierta. Los comensales escanean el QR y vos los habilitás desde acá.`,
    aceptado: "Pedido aceptado.",
    rechazado: "Pedido rechazado.",
    revocado: "Acceso revocado.",
  },
} as const;

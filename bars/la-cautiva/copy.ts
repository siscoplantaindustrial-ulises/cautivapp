import type { BarCopy } from "../types";

export const copy = {
  marca: {
    lema: "Viandas al mediodía, peñas de noche",
    descripcion: "Bar de estética folklórica argentina con viandas al mediodía y peñas de noche.",
  },
  clima: {
    titulo: "Luz del salón",
    automatico: "Según la hora",
    dia: "Día",
    noche: "Noche",
  },
  comensal: {
    nav: [
      { label: "Hoy", href: "/", icono: "olla", disponible: true },
      { label: "Carta", href: "/carta", icono: "carta", disponible: true },
      { label: "Mi mesa", href: "/mesa", icono: "mesa", disponible: true },
      { label: "Pedir", href: "/pedir", icono: "pedir", disponible: true },
      { label: "Mi cuenta", href: "/cuenta", icono: "cuenta", disponible: true },
    ],
    vacio: {
      hoy: {
        titulo: "Se está calentando la olla",
        texto: "Pronto vas a ver acá lo que se cocina hoy, las peñas y las promos.",
      },
      carta: {
        titulo: "La carta está en la imprenta",
        texto: "En cuanto esté lista, vas a encontrar acá cada plato con su precio.",
      },
      mesa: {
        titulo: "Todavía no estás en una mesa",
        texto: "Cuando escanees el código de tu mesa, la vas a ver acá.",
      },
      pedir: {
        titulo: "Todavía no se toman pedidos",
        texto: "Muy pronto vas a poder pedir desde acá. ¡Marche!",
      },
      cuenta: {
        titulo: "Tu cuenta",
        texto: "Acá vas a ver tus puntos, reservas y pedidos.",
      },
    },
  },
  mozo: {
    titulo: "Mozo",
    nav: [
      { label: "Mis mesas", href: "/mozo", disponible: true },
      { label: "Llamados", href: "/mozo/llamados", disponible: false },
    ],
    vacio: { titulo: "Salón tranquilo", texto: "Cuando tengas mesas asignadas, aparecen acá." },
  },
  cocina: {
    titulo: "Cocina",
    vacio: { titulo: "Sin comandas", texto: "Las comandas nuevas van a entrar acá, en orden de llegada." },
  },
  panel: {
    titulo: "Panel",
    nav: [
      { label: "Hoy", href: "/panel", disponible: true },
      { label: "Salón", href: "/panel/salon", disponible: false },
      { label: "Pedidos", href: "/panel/pedidos", disponible: false },
      { label: "Viandas", href: "/panel/viandas", disponible: false },
      { label: "Reservas", href: "/panel/reservas", disponible: false },
      { label: "Caja", href: "/panel/caja", disponible: false },
      { label: "Carta", href: "/panel/carta", disponible: false },
      { label: "Promos", href: "/panel/promos", disponible: false },
      { label: "Puntos", href: "/panel/puntos", disponible: false },
      { label: "Clientes", href: "/panel/clientes", disponible: false },
      { label: "Stock", href: "/panel/stock", disponible: false },
      { label: "Reportes", href: "/panel/reportes", disponible: false },
      { label: "Usuarios", href: "/panel/usuarios", disponible: false },
      { label: "Configuración", href: "/panel/configuracion", disponible: false },
    ],
    vacio: { titulo: "Nada para mostrar todavía", texto: "Las secciones del panel se van a ir habilitando." },
  },
  conexion: {
    sinConexion: "Sin conexión",
    detalle: "Los cambios no se están guardando. Revisá el wifi o los datos.",
  },
  errores: {
    noEncontradoTitulo: "Esta página no está en la carta",
    noEncontradoTexto: "Puede que el enlace esté viejo o mal escrito.",
    errorTitulo: "Se nos quemó el locro",
    errorTexto: "Algo salió mal de nuestro lado. Probá de nuevo en un ratito.",
    reintentar: "Probar de nuevo",
    volverAlInicio: "Volver al inicio",
  },
} satisfies BarCopy;

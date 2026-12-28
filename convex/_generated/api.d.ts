/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as _lib_allocate from "../_lib/allocate.js";
import type * as _lib_audit from "../_lib/audit.js";
import type * as _lib_auditCatalog from "../_lib/auditCatalog.js";
import type * as _lib_aumento from "../_lib/aumento.js";
import type * as _lib_avisos from "../_lib/avisos.js";
import type * as _lib_avisosPedido from "../_lib/avisosPedido.js";
import type * as _lib_carta from "../_lib/carta.js";
import type * as _lib_catalog from "../_lib/catalog.js";
import type * as _lib_cobros from "../_lib/cobros.js";
import type * as _lib_comandas from "../_lib/comandas.js";
import type * as _lib_conciliacion from "../_lib/conciliacion.js";
import type * as _lib_configuracion from "../_lib/configuracion.js";
import type * as _lib_contadores from "../_lib/contadores.js";
import type * as _lib_cuenta from "../_lib/cuenta.js";
import type * as _lib_customers from "../_lib/customers.js";
import type * as _lib_descuentos from "../_lib/descuentos.js";
import type * as _lib_devoluciones from "../_lib/devoluciones.js";
import type * as _lib_errors from "../_lib/errors.js";
import type * as _lib_impresion from "../_lib/impresion.js";
import type * as _lib_llamados from "../_lib/llamados.js";
import type * as _lib_manage from "../_lib/manage.js";
import type * as _lib_marker from "../_lib/marker.js";
import type * as _lib_mesas from "../_lib/mesas.js";
import type * as _lib_mpApi from "../_lib/mpApi.js";
import type * as _lib_mpFirma from "../_lib/mpFirma.js";
import type * as _lib_opiniones from "../_lib/opiniones.js";
import type * as _lib_pagos from "../_lib/pagos.js";
import type * as _lib_pagosMesa from "../_lib/pagosMesa.js";
import type * as _lib_pagosMesaItems from "../_lib/pagosMesaItems.js";
import type * as _lib_pagosMesaManual from "../_lib/pagosMesaManual.js";
import type * as _lib_pagosMesaPago from "../_lib/pagosMesaPago.js";
import type * as _lib_pagosMesaPedido from "../_lib/pagosMesaPedido.js";
import type * as _lib_pagosOrden from "../_lib/pagosOrden.js";
import type * as _lib_pagosProceso from "../_lib/pagosProceso.js";
import type * as _lib_pagosSesion from "../_lib/pagosSesion.js";
import type * as _lib_pedidos from "../_lib/pedidos.js";
import type * as _lib_permissions from "../_lib/permissions.js";
import type * as _lib_personas from "../_lib/personas.js";
import type * as _lib_precio from "../_lib/precio.js";
import type * as _lib_privacy from "../_lib/privacy.js";
import type * as _lib_promos from "../_lib/promos.js";
import type * as _lib_promosPedido from "../_lib/promosPedido.js";
import type * as _lib_recibos from "../_lib/recibos.js";
import type * as _lib_recibosMesa from "../_lib/recibosMesa.js";
import type * as _lib_reservas from "../_lib/reservas.js";
import type * as _lib_reservasAvisos from "../_lib/reservasAvisos.js";
import type * as _lib_reservasMesa from "../_lib/reservasMesa.js";
import type * as _lib_resolve from "../_lib/resolve.js";
import type * as _lib_roles from "../_lib/roles.js";
import type * as _lib_salon from "../_lib/salon.js";
import type * as _lib_sectores from "../_lib/sectores.js";
import type * as _lib_self from "../_lib/self.js";
import type * as _lib_takeaway from "../_lib/takeaway.js";
import type * as _lib_takeawayPedido from "../_lib/takeawayPedido.js";
import type * as _lib_texto from "../_lib/texto.js";
import type * as _lib_tiempo from "../_lib/tiempo.js";
import type * as _lib_totales from "../_lib/totales.js";
import type * as _lib_ventaRapida from "../_lib/ventaRapida.js";
import type * as _lib_ventas from "../_lib/ventas.js";
import type * as _lib_viandas from "../_lib/viandas.js";
import type * as _lib_wrappers from "../_lib/wrappers.js";
import type * as audit from "../audit.js";
import type * as aumento from "../aumento.js";
import type * as avisos from "../avisos.js";
import type * as avisosEntregas from "../avisosEntregas.js";
import type * as avisosEnvio from "../avisosEnvio.js";
import type * as bootstrap from "../bootstrap.js";
import type * as cartaPublica from "../cartaPublica.js";
import type * as categories from "../categories.js";
import type * as cocina from "../cocina.js";
import type * as comandas from "../comandas.js";
import type * as conciliacion from "../conciliacion.js";
import type * as configuracion from "../configuracion.js";
import type * as crons from "../crons.js";
import type * as customers from "../customers.js";
import type * as descuentos from "../descuentos.js";
import type * as devoluciones from "../devoluciones.js";
import type * as disponibilidad from "../disponibilidad.js";
import type * as fotos from "../fotos.js";
import type * as health from "../health.js";
import type * as http from "../http.js";
import type * as llamados from "../llamados.js";
import type * as impresion from "../impresion.js";
import type * as llamadores from "../llamadores.js";
import type * as mesas from "../mesas.js";
import type * as modifiers from "../modifiers.js";
import type * as opiniones from "../opiniones.js";
import type * as orders from "../orders.js";
import type * as pagosMesa from "../pagosMesa.js";
import type * as pagosOnline from "../pagosOnline.js";
import type * as pagosProceso from "../pagosProceso.js";
import type * as pagosWebhook from "../pagosWebhook.js";
import type * as panel from "../panel.js";
import type * as personas from "../personas.js";
import type * as products from "../products.js";
import type * as promos from "../promos.js";
import type * as promosPublicas from "../promosPublicas.js";
import type * as recibos from "../recibos.js";
import type * as reservas from "../reservas.js";
import type * as reservasAvisos from "../reservasAvisos.js";
import type * as reservasMesa from "../reservasMesa.js";
import type * as reservasPanel from "../reservasPanel.js";
import type * as roles from "../roles.js";
import type * as salon from "../salon.js";
import type * as sectores from "../sectores.js";
import type * as staff from "../staff.js";
import type * as takeaway from "../takeaway.js";
import type * as takeawayPanel from "../takeawayPanel.js";
import type * as users from "../users.js";
import type * as ventaRapida from "../ventaRapida.js";
import type * as viandas from "../viandas.js";
import type * as viandasMenu from "../viandasMenu.js";
import type * as viandasPanel from "../viandasPanel.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "_lib/allocate": typeof _lib_allocate;
  "_lib/audit": typeof _lib_audit;
  "_lib/auditCatalog": typeof _lib_auditCatalog;
  "_lib/aumento": typeof _lib_aumento;
  "_lib/avisos": typeof _lib_avisos;
  "_lib/avisosPedido": typeof _lib_avisosPedido;
  "_lib/carta": typeof _lib_carta;
  "_lib/catalog": typeof _lib_catalog;
  "_lib/cobros": typeof _lib_cobros;
  "_lib/comandas": typeof _lib_comandas;
  "_lib/conciliacion": typeof _lib_conciliacion;
  "_lib/configuracion": typeof _lib_configuracion;
  "_lib/contadores": typeof _lib_contadores;
  "_lib/cuenta": typeof _lib_cuenta;
  "_lib/customers": typeof _lib_customers;
  "_lib/descuentos": typeof _lib_descuentos;
  "_lib/devoluciones": typeof _lib_devoluciones;
  "_lib/errors": typeof _lib_errors;
  "_lib/impresion": typeof _lib_impresion;
  "_lib/llamados": typeof _lib_llamados;
  "_lib/manage": typeof _lib_manage;
  "_lib/marker": typeof _lib_marker;
  "_lib/mesas": typeof _lib_mesas;
  "_lib/mpApi": typeof _lib_mpApi;
  "_lib/mpFirma": typeof _lib_mpFirma;
  "_lib/opiniones": typeof _lib_opiniones;
  "_lib/pagos": typeof _lib_pagos;
  "_lib/pagosMesa": typeof _lib_pagosMesa;
  "_lib/pagosMesaItems": typeof _lib_pagosMesaItems;
  "_lib/pagosMesaManual": typeof _lib_pagosMesaManual;
  "_lib/pagosMesaPago": typeof _lib_pagosMesaPago;
  "_lib/pagosMesaPedido": typeof _lib_pagosMesaPedido;
  "_lib/pagosOrden": typeof _lib_pagosOrden;
  "_lib/pagosProceso": typeof _lib_pagosProceso;
  "_lib/pagosSesion": typeof _lib_pagosSesion;
  "_lib/pedidos": typeof _lib_pedidos;
  "_lib/permissions": typeof _lib_permissions;
  "_lib/personas": typeof _lib_personas;
  "_lib/precio": typeof _lib_precio;
  "_lib/privacy": typeof _lib_privacy;
  "_lib/promos": typeof _lib_promos;
  "_lib/promosPedido": typeof _lib_promosPedido;
  "_lib/recibos": typeof _lib_recibos;
  "_lib/recibosMesa": typeof _lib_recibosMesa;
  "_lib/reservas": typeof _lib_reservas;
  "_lib/reservasAvisos": typeof _lib_reservasAvisos;
  "_lib/reservasMesa": typeof _lib_reservasMesa;
  "_lib/resolve": typeof _lib_resolve;
  "_lib/roles": typeof _lib_roles;
  "_lib/salon": typeof _lib_salon;
  "_lib/sectores": typeof _lib_sectores;
  "_lib/self": typeof _lib_self;
  "_lib/takeaway": typeof _lib_takeaway;
  "_lib/takeawayPedido": typeof _lib_takeawayPedido;
  "_lib/texto": typeof _lib_texto;
  "_lib/tiempo": typeof _lib_tiempo;
  "_lib/totales": typeof _lib_totales;
  "_lib/ventaRapida": typeof _lib_ventaRapida;
  "_lib/ventas": typeof _lib_ventas;
  "_lib/viandas": typeof _lib_viandas;
  "_lib/wrappers": typeof _lib_wrappers;
  audit: typeof audit;
  aumento: typeof aumento;
  avisos: typeof avisos;
  avisosEntregas: typeof avisosEntregas;
  avisosEnvio: typeof avisosEnvio;
  bootstrap: typeof bootstrap;
  cartaPublica: typeof cartaPublica;
  categories: typeof categories;
  cocina: typeof cocina;
  comandas: typeof comandas;
  conciliacion: typeof conciliacion;
  configuracion: typeof configuracion;
  crons: typeof crons;
  customers: typeof customers;
  descuentos: typeof descuentos;
  devoluciones: typeof devoluciones;
  disponibilidad: typeof disponibilidad;
  fotos: typeof fotos;
  health: typeof health;
  http: typeof http;
  llamados: typeof llamados;
  impresion: typeof impresion;
  llamadores: typeof llamadores;
  mesas: typeof mesas;
  modifiers: typeof modifiers;
  opiniones: typeof opiniones;
  orders: typeof orders;
  pagosMesa: typeof pagosMesa;
  pagosOnline: typeof pagosOnline;
  pagosProceso: typeof pagosProceso;
  pagosWebhook: typeof pagosWebhook;
  panel: typeof panel;
  personas: typeof personas;
  products: typeof products;
  promos: typeof promos;
  promosPublicas: typeof promosPublicas;
  recibos: typeof recibos;
  reservas: typeof reservas;
  reservasAvisos: typeof reservasAvisos;
  reservasMesa: typeof reservasMesa;
  reservasPanel: typeof reservasPanel;
  roles: typeof roles;
  salon: typeof salon;
  sectores: typeof sectores;
  staff: typeof staff;
  takeaway: typeof takeaway;
  takeawayPanel: typeof takeawayPanel;
  users: typeof users;
  ventaRapida: typeof ventaRapida;
  viandas: typeof viandas;
  viandasMenu: typeof viandasMenu;
  viandasPanel: typeof viandasPanel;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};

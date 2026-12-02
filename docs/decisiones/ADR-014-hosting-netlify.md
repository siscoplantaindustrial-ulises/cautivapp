# ADR-014: Hosting en Netlify y cuentas de la empresa

Estado: aceptada, 02/12/2026. Reemplaza la parte de hosting de ADR-002 (Vercel). El resto de ADR-002 sigue vigente.

## Contexto
ADR-002 eligió Vercel y anotó que su plan gratuito (Hobby) no admite uso comercial. El bar ya tiene dominio propio y las cuentas pasan a la empresa. El volumen real es un bar con 15 tablas: el tiempo real, los crons y los webhooks corren en Convex; Next solo sirve páginas y `proxy.ts` (Clerk). El plan Pro de Vercel cuesta US$20 por miembro, desproporcionado para ese uso.

## Problema
Elegir dónde se hospeda Next.js con uso comercial permitido y costo acorde al volumen, y a nombre de quién quedan las cuentas.

## Alternativas
1. Vercel Hobby: descartada, prohíbe uso comercial.
2. Vercel Pro: permitido, US$20 por miembro.
3. Netlify, plan pago Personal (US$9 por mes, basado en créditos, uso comercial permitido).

## Decisión
- **Hosting:** Netlify, plan pago Personal. Next.js corre con el adaptador OpenNext que Netlify instala solo (no se agrega `@netlify/plugin-nextjs`). Configuración en `netlify.toml`; reemplaza a `vercel.json`.
- **Convex:** cuenta de la empresa, plan Starter (pay-as-you-go): mismas cuotas que Free, pero el excedente se factura en vez de devolver errores. Deployments nuevos para desarrollo, staging y producción.
- **Clerk:** aplicación nueva de la empresa, plan Hobby. Producción usa una instancia de producción (`pk_live`/`sk_live`) sobre el dominio propio; staging usa la instancia de desarrollo (`pk_test`/`sk_test`).
- **Cuentas:** todas a nombre de la empresa (Netlify, Convex, Clerk, GitHub `siscoplantaindustrial-ulises/cautivapp`).

## Justificación
- Es el hosting más barato que permite uso comercial para este volumen.
- Netlify soporta Next.js 16 (proxy/middleware y Cache Components) por OpenNext.
- Convex Starter evita que un exceso de cuota corte el servicio del salón.
- Con dominio propio Clerk ya admite una instancia de producción.

## Consecuencias
- **Créditos de Netlify:** cada deploy de producción consume 15 créditos, así que conviene juntar los merges a `main`. Los deploy previews y los branch deploys no se miden.
- **Contextos de deploy:** Production = `main`, branch deploy = `staging`, Deploy Previews = PR. Los previews compilan solo el front contra Convex de staging (sin `convex deploy`): un PR nunca pisa el backend de staging. Ver `docs/entornos.md`.
- **Variables:** las de `netlify.toml` existen solo en el build; las de runtime y `CONVEX_DEPLOY_KEY` se cargan en la interfaz de Netlify por contexto.
- **Cuotas de Convex:** son por equipo y se suman entre desarrollo, staging y producción.
- **Sin backups automáticos en Starter:** programar un `npx convex export` periódico.
- **Clerk Hobby:** sin MFA y con sesiones fijas de 7 días.
- **Arranque desde cero:** no hay datos para migrar; hay que recargar todas las variables, recrear usuarios y roles del personal en el deployment de producción y los Environments de GitHub, y apuntar el webhook de Mercado Pago al nuevo deployment. Las claves VAPID nuevas invalidan las suscripciones push existentes.

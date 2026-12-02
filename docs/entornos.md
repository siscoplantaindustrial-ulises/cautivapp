# Entornos

Tres entornos, cada uno con su deployment de Convex, su instancia de Clerk y sus variables. Sin datos reales fuera de producción.

| Entorno | Rama | `APP_ENV` | Convex | Clerk | Netlify |
| --- | --- | --- | --- | --- | --- |
| Desarrollo | `feature/*` (local) | `development` | Local (`npx convex dev`) | Instancia de desarrollo o modo keyless | — |
| Staging | `staging` | `staging` | Deployment de staging | Instancia de desarrollo | Branch deploy de la rama `staging` |
| Producción | `main` | `production` | Deployment de producción | Instancia de producción (dominio propio) | Production |

## Variables

Se validan al arrancar (`lib/env.ts`, llamado desde `next.config.ts`): `next dev`, `next build` y `next start` fallan con un mensaje que nombra la variable que falta. Los mensajes nunca muestran valores.

| Variable | Dónde | Obligatoria | Qué es |
| --- | --- | --- | --- |
| `BAR_ID` | Next | Siempre | Carpeta de marca en `bars/<bar>/` registrada en `bars/index.ts`. Un valor inexistente impide arrancar. |
| `APP_ENV` | Next | No (default `development`) | `development`, `staging` o `production`. |
| `NEXT_PUBLIC_CONVEX_URL` | Next | Siempre | URL del deployment de Convex. `npx convex dev` la escribe en `.env.local`. |
| `CONVEX_DEPLOYMENT` | CLI de Convex | En desarrollo | La escribe `npx convex dev`. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Next | Staging y producción | Clave pública de Clerk. En desarrollo, sin clave, Clerk usa modo keyless. |
| `CLERK_SECRET_KEY` | Next (servidor) | Staging y producción | Clave secreta de Clerk. Solo como secreto. |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex (`npx convex env set`) | En cada deployment | Issuer del template JWT "convex" de Clerk. Sin ella Convex rechaza el push de `convex/auth.config.ts`. |
| `VAPID_PUBLIC_KEY` | Convex | Para avisos push | Clave pública VAPID. Se genera una vez por deployment con `npx web-push generate-vapid-keys`. |
| `VAPID_PRIVATE_KEY` | Convex | Para avisos push | Clave privada VAPID del mismo par. Solo como secreto. |
| `VAPID_SUBJECT` | Convex | Para avisos push | Contacto del remitente push, p. ej. `mailto:avisos@<dominio>`. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Next | Para avisos push | El mismo valor que `VAPID_PUBLIC_KEY`. Sin ella la tarjeta de avisos dice "sin configurar". Se lee en el build. |
| `MP_ACCESS_TOKEN` | Convex | Para pago online | Access Token de Mercado Pago de la cuenta del bar (de prueba en desarrollo y staging, productivo en producción). Solo como secreto. Sin ella, o sin `SITE_URL`, el pago online no se ofrece y se paga al retirar. |
| `MP_WEBHOOK_SECRET` | Convex | Para pago online | Firma secreta del webhook (panel de Mercado Pago → Tu aplicación → Webhooks). Sin ella todo aviso se rechaza (401) y queda registrado. Solo como secreto. |
| `SITE_URL` | Convex | Para pago online | URL pública de la app (sin `/` final), a la que Mercado Pago devuelve al cliente después de pagar. En desarrollo `http://localhost:3000`. |

Los valores van en `.env.local` (ignorado por git), en las variables de Netlify (por contexto) o en los Environments de GitHub. Nunca en el repositorio.

## Desarrollo local

1. `npm install`
2. `npx convex dev`: crea o vincula el deployment (sin cuenta: `CONVEX_AGENT_MODE=anonymous npx convex dev` usa un backend local) y escribe `.env.local`.
3. Crear la aplicación de Clerk de desarrollo, activar la integración con Convex y cargar el issuer: `npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<instancia>.clerk.accounts.dev`.
4. Agregar `BAR_ID=la-cautiva` a `.env.local`.
5. `npm run dev`.

## Mercado Pago (por deployment)

Cada bar cobra con su propia cuenta: las credenciales son del dueño y se cargan en cada deployment de Convex, nunca en el repositorio.

1. En [Tus integraciones](https://www.mercadopago.com.ar/developers/panel/app), en la aplicación del bar, copiar el Access Token (credenciales de prueba para desarrollo y staging, productivas para producción) y cargarlo: `npx convex env set MP_ACCESS_TOKEN <token>`.
2. En Webhooks, configurar la URL `https://<deployment>.convex.site/mercadopago/webhook` ("URL de prueba" o "URL de producción") con el único evento **Order (Mercado Pago)**. No marcar "Pagos (legacy)": esos avisos se ignoran.
3. Copiar la firma secreta (el ojo, no el botón de regenerar) y cargarla: `npx convex env set MP_WEBHOOK_SECRET <firma>`. Regenerarla invalida la anterior: hay que volver a cargarla.
4. Cargar la URL pública: `npx convex env set SITE_URL <url>`.

Para probar: entrar a Mercado Pago con un **comprador de prueba** (Cuentas de prueba del panel; si pide un código por mail, son los últimos 6 dígitos de su User ID) y pagar con las [tarjetas de prueba](https://www.mercadopago.com.ar/developers/es/docs/your-integrations/test/cards): titular `APRO` aprobado, `OTHE` rechazado, `CONT` pendiente, DNI `12345678`. Un rechazo `high_risk` es el antifraude de Mercado Pago: probar con un pedido nuevo, en una cuota.

## Checks

| Comando | Qué corre |
| --- | --- |
| `npm run lint` | ESLint (Next core-web-vitals + TypeScript) |
| `npm run typecheck` | `tsc --noEmit` estricto |
| `npm test` | Vitest: dominio, marca, contraste, literales y `convex-test` |
| `npm run test:e2e` | Playwright contra un build de producción, en celular y escritorio |

## CI (GitHub Actions)

`.github/workflows/ci.yml` corre en cada PR y en cada push a `staging` y `main`: lint, typecheck, Vitest + convex-test, un build con `BAR_ID` inexistente que debe fallar y Playwright. En `staging` y `main` además compila con las variables del Environment de GitHub correspondiente (`staging`, `production`): `BAR_ID`, `NEXT_PUBLIC_CONVEX_URL` y `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` como variables, `CLERK_SECRET_KEY` como secreto. Hasta cargarlos, ese job falla a propósito.

## Deploy (Netlify)

`netlify.toml` define el build: `npx convex deploy --cmd 'npm run build'`. Cada deploy publica primero las funciones de Convex en el deployment de la `CONVEX_DEPLOY_KEY` y después compila Next. Next corre con el adaptador OpenNext que Netlify instala solo (no se agrega ningún plugin).

| Contexto de Netlify | Qué lo dispara | Build | Convex |
| --- | --- | --- | --- |
| Production | Push a `main` | `convex deploy` + build | Deployment de producción |
| Branch deploy | Push a `staging` | `convex deploy --check-build-environment disable` + build | Deployment de staging |
| Deploy Preview | Pull request | Solo `npm run build` (sin `convex deploy`) | Usa las funciones que ya están en staging |

Staging es el deployment de Production del proyecto de Convex `cautivapp-staging` (un proyecto aparte del de producción), así que su deploy key es una clave de producción. Convex se niega a usarla fuera del contexto Production de Netlify, por eso el branch deploy desactiva esa verificación con `--check-build-environment disable` (ver DV-7 en `docs/solucion-de-problemas.md`); el build de Production la mantiene activa. Como desactivarla también quita la protección contra una clave del deployment de producción real, el branch deploy corre antes `node scripts/check-staging-deploy-key.mjs`, que falla el build si la `CONVEX_DEPLOY_KEY` apunta al deployment de `CONVEX_PRODUCTION_DEPLOYMENT` (definida en `netlify.toml`, `ideal-schnauzer-413`; no es un secreto). Si falla, cargar la DEPLOY KEY de `cautivapp-staging` en el contexto Branch deploys.

Los Deploy Previews nunca publican funciones, así que un PR no puede pisar el backend de staging. Si el PR cambia `convex/`, el preview corre contra las funciones actuales de staging, no contra las del PR.

**Variables por contexto.** En Netlify (Site configuration → Environment variables) cada variable admite un valor distinto por contexto (Production, Branch deploys, Deploy Previews). Las de `netlify.toml` solo existen durante el build; las de runtime (`APP_ENV`, `BAR_ID`, claves de Clerk, etc.) y las claves se cargan en esa pantalla, nunca en el repositorio.

| Variable | Production | Branch deploys (`staging`) | Deploy Previews |
| --- | --- | --- | --- |
| `CONVEX_DEPLOY_KEY` (secreta) | Deploy key de producción | Deploy key de staging | No se carga (no hay `convex deploy`) |
| `NEXT_PUBLIC_CONVEX_URL` | URL `.convex.cloud` de producción | La de staging | La de staging |
| `APP_ENV` | `production` | `staging` | `staging` |
| `BAR_ID` | Carpeta de marca | Igual | Igual |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live` | `pk_test` | `pk_test` |
| `CLERK_SECRET_KEY` (secreta) | `sk_live` | `sk_test` | `sk_test` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Igual a `VAPID_PUBLIC_KEY` de ese deployment | Ídem | Ídem (staging) |

En Production y en el branch deploy de `staging`, `npx convex deploy` define `NEXT_PUBLIC_CONVEX_URL` por su cuenta para el build (pisa el valor de Netlify): ahí es redundante pero inofensiva. Los Deploy Previews sí la necesitan.

Las claves se generan en el dashboard de Convex (Settings → Deploy keys), una por deployment. Sin `CONVEX_DEPLOY_KEY` el build de Production y de staging falla (ver DV-7 en `docs/solucion-de-problemas.md`).

**Créditos.** El plan pago de Netlify es por créditos: cada deploy de producción cuesta 15, así que conviene juntar los merges a `main`. Los branch deploys y los previews no se miden (ADR-014).

## Salida a producción

Hay dominio propio, así que producción usa una instancia de **producción** de Clerk. Todo se carga desde cero en cuentas de la empresa. Reemplazar `<dominio>` y `<deployment>` por los valores reales (ver "Cuentas").

1. **Clerk**:
   1. Crear la instancia de producción con el dominio y cargar en el DNS los registros que pida Clerk.
   2. Si hay login social, configurar credenciales OAuth propias.
   3. Activar la integración con Convex (template JWT "convex"). El issuer es `https://clerk.<dominio>`.
   4. Anotar `pk_live` y `sk_live`. Staging sigue con la instancia de desarrollo (`pk_test`/`sk_test`).
2. **Convex** (equipo de la empresa, plan Starter):
   1. Cargar las variables en cada deployment (`npx convex env set --prod NOMBRE valor` para producción; sin valor lo pide por stdin y no queda en el historial). `CLERK_JWT_ISSUER_DOMAIN` tiene que estar **antes del primer `convex deploy`**: sin ella Convex rechaza el push de `convex/auth.config.ts`.

      | Variable | Valor |
      | --- | --- |
      | `CLERK_JWT_ISSUER_DOMAIN` | Producción: `https://clerk.<dominio>`. Staging: el issuer de la instancia de desarrollo |
      | `SITE_URL` | Producción: `https://<dominio>`, sin `/` final. Sin ella el pago online queda deshabilitado |
      | `MP_ACCESS_TOKEN` | Access Token productivo de la cuenta del bar (de prueba en staging) |
      | `MP_WEBHOOK_SECRET` | Firma secreta del webhook (paso 3) |
      | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Un par nuevo por deployment: `npx web-push generate-vapid-keys`. Invalida las suscripciones push anteriores |
      | `VAPID_SUBJECT` | `mailto:avisos@<dominio>` |
   2. Generar la deploy key de cada deployment (Settings → Deploy keys) para el paso 4.
3. **Mercado Pago**: credenciales productivas de la cuenta del bar. En Webhooks, URL de producción `https://<deployment>.convex.site/mercadopago/webhook` (el deployment de producción nuevo) con solo el evento **Order (Mercado Pago)**. Copiar la firma secreta a `MP_WEBHOOK_SECRET` (sin ella todo webhook responde 401). Detalle en "Mercado Pago (por deployment)".
4. **Netlify**:
   1. Conectar el repositorio de GitHub; Production sigue a `main`, branch deploy para `staging`.
   2. Cargar las variables por contexto según la tabla de "Deploy (Netlify)".
   3. Conectar el dominio propio y apuntar el DNS a Netlify.
   4. Confirmar que `SITE_URL` en Convex de producción es `https://<dominio>`.
   5. `NEXT_PUBLIC_*` se incrustan en el build: cambiarlas exige un nuevo deploy.
   6. `lib/env.ts` exige las dos variables de Clerk cuando `APP_ENV` no es `development`: sin ellas el build falla.
5. **GitHub** (`siscoplantaindustrial-ulises/cautivapp`): recrear los Environments `staging` y `production`, cada uno con las variables `BAR_ID`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` y el secreto `CLERK_SECRET_KEY` que usa `ci.yml`, para que el job `build` quede verde.
6. **Deploy y prueba**: PR de la rama de trabajo a `main`; Netlify despliega Production. Smoke test: ingresar con un usuario del personal, carta pública, pedido, pago de prueba, aviso push. El deployment de producción de Convex es nuevo: crear ahí los usuarios y roles del personal.

**Backups.** El plan Starter de Convex no hace backups automáticos: programar un `npx convex export` periódico (ADR-014).

## Cuentas (estado al 02/12/2026)

Todas las cuentas son de la empresa. Los nombres de deployment se completan al crearlos.

| Pieza | Desarrollo | Staging | Producción |
| --- | --- | --- | --- |
| Convex (equipo de la empresa, plan Starter, proyecto `cautivapp`) | `<completar>` | `<completar>` | `<completar>` |
| Clerk (aplicación de la empresa, plan Hobby) | Instancia de desarrollo `<completar>` | La misma | Instancia de producción en `<dominio>` (`<completar>`) |
| Netlify (plan pago Personal, conectado a GitHub) | — | Branch deploy `staging` | Production (`main`) |
| GitHub (`siscoplantaindustrial-ulises/cautivapp`) | — | Environment `staging` | Environment `production` |

Pendiente (todo se carga desde cero):

- Crear los deployments de Convex y completar sus nombres arriba.
- Instancia de producción de Clerk con su DNS, `pk_live`/`sk_live` y el template JWT "convex" (paso 1 de "Salida a producción").
- Variables de Convex en cada deployment, con `CLERK_JWT_ISSUER_DOMAIN` antes del primer deploy (paso 2).
- Mercado Pago: `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `SITE_URL` y webhook apuntando al nuevo deployment de producción (paso 3).
- Variables por contexto en Netlify, deploy keys y dominio (paso 4); VAPID nuevo en Convex y `NEXT_PUBLIC_VAPID_PUBLIC_KEY` en Netlify.
- Recrear los Environments de GitHub con sus variables y secreto (paso 5).
- Usuarios y roles del personal en el Convex de producción (paso 6).
- Programar el `npx convex export` periódico (sin backups automáticos en Starter).

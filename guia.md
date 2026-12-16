FASE A: Dominio y Netlify
Paso 1 ✅: Zona DNS en DonWeb
Comprobá: en DonWeb, en Mis Dominios → cautivabar.com → Nameservers y Zona DNS, tiene que aparecer una fila A cautivabar.com → 75.2.60.5.
Paso 2 ✅: Sitio creado en Netlify
Comprobá:
Entrá a https://app.netlify.com. En Projects tiene que aparecer el proyecto conectado al repo cautivapp.
Entrá al proyecto. Arriba de todo se ve su dirección, del estilo algo-123.netlify.app.
Opcional: para ponerle un nombre más claro, andá a Project configuration → General → Project details → Change project name. Por ejemplo cautivabar, y queda cautivabar.netlify.app.
Anotá la dirección final como "SITIO NETLIFY", solo el nombre, sin https://. Por ejemplo: cautivabar.netlify.app.
Es normal que el primer deploy haya fallado: todavía no hay variables.
Paso 3: Configurar ramas en Netlify
Dentro del proyecto, andá a Project configuration → Build & deploy → Continuous deployment.
Bajá hasta Branches and deploy contexts y tocá Configure.
Production branch: main.
Branch deploys: elegí Let me add individual branches, escribí staging y tocá Add.
Deploy Previews: elegí Any pull request against your production branch / branch deploy branches.
Tocá Save.
Anotá como "URL STAGING": https://staging-- seguido de tu SITIO NETLIFY. Por ejemplo: https://staging--cautivabar.netlify.app.
Paso 4: Agregar el dominio en Netlify
Andá a Domain management (en el menú del proyecto).
Tocá Add a domain y, si te lo ofrece, Add a domain you already own.
Escribí www.cautivabar.com y tocá Verify.
Si dice que el dominio está registrado en otro lado y pregunta si es tuyo, confirmá con Add domain.
Si te ofrece Netlify DNS o cambiar los nameservers, no aceptes: el DNS se queda en DonWeb. Cerrá ese cartel o elegí la opción de DNS externo.
En la lista vas a ver www.cautivabar.com y cautivabar.com con un aviso de Pending DNS verification. Es correcto por ahora.
Paso 5: Apuntar www a Netlify (en DonWeb)
En DonWeb, en la zona DNS de cautivabar.com, buscá la fila CNAME www.cautivabar.com, que hoy apunta a cautivabar.com.
Tocá el lápiz de esa fila.
En Contenido poné tu SITIO NETLIFY, por ejemplo cautivabar.netlify.app, sin https:// y sin /.
Si el desplegable de TTL ofrece 3600, elegilo.
Guardá.
No toques las filas NS ni SOA.
Paso 6: Esperar la verificación del dominio
Esperá unos 30 minutos. Puede tardar hasta 24 horas.
En Netlify, en Domain management, el aviso de Pending tiene que desaparecer.
En la sección HTTPS de esa misma página, el certificado se genera solo. Si ves un botón Verify DNS configuration o Provision certificate, tocalo.
No hace falta esperar: mientras tanto seguí con la Fase B y volvé a mirar esto más tarde.
FASE B: Clerk (el login)
Paso 7: Crear la aplicación
Entrá a https://dashboard.clerk.com con la cuenta de la empresa.
Tocá Create application.
Application name: cautivapp.
En las opciones de ingreso, activá Email y Google, y desactivá todas las demás.
Tocá Create application.
Arriba de todo vas a ver que dice Development. Esa es la instancia de desarrollo.
Paso 8: Ingreso por código de email (desarrollo)
En el menú izquierdo, entrá a Configure.
Andá a User & authentication (puede figurar como Email, phone, username).
En Email address, verificá que esté activado Email verification code y que Password esté desactivado.
Guardá si cambiaste algo.
Paso 9: Conectar Clerk con Convex (desarrollo)
En el menú, entrá a Integrations (o Configure → Integrations).
Buscá Convex y tocá Activate.
Te muestra una Frontend API URL, del estilo https://palabra-palabra-12.clerk.accounts.dev.
Anotá como "ISSUER DEV".
Paso 10: Claves de desarrollo
En el menú, entrá a API keys.
Anotá la Publishable key (pk_test_...) como "PK TEST".
Anotá la Secret key (sk_test_...) como "SK TEST" 🔒.
Paso 11: Crear la instancia de producción
Arriba de todo, hacé clic donde dice Development y elegí Create production instance.
Elegí Clone development instance settings.
Como dominio, escribí cautivabar.com, sin www (Clerk funciona en todos los subdominios).
Confirmá.
Arriba ahora tiene que decir Production. Todo lo que sigue en esta fase se hace con Production seleccionado.
Paso 12: Ver los registros DNS que pide Clerk
En el menú, entrá a Domains (o Configure → Domains).
Vas a ver una lista de registros CNAME, normalmente cinco.
Mandame una captura de esa pantalla, así te confirmo uno por uno cómo cargarlos. Si preferís seguir solo, hacé el Paso 13.
Paso 13: Cargar los registros de Clerk en DonWeb
Por cada registro de la lista de Clerk:
En DonWeb, en la zona DNS, tocá Agregar registro.
Tipo: CNAME.
Nombre: el nombre completo, por ejemplo clerk.cautivabar.com.
Contenido: el valor exacto que muestra Clerk. Copialo con el botón de copiar de Clerk, no lo tipees a mano.
TTL: 3600 si está disponible.
Tocá Continuar o Guardar.
Después de cargar el primero, mirá cómo quedó en la lista:
Si dice clerk.cautivabar.com, está bien: cargá los demás igual.
Si dice clerk.cautivabar.com.cautivabar.com, borralo con el tachito y cargalo de nuevo escribiendo solo clerk. En los demás, escribí también solo la parte de adelante.
Paso 14: Login con Google en producción (decisión)
En producción, Clerk no deja usar sus credenciales de Google de prueba. Elegí una de dos opciones:
Opción A (simple): desactivar Google en producción. El personal entra con código por email.
Andá a Configure → SSO connections (o Social connections).
Desactivá Google.
Listo, pasá al Paso 15.
Opción B: mantener Google. Requiere crear credenciales en Google Cloud, unos 15 minutos. Avisame y te paso esos pasos, uno por uno, antes de seguir.
Paso 15: Conectar Clerk con Convex (producción)
Con Production seleccionado, entrá a Integrations y activá Convex (Activate). En producción hay que activarlo de nuevo, porque no se copia de desarrollo.
La Frontend API URL va a ser https://clerk.cautivabar.com.
Anotá como "ISSUER PROD".
Paso 16: Claves de producción
Con Production seleccionado, entrá a API keys.
Anotá la pk_live_... como "PK LIVE".
Anotá la sk_live_... como "SK LIVE" 🔒.
Paso 17: Confirmar que se verificó el DNS de Clerk
Puede tardar de minutos a 48 horas. Seguí con la Fase C y volvé a mirar más tarde.
En Clerk, con Production seleccionado, andá a Domains.
Cuando todos los registros estén en verde, tocá Deploy certificates.
⛔ No hagas el Paso 40 (producción) hasta que este paso esté completo.
FASE C: Convex (el backend)
Para esta fase necesitás una terminal abierta en la carpeta del repo, en tu máquina.
Paso 18: Loguearte en Convex con la cuenta de la empresa
En la terminal, corré:
npx convex logout
Después corré:
npx convex login
Se abre el navegador. Entrá con la cuenta de Convex de la empresa y confirmá.
Paso 19: Crear el proyecto principal
En la terminal, corré:
npx convex dev --configure
Respondé las preguntas:
Elegí create a new project.
Si pregunta el equipo, elegí el de la empresa.
Project name: cautivapp.
Si pregunta cloud o local, elegí cloud.
Va a intentar subir las funciones y va a fallar con un error sobre CLERK_JWT_ISSUER_DOMAIN. Es esperable.
Cortalo con Ctrl+C.
Esto creó el deployment de desarrollo y actualizó tu .env.local.
Paso 20: Crear el proyecto de staging
Entrá a https://dashboard.convex.dev.
Tocá Create project (o + New project).
Nombre: cautivapp-staging.
Crealo. Su deployment Production va a funcionar como staging.
Paso 21: Anotar las direcciones de los deployments
Para cada uno de estos tres deployments:
PROD: proyecto cautivapp, deployment Production (selector de arriba).
STAGING: proyecto cautivapp-staging, deployment Production.
DEV: proyecto cautivapp, deployment Development (aparece con tu nombre).
Hacé esto:
Entrá al deployment y andá a Settings.
Buscá la Deployment URL (termina en .convex.cloud) y anotala como "CONVEX URL PROD", "CONVEX URL STAGING" o "CONVEX URL DEV", según el deployment.
Buscá la HTTP Actions URL (termina en .convex.site) y anotala como "CONVEX SITE PROD", "CONVEX SITE STAGING" o "CONVEX SITE DEV", según el deployment.
Paso 22: Generar las claves de avisos push (VAPID)
En la terminal, en la carpeta del repo, corré:
npx web-push generate-vapid-keys
Imprime una Public Key y una Private Key.
Anotalas como "VAPID PROD PUBLIC" y "VAPID PROD PRIVATE" 🔒.
Corré el mismo comando otra vez y anotá "VAPID STAGING PUBLIC" y "VAPID STAGING PRIVATE" 🔒.
Corrélo una tercera vez y anotá "VAPID DEV PUBLIC" y "VAPID DEV PRIVATE" 🔒.
Paso 23: Variables de Convex en PROD
En el dashboard, entrá a cautivapp → deployment Production → Settings → Environment Variables.
Por cada fila, tocá Add, completá Name y Value, y guardá:
Name Value
CLERK_JWT_ISSUER_DOMAIN ISSUER PROD
SITE_URL https://www.cautivabar.com (sin / al final)
VAPID_PUBLIC_KEY VAPID PROD PUBLIC
VAPID_PRIVATE_KEY VAPID PROD PRIVATE
VAPID_SUBJECT mailto: + un mail real de la empresa, por ejemplo mailto:sistemas@empresa.com

Las variables de Mercado Pago se cargan después, en el Paso 31.
Paso 24: Variables de Convex en STAGING
Hacé lo mismo en cautivapp-staging → Production → Settings → Environment Variables:
Name Value
CLERK_JWT_ISSUER_DOMAIN ISSUER DEV
SITE_URL URL STAGING
VAPID_PUBLIC_KEY VAPID STAGING PUBLIC
VAPID_PRIVATE_KEY VAPID STAGING PRIVATE
VAPID_SUBJECT El mismo mailto: del Paso 23

Paso 25: Variables de Convex en DEV
Ahora en cautivapp → Development → Settings → Environment Variables:
Name Value
CLERK_JWT_ISSUER_DOMAIN ISSUER DEV
SITE_URL http://localhost:3000
VAPID_PUBLIC_KEY VAPID DEV PUBLIC
VAPID_PRIVATE_KEY VAPID DEV PRIVATE
VAPID_SUBJECT El mismo mailto:

Paso 26: Claves de deploy (las usa Netlify)
Entrá a cautivapp → Production → Settings.
Buscá Deploy Key y tocá Generate Production Deploy Key.
Si te pide un nombre, poné netlify.
Anotá como "DEPLOY KEY PROD" 🔒. Se muestra una sola vez.
Repetí lo mismo en cautivapp-staging → Production y anotá "DEPLOY KEY STAGING" 🔒.
Paso 27: Tu entorno local
Abrí .env.local, en la raíz del repo, con el editor.
No borres lo que escribió Convex: CONVEX_DEPLOYMENT y NEXT_PUBLIC_CONVEX_URL.
Agregá o reemplazá estas líneas:
BAR_ID=la-cautiva
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=<PK TEST>
CLERK_SECRET_KEY=<SK TEST>
NEXT_PUBLIC_VAPID_PUBLIC_KEY=<VAPID DEV PUBLIC>
Guardá el archivo.
En la terminal, corré:
npx convex dev
Comprobá que diga algo como "Convex functions ready", sin errores.
Dejalo corriendo o cortalo con Ctrl+C. Las dos cosas están bien.
FASE D: Mercado Pago (con la cuenta del bar)
Paso 28: Credenciales
Entrá a https://www.mercadopago.com.ar/developers/panel/app con la cuenta de Mercado Pago del bar.
Si no hay aplicación, tocá Crear aplicación:
Tipo: pagos online.
Producto: Checkout Pro.
Entrá a la aplicación y andá a Credenciales de prueba. Anotá el Access Token como "MP TOKEN PRUEBA" 🔒.
Andá a Credenciales de producción.
Si pide activarlas, completá el rubro y el sitio web https://www.cautivabar.com.
Anotá el Access Token (APP_USR-...) como "MP TOKEN PROD" 🔒.
Paso 29: Webhook de producción
Dentro de la aplicación, andá a Webhooks → Configurar notificaciones y elegí Modo productivo.
URL: tu CONVEX SITE PROD, seguido de /mercadopago/webhook. Por ejemplo: https://nombre-animal-123.convex.site/mercadopago/webhook.
Eventos: tildá solo Order (Mercado Pago). No tildes "Pagos (legacy)".
Tocá Guardar.
En Clave secreta, tocá el ojito. No toques "Regenerar".
Anotá como "MP SECRET PROD" 🔒.
Paso 30: Webhook de prueba (para staging)
En la misma pantalla, elegí Modo de prueba.
URL: CONVEX SITE STAGING, seguido de /mercadopago/webhook.
Eventos: solo Order (Mercado Pago).
Tocá Guardar.
Tocá el ojito y anotá como "MP SECRET PRUEBA" 🔒.
Paso 31: Cargar Mercado Pago en Convex
En el dashboard de Convex, entrá a cautivapp → Production → Environment Variables y agregá:
MP_ACCESS_TOKEN = MP TOKEN PROD
MP_WEBHOOK_SECRET = MP SECRET PROD
Después entrá a cautivapp-staging → Production → Environment Variables y agregá:
MP_ACCESS_TOKEN = MP TOKEN PRUEBA
MP_WEBHOOK_SECRET = MP SECRET PRUEBA
FASE E: Variables en Netlify
Paso 32: Cargar las variables
En el proyecto de Netlify, andá a Project configuration → Environment variables.
Por cada fila de la tabla:
Tocá Add a variable → Add a single variable.
Key: el nombre exacto.
Scopes: All scopes.
Values: elegí Different value for each deploy context y completá Production, Branch deploys y Deploy Previews según la tabla. Si aparece Local development, dejalo vacío.
Si la fila tiene 🔒 y aparece la opción Contains secret values, tildala.
Tocá Create variable.
Key Production Branch deploys Deploy Previews
CONVEX_DEPLOY_KEY 🔒 DEPLOY KEY PROD DEPLOY KEY STAGING (vacío)
NEXT_PUBLIC_CONVEX_URL CONVEX URL PROD CONVEX URL STAGING CONVEX URL STAGING
APP_ENV production staging staging
BAR_ID la-cautiva la-cautiva la-cautiva
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY PK LIVE PK TEST PK TEST
CLERK_SECRET_KEY 🔒 SK LIVE SK TEST SK TEST
NEXT_PUBLIC_VAPID_PUBLIC_KEY VAPID PROD PUBLIC VAPID STAGING PUBLIC VAPID STAGING PUBLIC

Las claves privadas de VAPID y las de Mercado Pago no van en Netlify: solo van en Convex.
FASE F: GitHub (para que pase CI)
Paso 33: Environment de staging
Entrá a https://github.com/siscoplantaindustrial-ulises/cautivapp y andá a Settings → Environments → New environment.
Name: staging. Tocá Configure environment.
En Environment variables, tocá Add environment variable y cargá una por una:
BAR_ID = la-cautiva
NEXT_PUBLIC_CONVEX_URL = CONVEX URL STAGING
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = PK TEST
En Environment secrets, tocá Add environment secret y cargá:
CLERK_SECRET_KEY = SK TEST
Paso 34: Environment de producción
Repetí el Paso 33 con estos cambios:
Name: production.
NEXT_PUBLIC_CONVEX_URL = CONVEX URL PROD.
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = PK LIVE.
CLERK_SECRET_KEY = SK LIVE.
BAR_ID = la-cautiva, igual que en staging.
FASE G: Subir el código y probar (staging primero)
Antes de esta fase tienen que estar terminados los pasos 3 a 34. Netlify lee su configuración (netlify.toml) de la rama que despliega, y por ahora ese archivo solo está en feature/hosting-netlify.
Paso 35: Llevar el código a staging
En GitHub, andá a Pull requests → New pull request.
base: staging. compare: feature/hosting-netlify.
Tocá Create pull request y después Merge pull request. Esto incluye todo lo de feature/blindaje-qa.
Hacé otro PR igual: base staging, compare feature/fotos-livianas. Mergealo.
Si GitHub marca conflictos en alguno de los dos, no los resuelvas a mano: avisame.
Paso 36: Ver el deploy de staging
En Netlify, andá a Deploys. Tiene que aparecer un deploy de la rama staging en curso.
Esperá a que diga Published.
Si dice Failed, abrilo, copiá el final del log y mandámelo.
Paso 37: Crear al dueño en staging
En el dashboard de Convex, entrá a cautivapp-staging → Production → Functions.
Buscá bootstrap → bootstrapOwner y tocá Run function.
En los argumentos poné {"email": "mail-del-dueño@..."}, con el mail real con el que va a entrar.
Ejecutá.
Paso 38: Probar staging
En tu celular, abrí la URL STAGING y probá:
Entrar a /panel con el mail del dueño (te llega un código por mail).
Ver la carta pública.
Hacer un pedido.
Pagar con una tarjeta de prueba: titular APRO, DNI 12345678, logueado en Mercado Pago con un usuario de prueba.
Recibir un aviso push.
Subir una foto de producto desde un iPhone.
Si algo falla, decime cuál y qué ves.
FASE H: Producción
Solo empezá esta fase si el Paso 38 salió completo y el Paso 17 está en verde.
Paso 39: Comprobar el dominio
Entrá a https://www.cautivabar.com. Tiene que cargar con el candado, sin error de certificado. Puede mostrar un error de la app porque todavía no hay deploy de producción: no importa.
Paso 40: Llevar staging a producción
En GitHub, abrí un pull request con base main y compare staging.
Mergealo.
Netlify despliega producción. Seguilo en Deploys igual que en el Paso 36.
Paso 41: Crear al dueño en producción
Igual que el Paso 37, pero en el proyecto cautivapp → Production.
Paso 42: Probar producción
Repetí la lista del Paso 38 en https://www.cautivabar.com. El pago probalo con un monto chico real y después devolvelo desde Mercado Pago.
FASE I: Después
Paso 43: pasame los nombres de los tres deployments de Convex y actualizo docs/entornos.md.
Paso 44: backups. Cada tanto corré npx convex export --prod --path backup.zip, o pedime que lo automatice con una GitHub Action.
Paso 45: cuando producción ande, borrá las cosas viejas de tus cuentas personales: el proyecto de Vercel y el Convex y Clerk viejos.
# project-scaffold

Etapa: 1 · Riesgo: medio

## 1. Objetivo
Dejar el proyecto andando en los tres entornos, vacío, con la marca del establecimiento cargada desde configuración.

## 2. Alcance
- Next.js (App Router), TypeScript estricto, Tailwind, Convex y Clerk conectados.
- PWA instalable: manifest, íconos, service worker solo para assets (sin modo offline).
- Marca por establecimiento en `bars/<bar>/` (`bar.ts`, `theme.ts`, `copy.ts`, logo), elegida por `BAR_ID`.
- Tokens de `docs/diseno.md` como tema de Tailwind; tipografías Archivo y Alegreya autoalojadas.
- Clima día/noche automático por horario del bar.
- Entradas con layout propio: comensal (`/`), `/mozo`, `/cocina`, `/panel`.
- CI con lint, typecheck, Vitest, convex-test y Playwright.
- Entornos de desarrollo, staging y producción.
- Indicador global de "sin conexión" para el personal.

## 3. Fuera de alcance
Pantallas con contenido real. Modo offline.

## 4. Requisitos funcionales
- RF1. Las cuatro entradas cargan con su layout y navegación vacíos.
- RF2. La app se instala en Android y en iOS.
- RF3. El clima cambia solo a la hora configurada (noche desde las 19:00, día desde las 07:00). No hay selector manual.
- RF4. Mozo, cocina y panel muestran un aviso visible al perder conexión con el backend.

## 5. Reglas de negocio
- R1. Ningún componente usa colores, nombres ni textos del bar escritos a mano.
- R2. El clima se calcula con la zona horaria del bar, no la del dispositivo.

## 6. Validaciones
- `BAR_ID` inexistente impide arrancar con un error que nombra el bar faltante.
- Los pares de color texto/fondo del tema superan 4,5:1.
- Variables de entorno requeridas validadas al iniciar.

## 7. Permisos
No aplica (sin datos).

## 8. Estados y transiciones
Clima: `dia` ↔ `noche`, siempre automático.

## 9. Manejo de errores
Página de error y de "no encontrado" con la marca del bar y sin detalles internos.

## 10. Criterios de aceptación
- CI en verde en los tres entornos.
- App instalada en un Android y un iPhone abre las cuatro entradas de día y de noche.

## 11. Escenarios de prueba
- Build con `BAR_ID` inválido falla con mensaje claro.
- Test de contraste sobre todos los pares del tema.
- Con reloj del dispositivo en otra zona, el clima responde a la del bar.
- Búsqueda en el código de literales de marca (test que falla si aparece "La Cautiva" fuera de `bars/`).

## 12. Dependencias
Ninguna.

## 13. Riesgos conocidos
Push y PWA en iOS tienen limitaciones (requiere agregar a pantalla de inicio).

## 14. Decisiones pendientes
Logo en buena calidad (mientras tanto, logotipo tipográfico). Cómo se crea la fila inicial de `configuracion` (zona horaria, moneda, horarios) al armar un fork: hasta entonces el clima usa el horario por defecto de `theme.ts`.

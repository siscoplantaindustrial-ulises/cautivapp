# llamar-mozo

Etapa: 4 · Riesgo: bajo

## 1. Objetivo
Que el comensal llame al mozo con un motivo y sepa que lo vieron.

## 2. Alcance
- Motivos: pedir la cuenta, quiero pedir, necesito algo, otro (con texto corto).
- Pantalla Llamados del mozo con aviso y sonido; respuesta "Voy" y "Atendido".
- Punto de entrada para un llamador físico (ESP32) que crea llamados con un secreto por dispositivo.

## 3. Fuera de alcance
Asignación de mesas por mozo.

## 4. Requisitos funcionales
- RF1. Crear y cancelar llamados desde Mi mesa.
- RF2. El comensal ve el estado del llamado.

## 5. Reglas de negocio
- R1. Un solo llamado activo por mesa y motivo.
- R2. Solo con acceso válido de la sesión, o desde un llamador físico registrado.
- R3. Cerrar la mesa cancela sus llamados activos.
- R4. Se guarda el tiempo hasta "Voy" y hasta "Atendido" para reportes.

## 6. Validaciones
Texto de "otro" hasta 80 caracteres; rate limit de 1 llamado cada 30 segundos por acceso.

## 7. Permisos
Comensal con acceso; `calls.attend` para el personal.

## 8. Estados y transiciones
`activo` → `en_camino` → `atendido`; `activo` → `cancelado`.

## 9. Manejo de errores
Llamado duplicado: se muestra el existente.

## 10. Criterios de aceptación
Reglas con test; llamado visible en el celular del mozo en menos de 2 segundos.

## 11. Escenarios de prueba
- Dos llamados "pedir la cuenta" seguidos → uno.
- Llamador físico con secreto inválido → rechazado.

## 12. Dependencias
mesas-y-sesiones, avisos.

## 13. Riesgos conocidos
Ninguno relevante.

## 14. Decisiones pendientes
Ninguna.

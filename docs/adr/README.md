# Registro de decisiones (ADR)

Un ADR (*Architecture Decision Record*) es una nota corta por cada decisión importante: qué se decidió, por qué y qué se descartó. Sirve para que el dueño, Ricardo y sus sesiones de Claude no vuelvan a discutir algo ya decidido sin saber el motivo, y para saber qué revisar si el motivo deja de valer.

## Cuándo escribir uno

Cuando la decisión es difícil de deshacer o la gente la va a cuestionar después: elegir o dejar un servicio, cambiar cómo se guardan los datos, quitar una funcionalidad, cambiar el flujo de trabajo. Un arreglo o una mejora normal no lleva ADR: le basta su bloque en `ESTADO_ACTUAL.md`.

## Cómo

1. Copiar [`plantilla.md`](plantilla.md) como `NNNN-titulo-corto.md`, con el número siguiente.
2. Escribirlo en el mismo PR que aplica la decisión (o en un PR de documentación si la decisión no cambia código).
3. Un ADR aceptado **no se reescribe**. Si la decisión cambia, se escribe uno nuevo que dice «Reemplaza a NNNN», y en el viejo solo se cambia el estado a «Reemplazado por MMMM».
4. Si un dato del contexto no quedó registrado (por ejemplo, el motivo exacto de una decisión vieja), se dice así en vez de inventarlo.

## Índice

| N.º | Decisión | Estado | Fecha |
|---|---|---|---|
| [0001](0001-registrar-decisiones-con-adr.md) | Registrar las decisiones con ADR | Aceptado | 17/12/2026 |
| [0002](0002-omega-coach-sin-ia.md) | Omega Coach con reglas y plantillas, sin IA | Aceptado | Septiembre de 2026 |
| [0003](0003-sin-brokers-carga-manual.md) | Sin conexión con brokers: operaciones y cuentas a mano | Aceptado | 8/12/2026 |
| [0004](0004-hoy-es-la-hora-del-dispositivo.md) | «Hoy» es la fecha local del dispositivo | Aceptado | 11/12/2026 |
| [0005](0005-rama-desarrollo-antes-de-main.md) | Rama `desarrollo` entre las ramas de trabajo y `main` | Aceptado | 7/12/2026 |
| [0006](0006-staging-y-migraciones-cli.md) | Staging y migraciones de la CLI de Supabase | Aceptado | 12/12/2026 |
| [0007](0007-tdd.md) | TDD para toda lógica nueva o corregida | Aceptado | 12/12/2026 |
| [0008](0008-sin-backups-propios-por-ahora.md) | Sin copias de seguridad propias por ahora | Aceptado | 12/12/2026 |
| [0009](0009-monitoreo-con-sentry-al-final.md) | Monitoreo (errores y uptime) con Sentry, al final de la lista | Aceptado | 17/12/2026 |
| [0010](0010-rls-automatico-en-todos-los-entornos.md) | RLS automático (`ensure_rls`) en producción, Staging y el CI | Propuesto | 20/12/2026 |

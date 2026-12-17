# Runbook de incidentes

Qué hacer cuando algo falla en **producción** (`main`, los usuarios reales). Sirve para no improvisar bajo presión. Las tareas normales de producción están en [OPERACIONES](OPERACIONES.md); este documento es solo para cuando algo se rompió.

**Quién responde.** Ricardo responde por producción (CLAUDE.md §9). Si lo detecta el dueño, avisa a Ricardo y no toca Vercel ni Supabase salvo el paso 2 (volver atrás en Vercel), que es seguro. Claude ayuda a diagnosticar y prepara el arreglo, pero no escribe en producción (CLAUDE.md §6).

**Hoy no hay alertas automáticas.** El monitoreo de disponibilidad llega con Sentry, al final de la lista de prácticas ([ESTADO_ACTUAL](ESTADO_ACTUAL.md)). Hasta entonces, un incidente se detecta porque lo ve uno de los dos o porque avisa un usuario.

## 1. Primeros 5 minutos: ¿qué tan grave es?

1. **Reproducirlo** con una cuenta de prueba en producción, en una ventana privada (descarta caché y extensiones).
2. **Mirar el estado de los proveedores:** [Vercel](https://www.vercel-status.com) y [Supabase](https://status.supabase.com). Si el problema es de ellos, no hay nada que desplegar: esperar, avisar a los usuarios si dura y anotarlo (§5).
3. **Clasificar:**

| Nivel | Ejemplo | Qué hacer |
|---|---|---|
| **Grave** | La app no abre, nadie puede iniciar sesión, se pierden o mezclan datos entre usuarios, se filtró una llave. | Ahora mismo: §2 (si vino con un despliegue) o la fila que corresponda de §3. |
| **Medio** | Una pantalla o función falla para todos (Journal no guarda, Estadísticas en blanco). | En el día: §2 si vino con el último despliegue; si no, `hotfix/` (§4). |
| **Leve** | Algo visual o un caso raro con un usuario. | Issue o PR normal contra `desarrollo`. No es un incidente. |

## 2. Volver atrás en Vercel (si empezó con un despliegue)

Si el fallo apareció justo después de publicar `desarrollo` en `main`, lo más rápido es volver al despliegue anterior. **Primero volver atrás, después investigar.**

1. Vercel → proyecto `omega-trading-coach` → **Deployments**, filtro *Production*.
2. En el último despliegue que funcionaba: menú `…` → **Instant Rollback** (o **Promote to Production**). Tarda segundos.
3. Comprobar en producción que volvió a funcionar.

Qué **no** deshace: las migraciones ya aplicadas en la base, los datos que se escribieron mientras tanto ni la Edge Function `economic-calendar` (se despliega aparte, ver §3). Mientras el rollback esté activo, Vercel deja de publicar solo los merges nuevos a `main`: cuando entre el arreglo, hay que volver a promover el despliegue nuevo desde Deployments.

## 3. Según dónde está el problema

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| La app carga en blanco o da error al abrir. | Build o código nuevo en `main`. | §2, después `hotfix/` (§4). |
| Nadie puede iniciar sesión. | Auth de Supabase (configuración, URLs de redirección) o variables de Vercel. | Revisar Supabase → Authentication → URL Configuration y Vercel → Settings → Environment Variables (Production tiene que apuntar a `sesnlesjsosxfxuzcfng`). No cambiar Auth de producción a ciegas: anotar el valor anterior antes. |
| Todas las consultas fallan o tardan mucho. | Supabase caído, pausado o al límite del plan. | Estado de Supabase (§1) y el panel del proyecto (*Reports*, uso del plan). |
| Falla solo el calendario económico. | Edge Function `economic-calendar` o su feed externo. | Supabase → Edge Functions → `economic-calendar` → *Logs*. Si falló un despliegue, volver a desplegar la versión de `main` ([OPERACIONES §4](OPERACIONES.md)). El resto de la app sigue funcionando. |
| Error de permisos (RLS) o columna inexistente después de una migración. | La migración no es compatible con el código de `main`, o falta aplicar una. | `supabase migration list --remote=sesnlesjsosxfxuzcfng` (solo lectura). Corregir con una migración nueva, nunca editando a mano en el dashboard ([OPERACIONES §1](OPERACIONES.md)). |
| Datos de un usuario visibles para otro. | Política RLS rota. | **Grave.** Corregir la política con una migración nueva lo antes posible (Staging primero, revisión con contexto limpio, luego producción). Anotar qué datos pudieron verse y desde cuándo. |
| Una llave apareció en un commit, un log o un chat. | Filtración. | Rotarla ya ([OPERACIONES §5 y §7](OPERACIONES.md)). La `service_role` es la más grave: salta todas las políticas RLS. |

**Datos borrados o dañados:** hoy no hay copias de seguridad propias (los backups con restauración probada quedaron fuera por decisión de Ricardo, 12/12/2026), y el plan gratis de Supabase no guarda copias que se puedan restaurar. Por eso, ante un problema de datos, primero **detener lo que los sigue dañando** (rollback de §2 o desactivar la función) y después reparar con una migración revisada. No borrar ni editar filas a mano en el dashboard.

## 4. Arreglar

1. Rama `hotfix/<tema>` desde `main`, solo con el arreglo ([flujo](FLUJO_DE_RAMAS.md#hotfix)).
2. Si es un bug: primero el test que lo reproduce (CLAUDE.md §16), título «Corregir …» y «Introducido en #N» en el cuerpo (CLAUDE.md §10).
3. CI en verde, PR a `main`, merge y, si hubo rollback, promover el despliegue nuevo (§2).
4. Pasar el arreglo a `desarrollo` (PR de `main` a `desarrollo`).

## 5. Después

- **Avisar a los usuarios** si el fallo duró o tocó sus datos, por el canal que usen con ustedes.
- **Anotar el incidente** en un bloque de [ESTADO_ACTUAL](ESTADO_ACTUAL.md): qué pasó, desde cuándo, a quién afectó, cómo se detectó, qué se hizo y qué evita que se repita. Sin culpas: el objetivo es cambiar el proceso, no buscar responsable.
- Si el mismo tipo de error aparece en dos o más PRs, sumar una regla a [REVIEW.md](../REVIEW.md) (CLAUDE.md §15).

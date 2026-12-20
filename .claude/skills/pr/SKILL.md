---
name: pr
description: Cómo abrir, mergear o publicar un PR en Omega Trading Coach (cuerpo del PR, merge a desarrollo, publicar desarrollo en main). Úsalo antes de abrir un PR, al pedirte «mergea» o al publicar en producción.
---

# PRs en Omega

Las reglas de fondo (ramas, issues, quién hace qué) están en CLAUDE.md §10 y [`docs/FLUJO_DE_RAMAS.md`](../../../docs/FLUJO_DE_RAMAS.md). Aquí está el procedimiento.

## Abrir un PR

1. `git fetch origin`. Si `desarrollo` avanzó, `git merge origin/desarrollo` en tu rama (no rebase), vuelve a verificar y avisa si algo del otro cambió cómo funciona tu parte.
2. Verificación de CLAUDE.md §13.
3. PR contra `desarrollo`, como **borrador** hasta que la verificación pase. Cuerpo en español (simple si es el dueño), con estas partes:
   - **Qué cambió**, visto desde el usuario.
   - **Cómo probarlo** en el Preview de Vercel, paso a paso.
   - **Toca la base de datos:** sí/no. Si es sí: qué migración y en qué paso se aplica (CLAUDE.md §6).
   - **Comandos ejecutados** y su resultado real.
   - **No ejecutado** y por qué. Nunca simular un resultado: el PR es lo único que el otro lee antes de mergear.
   - **Riesgos** y **Revisión** (hallazgos de la revisión de §13).
   - **Closes #N** con el issue. También en el mensaje de al menos un commit: la rama por defecto es `main`, así que el issue se cierra cuando el commit llega a `main` (issue cerrado = en producción), y con squash el mensaje de los commits es lo que llega.
   - **Introducido en #N** si corrige un bug (o «Introducido en: desconocido»), y título «Corregir …». Por qué: `/eval-builder` mide qué bugs se le escapan a `/code-review` con los PRs que los introdujeron (decisión de Ricardo, 17/12/2026).
4. El bloque de la tarea en `docs/ESTADO_ACTUAL.md` va en el mismo PR (CLAUDE.md §15).
5. Con la revisión hecha y los hallazgos corregidos o anotados, el PR pasa de borrador a listo.

Al dueño dale además el link del Preview de Vercel (aparece en el PR unos minutos después) y una lista corta de qué probar, paso a paso.

## Mergear a `desarrollo`

Lo hace quien abrió el PR, o su Claude cuando se lo pide en la conversación («mergea», «haz el merge»): esa petición es la autorización. Antes comprueba, y dilo en tu respuesta:

1. Que el PR va contra `desarrollo`, lo abrió quien te habla (o su Claude) y no es del otro, salvo que el otro lo pida.
2. Que la rama está al día con `desarrollo` y sin conflictos.
3. Que la verificación pasó en el último commit (o que el PR no toca la app) y que el check de Vercel no está en rojo.
4. Que la revisión de §13 está hecha y, si el PR trae una migración, que ya está aplicada en Staging y en producción (CLAUDE.md §6).

Merge con squash borrando la rama: `gh pr merge <número> --squash --delete-branch` (o la API con `merge_method=squash`). Si algo de la lista falla, no mergees y explica qué falta.

## Publicar en producción (`desarrollo` → `main`)

1. PR de `desarrollo` a `main` que lista los PRs que incluye y las migraciones que necesitan estar aplicadas. Claude revisa que no falte ninguna.
2. Se prueba el Preview de `desarrollo` con una cuenta de prueba.
3. Si publica el dueño, antes avisa a Ricardo: el merge publica también el trabajo de Ricardo, que responde por producción. Ricardo publica sin avisar al dueño.
4. Merge con **«Create a merge commit»**, no squash, para que `desarrollo` y `main` sigan compartiendo historia. `desarrollo` no se borra.
5. Claude no mergea a `main` sin que quien le habla lo pida para ese PR.

Si algo sale mal en producción: rollback desde Vercel al despliegue anterior y un `hotfix/` ([`docs/FLUJO_DE_RAMAS.md`](../../../docs/FLUJO_DE_RAMAS.md), [`docs/RUNBOOK_INCIDENTES.md`](../../../docs/RUNBOOK_INCIDENTES.md)).

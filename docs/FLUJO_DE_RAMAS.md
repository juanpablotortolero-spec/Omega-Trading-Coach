# Flujo de ramas

Cómo se organiza el trabajo en Git en Omega Trading Coach. Es una variante de GitHub Flow con una rama de integración (`desarrollo`). Las reglas generales están en [CLAUDE.md](../CLAUDE.md) (secciones 10 y 11).

## Ramas

| Rama | Para qué sirve | Se despliega en |
|---|---|---|
| `main` | Lo que está en producción. | Production (Vercel) |
| `desarrollo` | Integración de los trabajos terminados de los dos. Aquí se prueba el conjunto. | Preview con URL fija de la rama |
| `feature/`, `fix/`, `docs/`, `db/` (o `claude/` en hilos de Proyectos) | Un trabajo concreto. Se crea desde `desarrollo`. | Preview propio del PR |
| `hotfix/<tema>` | Corrección urgente de producción. Se crea desde `main`. | Preview propio y después Production |

Ojo: todos los Previews usan la misma base de Supabase que producción. Probar un Preview escribe datos reales: usar una cuenta de prueba.

## Flujo habitual

1. Traer lo nuevo (`git fetch origin`) y crear la rama del trabajo desde `origin/desarrollo`.
2. Desarrollar y verificar en esa rama (`npm run build` y la revisión de CLAUDE.md sección 13).
3. PR contra `desarrollo`, en borrador hasta que la verificación pase. Quien lo abrió prueba su Preview y lo mergea con **squash**.
4. Probar el conjunto en el Preview de `desarrollo`.
5. Publicar: PR de `desarrollo` a `main`. Si publica el dueño, avisa antes a Ricardo (publica también su trabajo); Ricardo publica sin avisar al dueño (CLAUDE.md, sección 9). Merge con **merge commit**, no squash, para que las dos ramas sigan compartiendo historia. `desarrollo` no se borra.

## Hotfix

1. Crear `hotfix/<tema>` desde `main`.
2. Corregir solo el problema urgente, sin mezclar otras mejoras.
3. PR a `main` y, después del merge, PR de `main` a `desarrollo` (o `git merge origin/main` en una rama nueva desde `desarrollo`) para que el arreglo no se pierda.

## SQL y publicación

Un `.sql` se aplica en el SQL Editor de Supabase (la única base, producción) **antes** de que llegue a `main` el código que lo necesita. Como los Previews usan la misma base, en la práctica se aplica antes de mergear a `desarrollo`, y el SQL tiene que ser compatible con el código que ya está en `main`.

## Lo que no hacemos

- No se trabaja ni se hace push directo en `main` ni en `desarrollo`.
- No se usan ramas `release/`.
- No se borran `desarrollo`, `main` ni ramas con trabajo sin integrar.

## Estado

Documento vivo. Adoptado el 7/12/2026. Cambiar el flujo requiere acuerdo de los dos y se registra aquí.

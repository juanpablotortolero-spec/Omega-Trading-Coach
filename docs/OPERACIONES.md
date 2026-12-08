# Operaciones

Cómo se hacen las tareas que tocan producción. **Claude nunca ejecuta estos pasos**: los hace una persona (el dueño o Ricardo). Claude prepara los archivos y las instrucciones. Reglas en [CLAUDE.md](../CLAUDE.md), secciones 6 y 10.

## 1. Aplicar un archivo SQL

Solo hay una base de Supabase y es **producción**.

1. El `.sql` está en `trading-mind-coach/supabase/sql/AAAA-MM-DD-descripcion.sql`, revisado en su PR (revisor obligatorio) y, si se puede, mirado por el otro colaborador.
2. Quien abrió el PR lo aplica en el **SQL Editor** de Supabase, copiando el archivo completo.
3. Si da error: no aplicar "arreglos" sueltos en el editor. Volver al PR, corregir el archivo y repetir.
4. Recién con el SQL aplicado se mergea el PR que depende de él.
5. Anotar en el bloque de `docs/ESTADO_ACTUAL.md` del PR: archivo, fecha y quién lo aplicó.

## 2. Publicar `desarrollo` en producción

1. Avisar al otro colaborador: el merge publica también su trabajo.
2. Abrir el PR de `desarrollo` a `main`. En la descripción: lista de PRs que incluye y los `.sql` que necesitan estar aplicados.
3. Comprobar que el CI está en verde y que todos esos `.sql` ya se aplicaron.
4. Probar el Preview con una cuenta de prueba.
5. Merge con **"Create a merge commit"**. Vercel publica `main` en Production en uno o dos minutos.
6. Abrir la app en producción y revisar lo que cambió.

## 3. Si algo se rompe en producción

1. **Primero volver atrás, después investigar.** En Vercel: proyecto → Deployments → el despliegue anterior que funcionaba → "Promote to Production" (o "Instant Rollback"). Tarda segundos y no toca la base de datos.
2. Avisar al otro colaborador.
3. Corregir con una rama `hotfix/<tema>` desde `main`, PR a `main` y después pasar el arreglo a `desarrollo` ([flujo](FLUJO_DE_RAMAS.md#hotfix)).
4. Si el problema es de datos o de un SQL ya aplicado, el rollback de Vercel no lo deshace: escribir un `.sql` nuevo que lo corrija, nunca editar datos a mano en el dashboard sin revisarlo.
5. Anotar qué pasó en `docs/ESTADO_ACTUAL.md`.

## 4. Edge Functions

`economic-calendar` es la única Edge Function del repo; se despliega a mano, por una persona, desde su computador. **[P]** Documentar aquí el comando exacto que se usa y quién tiene acceso.

**Limpieza pendiente tras quitar Tradovate (diciembre de 2026), la hace el dueño:**

1. ~~En Supabase → Edge Functions, borrar `tradovate-connect` y `tradovate-sync`.~~ Hecho por Ricardo el 8/12/2026.
2. ~~Borrar la tabla `broker_connections` y la función `has_broker_connection`.~~ Hecho por Ricardo el 8/12/2026 con `trading-mind-coach/supabase/sql/2026-12-08-quitar-broker-connections.sql` (la tabla estaba vacía). No borrar las columnas `broker_source` e `is_auto_synced` de `operations`: hay operaciones viejas importadas que las usan.

## 5. Llaves y variables

- `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` viven en `.env.local` de cada uno y en Vercel (Settings → Environment Variables).
- Si una llave se filtra (por ejemplo, en un commit): avisar al dueño, rotarla en Supabase, actualizarla en Vercel y en los `.env.local`, y volver a desplegar.

## 6. Exportar el esquema de producción

Sirve para que el esquema real (RLS, funciones, índices, buckets) se pueda revisar en un PR. Solo lee el catálogo de Postgres: no lee datos de usuarios ni cambia nada.

1. Abrir [`trading-mind-coach/supabase/diagnostico/exportar-esquema.sql`](../trading-mind-coach/supabase/diagnostico/exportar-esquema.sql), copiarlo completo y pegarlo en el **SQL Editor** de Supabase. Run.
2. Devuelve una fila con una columna `esquema`. Copiar el valor completo de esa celda.
3. Guardarlo como `trading-mind-coach/supabase/esquema/esquema-produccion.json` y subirlo en un PR a `desarrollo`.

Alternativa: en Claude Code local con el servidor `supabase-omega` (solo lectura), pedirle a Claude que corra ese archivo y guarde el resultado en esa ruta.

Repetirlo cada vez que se aplica un `.sql` nuevo, para que la foto no quede vieja.

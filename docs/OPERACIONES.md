# Operaciones

Cómo se hacen las tareas que tocan producción. **Claude nunca ejecuta estos pasos**: los hace una persona (el dueño o Ricardo). Claude prepara los archivos y las instrucciones. Reglas en [CLAUDE.md](../CLAUDE.md), secciones 6 y 10.

## 1. Aplicar un archivo SQL

Solo hay una base de Supabase y es **producción**.

1. El `.sql` está en `trading-mind-coach/supabase/sql/AAAA-MM-DD-descripcion.sql`, revisado en su PR (con la revisión con contexto limpio de CLAUDE.md §13) y, si se puede, mirado por el otro colaborador.
2. Quien abrió el PR lo aplica en el **SQL Editor** de Supabase, copiando el archivo completo.
3. Si da error: no aplicar "arreglos" sueltos en el editor. Volver al PR, corregir el archivo y repetir.
4. Recién con el SQL aplicado se mergea el PR que depende de él.
5. Anotar en el bloque de `docs/ESTADO_ACTUAL.md` del PR: archivo, fecha y quién lo aplicó.

## 2. Publicar `desarrollo` en producción

1. Si publica el dueño, avisar a Ricardo: el merge publica también su trabajo. Ricardo publica sin avisar al dueño (CLAUDE.md, sección 9).
2. Abrir el PR de `desarrollo` a `main`. En la descripción: lista de PRs que incluye y los `.sql` que necesitan estar aplicados.
3. Comprobar que el CI está en verde y que todos esos `.sql` ya se aplicaron.
4. Probar el Preview con una cuenta de prueba.
5. Merge con **"Create a merge commit"**. Vercel publica `main` en Production en uno o dos minutos.
6. Abrir la app en producción y revisar lo que cambió.

## 3. Si algo se rompe en producción

1. **Primero volver atrás, después investigar.** En Vercel: proyecto → Deployments → el despliegue anterior que funcionaba → "Promote to Production" (o "Instant Rollback"). Tarda segundos y no toca la base de datos.
2. Si lo detecta el dueño, avisar a Ricardo.
3. Corregir con una rama `hotfix/<tema>` desde `main`, PR a `main` y después pasar el arreglo a `desarrollo` ([flujo](FLUJO_DE_RAMAS.md#hotfix)).
4. Si el problema es de datos o de un SQL ya aplicado, el rollback de Vercel no lo deshace: escribir un `.sql` nuevo que lo corrija, nunca editar datos a mano en el dashboard sin revisarlo.
5. Anotar qué pasó en `docs/ESTADO_ACTUAL.md`.

## 4. Edge Functions

`economic-calendar` es la única Edge Function del repo; se despliega desde un computador con la CLI de Supabase logueada. Desde el 12/12/2026 la redespliega Claude cuando hace falta (CLAUDE.md §6); `.claude/settings.json` le permite solo `supabase functions deploy` (con confirmación) y le sigue prohibiendo el resto de la CLI. Si Claude no puede, la corre Ricardo con los mismos pasos.

Cuándo: después de que el cambio de la función llegó a `main`.

```powershell
git checkout main
git pull origin main
cd trading-mind-coach
supabase login   # solo la primera vez en ese computador
supabase functions deploy economic-calendar --remote=sesnlesjsosxfxuzcfng --yes
```

`supabase/config.toml` ya trae `verify_jwt = false` para esta función (ver §7), así que no hace falta `--no-verify-jwt`. Para comprobarlo: en Supabase → Edge Functions → `economic-calendar`, la fecha de "Last deployed" cambia; y en la app, el calendario económico del Dashboard carga sin error con una cuenta de prueba.

**Limpieza pendiente tras quitar Tradovate (diciembre de 2026), la hace el dueño:**

1. ~~En Supabase → Edge Functions, borrar `tradovate-connect` y `tradovate-sync`.~~ Hecho por Ricardo el 8/12/2026.
2. ~~Borrar la tabla `broker_connections` y la función `has_broker_connection`.~~ Hecho por Ricardo el 8/12/2026 con `trading-mind-coach/supabase/sql/2026-12-08-quitar-broker-connections.sql` (la tabla estaba vacía). No borrar las columnas `broker_source` e `is_auto_synced` de `operations`: hay operaciones viejas importadas que las usan.

## 5. Llaves y variables

- `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` viven en `.env.local` de cada uno y en Vercel (Settings → Environment Variables).
- Si una llave se filtra (por ejemplo, en un commit): rotarla en Supabase, actualizarla en Vercel y en los `.env.local` (al otro colaborador se le pasa la nueva por un canal privado), y volver a desplegar.

## 6. Exportar el esquema de producción

Sirve para que el esquema real (RLS, funciones, índices, buckets) se pueda revisar en un PR. Solo lee el catálogo de Postgres: no lee datos de usuarios ni cambia nada.

1. Abrir [`trading-mind-coach/supabase/diagnostico/exportar-esquema.sql`](../trading-mind-coach/supabase/diagnostico/exportar-esquema.sql), copiarlo completo y pegarlo en el **SQL Editor** de Supabase. Run.
2. Devuelve una fila con una columna `esquema`. Copiar el valor completo de esa celda.
3. Guardarlo como `trading-mind-coach/supabase/esquema/esquema-produccion.json` y subirlo en un PR a `desarrollo`.

Alternativa: en Claude Code local con el servidor `supabase-omega` (solo lectura), pedirle a Claude que corra ese archivo y guarde el resultado en esa ruta.

Repetirlo cada vez que se aplica un `.sql` nuevo, para que la foto no quede vieja.

## 7. Rotar la llave `service_role` filtrada (hecho el 8/12/2026; se deja como guía)

Por qué: hasta el 8/12/2026 la llave `service_role` heredada (un JWT) estaba escrita dentro de tres triggers de `operations`. Quien viera el esquema podía usarla para saltarse RLS y leer o borrar todo. El `.sql` `2026-12-08-seguridad-esquema.sql` quita los triggers; esta sección retira la llave. Guía oficial: [Rotate a leaked API key](https://supabase.com/docs/guides/security/rotate-leaked-api-keys).

Lo hace una persona (el dueño o Ricardo), **después** de aplicar ese `.sql`:

1. **Revisar qué clave usa el navegador.** En Vercel → Settings → Environment Variables, mirar `VITE_SUPABASE_ANON_KEY`. Si empieza con `sb_publishable_` ya es la clave nueva. Si empieza con `eyJ`, es la `anon` heredada: crear una publishable en Supabase → Settings → API Keys, ponerla en Vercel (Production y Preview) y en el `.env.local` de cada uno, y volver a desplegar. Si no, el paso 4 deja la app sin conexión.
2. **Revisar las Edge Functions.** En Supabase → Edge Functions, borrar `evaluador-reglas`, `generar-embeddings` y `omega-coach` si siguen ahí (eran de la IA). `economic-calendar` crea su cliente con `SUPABASE_ANON_KEY`; si esa variable es la `anon` heredada, el paso 4 la apaga y el calendario responde 401. **Antes del paso 4**, desplegar la versión de `economic-calendar` que lee la clave publishable de `SUPABASE_PUBLISHABLE_KEYS` (PR «Usar la clave publishable en economic-calendar», diciembre de 2026): desde `trading-mind-coach/`, `npx supabase functions deploy economic-calendar --project-ref <ref>`, o pegar el código en el editor de la función en el dashboard. Después abrir el calendario económico en producción y confirmar que carga.
3. **Si hace falta una llave de servidor**, crear una **secret** nueva en Settings → API Keys (hoy ningún código del repo la usa).
4. **Desactivar las llaves heredadas** en Settings → API Keys (legacy keys → disable). Eso apaga la `service_role` filtrada y también la `anon` heredada. **No volver a activarlas**: reactivarlas revive la llave filtrada.
5. **Revocar el JWT secret heredado** ([JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys)). La llave filtrada es un JWT firmado con ese secreto: mientras siga activo, mandada en `Authorization` todavía vale como `service_role`. En Project Settings → JWT Keys:
   1. **Migrate JWT secret** (importa el secreto y crea una llave nueva en *Standby*; no cambia nada para los usuarios). Si en *JWT Signing Keys* ya hay una **Current key** ECC/RSA y el secreto heredado está en *Previously used*, el proyecto ya está migrado y rotado: saltar a los subpasos 2 y 5. Así estaba Omega en diciembre de 2026.
   2. En **Edge Functions → `economic-calendar` → Details**, desactivar **Verify JWT** (en el repo: `verify_jwt = false` en `supabase/config.toml`). Ese chequeo solo entiende el secreto heredado y rechazaría las sesiones nuevas; la función ya valida al usuario con `auth.getUser`.
   3. **Rotate keys**.
   4. Esperar al menos el tiempo de vida del token más 15 minutos (1 h 15 min con tokens de 1 hora), para que todos renueven su sesión.
   5. En *Previously used*, revocar el secreto heredado (requisito: las llaves heredadas ya desactivadas, paso 4).
6. Probar en producción: iniciar sesión, guardar una operación, abrir Social y el calendario económico. Anotar en `docs/ESTADO_ACTUAL.md` qué se hizo y cuándo.

## 8. Regenerar los tipos de la base

`trading-mind-coach/src/lib/database.types.ts` tipa el cliente de Supabase. Se regenera cada vez que un `.sql` aplicado cambia tablas, columnas o funciones; si no, `npm run typecheck` puede rechazar código correcto o dejar pasar una columna que ya no existe.

- En Claude Code local con `supabase-omega` (solo lectura): pedirle a Claude que genere los tipos con `generate_typescript_types` y los guarde, sin editar, en esa ruta.
- O desde `trading-mind-coach/`, con sesión de la CLI de Supabase en la cuenta de Omega: `npx supabase gen types typescript --project-id <ref> > src/lib/database.types.ts`.

Después correr `npm run typecheck` y subirlo en un PR a `desarrollo`.

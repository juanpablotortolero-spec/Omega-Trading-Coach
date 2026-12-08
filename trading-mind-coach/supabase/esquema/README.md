# Esquema de producción (foto de referencia)

Esta carpeta guarda una **foto** del esquema real de la base de Supabase de producción: tablas, columnas, políticas RLS, funciones RPC, triggers, índices, buckets y tablas en Realtime.

- **No se aplica.** No es una migración: solo sirve para revisar el esquema en un PR y para no depender de mirar el dashboard.
- **Cómo se genera.** Con la consulta de solo lectura [`../diagnostico/exportar-esquema.sql`](../diagnostico/exportar-esquema.sql), siguiendo [docs/OPERACIONES.md](../../../docs/OPERACIONES.md#6-exportar-el-esquema-de-producción). El resultado se guarda como `esquema-produccion.json`.
- **Cuándo se actualiza.** Cada vez que se aplica un `.sql` de `supabase/sql/`, en el mismo PR (o en uno inmediato), para que la foto no quede vieja.
- **Ojo.** No contiene datos de usuarios: solo la estructura.

-- 2026-12-11 — Límite de tamaño en el bucket agora-files (auditoría, punto M4).
--
-- Problema:
--   El bucket de archivos de Ágoras no tiene límite de tamaño. La app ya
--   rechaza archivos de más de 25 MB (MAX_AGORA_FILE_BYTES en
--   src/lib/storageRules.ts), pero esa es una revisión del navegador: con la
--   llave pública, cualquier miembro de un Ágora puede subir directo a
--   Storage un archivo de cualquier tamaño y gastar la cuota del proyecto.
--
-- Qué hace:
--   Pone file_size_limit = 25 MB en agora-files, el mismo valor que la app
--   (storageRules.test.ts avisa si dejan de coincidir).
--
-- Qué NO hace:
--   - No pone allowed_mime_types: Storage solo admite una lista de tipos
--     permitidos, y en Ágoras se suben PDF, planillas, documentos, imágenes,
--     zip... Una lista corta rompería subidas legítimas. Los tipos peligrosos
--     (html, svg, ejecutables) los sigue bloqueando la app.
--   - No toca journal-screenshots: ya tiene límite de 10 MB y tipos de imagen
--     desde 2026-12-08-seguridad-esquema.sql.
--   - No afecta a los archivos ya subidos: el límite se revisa al subir.
--
-- Orden: se puede aplicar antes o después del merge. Se puede correr más de
-- una vez.
--
-- Comprobar después:
--   select id, public, file_size_limit, allowed_mime_types from storage.buckets;
--   Esperado: agora-files con file_size_limit 26214400 y public = false.

update storage.buckets
set file_size_limit = 26214400 -- 25 MB
where id = 'agora-files';

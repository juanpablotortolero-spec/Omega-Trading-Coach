/**
 * Reglas puras para subir archivos a Supabase Storage (auditoría M4).
 * Sin Supabase: se prueban con node --test.
 */

/** Tamaño máximo de una captura del journal. */
export const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;
/** Tamaño máximo de un archivo de Ágora. */
export const MAX_AGORA_FILE_BYTES = 25 * 1024 * 1024;

/**
 * Duración de los enlaces firmados. Antes eran 7 días: si alguien dejaba de
 * compartir un journal, el otro seguía viendo las capturas una semana. La app
 * vuelve a firmar cada vez que lee, así que basta con que dure una sesión de
 * uso; 2 horas deja margen para un journal abierto mucho rato.
 */
export const SIGNED_URL_TTL_SECONDS = 2 * 60 * 60;

/**
 * Tipos que no se aceptan en Ágoras: se pueden abrir como página o ejecutar
 * código en el navegador de quien los abre.
 */
const BLOCKED_AGORA_MIME_TYPES = new Set([
  'text/html',
  'application/xhtml+xml',
  'image/svg+xml',
  'text/javascript',
  'application/javascript',
  'application/x-msdownload',
  'application/hta',
  'text/xml',
  'application/xml',
]);
const BLOCKED_AGORA_EXTENSIONS = new Set([
  'html',
  'htm',
  'xhtml',
  'xml',
  'svg',
  'js',
  'mjs',
  'hta',
  'exe',
  'bat',
  'cmd',
  'msi',
  'scr',
  'ps1',
  'vbs',
  'jar',
  'sh',
]);

/**
 * Tipos de imagen que acepta el bucket journal-screenshots
 * (allowed_mime_types en supabase/sql/2026-12-08-seguridad-esquema.sql). Si
 * cambian allí, hay que cambiarlos aquí: un tipo que la app acepta y el
 * bucket no termina en un error confuso de Storage al subir.
 * storageRules.test.ts compara las dos listas.
 */
export const SCREENSHOT_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/avif',
] as const;

/**
 * Tipo según la extensión, para cuando el navegador no informa el tipo (pasa
 * con algunos .webp, .avif o .heic en Windows) o informa uno no estándar.
 */
const SCREENSHOT_MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  avif: 'image/avif',
};

/** Alias que algunos navegadores usan en lugar del tipo estándar. */
const MIME_ALIASES: Record<string, string> = { 'image/jpg': 'image/jpeg', 'image/pjpeg': 'image/jpeg' };

/**
 * Tipo con el que se sube una captura, o null si el bucket no lo aceptaría.
 * Storage guarda el tipo del propio archivo, así que la app lo corrige antes
 * de subir cuando falta o viene con un alias.
 */
export function screenshotContentType(file: { name: string; type: string }): string | null {
  const reported = file.type.trim().toLowerCase();
  const type = reported ? (MIME_ALIASES[reported] ?? reported) : SCREENSHOT_MIME_BY_EXTENSION[fileExtension(file.name)];
  return type && (SCREENSHOT_MIME_TYPES as readonly string[]).includes(type) ? type : null;
}

/** Extensión en minúsculas, solo letras y números, o '' si no tiene una válida. */
export function fileExtension(name: string): string {
  const match = /\.([a-zA-Z0-9]{1,10})$/.exec(name.trim());
  return match ? match[1].toLowerCase() : '';
}

/**
 * Nombre con el que se guarda el archivo en Storage: un id aleatorio más la
 * extensión original. El nombre original (con tildes, espacios o "../") va
 * solo en la tabla, para mostrarlo; así la ruta nunca falla ni confunde.
 */
export function storageObjectName(originalName: string, randomId: string): string {
  const ext = fileExtension(originalName);
  return ext ? `${randomId}.${ext}` : randomId;
}

export type UploadCheck = { ok: true } | { ok: false; message: string };

type FileInfo = { name: string; type: string; size: number };

/** Una captura tiene que ser de un tipo que acepte el bucket y no pasar el tamaño máximo. */
export function checkScreenshotFile(file: FileInfo): UploadCheck {
  if (!screenshotContentType(file)) {
    return { ok: false, message: 'La captura tiene que ser una imagen PNG, JPG, WEBP, GIF, HEIC o AVIF.' };
  }
  if (file.size > MAX_SCREENSHOT_BYTES) {
    return { ok: false, message: 'La captura pesa más de 10 MB.' };
  }
  return { ok: true };
}

/**
 * Un archivo de Ágora no puede ser una página o un ejecutable ni pasar el
 * máximo. El tamaño también lo limita el bucket (file_size_limit en
 * supabase/sql/2026-12-11-limite-bucket-agoras.sql, el mismo valor que
 * MAX_AGORA_FILE_BYTES). Los tipos bloqueados solo se revisan aquí: el bucket
 * solo admite una lista de tipos permitidos, no de prohibidos.
 */
export function checkAgoraFile(file: FileInfo): UploadCheck {
  if (BLOCKED_AGORA_MIME_TYPES.has(file.type.toLowerCase()) || BLOCKED_AGORA_EXTENSIONS.has(fileExtension(file.name))) {
    return { ok: false, message: 'Ese tipo de archivo no se puede subir a un Ágora.' };
  }
  if (file.size > MAX_AGORA_FILE_BYTES) {
    return { ok: false, message: 'El archivo pesa más de 25 MB.' };
  }
  return { ok: true };
}

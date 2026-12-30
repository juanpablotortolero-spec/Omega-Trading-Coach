// Capturas del journal en Storage (bucket journal-screenshots): subir, refrescar
// las URLs firmadas y borrar.
// Se reexporta desde ../api.ts, así que el resto de la app sigue importando de ahí.

import { checkScreenshotFile, screenshotContentType, SIGNED_URL_TTL_SECONDS, storageObjectName } from '../storageRules';
import { supabase } from '../supabaseClient';
import type { ScreenshotItem } from './journal';

// ---------------------------------------------------------------------------
// Screenshots (Supabase Storage)
// ---------------------------------------------------------------------------

const SCREENSHOTS_BUCKET = 'journal-screenshots';

export async function uploadScreenshot(
  userId: string,
  entryDate: string,
  file: File | Blob,
  filename: string,
  scope?: string,
): Promise<ScreenshotItem> {
  const check = checkScreenshotFile({ name: filename, type: file.type, size: file.size });
  if (!check.ok) throw new Error(check.message);

  // La ruta usa un id aleatorio, no el nombre original (auditoría M4). La
  // primera carpeta sigue siendo el userId: es lo que exigen las políticas.
  const objectName = storageObjectName(filename, crypto.randomUUID());
  const path = `${userId}/${entryDate}/${scope ? `${scope}/` : ''}${objectName}`;
  // Storage guarda el tipo del propio archivo (no la opción contentType), así
  // que si falta o viene con un alias se sube una copia con el tipo correcto;
  // si no, el bucket la rechaza aunque sea una imagen válida.
  const contentType = screenshotContentType({ name: filename, type: file.type });
  const body = contentType && contentType !== file.type ? new Blob([file], { type: contentType }) : file;
  const { error: uploadError } = await supabase.storage.from(SCREENSHOTS_BUCKET).upload(path, body);
  if (uploadError) throw uploadError;

  const { data, error: signError } = await supabase.storage
    .from(SCREENSHOTS_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (signError) throw signError;

  return { path, url: data.signedUrl };
}

/**
 * La URL firmada guardada junto a cada captura vence (SIGNED_URL_TTL_SECONDS) — el
 * `path` en cambio es permanente, así que al LEER se vuelve a firmar. Si el
 * firmado falla (ej. captura de un journal compartido sin permiso de
 * storage) se conserva la URL guardada en vez de romper la carga.
 */
export async function refreshScreenshotUrls(items: ScreenshotItem[]): Promise<ScreenshotItem[]> {
  if (items.length === 0) return items;
  const { data, error } = await supabase.storage
    .from(SCREENSHOTS_BUCKET)
    .createSignedUrls(
      items.map((item) => item.path),
      SIGNED_URL_TTL_SECONDS,
    );
  if (error || !data) return items;

  const urlByPath = new Map<string, string>();
  data.forEach((row) => {
    if (row.path && row.signedUrl && !row.error) urlByPath.set(row.path, row.signedUrl);
  });
  return items.map((item) => ({ ...item, url: urlByPath.get(item.path) ?? item.url }));
}

/**
 * Vuelve a firmar las capturas de varias operaciones con UN pedido. Antes cada
 * operación hacía el suyo: un día de 5 operaciones eran 5 pedidos en vez de 1.
 */
export async function refreshScreenshotUrlsOf<T extends { screenshots: ScreenshotItem[] }>(items: T[]): Promise<T[]> {
  const refreshed = await refreshScreenshotUrls(items.flatMap((item) => item.screenshots));
  // refreshScreenshotUrls conserva orden y cantidad: se reparten por posición.
  let next = 0;
  return items.map((item) => ({ ...item, screenshots: refreshed.slice(next, (next += item.screenshots.length)) }));
}

export async function removeScreenshot(path: string): Promise<void> {
  const { error } = await supabase.storage.from(SCREENSHOTS_BUCKET).remove([path]);
  if (error) throw error;
}

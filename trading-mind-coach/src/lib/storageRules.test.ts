import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MAX_AGORA_FILE_BYTES,
  MAX_SCREENSHOT_BYTES,
  SCREENSHOT_MIME_TYPES,
  checkAgoraFile,
  checkScreenshotFile,
  fileExtension,
  screenshotContentType,
  storageObjectName,
} from './storageRules.ts';

test('fileExtension toma la extensión en minúsculas o vacío', () => {
  assert.equal(fileExtension('Captura NQ.PNG'), 'png');
  assert.equal(fileExtension('sin-extension'), '');
  assert.equal(fileExtension('raro.p n g'), '');
  assert.equal(fileExtension('../../etc/passwd'), '');
});

test('storageObjectName no usa el nombre original', () => {
  assert.equal(storageObjectName('análisis día 1.pdf', 'abc'), 'abc.pdf');
  assert.equal(storageObjectName('../secreto', 'abc'), 'abc');
});

test('checkScreenshotFile acepta imágenes y rechaza SVG, otros tipos y archivos grandes', () => {
  assert.deepEqual(checkScreenshotFile({ name: 'a.png', type: 'image/png', size: 1000 }), { ok: true });
  assert.equal(checkScreenshotFile({ name: 'a.svg', type: 'image/svg+xml', size: 1000 }).ok, false);
  assert.equal(checkScreenshotFile({ name: 'a.pdf', type: 'application/pdf', size: 1000 }).ok, false);
  assert.equal(checkScreenshotFile({ name: 'a.png', type: 'image/png', size: 11 * 1024 * 1024 }).ok, false);
});

test('checkScreenshotFile sin tipo del navegador decide por la extensión', () => {
  assert.deepEqual(checkScreenshotFile({ name: 'foto.webp', type: '', size: 1000 }), { ok: true });
  assert.equal(checkScreenshotFile({ name: 'nota.txt', type: '', size: 1000 }).ok, false);
});

test('checkAgoraFile acepta documentos y rechaza páginas, ejecutables y archivos grandes', () => {
  assert.deepEqual(checkAgoraFile({ name: 'plan.pdf', type: 'application/pdf', size: 1000 }), { ok: true });
  assert.equal(checkAgoraFile({ name: 'x.html', type: 'text/html', size: 10 }).ok, false);
  assert.equal(checkAgoraFile({ name: 'x.svg', type: '', size: 10 }).ok, false);
  assert.equal(checkAgoraFile({ name: 'setup.EXE', type: 'application/octet-stream', size: 10 }).ok, false);
  assert.equal(checkAgoraFile({ name: 'app.hta', type: '', size: 10 }).ok, false);
  assert.equal(checkAgoraFile({ name: 'datos.xml', type: 'text/xml', size: 10 }).ok, false);
  assert.equal(checkAgoraFile({ name: 'big.zip', type: 'application/zip', size: 26 * 1024 * 1024 }).ok, false);
});

test('screenshotContentType corrige tipos que faltan o vienen con alias', () => {
  assert.equal(screenshotContentType({ name: 'a.png', type: 'image/png' }), 'image/png');
  assert.equal(screenshotContentType({ name: 'a.jpg', type: 'image/jpg' }), 'image/jpeg');
  assert.equal(screenshotContentType({ name: 'Foto.HEIC', type: '' }), 'image/heic');
  assert.equal(screenshotContentType({ name: 'a.jpeg', type: '' }), 'image/jpeg');
});

test('screenshotContentType rechaza imágenes que el bucket no acepta', () => {
  // Antes la app aceptaba cualquier image/* y el bucket las rechazaba al subir.
  assert.equal(screenshotContentType({ name: 'a.bmp', type: 'image/bmp' }), null);
  assert.equal(screenshotContentType({ name: 'a.bmp', type: '' }), null);
  assert.equal(screenshotContentType({ name: 'a.tiff', type: 'image/tiff' }), null);
  assert.equal(screenshotContentType({ name: 'a.svg', type: 'image/svg+xml' }), null);
  // El tipo que informa el navegador manda sobre la extensión.
  assert.equal(screenshotContentType({ name: 'a.png', type: 'text/html' }), null);
  assert.equal(checkScreenshotFile({ name: 'a.bmp', type: 'image/bmp', size: 1000 }).ok, false);
});

// Los límites del navegador están copiados en la configuración de los buckets
// (SQL aplicado a mano). Si no coinciden, la app deja pasar un archivo que
// Storage rechaza con un error confuso, o al revés. Se leen los archivos por
// nombre: si otro .sql posterior cambia un bucket, hay que apuntar el test a él.
const sqlDir = new URL('../../supabase/sql/', import.meta.url);

test('tipos y tamaño de capturas coinciden con el bucket journal-screenshots', () => {
  const sql = readFileSync(new URL('2026-12-08-seguridad-esquema.sql', sqlDir), 'utf8');
  const block = sql.slice(sql.indexOf('update storage.buckets'));
  const types = block
    .match(/allowed_mime_types = array\[([^\]]*)\]/)?.[1]
    .split(',')
    .map((value) => value.trim().replace(/^'|'$/g, ''));
  assert.deepEqual(types, [...SCREENSHOT_MIME_TYPES]);
  assert.equal(Number(block.match(/file_size_limit = (\d+)/)?.[1]), MAX_SCREENSHOT_BYTES);
});

test('tamaño de archivos de Ágora coincide con el bucket agora-files', () => {
  const sql = readFileSync(new URL('2026-12-11-limite-bucket-agoras.sql', sqlDir), 'utf8');
  assert.equal(Number(sql.match(/set file_size_limit = (\d+)/)?.[1]), MAX_AGORA_FILE_BYTES);
});

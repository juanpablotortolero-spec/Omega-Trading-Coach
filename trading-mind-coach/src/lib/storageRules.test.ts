import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAgoraFile, checkScreenshotFile, fileExtension, storageObjectName } from './storageRules.ts';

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

// Tests del contraste de color según WCAG 2.1 (accesibilidad, PR 2 de 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrastRatio, MIN_TEXT_CONTRAST_AA, parseCssColor } from './contrast.ts';

test('contrastRatio: blanco sobre negro es 21 y un color consigo mismo es 1', () => {
  assert.equal(contrastRatio('#FFFFFF', '#000000'), 21);
  assert.equal(contrastRatio('#C9A66B', '#C9A66B'), 1);
});

test('contrastRatio: no depende del orden (texto y fondo)', () => {
  assert.equal(contrastRatio('#000000', '#FFFFFF'), contrastRatio('#FFFFFF', '#000000'));
});

test('contrastRatio: valores de referencia de WCAG', () => {
  // #767676 sobre blanco es el gris más claro que cumple AA (4,54:1).
  assert.equal(Math.round(contrastRatio('#767676', '#FFFFFF') * 100) / 100, 4.54);
  // El rojo de pérdidas de Omega sobre las tarjetas: el motivo de este PR.
  assert.ok(contrastRatio('#8B3A36', '#151A22') < MIN_TEXT_CONTRAST_AA);
});

test('parseCssColor: acepta hex de 3 y 6 dígitos y rgb(), con espacios', () => {
  assert.deepEqual(parseCssColor(' #fff '), [255, 255, 255]);
  assert.deepEqual(parseCssColor('#0B0E14'), [11, 14, 20]);
  assert.deepEqual(parseCssColor('rgb(21, 26, 34)'), [21, 26, 34]);
});

test('parseCssColor: un valor que no es color falla con un error claro', () => {
  assert.throws(() => parseCssColor(''), /Color no reconocido/);
  assert.throws(() => parseCssColor('var(--bg-app)'), /Color no reconocido/);
});

test('MIN_TEXT_CONTRAST_AA es 4,5 (WCAG 2.1 AA, texto normal)', () => {
  assert.equal(MIN_TEXT_CONTRAST_AA, 4.5);
});

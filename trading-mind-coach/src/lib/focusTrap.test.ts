// Tests de la trampa de foco de los modales (accesibilidad, PR 3 de 3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextFocusIndex } from './focusTrap.ts';

test('nextFocusIndex: Tab avanza y Shift+Tab retrocede', () => {
  assert.equal(nextFocusIndex(0, 3, false), 1);
  assert.equal(nextFocusIndex(2, 3, true), 1);
});

test('nextFocusIndex: da la vuelta en los extremos, sin salir del modal', () => {
  assert.equal(nextFocusIndex(2, 3, false), 0); // Tab en el último → primero
  assert.equal(nextFocusIndex(0, 3, true), 2); // Shift+Tab en el primero → último
});

test('nextFocusIndex: si el foco está fuera del modal (-1), entra por un extremo', () => {
  assert.equal(nextFocusIndex(-1, 3, false), 0);
  assert.equal(nextFocusIndex(-1, 3, true), 2);
});

test('nextFocusIndex: con un solo elemento se queda en él; sin elementos, -1', () => {
  assert.equal(nextFocusIndex(0, 1, false), 0);
  assert.equal(nextFocusIndex(0, 1, true), 0);
  assert.equal(nextFocusIndex(-1, 0, false), -1);
});

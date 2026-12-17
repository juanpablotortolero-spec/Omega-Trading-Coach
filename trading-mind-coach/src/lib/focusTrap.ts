// Reglas de la «trampa de foco» de los modales: mientras un modal está
// abierto, Tab y Shift+Tab recorren solo sus elementos y dan la vuelta en los
// extremos. Sin esto, con el teclado se sale del modal a la página de atrás,
// que no se ve. El hook `useDialog` las aplica en el navegador.

/** Selector de lo que puede recibir foco con Tab dentro de un modal. */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * Índice del elemento que debe recibir el foco al pulsar Tab (o Shift+Tab).
 * `current` es -1 si el foco está fuera del modal. Devuelve -1 si no hay
 * elementos enfocables.
 */
export function nextFocusIndex(current: number, total: number, backwards: boolean): number {
  if (total === 0) return -1;
  if (current < 0) return backwards ? total - 1 : 0;
  const step = backwards ? -1 : 1;
  return (current + step + total) % total;
}

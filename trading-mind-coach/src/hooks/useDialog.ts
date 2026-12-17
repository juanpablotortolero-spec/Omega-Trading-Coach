import { useEffect, useRef } from 'react';
import { FOCUSABLE_SELECTOR, nextFocusIndex } from '../lib/focusTrap';

/**
 * Comportamiento de teclado de un modal (WAI-ARIA, patrón «dialog»):
 * - al abrir, el foco entra al primer elemento enfocable del panel;
 * - Tab y Shift+Tab no salen del panel (trampa de foco);
 * - Escape cierra, si se pasa `onClose`;
 * - al cerrar, el foco vuelve al elemento que abrió el modal.
 * Por qué: con teclado o lector de pantalla, sin esto el usuario queda
 * navegando la página de atrás, que el modal tapa.
 *
 * Devuelve la ref para el panel (el elemento con role="dialog").
 */
export function useDialog<T extends HTMLElement = HTMLDivElement>(open: boolean, onClose?: () => void) {
  const panelRef = useRef<T>(null);
  // La última versión de onClose, sin reiniciar el efecto en cada render
  // (los padres suelen pasar una función nueva cada vez).
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () => Array.from(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? []);

    // Enfocar al abrir. Si el panel no tiene nada enfocable, el panel mismo
    // (necesita tabIndex=-1, que pone cada modal).
    (focusables()[0] ?? panelRef.current)?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && onCloseRef.current) {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      const next = nextFocusIndex(items.indexOf(document.activeElement as HTMLElement), items.length, event.shiftKey);
      event.preventDefault();
      if (next >= 0) items[next].focus();
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      // Devolver el foco a quien abrió el modal, si sigue en la página.
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  return panelRef;
}

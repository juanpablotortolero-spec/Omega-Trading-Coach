// Contraste de color según WCAG 2.1, para comprobar que la paleta de Omega se
// puede leer. axe no lo mide en la app (con degradados y transparencias lo deja
// como «incompleto»), así que el E2E de contraste usa estas funciones con los
// colores reales que calcula el navegador.

/** Contraste mínimo para texto normal en WCAG 2.1 AA (texto grande: 3). */
export const MIN_TEXT_CONTRAST_AA = 4.5;

type Rgb = [number, number, number];

const HEX_CORTO = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i;
const HEX_LARGO = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;
const RGB = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*[\d.]+\s*)?\)$/i;

/** Convierte `#abc`, `#aabbcc` o `rgb(r, g, b)` en sus tres canales (0-255). */
export function parseCssColor(value: string): Rgb {
  const color = value.trim();
  const corto = HEX_CORTO.exec(color);
  if (corto) return [corto[1], corto[2], corto[3]].map((c) => parseInt(c + c, 16)) as Rgb;
  const largo = HEX_LARGO.exec(color);
  if (largo) return [largo[1], largo[2], largo[3]].map((c) => parseInt(c, 16)) as Rgb;
  const rgb = RGB.exec(color);
  if (rgb) return [rgb[1], rgb[2], rgb[3]].map(Number) as Rgb;
  throw new Error(`Color no reconocido: «${value}»`);
}

/** Luminancia relativa de WCAG: cuánta luz percibe el ojo (0 negro, 1 blanco). */
function relativeLuminance([r, g, b]: Rgb): number {
  const lineal = (canal: number) => {
    const c = canal / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lineal(r) + 0.7152 * lineal(g) + 0.0722 * lineal(b);
}

/** Relación de contraste entre dos colores, de 1 (iguales) a 21 (blanco y negro). */
export function contrastRatio(colorA: string, colorB: string): number {
  const a = relativeLuminance(parseCssColor(colorA));
  const b = relativeLuminance(parseCssColor(colorB));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

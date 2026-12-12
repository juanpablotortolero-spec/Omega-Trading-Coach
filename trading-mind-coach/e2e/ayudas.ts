// Ayudas comunes de los recorridos E2E.
import { expect, type Page } from '@playwright/test';
import { SupabaseFalso } from './supabaseFalso';

export const ANA = { id: '11111111-1111-4111-8111-111111111111', email: 'ana@test.local' };

/** Las escrituras de una tabla o RPC que hizo la app. */
export function escriturasDe(db: SupabaseFalso, tabla: string) {
  return db.escrituras.filter((escritura) => escritura.tabla === tabla);
}

/** Un usuario con Manual Operativo: entra directo a la app. */
export function baseConPlan(): SupabaseFalso {
  const db = new SupabaseFalso(ANA);
  db.tabla('trading_plan').push({ user_id: ANA.id, trader_type: 'day', setups: [], scenarios: [] });
  db.tabla('profiles').push({ id: ANA.id, email: ANA.email, display_name: 'Ana' });
  return db;
}

/** Conecta el Supabase falso, salta el carrusel de bienvenida e inicia sesión. */
export async function entrar(page: Page, db: SupabaseFalso, clave = 'secreta123') {
  await db.conectar(page);
  await page.addInitScript((id) => localStorage.setItem(`omega_onboarding_seen_${id}`, '1'), db.usuario.id);
  await page.goto('/');
  await page.getByPlaceholder('nombre@dominio.com').fill(db.usuario.email);
  await page.getByPlaceholder('••••••••').fill(clave);
  await page.locator('button[type=submit]').click();
  // Con la clave buena, esperar a que el login termine (sesión guardada y
  // formulario fuera): si el test navega antes, la recarga cae otra vez en el
  // login. En el CI, más lento, pasaba justo eso.
  if (clave === db.clave) await expect(page.getByPlaceholder('••••••••')).toBeHidden();
}

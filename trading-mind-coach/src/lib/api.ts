// Punto de entrada único del acceso a datos de la app. Antes este archivo tenía
// unas 3.300 líneas con todas las consultas a Supabase juntas; ahora cada tema
// vive en su módulo de src/lib/api/ y aquí solo se reexporta. Así las páginas
// siguen importando de 'lib/api' sin cambios, y cada módulo se lee y se revisa
// por separado (menos conflictos cuando los dos colaboradores tocan temas
// distintos). Una consulta nueva va en el módulo de su tema, no aquí.
export * from './api/virtus';
export * from './api/tradingPlan';
export * from './api/journal';
export * from './api/operations';
export * from './api/screenshots';
export * from './api/session';
export * from './api/missions';
export * from './api/medals';
export * from './api/dashboard';
export * from './api/statistics';
export * from './api/social';
export * from './api/profile';
export * from './api/agoras';
export * from './api/funding';
export * from './api/omegaCoach';

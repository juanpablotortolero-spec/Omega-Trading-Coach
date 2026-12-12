// Se carga antes de los tests (`node --import`). Node ejecuta TypeScript, pero
// no adivina extensiones: `import ... from './disciplineScore'` falla aunque
// Vite lo resuelva. Sin esto, un módulo de src/lib que importa a otro no se
// podía probar, y había que duplicar código (ver weekBucketKey en tradeMetrics).
import { register } from 'node:module';

register('./tsResolveHooks.mjs', import.meta.url);

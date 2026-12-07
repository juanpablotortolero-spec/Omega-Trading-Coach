# Conectar Claude Code a Supabase y Vercel de Omega

Esta guía es para **Claude Code local** (en tu computadora). Sirve para que Claude pueda **consultar** la base de Omega sin mezclarla con la de otros proyectos que tengas en la misma computadora, y sin cambiar ninguna configuración cada vez que pasas de un proyecto a otro.

Omega usa una cuenta de Supabase y de Vercel creada para el proyecto. Tus otros proyectos usan otras cuentas. La idea es que **cada carpeta** traiga su propia conexión.

## Requisito: la carpeta tiene que ser un clon del repo

La configuración vive en el archivo `.mcp.json` de la raíz del repo. Si tu carpeta de Omega es un ZIP descargado (no tiene la carpeta oculta `.git`), no tiene ese archivo ni este `CLAUDE.md`. Clona el repo y abre Claude Code en la raíz del clon:

```bash
git clone https://github.com/juanpablotortolero-spec/Omega-Trading-Coach.git
cd Omega-Trading-Coach
git checkout desarrollo
claude
```

## 1. Supabase (servidor `supabase-omega`)

### Qué hay en `.mcp.json`

```json
"supabase-omega": {
  "type": "http",
  "url": "https://mcp.supabase.com/mcp?project_ref=sesnlesjsosxfxuzcfng&read_only=true&features=database,docs,debugging,development"
}
```

- `project_ref=sesnlesjsosxfxuzcfng`: solo ve el proyecto *Personal Assistant Trader* (Omega). Las herramientas de cuenta (listar o crear proyectos) quedan apagadas. El `project_ref` no es secreto: ya aparece en la URL pública de la app.
- `read_only=true`: las consultas SQL se ejecutan con un usuario de Postgres de **solo lectura**. Omega solo tiene producción, así que esto no se quita nunca.
- `features=database,docs,debugging,development`: solo tablas y consultas, documentación, logs y avisos de seguridad, y generar tipos. Quedan fuera Edge Functions, Storage y branching.
- **No hay token ni contraseña en el archivo.** El inicio de sesión es con OAuth (navegador).

### Por qué no choca con tus otros proyectos

Claude Code guarda el inicio de sesión **por URL del servidor**. La URL de Omega lleva su `project_ref`, así que su sesión queda separada de la de cualquier otro proyecto aunque los dos sean "Supabase". Cada carpeta carga su `.mcp.json` y nada más.

### Primera vez (cada persona, una vez por computadora)

1. Abre `claude` en la raíz del repo. Te pregunta si apruebas los servidores de `.mcp.json`: aprueba `supabase-omega`.
2. Escribe `/mcp`, elige `supabase-omega` y luego **Authenticate**.
3. Se abre el navegador. Inicia sesión con la **cuenta de Supabase del proyecto Omega** y autoriza su organización. Si el navegador ya tiene abierta otra cuenta de Supabase, cierra esa sesión antes o copia el enlace en una ventana de incógnito.
4. Comprueba: pídele a Claude "lista las tablas de supabase-omega". Tienen que salir tablas de Omega (`journal_entries`, `operations`, ...).

Si entraste con la cuenta equivocada: `claude mcp logout supabase-omega` y repite el paso 2.

### Apagar los conectores de claude.ai en esta carpeta

Los conectores que tengas en tu cuenta de claude.ai (por ejemplo *Supabase* o *Vercel*) también aparecen en Claude Code local, en la sección "claude.ai" de `/mcp`, y apuntan a la cuenta con la que los conectaste, que puede ser la de otro proyecto. Para que Claude no los use por error en Omega:

1. En la carpeta de Omega, abre `/mcp`.
2. Desactiva **claude.ai Supabase** y **claude.ai Vercel** (si los tienes).

Esto se guarda **por proyecto** en `~/.claude.json`: en tus otras carpetas siguen activos. Se hace una sola vez.

## 2. Vercel

El MCP de Vercel usa una única URL (`https://mcp.vercel.com`) para todas las cuentas y no tiene modo solo lectura, así que no separa bien una cuenta de otra. **Para Omega no se configura.** Casi todo lo que hace falta ya está en GitHub: el bot de Vercel comenta en cada PR el link del Preview y el estado del build.

Si alguna vez necesitas logs o el detalle de un despliegue, usa la CLI con un token propio de Omega, **sin** `vercel login` (ese comando cambia la sesión global y afectaría a tus otros proyectos):

1. Con la cuenta de Vercel del proyecto, crea un token en *Account Settings → Tokens*, con fecha de vencimiento.
2. Guárdalo como variable de entorno de tu usuario de Windows llamada `OMEGA_VERCEL_TOKEN`: menú Inicio → "Editar las variables de entorno de esta cuenta" → Nueva. No lo pegues en la terminal, en el chat ni en un archivo del repo. Cierra y vuelve a abrir la terminal y Claude Code.
3. Comandos de solo lectura (Git Bash; en PowerShell usa `$env:OMEGA_VERCEL_TOKEN`):

```bash
npx vercel ls omega-trading-coach --scope personal-assistant-trader --token "$OMEGA_VERCEL_TOKEN"
npx vercel inspect <url-del-despliegue> --logs --scope personal-assistant-trader --token "$OMEGA_VERCEL_TOKEN"
```

Como el nombre de la variable es propio de Omega, no choca con la sesión de Vercel de otros proyectos.

## 3. Reglas para Claude

- `supabase-omega` es **solo para consultar**: listar tablas, leer el esquema, políticas RLS, logs, avisos y consultas `select`. Los cambios de esquema siguen la sección 6 de `CLAUDE.md` (archivo `.sql` en un PR, aplicado a mano por una persona).
- Nunca quitar `read_only=true` ni el `project_ref` de `.mcp.json`, ni agregar `functions`, `storage` o `branching` a `features`.
- Consultar datos de usuarios solo cuando la tarea lo necesite, con el mínimo de filas y columnas, y nunca copiar correos ni datos personales al chat, a un PR o a un commit.
- Vercel: solo comandos de lectura (`ls`, `inspect`, `logs`). Nada de `deploy`, `env add/rm`, `promote` ni `rollback`: los despliegues salen de Git.
- Nunca mostrar ni repetir un token.
- **Hilos en la nube (Proyectos de claude.ai):** este `.mcp.json` no sirve ahí porque necesita iniciar sesión en el navegador. Los conectores de claude.ai que tenga ese hilo son de la cuenta de quien lo usa: no usarlos para Omega salvo que esa persona confirme que apuntan a la cuenta de Omega, y aun así en solo lectura.

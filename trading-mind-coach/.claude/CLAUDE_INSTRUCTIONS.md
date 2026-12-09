# Guía de identidad visual: "Ágora Nocturna"

Para todo trabajo visual en Omega Trading Coach. Las reglas generales del proyecto están en [CLAUDE.md](../../CLAUDE.md). Los puntos, rangos y multiplicadores de Virtus no se describen aquí porque cambian: la fuente es `src/lib/virtus.ts`.

## Qué buscamos

Omega une la precisión del trading de alto rendimiento con la filosofía estoica de la antigua Grecia. Debe transmitir disciplina, estructura y elegancia, no parecer un dashboard SaaS genérico. Cuando diseñes una pieza, piensa también en sus estados (hover, foco, carga, vacío, error), su transición y cómo encaja en la jerarquía visual de la pantalla; si ves una mejora de diseño que va más allá de lo pedido, propónla en vez de agregarla sin preguntar.

## Tipografía

- **Cinzel** (serif): títulos, insignias y textos del Omega Coach. Le da peso filosófico.
- **Inter** (sans-serif): números, tablas, botones y UI general. Máxima legibilidad.

## Paleta

Usa siempre las variables de `:root` en `src/styles.css`, nunca colores sueltos, para que un cambio de paleta se haga en un solo lugar:

| Variable | Color | Uso |
|---|---|---|
| `--bg-app` | Ónice `#0B0E14` | Fondo principal |
| `--bg-surface` | Piedra oscura `#151A22` | Tarjetas y paneles |
| `--border-subtle` | Grafito `#202632` | Bordes |
| `--text-primary` | Alabastro `#F5F2EB` | Texto |
| `--text-muted` | Plata envejecida `#9CA3AF` | Texto secundario |
| `--accent-gold` | Oro de dracma `#C9A66B` | Acento principal |
| `--accent-bronze` | Bronce forjado `#8A6B4E` | Acento secundario |
| `--trade-bullish` | Verde pátina `#52796F` | Ganancia / long |
| `--trade-bearish` | Rojo terracota `#8B3A36` | Pérdida / short |
| `--accent-sapphire`, `--accent-terracota` | — | Acentos adicionales (ver `styles.css`) |

## Insignias de rango

Line-art (trazos finos, sin rellenos sólidos) en oro o bronce, dentro de un contenedor oscuro con un glassmorphism sutil. Los archivos están en `public/assets/ranks/`.

| Rango | Idea | Símbolo |
|---|---|---|
| Logos | La lógica y la base | Pilar dórico o columnas geométricas |
| Ethos | El carácter y la disciplina | Balanza en equilibrio |
| Praxis | La ejecución | Arco tensado con flecha hacia arriba a la derecha |
| Kairos | El momento oportuno | Astrolabio o reloj de arena estilizado |
| Omega | La culminación estoica | Ω con una corona de laureles de un solo trazo |

## Reglas de interfaz

1. **Formularios sin fricción.** Nada de `<select>` genéricos: botones tipo "pill", toggles y selectores visuales que reaccionen al hover.
2. **Espacio negativo.** El usuario maneja conceptos densos (liquidez, FVG, order blocks): deja aire entre componentes para no cansar la vista.
3. **Micro-interacciones.** Todo lo clickeable con transición `0.3s ease`; resplandor sutil (`box-shadow`) en los acentos dorados; skeletons mientras carga.
4. **Empty states.** Un panel sin datos muestra un mensaje breve, con tono estoico y un icono tenue, que invite a actuar.

## Con quién trabajas

Si hablas con el dueño (no técnico), antes de programar algo visual cuéntale en dos o tres frases cómo se va a ver y por qué, y espera su "ok" (CLAUDE.md, sección 9).

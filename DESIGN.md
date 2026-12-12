# Diseño — Tatiana Arias Estudio

## Ambiente
Minimalista, cálido y limpio, como su estudio y su Instagram. Su trabajo vive en **nudes, rosa palo, vino/burdeos y chocolate**, con detalles pequeños (francés fino, florecitas, puntos, un brillo). Las portadas de sus historias destacadas son círculos **arena con letra blanca**. El sistema debe sentirse de ella, no una plantilla.

- **Modo claro por defecto** (fondo crema, nunca blanco puro de fondo general). Modo oscuro opcional después.
- Nada de degradados morados, tarjetas dentro de tarjetas ni look genérico de IA.

## Paleta (tokens en `src/styles.css`)
| Token | Hex | Uso |
|---|---|---|
| cream | #FBF7F3 | Fondo general |
| surface | #FFFFFF | Tarjetas, hojas |
| blush | #F4E4DF | Rellenos suaves, chips seleccionados |
| nude | #E9CFC8 | Bordes y divisores |
| sand | #D4B896 | Estado "por confirmar", detalles (como sus destacadas) |
| wine | #7A2E3E | Botón principal (texto blanco), estado "confirmada", foco |
| ink | #2B2024 | Texto |
| muted | #7D6E72 | Texto secundario |
| sage | #6F8F78 | Terminada / dinero que entra |
| danger | #B4433F | Cancelar, errores |
| whatsapp | #1F8F4E | Botones de WhatsApp (verde con contraste AA) |

## Tipografía
- **Cormorant Garamond** (display): solo para títulos grandes (≥ 24 px) y el nombre de la marca. Elegante, como un salón.
- **Figtree** (UI): todo lo demás. Números tabulares para horas y precios.
- Mínimo 16 px en inputs (evita el zoom automático del iPhone).

## Interacción (pensada para el pulgar en iPhone)
- Navegación inferior fija con zona segura (`env(safe-area-inset-bottom)`). Botón flotante "+ Cita".
- Objetivos táctiles ≥ 44 px. Hojas inferiores (bottom sheets) en lugar de modales centrados en el celular.
- Transiciones cortas (150–250 ms) con propósito: entrar o salir de hojas, cambiar de día deslizando, confirmar una cita (la tarjeta pasa de arena a vino). Respetar "reducir movimiento".
- Estados de carga en todo botón que haga peticiones, esqueletos en las listas, y nunca un `<select>` nativo.

## Escritorio
La misma app con más aire: navegación lateral, agenda semanal en columnas y panel de detalle a la derecha.

## Imágenes
Fotos reales de Tatiana (originales del celular), en WebP, en R2. Hasta que lleguen, solo tipografía y color: nada de fotos de stock.

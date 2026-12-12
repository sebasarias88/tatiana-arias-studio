# Tatiana Arias Estudio

Agenda, clientas, dinero e insumos para Tatiana Arias, más la página pública donde sus clientas separan su cita.
Ver `docs/SPEC.md` y `DESIGN.md`.

## Qué hay

- **Página pública** (`/`): servicios con precios, horario, políticas y reserva en 4 pasos (servicios → día → hora → datos). Solo muestra horas realmente libres, evita dobles reservas, permite agregar la cita al calendario del celular y abre WhatsApp con el mensaje listo.
- **Página de la cita** (`/cita/:token`): la clienta ve su cita, el abono y puede cancelar hasta X horas antes.
- **App de Tatiana** (`/app`): Hoy, Agenda (día, semana, mes, bloqueos), Clientas (ficha, historial, fotos de sus diseños, retoques, cumpleaños), Dinero (cobros, gastos, ganancia real, meta) y Más (visitas, servicios, fotos y galería, horario y festivos, reglas, abonos, mensajes de WhatsApp, fidelidad, negocio, almacenamiento, instalar, cuenta y copia de seguridad).
- **Fotos**: se optimizan en el celular antes de subir (~150 KB) y se guardan en Workers KV. Galería pública, fotos por servicio y fotos del resultado de cada cita.
- **Visitas**: analítica propia y anónima (sin cookies ni IPs), con fuente (Instagram, WhatsApp, Google…), ciudad, equipo, secciones vistas y embudo de reserva. Las visitas de Tatiana no cuentan.
- **Almacenamiento**: uso frente a los límites gratis y botones para liberar espacio (nunca borra clientas, citas ni pagos).
- WhatsApp solo con enlaces `wa.me` y el mensaje prellenado: nunca se envía nada automático.

## Arrancar en local

```bash
pnpm install
pnpm db:migrate:local   # crea las tablas y el catálogo inicial en la base D1 local (.wrangler/)
pnpm dev                # http://localhost:5173  ·  /api/health debe responder { ok: true, services: 18 }
```

La primera vez que abras `/app` te pide crear la cuenta de Tatiana (correo y contraseña). No hay registro público: después de eso solo se puede iniciar sesión.

## Publicar en la cuenta de Cloudflare de Tatiana (primera vez)

Todo queda en la capa gratis y **no pide tarjeta** (base de datos D1 + fotos en Workers KV).

```bash
pnpm install
pnpm wrangler logout                              # por si estabas con otra cuenta
pnpm wrangler login                               # se abre el navegador: entra con la cuenta de Tatiana y dale "Allow"
pnpm wrangler d1 create tatiana-arias-studio      # copia el "database_id" que imprime
#   → pégalo en wrangler.jsonc → d1_databases → database_id
pnpm wrangler kv namespace create MEDIA_KV        # copia el "id" que imprime
#   → pégalo en wrangler.jsonc → kv_namespaces → id
pnpm db:migrate                                   # crea las tablas, el catálogo y la galería inicial en Cloudflare
pnpm run deploy                                   # la primera vez te pide un subdominio workers.dev (ej. tatiana-arias)
```

Queda en `https://tatiana-arias-studio.<subdominio>.workers.dev`.

1. Tatiana abre `…/app` **en Safari** en su iPhone y crea su cuenta (correo y contraseña). Después no se pueden crear más cuentas.
2. **Más → Instalar en el celular** explica cómo dejarla como app.
3. En su bio de Instagram pone el link de **Más → Visitas** (`…/?src=instagram`) para saber cuántas clientas llegan desde allá.

### Actualizaciones después

```bash
git checkout main && git pull
pnpm db:migrate          # solo si hay migraciones nuevas (no repite las que ya corrió)
pnpm run deploy
```

### Notificaciones al celular (una sola vez)

Son Web Push: gratis, sin servicios externos y sin tocar WhatsApp. Apple las entrega con el sonido normal del iPhone.

```bash
pnpm setup:push      # crea las llaves: la pública queda en wrangler.jsonc y la privada se sube como secreto
pnpm run deploy
```

Después, en el iPhone de Tatiana: abrir la app **instalada** (Safari → Compartir → Agregar a inicio) → Más → Notificaciones → Activar → Permitir. Luego "Enviar prueba". Si no suena: Ajustes → Notificaciones → Tatiana Arias → Sonidos.

Avisos: nueva reserva y cancelación (al instante), resumen a las 7 a. m., reservas por confirmar a las 10 a. m., 2 p. m. y 6 p. m., y recordatorios pendientes de mañana a las 6 p. m. Cada uno se puede apagar en la misma pantalla. Los horarios salen del cron de `wrangler.jsonc` (en UTC).

No vuelvas a correr `pnpm setup:push --force` salvo que sea necesario: con llaves nuevas, hay que activar las notificaciones otra vez en cada celular.

### Opcional: anti-spam en el formulario público

Crea un widget de Turnstile en la cuenta de Tatiana (Cloudflare → Turnstile), y luego:

```bash
pnpm wrangler secret put TURNSTILE_SECRET_KEY
# y agrega "TURNSTILE_SITE_KEY": "<site key>" dentro de "vars" en wrangler.jsonc
```

### Opcional: fotos en R2

R2 da 10 GB gratis, pero Cloudflare pide registrar una tarjeta para activarlo. Si algún día se activa, descomenta `r2_buckets` en `wrangler.jsonc`. Las fotos nuevas se guardan ahí y las viejas siguen saliendo de KV.

## Pendiente

- Entrada rápida con PIN o Face ID.
- Borrar clientas y unir duplicadas.
- Insumos (inventario) y lista de espera.
- Dominio propio: después, cambiar `og:image` a URL absoluta y agregar `sitemap.xml`.

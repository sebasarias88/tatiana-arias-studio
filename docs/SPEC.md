# Tatiana Arias Estudio — Sistema de agenda y reservas

Documento maestro del sistema. Todo lo que se construya debe salir de aquí; si algo cambia, se actualiza este archivo primero.

- **Clienta:** Tatiana Arias, manicurista en Armenia, Quindío (@nails_tatiana.arias · WhatsApp +57 321 210 1352).
- **Problema:** lleva la agenda en papel (fecha, hora, servicio y precio) y recibe las citas por WhatsApp o DM.
- **Objetivo:** que tenga el control completo de su trabajo desde el **iPhone**, y que sus clientas reserven solas.
- **Regla de oro:** todo debe ser **gratis** y **cero riesgo para su número de WhatsApp**.

---

## 1. Dos caras del mismo sistema

| | Página pública de reservas | App de Tatiana |
|---|---|---|
| Ruta | `/` (y `/cita/:token`) | `/app/*` |
| Quién la usa | Sus clientas, desde el link de la bio de Instagram | Solo Tatiana (con login) |
| Dispositivo | Celular (abre desde Instagram) | iPhone, instalada en la pantalla de inicio (PWA) |
| Objetivo | Ver días y horas libres y separar la cita | Agenda, clientas, dinero, insumos, mensajes |

Ambas viven en un solo proyecto y un solo despliegue de Cloudflare.

---

## 2. Arquitectura (todo en la capa gratis de Cloudflare)

Es el mismo patrón de Lila Gestión.

- **Frontend:** Vite + React 19 + TypeScript + TanStack Router + TanStack Query + Tailwind CSS 4.
- **API:** un Cloudflare Worker (`worker/`) que solo atiende `/api/*`. Todo lo demás se sirve como archivos estáticos, que son gratis e ilimitados.
- **Base de datos:** Cloudflare D1 (SQLite). Capa gratis de 5 GB, sobradísima para esto, y **no se pausa** como Supabase Free.
- **Fotos:** Cloudflare R2 para las fotos de diseños, de servicios y de comprobantes de abono. Capa gratis de 10 GB, con salida (egress) gratis.
- **Tareas programadas:** Cron Triggers del Worker (gratis). Mandan el resumen de la mañana y los avisos de "mañana tienes X citas" por notificación push.
- **Notificaciones:** Web Push con llaves VAPID, firmadas en el Worker con WebCrypto. Funciona en iPhone (iOS 16.4+) cuando la app está **agregada a la pantalla de inicio**.
- **Anti-spam:** Cloudflare Turnstile (gratis) en el formulario público.
- **Hosting:** `*.workers.dev` gratis mientras tanto. Después, dominio propio con DNS en Cloudflare.

**¿Por qué no Vercel + Supabase?**
- El plan gratis de Vercel es para uso no comercial.
- Supabase Free pausa los proyectos sin actividad y limita el egress.
- Con Cloudflare todo queda en **una sola cuenta a nombre de Tatiana**, permite uso comercial gratis y no hay que mantener nada despierto.

**Zona horaria:** America/Bogota (UTC−5, sin horario de verano). En la base de datos las fechas se guardan en ISO UTC. Las horas de trabajo se guardan como minutos desde la medianoche, en hora de Colombia.

---

## 3. WhatsApp — política de cero riesgo

- **Nada automático toca el número de Tatiana.** No usamos la API de Meta, ni bots, ni librerías no oficiales (tipo Baileys o whatsapp-web.js). Esas sí pueden hacer que Meta bloquee el número.
- Cada mensaje es un **botón verde** que abre `https://wa.me/<número>?text=<mensaje ya escrito>`. Ella revisa y toca **enviar**. Para WhatsApp es exactamente igual a escribir a mano.
- Las plantillas son editables por ella en **Ajustes → Mensajes**, con variables: `{nombre}`, `{fecha}`, `{hora}`, `{servicios}`, `{precio}`, `{abono}`, `{link_cita}`, `{direccion}`.
- Los mensajes nunca salen con textos de relleno: si falta un dato, el botón avisa qué falta.

**Plantillas iniciales:**
1. Confirmación de cita
2. Recordatorio (día antes)
3. Recordatorio (mismo día)
4. Solicitud de abono (con los datos de pago)
5. Abono recibido
6. Cita reprogramada
7. Cita cancelada
8. "Te toca retoque"
9. Feliz cumpleaños
10. "Te extrañamos" (clienta inactiva)
11. Pedir reseña
12. Aviso de lista de espera (se liberó un espacio)

**Recordatorio gratis extra:** al reservar, la clienta tiene el botón **"Agregar a mi calendario"**, que descarga un archivo `.ics` con alarma. Así su propio celular le recuerda la cita.

---

## 4. Página pública de reservas (`/`)

Mobile-first: la clienta llega desde Instagram, casi siempre dentro del navegador de Instagram.

**Secciones:**
1. **Encabezado:** logo o nombre "Tatiana Arias Estudio", su lema ("Manos y pies con amor y detalle"), Armenia, Quindío, botón "Reservar cita" y botón de WhatsApp.
2. **Galería** de trabajos (fotos de R2). Cada foto tiene "Quiero este diseño", que preselecciona el servicio.
3. **Servicios** por categoría, con precio (o "Precio a consultar" si no tiene) y duración aproximada.
4. **Reservar** (flujo abajo).
5. **Políticas:** puntualidad, cancelación con X horas, abono si aplica.
6. **Ubicación y horario.** Pie de página con Instagram y WhatsApp.

**Flujo de reserva (4 pasos, una pantalla por paso, con barra de progreso):**
1. **Servicios:** elige uno o varios, más adicionales opcionales. Se muestra el total aproximado y la duración total.
2. **Día:** calendario del mes. Solo se pueden tocar los días con al menos un espacio para esa duración. Los días llenos tienen "Avísame si se libera" (lista de espera).
3. **Hora:** chips con las horas libres, agrupadas en Mañana / Tarde.
4. **Tus datos:** nombre y WhatsApp (con formato colombiano y validación), cumpleaños opcional, notas opcionales ("quiero el diseño de la foto"), aceptación de políticas y Turnstile.
   - Si aplica abono: se muestran el valor y los datos de pago (Nequi / llave / cuenta) y la clienta **sube la foto del comprobante**. Se puede enviar también después, desde el link de la cita.

**Resultado:** la cita queda en estado **"Por confirmar"**.
- Pantalla de éxito con: resumen, "Agregar a mi calendario", link para ver la cita (`/cita/:token`) y botón "Escribir a Tatiana" con el mensaje prellenado.
- A Tatiana le llega una **notificación push**: "Nueva reserva: Laura · Soft gel · vie 19, 3:00 p. m.".

**Página de la cita (`/cita/:token`):** la clienta ve su cita y su estado, puede subir el comprobante, agregarla al calendario y **cancelarla** (solo si faltan más de X horas; si faltan menos, se le pide escribir por WhatsApp). Puede reprogramar en una versión futura.

**Reglas de disponibilidad (todas configurables):**
- Horario semanal con varios rangos por día (ej. 8:00–12:00 y 13:00–18:00).
- Bloqueos: días libres, citas personales, vacaciones y festivos de Colombia (calculados por ley, marcables como "sí trabajo").
- Duración = suma de los servicios + **margen de limpieza** entre citas (por defecto 15 min).
- Intervalo de inicio de las horas: cada 30 min (configurable).
- Anticipación mínima (por defecto 3 h) y máxima (por defecto 45 días).
- Las citas "Por confirmar" **también ocupan el espacio**, para evitar dobles reservas. Si Tatiana no confirma en X horas, le llega un recordatorio (nunca se cancelan solas).
- Límite anti-spam: máximo 2 citas pendientes por número de WhatsApp.

---

## 5. App de Tatiana (`/app`)

**Login:** correo + contraseña, con sesión de 30 días en el iPhone. Opcional: PIN de 4 dígitos para reabrir rápido. No hay registro público; la primera vez se crea la dueña con un asistente.

**Navegación inferior (pulgar):** Hoy · Agenda · Clientas · Dinero · Más. Botón flotante **"+ Cita"** en todas las pantallas.

### 5.1 Hoy
- Saludo y fecha. Tarjetas: ingresos de hoy, citas de hoy y por confirmar.
- **Por confirmar** (arriba, destacado): cada una con Confirmar / Rechazar, comprobante de abono si lo hay, y el botón WhatsApp de confirmación.
- **Línea de tiempo** del día, con la cita actual resaltada y acciones rápidas: Llegó → Terminar y cobrar / No vino.
- **Recordatorios de mañana:** la lista con botón WhatsApp por clienta, que se marca como "enviado" al tocarlo.
- **Para hoy:** cumpleaños, retoques que tocan esta semana, insumos por acabarse y servicios sin precio.

### 5.2 Agenda
- Vistas de **Día** (línea de tiempo por horas), **Semana** (7 columnas) y **Mes** (puntos por día). Deslizar para cambiar de día o semana.
- Colores por estado: por confirmar (arena), confirmada (vino), llegó, terminada (verde suave), no vino / cancelada (tachada).
- Tocar un espacio vacío → crear cita a esa hora. Tocar una cita → ficha de la cita.
- **Bloquear tiempo:** almuerzo, diligencia, día libre, vacaciones (rango).
- **Ficha de cita:** clienta, servicios, precio esperado, abono, notas, fotos del resultado, historial de mensajes enviados. Acciones: confirmar, reprogramar (con aviso de choque), cancelar (con motivo), marcar llegó / no vino, **terminar y cobrar**, y todos los botones de WhatsApp.
- **Crear cita (3 toques):** buscar o crear clienta (nombre + WhatsApp) → servicios → hora (con las horas libres sugeridas; también permite forzar una hora con aviso de choque).

### 5.3 Clientas
- Lista con buscador (sin tildes) y filtros: frecuentes, nuevas, inactivas (+45 días), cumpleaños del mes, retoque pendiente.
- **Ficha:** nombre, WhatsApp, cumpleaños, notas ("le gusta almendrada", "piel sensible"), etiquetas, regla de abono (heredar / nunca / siempre), historial de citas con **fotos de cada diseño** y servicios, total gastado, visitas, frecuencia promedio, **inasistencias**, próxima cita y botón WhatsApp.
- **Retoque sugerido:** última cita + días de retoque del servicio (semipermanente ~21 días, configurable por servicio).

### 5.4 Dinero
- **Cobrar** (al terminar una cita): precio esperado prellenado y editable (descuento o extra), propina, método (efectivo, Nequi, Daviplata, transferencia/Bre-B, tarjeta, otro) y pago dividido en dos métodos. El abono ya recibido se descuenta solo.
- **Gastos:** monto, categoría (insumos, arriendo, servicios públicos, transporte, capacitación, otros), fecha y nota. Si es una compra de insumos, suma stock.
- **Resumen** de día / semana / mes / rango: ingresos, gastos, **ganancia real**, propinas, por método de pago, servicios más vendidos, mejores clientas, inasistencias y comparación con el periodo anterior. Gráficas simples.
- **Meta del mes** con barra de progreso.
- Exportar a Excel (.xlsx) por rango.

### 5.5 Más
- **Servicios:** categorías, servicios y adicionales con precio (opcional), duración, días de retoque, si se reserva online, regla de abono, fotos y orden.
- **Horario y bloqueos:** horario semanal, festivos, vacaciones.
- **Insumos:** inventario con cantidad, unidad, stock mínimo, costo, movimientos (compra, uso, ajuste) y aviso de "por acabarse".
- **Lista de espera:** quién pidió qué día; cuando se libera un espacio, botón WhatsApp "se liberó tu espacio".
- **Fidelidad:** activar "cada N citas terminadas, descuento de X% o $X". Se ve en la ficha de la clienta y al cobrar.
- **Mensajes:** editar las plantillas de WhatsApp.
- **Abonos:** reglas (abajo) y datos de pago que ven las clientas.
- **Mi negocio:** nombre, WhatsApp, dirección, Instagram, link de reseñas de Google, políticas y fotos de galería.
- **Notificaciones:** activar push en este iPhone, con la guía para instalar la app.
- **Cuenta:** cambiar contraseña o PIN, cerrar sesión y descargar copia de seguridad (JSON + Excel).

---

## 6. Abonos (configurable, sin pasarela de pagos)

El abono se decide en este orden (gana la primera regla que aplique):
1. **Clienta:** "nunca pedir" (de confianza) o "siempre pedir" (ha incumplido). También automático: después de N inasistencias, pasa a "siempre pedir" (N configurable; por defecto apagado).
2. **Temporada:** rangos de fechas (ej. 1–31 de diciembre) con abono obligatorio.
3. **Servicio:** servicios que siempre piden abono (ej. poligel).
4. **General:** interruptor global apagado o encendido.

**Valor del abono:** fijo ($) o porcentaje del total, con redondeo a miles.

**Flujo:** la clienta transfiere y sube el comprobante → Tatiana lo ve en "Por confirmar" → lo marca como **recibido** y confirma.
- **Estados del abono:** no aplica / pendiente / recibido / devuelto / perdido (no vino).
- Al cobrar, el abono recibido se resta del total.

Sin pasarela de pagos (cobran comisión). Si algún día se quiere, se puede agregar después.

---

## 7. Catálogo inicial

Los precios con ✔ vienen del catálogo de WhatsApp de Tatiana (dic. 2026). Los que dicen *sin precio* los completa ella desde la app; se muestran como "Precio a consultar" y la pantalla Hoy le avisa que faltan.

> ⚠️ Las **duraciones** son estimadas hasta que ella las confirme. Son clave para calcular las horas libres.

| Categoría | Servicio | Precio | Duración est. | Retoque |
|---|---|---|---|---|
| Manos | Semipermanente | ✔ $40.000 | 60 min | 21 días |
| Manos | Semipermanente con base rubber | ✔ $50.000 | 75 min | 21 días |
| Manos | Dipping + semipermanente | ✔ $50.000 | 90 min | 30 días |
| Manos | Soft gel | ✔ $70.000 | 120 min | 21 días |
| Manos | Soft gel (press on) | ✔ $70.000 | 90 min | 21 días |
| Manos | Poligel | ✔ $80.000 | 150 min | 21 días |
| Manos | Manicure tradicional | sin precio | 45 min | 15 días |
| Manos | Manicure para hombres | sin precio | 45 min | 30 días |
| Pies | Pedicure tradicional | sin precio | 60 min | 21 días |
| Pies | Pedicure semipermanente | sin precio | 75 min | 30 días |
| Depilación | Depilación (por definir zonas) | sin precio | 30 min | — |
| Adicional | Retiro de semipermanente / gel | sin precio | 15 min | — |
| Adicional | Francés | sin precio | 15 min | — |
| Adicional | Decoración / diseño a mano | sin precio | 15 min | — |
| Adicional | Cristales / aplicaciones | sin precio | 10 min | — |
| Adicional | Efecto ojo de gato | sin precio | 10 min | — |
| Adicional | Cromado / reflectivo | sin precio | 10 min | — |
| Adicional | Alto relieve / 3D | sin precio | 20 min | — |

En el catálogo de WhatsApp el servicio "base rubber" estaba repetido cuatro veces con fotos distintas ("Rubber + Semipermanente", "Semipermanente con forrado en base rubber" ×3). Aquí queda **uno solo** con varias fotos en su galería.

**Horario inicial** (hasta que ella lo confirme): lunes a sábado de 8:00 a 12:00 y de 13:00 a 18:00. Domingos y festivos cerrado.

---

## 8. Modelo de datos (D1)

Las tablas relacionales están en `migrations/0001_initial.sql`. En resumen:

- `owner`, `sessions`: login de Tatiana.
- `settings`: valores JSON por clave (negocio, reglas de reserva, abonos, mensajes, fidelidad, meta).
- `working_hours`: rangos por día de la semana. `time_off`: bloqueos (rango de fecha y hora).
- `service_categories`, `services` (`kind` = service | addon), `service_photos`.
- `clients`: nombre, teléfono normalizado único, cumpleaños, notas, etiquetas, regla de abono e inasistencias.
- `appointments`: estado, origen, inicio y fin, precio esperado, abono (monto, estado, comprobante), token público y marcas de mensajes enviados.
- `appointment_services`: copia del nombre, precio y duración de cada servicio al momento de reservar (si el precio cambia después, la cita guarda el suyo).
- `payments`: cobros y abonos, con método y propina. `expenses`: gastos.
- `supplies`, `supply_movements`: insumos y movimientos.
- `appointment_photos`: fotos del resultado (R2).
- `waitlist`, `push_subscriptions`, `message_log` (qué botón de WhatsApp se tocó y cuándo).

---

## 9. Notificaciones push (gratis)

- Tatiana activa las notificaciones en **Más → Notificaciones** con la app ya instalada en su pantalla de inicio. iPhone exige que esté instalada, y la app lo explica paso a paso.
- **Eventos:**
  - Nueva reserva online
  - Comprobante de abono subido
  - Clienta canceló
  - Alguien se anotó en la lista de espera
- **Programadas (Cron, hora de Colombia):**
  - 7:00 a. m.: resumen del día
  - 6:00 p. m.: "Mañana tienes N citas — envía los recordatorios"
  - Cada 2 h: "Tienes N reservas sin confirmar"

---

## 10. Diseño

Ver `DESIGN.md`. En corto: minimalista y cálido, tomado de su propio trabajo (nudes, rosa palo, vino, arena), modo claro, tipografía elegante en los títulos, números muy legibles y botones grandes para el pulgar.

---

## 11. Estándares que aplican (de los proyectos de Sebastian)

- Estados de carga en todo botón que haga peticiones, esqueletos en las listas, nunca "sin datos" antes de cargar.
- Sin `<select>` nativo: desplegables propios accesibles.
- Offline: aviso "Sin conexión", service worker, página `/offline`. La agenda del día queda guardada para verla sin señal.
- SEO de la página pública: title y description locales ("Manicurista en Armenia, Quindío"), JSON-LD `NailSalon` con horario, teléfono y dirección, Open Graph 1200×630, sitemap y robots. Las rutas `/app` y `/cita/*` van con `noindex`.
- PWA: manifest, íconos (maskable y apple-touch), `theme-color`, nombre "Tatiana Arias".
- Seguridad:
  - Cookies HttpOnly + SameSite=Strict y verificación de Origin en los POST.
  - Contraseña con PBKDF2 y límite de intentos.
  - La API pública solo expone disponibilidad, servicios activos y la cita propia por token.
  - Los comprobantes solo los ve Tatiana.
- Accesibilidad: contraste AA, foco visible, respeto a "reducir movimiento".

---

## 12. Plan de construcción

Todo entra en la primera versión, pero se construye en este orden, cada fase en su rama:

| Fase | Rama | Contenido |
|---|---|---|
| 0 | `chore/project-setup` | Proyecto, D1, diseño base, login, layout y navegación, PWA base |
| 1 | `feat/agenda-core` | Servicios, horario, bloqueos, clientas, agenda (día/semana/mes), crear/editar cita |
| 2 | `feat/public-booking` | Motor de disponibilidad, página pública, reserva, `/cita/:token`, `.ics`, Turnstile, abonos |
| 3 | `feat/whatsapp-and-push` | Plantillas y botones de WhatsApp, Web Push, Cron Triggers |
| 4 | `feat/money` | Cobros, gastos, resumen, meta, exportar Excel |
| 5 | `feat/extras` | Insumos, fotos en R2, retoques, cumpleaños, lista de espera, fidelidad, reseñas, copia de seguridad |
| 6 | `chore/launch` | SEO, offline, verificación final (móvil y escritorio), despliegue en la cuenta de Tatiana, guía de instalación en iPhone |

---

## 13. Pendiente de Tatiana

- [ ] Duración real de cada servicio.
- [ ] Precios de lo que falta (pies, depilación por zona, hombres, tradicional, adicionales).
- [ ] Horario real, almuerzo, si trabaja festivos.
- [ ] Cómo cobra el abono hoy (a quién, cuánto, temporadas) y sus datos de pago (Nequi / llave).
- [ ] Lista de insumos.
- [ ] Dirección del estudio (o solo barrio, si no quiere mostrarla completa).
- [ ] Políticas: cuántas horas antes se puede cancelar, tolerancia de llegada tarde.
- [ ] Fotos: ella, el estudio y sus mejores trabajos (originales del celular).
- [ ] Correo para su cuenta de Cloudflare y para el login de la app.

# API de SOCIETY

API REST de SOCIETY con Express 5 y TypeScript. La usan la app Android y el panel web: ningún cliente habla directamente con Supabase.

## Estructura

```
src/
├── app.ts            crea la app, monta /api/v1 y los middlewares. Vercel despliega este archivo
├── local.ts          arranca el servidor solo en local (npm run dev)
├── routes/           asocia cada método y camino con su controlador
├── controllers/      traduce entre HTTP y los servicios (lee req, responde con res)
├── services/         lógica de negocio, sin nada de Express
├── validaciones/     reglas del cuerpo y del :id de cada petición, con zod
├── trabajos/         una función por tipo de trabajo del worker (manejadores.ts) y los trabajos ANALISIS, PLAN_PIEZA e IMAGEN_DIAPOSITIVA
├── db/               conexión de Prisma y cliente de Supabase Auth, compartidos por toda la API
├── middlewares/      cors (panel web), 404, manejador de errores, requiereAuth (rutas privadas) y requiereSecretoTrabajos (rutas del worker)
├── types/            amplía la Request de Express con userId
└── utils/            ErrorApi, códigos de error comunes y la plantilla de las diapositivas (plantilla.ts)
```

`assets/fuentes/` guarda la letra Nunito de la marca para escribir el texto de las diapositivas. `vercel.json` la incluye en la función de Vercel, que no tiene fuentes instaladas.

## Rutas hechas

| Ruta | Acceso | Qué hace |
|---|---|---|
| `GET /salud` | pública | `{ok: true}` |
| `POST /auth/registro` | pública | crea el usuario en Supabase Auth (ya confirmado) y su `perfil_usuario`. Devuelve la sesión |
| `POST /auth/acceso` | pública | inicia sesión y devuelve `{accessToken, refreshToken, expiraEn}` |
| `GET /places/search?q=&pageToken=` | con token | busca en Google Places y devuelve `{resultados, nextPageToken?}`, cada resultado con hasta 5 `fotos` (`{name, atribuciones}`). La página siguiente se pide con `pageToken`. 429 `LIMITE_ALCANZADO` si Google agota la cuota |
| `GET /restaurantes/mio` | con token | dice en qué punto del alta está el usuario: `{restaurante, altaEstado, analisisEnCursoId?}`. Sin local, `restaurante: null` y `altaEstado: SIN_LOCAL`. `analisisEnCursoId` solo aparece si hay un análisis `EN_COLA` o `EN_CURSO`. Solo lee el local de quien pregunta |
| `GET /places/photo?name=&maxWidthPx=` | con token | recibe el `name` de una foto y devuelve `{photoUri}`. 400 si `name` o `maxWidthPx` no son válidos, 404 si la foto no existe |
| `POST /restaurantes` | con token | da de alta el local del usuario y lo deja en `CREADO`. Con `origen: GOOGLE` lee los datos básicos en Place Details y guarda la web y el teléfono como canales; con `origen: MANUAL` guarda lo que escribe el usuario. Devuelve `{id, nombre, origen, altaEstado}`. 400 `VALIDACION` si el cuerpo no es válido, 409 `DUPLICADO` si el usuario ya tiene local o el local de Google ya es de otra cuenta |
| `POST /restaurantes/{id}/analisis` | con token | crea el análisis del local con sus 5 pasos, lo encola como trabajo `ANALISIS` y pone el alta en `ANALIZANDO`. Responde 202 `{analisisId}`. Si ya hay uno sin terminar, devuelve ese (salvo que su trabajo haya acabado en `ERROR`: entonces lo cierra y crea otro). 404 `NO_ENCONTRADO` si el local no existe o es de otra cuenta |
| `GET /analisis/{id}` | con token | estado del análisis y sus 5 pasos en orden. Mientras está `EN_COLA` o `EN_CURSO` añade `tiempoRestanteSeg`: la mediana de lo que tardaron los últimos 20 análisis terminados menos lo que lleva este (D-19; 120 s si aún no hay ninguno). 404 `NO_ENCONTRADO` si no existe o es de otra cuenta |
| `POST /analisis/{id}/cancelar` | con token | marca `CANCELADO` el análisis y su trabajo, y el alta vuelve a `CREADO`. Si ya había terminado, lo devuelve sin cambios. Devuelve el análisis como `GET /analisis/{id}`. 404 `NO_ENCONTRADO` si no existe o es de otra cuenta |
| `GET /restaurantes/{id}/ficha` | con token | la ficha de S04: junta el nombre (`restaurante`), los canales (`canal`) y la identidad (`ficha_marca`: descripción, tonos, frase, colores, tipografías). Cada campo lleva su origen en `origenPorCampo` (`GOOGLE`, `WEB`, `IA` o `USUARIO`). Sin ficha guardada, campos vacíos y `version: 0`. 404 si el local no es del usuario |
| `PATCH /restaurantes/{id}/ficha` | con token | con `{version, ...campos}` cambia `nombre`, `descripcionCorta`, `tonos` o `fraseEjemplo`: pasan a origen `USUARIO` y la versión sube en 1. Con `{version, confirmada: true}` exige nombre y un tono y deja el alta en `COMPLETADA`. 409 `CONFLICTO` si la versión no es la guardada o si el análisis no ha terminado. Bloquea la fila del local durante el cambio, así dos cambios a la vez no se pisan |
| `GET /restaurantes/{id}/resumen-google` | con token | valoración y número de reseñas pedidos en vivo a Google (no se guardan). `{disponible: false}` si el local se dio de alta a mano. 429 o 503 si Google falla |
| `POST /auth/refresco` | pública | con `{refreshToken}` devuelve dos tokens nuevos. El usado deja de valer. 401 `SESION_CADUCADA` si no vale |
| `GET /piezas?pagina=&tamano=` | con token | lista las piezas del local de la sesión de más reciente a más antigua. S05 pide `tamano=5`. Devuelve `{datos, total, pagina, tamano}` |
| `POST /piezas` | con token | crea la pieza en `BORRADOR` para el local del usuario, con sus fotos en orden (una por diapositiva: carrusel de 3 a 5, historia de 1 a 3). Devuelve `{id, estado}`. 400 `VALIDACION` si el cuerpo no es válido o si las fotos o la referencia no son del local; 404 si el usuario no tiene local |
| `POST /piezas/{id}/generar` | con token | comprueba el límite de 40 imágenes en 24 horas (D-32), crea una diapositiva por foto, pone la pieza en `GENERANDO` y encola `PLAN_PIEZA`. Responde 202 `{id, estado}`; si ya estaba generando, 202 sin encolar otra vez. 409 `CONFLICTO` si ya se generó, 429 `LIMITE_ALCANZADO` si pasa del límite |
| `GET /piezas/{id}` | con token | la pieza del local con sus diapositivas en orden. Cada imagen terminada lleva una URL firmada de 1 h del bucket `generadas`. Mientras está `GENERANDO` incluye `tiempoRestanteSeg`, unos 25 s por imagen que falta. 404 si no es del local |
| `POST /piezas/{id}/diapositivas/{n}/regenerar` | con token | cuerpo `{comentario}` (3 a 300 caracteres). Solo con la pieza `LISTA`: suma un cambio (máximo 3 por diapositiva, D-17), comprueba el límite de 40 imágenes al día, pone la diapositiva y la pieza en `GENERANDO` y encola `IMAGEN_DIAPOSITIVA` con el comentario. Responde 202 con la diapositiva. 409 `CONFLICTO` si la pieza no está `LISTA`, 429 `LIMITE_ALCANZADO` si no quedan cambios o imágenes |
| `POST /recursos/subida` | con token | con `{destino: RECURSO o REFERENCIA, mime}` devuelve `{urlSubida, storagePath, caducaEn}`: una URL firmada de Supabase Storage (vale 2 h) para que el cliente suba la imagen con `PUT` sin pasar por Vercel. El archivo va a la carpeta del usuario (`{userId}/{uuid}.jpg`) del bucket `recursos` o `referencias` |
| `POST /recursos` | con token | guarda los datos de una foto ya subida (medidas, peso, `sha256`, procedencia). 400 si la ruta no es de la carpeta del usuario o el archivo no está subido; 404 si no tiene local. Si el local ya tiene una foto con ese `sha256`, borra la copia y responde 200 con la que había; si no, 201 |
| `GET /recursos?naturaleza=&pagina=&tamano=` | con token | fotos del local, de la más reciente a la más antigua, paginadas con Prisma (`skip` y `take`): `{datos, total, pagina, tamano}`. Cada foto con una URL de lectura firmada de 1 h |
| `GET /referencias-esteticas` | con token | primero las referencias del usuario y después el catálogo del equipo (filas sin local, del seed), con URL firmadas de 1 h |
| `POST /referencias-esteticas` | con token | con `{storagePath, titulo}` guarda una referencia que ha subido el usuario. 400 si la imagen no es suya o no está subida, 404 si no tiene local, 409 `DUPLICADO` si ya estaba guardada |
| `GET /restaurantes/{id}/oportunidades?estado=` | con token | oportunidades de campaña del local (las crea el paso 5 del análisis), de la más reciente a la más antigua. Por defecto las `NUEVA` y `GUARDADA`; `?estado=` acepta varios separados por comas. 404 si el local no es del usuario |
| `GET /oportunidades/{id}` | con token | una oportunidad, solo si es de un local del usuario (si no, 404) |
| `PATCH /oportunidades/{id}` | con token | con `{estado: GUARDADA o DESCARTADA}` la guarda o la descarta. 409 `CONFLICTO` si ya es `CONVERTIDA` (tiene campaña) |

Las rutas que faltan por programar ya están diseñadas en el [contrato](../contrato/openapi.yaml), con `x-estado: pendiente`.

Las rutas privadas llevan `requiereAuth` delante del controlador. Exige la cabecera `Authorization: Bearer <accessToken>`, la valida con Supabase y deja el id del usuario en `req.userId`. Sin token o con uno no válido responde 401 `SESION_CADUCADA`. El detalle de cada ruta está en el [contrato](../contrato/openapi.yaml).

**CORS:** el panel web llama a la API desde el navegador, que solo lo permite si la API lo autoriza. `middlewares/cors.ts` va el primero y responde (también a la petición previa `OPTIONS`) solo a `http://localhost:4200` y `https://society-web.vercel.app`. Para cambiar la lista, la variable `CORS_ORIGENES` (orígenes separados por comas) en `.env` o en Vercel. Android no se ve afectado.

Una petición recorre: `routes` → `controllers` → `services`. Si algo falla, el error llega a `middlewares/errores.ts`, que responde siempre con el mismo formato:

```json
{ "error": { "code": "NO_ENCONTRADO", "message": "No existe la ruta GET /api/v1/nada", "retryable": false } }
```

Para devolver un error controlado desde cualquier capa: `throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe ese local')`.

El cuerpo de las peticiones se comprueba con [zod](https://zod.dev) en `validaciones/`. El controlador llama a `safeParse` y, si falla, responde 400 `VALIDACION` con el primer error. Si pasa, los datos llegan al servicio ya tipados.

## Worker: cola de trabajos

Lo que tarda (análisis, imágenes, publicar en Instagram) no se hace en la petición del cliente. La API inserta una fila en la tabla `trabajo` y el worker la ejecuta por fases (D-28 y D-36). El worker son estas dos rutas internas de la misma API. No están en el contrato porque los clientes no las llaman: las llama Supabase, con la cabecera `X-Trabajos-Secreto` igual a `TRABAJOS_SECRETO`. Sin ella, 401.

| Ruta | La llama | Qué hace |
|---|---|---|
| `POST /trabajos/ejecutar` | Supabase, al insertar un trabajo | ejecuta los trabajos pendientes, uno tras otro, hasta 240 s |
| `POST /trabajos/barrido` | `pg_cron`, cada minuto | rescata los trabajos colgados más de 10 min y ejecuta los pendientes cuya espera ha vencido |

Cada trabajo pasa por `PENDIENTE` → `EN_CURSO` → `HECHO`, o `ERROR` si una fase falla cuatro veces seguidas (se reintenta a los 10 s, 30 s y 90 s). `reclamar_trabajo()`, en la migración `trabajo`, lo reserva con `FOR UPDATE SKIP LOCKED`, así dos llamadas a la vez nunca ejecutan el mismo. Para un tipo nuevo, se añade su función en `src/trabajos/manejadores.ts`.

**Trabajo `ANALISIS`** (`src/trabajos/analisis.ts`): una fase por cada paso (Google Maps, web, Instagram, colores y ficha con IA). Pasa el análisis a `EN_CURSO`, marca cada paso con su resultado y, al acabar el quinto, deja el análisis en `COMPLETADO` (o `PARCIAL` si se omitió alguno) y el alta en `PENDIENTE_CONFIRMAR`. Si el usuario lo cancela, el trabajo termina en la siguiente fase sin tocar nada, y tampoco cierra el análisis si la cancelación llega durante el último paso. Los pasos están en `src/trabajos/pasos/`: 1 Google Maps (valoración del local), 2 web del local (texto, redes, logo y CSS; solo con URL pública, 10 s y 2 MB por descarga y respetando `robots.txt`, ver `utils/web-segura.ts`), 3 Instagram (todavía no se lee nada: comprueba si ya se conoce el @ del local, del alta o de su web, y si no se omite; la lectura real llegará con la conexión de la cuenta, SOCIETY-92) y 4 colores y letras del CSS (si el CSS no da colores de marca, se mira el logo con Gemini, ver `utils/gemini.ts`; necesita `GEMINI_API_KEY` y sin ella se sigue sin esa ayuda), que se guardan en la ficha salvo lo que el usuario ya haya cambiado. Lo que saca cada paso queda en `paso_analisis.datos` para los siguientes. Cada fase se reintenta hasta 3 veces; si un paso de 1 a 4 sigue fallando, queda en `ERROR` y el análisis continúa y acaba `PARCIAL`. El paso 5, ficha y oportunidades con IA (`src/trabajos/pasos/ficha-ia.ts`), manda a Gemini (`gemini-4-hydrogen`, o el de `GEMINI_TEXTO_MODELO` si está, razonamiento `low`, con su propio cliente en `src/services/gemini.services.ts`) los datos del local, sus canales, los colores de la ficha y el texto de la web del paso 2, y pide un JSON con la ficha y 2 o 3 oportunidades. La respuesta se valida con zod (`src/validaciones/ficha-ia.validaciones.ts`); si no vale, se le devuelve a Gemini con el problema una vez. Cada señal solo puede citar una fuente que se haya leído, así la IA no presenta como dato algo que no ha visto. Guarda la descripción, los tonos y la frase en `ficha_marca` con origen `IA`, sin pisar lo que el usuario haya cambiado, y sustituye las oportunidades `NUEVA` del local. Cada llamada queda en `trabajo_generacion`. Es un paso crítico: si sigue fallando tras los reintentos, el trabajo acaba en `ERROR`.

**Trabajo `PLAN_PIEZA`** (`src/trabajos/plan-pieza.ts`): lo encola `POST /piezas/{id}/generar`, con `datos` `{piezaId}`, y tiene una sola fase. Manda a Gemini (el mismo cliente que el paso 5 del análisis) el local y su ficha, la idea, el tipo y las condiciones de la pieza, la referencia estética y el número de fotos, y pide un JSON con una diapositiva por foto (`funcion`, `texto` y `promptImagen`, en inglés, para el modelo de imagen), el pie, de 0 a 5 hashtags y el texto alternativo. La respuesta se valida con zod (`src/validaciones/plan-pieza.validaciones.ts`) con los límites de S09P; si no vale, se le devuelve a Gemini con el problema una vez. Guarda los textos en `diapositiva` y el pie, los hashtags y el texto alternativo en `pieza` (en las historias, sin pie ni hashtags), y encola un trabajo `IMAGEN_DIAPOSITIVA` por diapositiva, todo en una transacción. La pieza sigue en `GENERANDO` hasta que estén las imágenes. Si Gemini falla, también con 429 por límite de uso, el worker reintenta a los 10 s, 30 s y 90 s; si el último intento falla, la pieza pasa a `ERROR`. Si la pieza ya no está en `GENERANDO`, el trabajo termina sin hacer nada. Cada llamada queda en `trabajo_generacion` con el propósito `PLAN_PIEZA`.

**Trabajo `IMAGEN_DIAPOSITIVA`** (`src/trabajos/imagen-diapositiva.ts`): lo encola `PLAN_PIEZA`, uno por diapositiva, con `datos` `{diapositivaId}`, y también `POST /piezas/{id}/diapositivas/{n}/regenerar`, que añade `comentario`. Tiene una sola fase. Descarga del bucket `recursos` la foto real del mismo orden y se la manda a Nano Banana 3 (`src/services/imagen.services.ts`, misma clave `GEMINI_API_KEY`; el modelo se puede cambiar con `GEMINI_IMAGEN_MODELO`) junto con la imagen de la referencia estética de la pieza (bucket `referencias`), el `prompt_imagen` de la diapositiva, su texto (y el comentario del dueño detrás, si es un cambio) y unas reglas fijas: el plato, el local y las personas no cambian; puede cambiar el ángulo, el encuadre y la luz; de la referencia copia el estilo, no el contenido, y escribe el texto tal cual. Se pide en la proporción del formato (4:5 o 9:16). Si falla, el worker reintenta a los 10, 30 y 90 s; en el último intento, o si Google dice que la imagen no cumple sus normas, se usa la foto real (plantilla, D-35). En los dos casos `src/utils/plantilla.ts` la recorta a 1080×1350 (carrusel) o 1080×1920 (historia) con `sharp` y la sube en JPEG al bucket `generadas`. Solo a la plantilla le pone el texto, en una franja oscura con la letra Nunito (`assets/fuentes`): la de la IA ya lo trae escrito. La diapositiva queda `GENERADA` con `imagen_ruta` y `origen_imagen` (`IA` o `PLANTILLA`), y cuando están todas la pieza pasa a `LISTA`. Si ni la plantilla sale en el último intento, la diapositiva y la pieza quedan en `ERROR`. Cada llamada a Nano Banana 3 queda en `trabajo_generacion`.

**Probar Nano Banana 3 sin base de datos:** `npm run imagen:probar -- foto.jpg "Texto"` deja en la carpeta `api` `plantilla.jpg` (sin IA) e `ia.jpg` (con Nano Banana 3). Necesita `GEMINI_API_KEY` en `.env`.

**Activarlo en Supabase** (una vez, después de `npm run db:migrar`): en SQL Editor, guarda en Vault la URL de la API y el secreto, y ejecuta [prisma/sql/activar-trabajos.sql](prisma/sql/activar-trabajos.sql). Crea el aviso al insertar y el barrido de cada minuto. No es una migración porque `pg_net`, `pg_cron` y Vault solo existen en Supabase.

**Probarlo:** en SQL Editor, `INSERT INTO trabajo (tipo) VALUES ('PRUEBA');`. En unos segundos queda en `HECHO`. Con `datos` `'{"fases": 3}'` hace tres fases y con `'{"fallar": true}'` prueba los reintentos.

## Arrancar en local

Requisitos: Node 24 o superior.

```bash
cd api
npm install
cp .env.example .env   # y rellena los valores (pídelos al equipo)
npm run dev
```

Comprueba que responde: <https://society-api-xi.vercel.app/api/v1/salud> → `{"ok":true}`.

| Script | Para qué |
|---|---|
| `npm run dev` | servidor local que se reinicia al guardar |
| `npm run typecheck` | comprueba los tipos sin generar nada |
| `npm run build` | compila a `dist/` |

## Base de datos (Prisma + Supabase)

Prisma 7 sobre el Postgres de Supabase. Se usan dos conexiones:

| Variable | Conexión | La usa |
|---|---|---|
| `DATABASE_URL` | transaction pooler (puerto 6543, `?pgbouncer=true`) | la API en marcha ([src/db/prisma.ts](src/db/prisma.ts)) |
| `DIRECT_URL` | session pooler (puerto 5432) | el CLI de Prisma para las migraciones ([prisma.config.ts](prisma.config.ts)) |

| Archivo | Para qué |
|---|---|
| [prisma/schema.prisma](prisma/schema.prisma) | las 17 tablas, sus relaciones y los estados como `enum` (Postgres no deja guardar un estado que no existe). Nombres en castellano `snake_case` (D-21), según el diccionario de datos |
| `prisma/migrations/` | el SQL de cada cambio. Se sube a git y no se edita a mano una vez aplicado |
| `src/generated/prisma/` | cliente generado por `prisma generate`. No se sube a git |

**Storage:** las fotos van a tres buckets privados (`recursos`, `referencias` y `generadas`). Se crean una vez ejecutando [prisma/sql/crear-buckets.sql](prisma/sql/crear-buckets.sql) en Supabase → SQL Editor. La API usa la clave secreta, que puede crear URL firmadas de subida y de lectura; los clientes nunca leen un bucket directamente.

Todas las tablas llevan RLS activado y sin políticas: así no se pueden leer con la clave pública de Supabase. Prisma entra con el usuario `postgres`, que se salta RLS.

| Comando | Para qué |
|---|---|
| `npm run db:migrar` | aplica en Supabase las migraciones pendientes |
| `npm run db:comprobar` | comprueba que la API lee la tabla `restaurante` |
| `npx prisma migrate dev --name <nombre>` | tras cambiar el schema, crea una migración nueva y la aplica |
| `npx prisma db seed` | carga los datos de la demo: el catálogo de referencias estéticas (sube a Storage las imágenes de [prisma/catalogo/](prisma/catalogo/) que aparecen en `referencias.json`) y el local ficticio «Bar El Boquerón Dorado» (D-37) con su usuario, ficha, análisis y 3 oportunidades. El usuario sale de `SEED_DEMO_EMAIL` y `SEED_DEMO_PASSWORD`. Se puede repetir |
| `npx prisma studio` | ver y editar los datos en el navegador |

**No usar `npx prisma migrate reset` contra Supabase:** borra todas las tablas y sus datos, y con ellas lo que no está en las migraciones (el aviso y el barrido de `activar-trabajos.sql`). Para dejar la demo lista basta con `npm run db:migrar` y `npx prisma db seed`.

## Despliegue en Vercel

1. En Vercel, **Add New → Project** e importar el repositorio `Society-TypeScript`.
2. **Root Directory:** `api`. Vercel detecta Express solo; no hace falta `vercel.json`.
3. En **Environment Variables**, añadir las mismas variables que `.env.example` con sus valores.
4. Desplegar y comprobar `https://<proyecto>.vercel.app/api/v1/salud`.

El panel web (`web/`) es otro proyecto de Vercel distinto sobre el mismo repositorio, con raíz en `web`.

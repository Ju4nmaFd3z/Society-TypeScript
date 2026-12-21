# Society – web

Frontend de Society construido con Angular 19 y componentes standalone.

Está separado del backend y se despliega de forma independiente

## Requisitos

- Node.js LTS (se recomienda instalarlo con nvm)
- Angular CLI 19:

      npm install -g @angular/cli@19

## Arrancar en local

Desde la raíz del repositorio:

    cd web
    npm install
    npm start

La aplicación queda disponible en http://localhost:4200.

## Build de producción

    npm run build

El resultado se genera en `web/dist/web/browser`.

## Estilos

El panel usa Tailwind CSS y sigue el diseño de Society para Android. El fondo es grafito, las acciones principales son azules y el amarillo se reserva para destacar el registro, la valoración y el paso actual.

- El tema está en `src/styles.css`. Los componentes de `shared/ui` mantienen sus nombres por compatibilidad y muestran superficies opacas.
- Las escenas de `public/escenas` son ilustraciones de interfaz. Las fotos reales de cada local siguen llegando desde la API.
- En escritorio, la navegación está a la izquierda. Hasta 900 px se coloca sobre el contenido y se reparte en dos filas en pantallas estrechas.
- Las fuentes Nunito y DynaPuff se instalan con npm (`@fontsource-variable`), sin servicios externos.


## Componentes reutilizables

Están en `src/app/shared/ui`, uno por carpeta: botón (`app-boton`, primario y secundario), campo con etiqueta, casilla, chip, etiquetas de origen, confianza y estado, tarjeta y los estados cargando, vacío y error (con «Reintentar»). Reciben sus datos con `@Input` y avisan con `@Output`. El campo y la casilla reciben su `FormControl` en la entrada `control`.

La página `/catalogo` los muestra todos. Es pública y solo sirve para desarrollo y revisión. Los valores salen de `docs/diseno/sistema-de-diseno.md` del repositorio Society.

## Rutas y sesión

Las rutas están en `src/app/app.routes.ts` y todas son lazy. Las rutas que usan `paginaVacia` muestran una portada provisional.

| Rutas | Quién entra |
| --- | --- |
| `/acceso` | Solo quien no tiene sesión (`sinSesion`) |
| `/alta/buscar`, `/alta/manual`, `/alta/analisis/:id`, `/ficha`, `/perfil` | Con sesión (`conSesion`) |
| `/resumen`, `/crear/idea\|estetica\|fotos`, `/contenido`, `/contenido/:id`, `/contenido/:id/publicar`, `/oportunidades`, `/oportunidades/:id`, `/calendario` | Con sesión y el alta del local completada (`altaCompletada`) |
| `/catalogo` | Cualquiera |

La sesión la lleva `SesionService` (`core/sesion/sesion.service.ts`), con la API real:

- `/acceso` crea la cuenta o inicia sesión con `AuthApi` (`POST /auth/registro` y `POST /auth/acceso`) y guarda la sesión completa en `localStorage` (clave `society.sesion`): `accessToken`, `refreshToken` y la hora a la que caduca el `accessToken`. La sesión sigue al recargar la página. Cerrar sesión borra todo.
- `authInterceptor` (`core/api/auth.interceptor.ts`) añade `Authorization: Bearer <accessToken>` a las peticiones de la API (no a `/datos/*.json` ni a `/auth/*`). Si la API responde 401, pide una sesión nueva con `POST /auth/refresco` (`SesionService.renovar()`) y repite la petición **una vez**. Si no se puede renovar, borra la sesión y vuelve a `/acceso`. Si varias peticiones fallan a la vez, la sesión se renueva una sola vez, porque cada renovación da un `refreshToken` nuevo.
- `errorInterceptor` (`core/api/error.interceptor.ts`) convierte los errores de la API en `ErrorSociety`, con su `code` (`CREDENCIALES_INCORRECTAS`, `DUPLICADO`, `SIN_RED`…).
- Los guards (`core/sesion/guards.ts`) preguntan a `GET /restaurantes/mio` (`RestauranteApi`) si el alta está completada. Si el `accessToken` ha caducado, el interceptor lo renueva sin que el guard lo note; si la renovación falla, cierran la sesión y vuelven a `/acceso`.

## Alta del local y análisis (S03)

El alta usa la API real (`features/alta/alta.service.ts`):

- Buscar: `GET /places/search` con el texto y, para «Ver más», el `pageToken`.
- Crear: `POST /restaurantes` y, con el local creado, `POST /restaurantes/{id}/analisis`. Si el local ya existe (409) avisa de que ya está dado de alta.

Después se va a `/alta/analisis/:id` (S03 «Estudiando tu local»):

- `AnalisisStore` (`features/analisis/analisis.store.ts`) pregunta a `GET /analisis/{id}` cada 3 s y para cuando el análisis termina (COMPLETADO, PARCIAL, ERROR o CANCELADO). Lo da el propio componente, así cada pantalla empieza de cero.
- Se ve la lista de pasos, el «3 de 5» y «Quedan unos N min». Mientras corre, el navegador avisa antes de cerrar la pestaña.
- Cancelar pide confirmación y llama a `POST /analisis/{id}/cancelar`.
- Si se para (error o cancelado), solo se ven los pasos que terminaron. «Reanudar análisis» pide el local a `GET /restaurantes/mio`, lanza otro análisis y sigue ese.
- Con COMPLETADO o PARCIAL pasa a `/ficha`. La ficha sigue siendo simulada hasta su issue.

Los tipos de la API salen del contrato (`core/api/contrato.d.ts`). Si cambia `contrato/openapi.yaml`, se regeneran con `npm run tipos`.

En local, `npm start` arranca con `proxy.conf.json`, que reenvía `/api` a la API desplegada en Vercel.

## Tests

    npm test

Los tests de Karma necesitan un Chrome. En un entorno sin interfaz (CI, contenedor) hay que lanzar Chrome sin sandbox con una configuración de Karma propia.

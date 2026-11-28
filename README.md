# Society-TypeScript

Parte de Society desarrollada en TypeScript.

Forma parte del proyecto Society. La documentación de producto, diseño y marca está en el repositorio general: [Society](https://github.com/Ju4nmaFd3z/Society).

## Estado

Repositorio en desarrollo. Contiene tres partes:
 
- [`api/`](api/): backend compartido con Express 5, TypeScript y Prisma sobre Supabase. Lo usan la app Android y el panel web, y también alojará el worker de trabajos largos (todavía por hacer). Hoy tiene las rutas, controladores y servicios base, el formato de error común, la primera migración (`perfil_usuario` y `restaurante`), `/api/v1/salud` desplegado en Vercel y el registro de cuentas con Supabase Auth (`POST /api/v1/auth/registro`). Cómo arrancarla y desplegarla: [api/README.md](api/README.md).
  
- [`web/`](web/): panel Angular 19 con Tailwind CSS. Hoy tiene el proyecto creado, el tema de cristal y el layout del panel con páginas vacías; las vistas reales llegan en sprints posteriores. Cómo arrancarlo: [web/README.md](web/README.md).
  
- [`contrato/`](contrato/): `openapi.yaml`, el contrato de la API. Hoy (v0.3.0) documenta `/salud`, `/auth` (registro, acceso y refresco), `/restaurantes` (alta y consulta del local), `/analisis` y las rutas de Places (`/places/search` y `/places/photo`). El resto se añade a medida que se programa cada parte, hasta completarlo en el sprint 5. Cualquier cambio en la API se hace antes aquí, en una pull request revisada por Android y Angular.
Para arrancar en local hace falta Node.js (24 o superior para `api/`). Cada parte se arranca desde su carpeta:
 
    cd api
    npm install
    cp .env.example .env   # y rellena los valores (pídelos al equipo)
    npm run dev            # http://localhost:3000/api/v1/salud
 
    cd web
    npm install
    npm start              # http://localhost:4200
 
La arquitectura (clientes, backend, datos y despliegue) está en [Society/docs/arquitectura](https://github.com/Ju4nmaFd3z/Society/tree/main/docs/arquitectura).

## Convenciones

Commits, ramas y estilo de documentación siguen la [guía de estilo](https://github.com/Ju4nmaFd3z/Society/blob/main/docs/guia-de-estilo.md) del proyecto.

## Licencia

Copyright (C) 2026 Juanma Fernández, Víctor Pagola y Pablo Jiménez.

Este repositorio se publica con la licencia [GNU AGPL v3.0](LICENSE) (`AGPL-3.0-only`). Si ofreces una versión modificada de la API o del panel como servicio en red, tienes que publicar su código con la misma licencia. Ver la decisión [0009](https://github.com/Ju4nmaFd3z/Society/blob/main/docs/decisiones/0009-licencia-de-los-repositorios.md).

El nombre Society, el logotipo y la mascota no entran en esta licencia.

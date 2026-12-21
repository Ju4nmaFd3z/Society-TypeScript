import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { PanelLayoutComponent } from './core/layout/panel-layout/panel-layout.component';
import { altaCompletada, conSesion, sinSesion } from './core/sesion/guards';
import { CrearContenidoStore } from './features/crear-contenido/crear-contenido.store';

// Carga la página vacía solo cuando se entra en la ruta (lazy)
const paginaVacia = () =>
  import('./core/layout/pagina-vacia/pagina-vacia.component').then((m) => m.PaginaVaciaComponent);

export const routes: Routes = [
  // Pantalla de acceso, fuera del panel
  {
    path: 'acceso',
    canActivate: [sinSesion],
    loadComponent: () => import('./features/acceso/acceso.component').then((m) => m.AccesoComponent),
  },

  // Catálogo de componentes, público y solo para revisar el diseño
  {
    path: 'catalogo',
    loadComponent: () => import('./features/catalogo/catalogo.component').then((m) => m.CatalogoComponent),
  },

  // Panel con barra lateral: todo lo de dentro pide sesión
  {
    path: '',
    component: PanelLayoutComponent,
    canActivate: [conSesion],
    children: [
      { path: '', redirectTo: 'resumen', pathMatch: 'full' },

      // Con sesión, aunque el local no esté dado de alta
      { path: 'alta/buscar', loadComponent: () => import('./features/alta/buscar/buscar.component').then((m) => m.BuscarComponent), data: { titulo: 'Alta · Buscar tu local' } },
      { path: 'alta/manual', loadComponent: () => import('./features/alta/manual/manual.component').then((m) => m.ManualComponent), data: { titulo: 'Alta · Añadir a mano' } },
      { path: 'alta/analisis/:id', loadComponent: () => import('./features/analisis/analisis.component').then((m) => m.AnalisisComponent), data: { titulo: 'Alta · Análisis' } },
      { path: 'ficha', loadComponent: () => import('./features/ficha/ficha.component').then((m) => m.FichaComponent), data: { titulo: 'Alta / Ficha' } },
      { path: 'perfil', loadComponent: paginaVacia, data: { titulo: 'Perfil' } },

      // Solo con el local dado de alta
      {
        path: 'resumen',
        canActivate: [altaCompletada],
        loadComponent: () => import('./features/resumen/resumen.component').then((m) => m.ResumenComponent),
        data: { titulo: 'Resumen' },
      },
      {
        path: 'crear',
        canActivate: [altaCompletada],
        providers: [CrearContenidoStore],
        children: [
          { path: '', redirectTo: 'idea', pathMatch: 'full' },
          {
            path: 'idea',
            loadComponent: () =>
              import('./features/crear-contenido/idea/idea.component').then((m) => m.IdeaComponent),
            data: { titulo: 'Crear · Idea' },
          },
          {
            path: 'estetica',
            loadComponent: () =>
              import('./features/crear-contenido/estetica/estetica.component').then(
                (m) => m.EsteticaComponent,
              ),
            data: { titulo: 'Crear · Estética' },
          },
          {
            path: 'fotos',
            canActivate: [
              () => {
                const { formato, tipo, referenciaId } = inject(CrearContenidoStore).borrador();
                const router = inject(Router);

                if (formato === null || tipo === null) return router.parseUrl('/crear/idea');
                if (referenciaId === null) return router.parseUrl('/crear/estetica');
                return true;
              },
            ],
            loadComponent: () =>
              import('./features/crear-contenido/fotos/fotos.component').then((m) => m.FotosComponent),
            data: { titulo: 'Crear · Fotos' },
          },
        ],
      },
      { path: 'contenido', canActivate: [altaCompletada], loadComponent: paginaVacia, data: { titulo: 'Contenido' } },
      {
        path: 'contenido/:id',
        canActivate: [altaCompletada],
        loadComponent: () =>
          import('./features/contenido-creado/contenido-creado.component').then((m) => m.ContenidoCreadoComponent),
        data: { titulo: 'Contenido creado' },
      },
      { path: 'contenido/:id/publicar', canActivate: [altaCompletada], loadComponent: paginaVacia, data: { titulo: 'Publicar' } },
      { path: 'oportunidades', canActivate: [altaCompletada], loadComponent: paginaVacia, data: { titulo: 'Oportunidades' } },
      { path: 'oportunidades/:id', canActivate: [altaCompletada], loadComponent: paginaVacia, data: { titulo: 'Oportunidad' } },
      { path: 'calendario', canActivate: [altaCompletada], loadComponent: paginaVacia, data: { titulo: 'Calendario' } },
    ],
  },

  // Cualquier otra dirección vuelve al inicio
  { path: '**', redirectTo: '' },
];

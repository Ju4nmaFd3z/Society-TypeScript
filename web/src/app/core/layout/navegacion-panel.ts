/** Un elemento de la barra lateral del panel. */
export interface ElementoNavegacion {
  etiqueta: string;
  ruta: string;
  icono: string;
}

/** Destinos existentes del panel. El perfil se abre desde la cuenta. */
export const NAVEGACION_PANEL: readonly ElementoNavegacion[] = [
  { etiqueta: 'Inicio', ruta: 'resumen', icono: 'M3 10 12 3l9 7v9q0 2-2 2h-4v-7H9v7H5q-2 0-2-2Z' },
  { etiqueta: 'Calendario', ruta: 'calendario', icono: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4M8 14h1m3 0h1m3 0h1M8 17h1' },
  { etiqueta: 'Crear', ruta: 'crear', icono: 'M4 12h16M12 4v16' },
  { etiqueta: 'Contenido', ruta: 'contenido', icono: 'M12 2 2 7l10 5 10-5ZM2 12l10 5 10-5M2 17l10 5 10-5' },
  { etiqueta: 'Oportunidades', ruta: 'oportunidades', icono: 'M8 17h8m-7 4h6M8 14C0 7 8 2 12 2s12 5 4 12' },
  { etiqueta: 'Mi local', ruta: 'ficha', icono: 'M4 11v10h16V11M5 3h14l3 6q-2 5-5 1-3 4-5 0-3 4-5 0-3 4-5-1ZM10 21v-6h4v6' },
];

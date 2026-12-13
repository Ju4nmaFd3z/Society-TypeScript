import type { components } from './contrato';
import { ErrorSociety } from './error-society';

type Pieza = components['schemas']['Pieza'];
type Diapositiva = components['schemas']['Diapositiva'];
type PiezaNueva = components['schemas']['PiezaNuevaPeticion'];

// Simulación de GET /piezas/{id} y de regenerar una diapositiva mientras la API no los tenga
// (SOCIETY-94 para ver la pieza; SOCIETY-86 y SOCIETY-87 para generarla). Se borra al tenerlos.

const SEGUNDOS_POR_DIAPOSITIVA = 4;
const MAX_CAMBIOS = 3;

interface PiezaEnMemoria {
  datos: PiezaNueva;
  creadaEn: number;
  cambios: number[];
  regeneradaEn: number[];
}

const piezas = new Map<string, PiezaEnMemoria>();

export function recordarPiezaSimulada(id: string, datos: PiezaNueva): void {
  const total = datos.recursoIds.length;
  piezas.set(id, { datos, creadaEn: Date.now(), cambios: Array(total).fill(0), regeneradaEn: Array(total).fill(0) });
}

export function obtenerPiezaSimulada(id: string): Pieza {
  const pieza = buscar(id);
  const total = pieza.cambios.length;
  const segundos = (Date.now() - pieza.creadaEn) / 1000;
  const generadas = Math.min(total, Math.floor(segundos / SEGUNDOS_POR_DIAPOSITIVA));
  const diapositivas = pieza.cambios.map((_, i) => diapositiva(pieza, i, generadas));
  const generando = generadas < total;

  return {
    id,
    restauranteId: '',
    formato: pieza.datos.formato,
    idea: pieza.datos.idea,
    tipo: pieza.datos.tipo,
    referenciaId: pieza.datos.referenciaId,
    estado: generando ? 'GENERANDO' : 'LISTA',
    tiempoRestanteSeg: generando ? Math.ceil((total - generadas) * SEGUNDOS_POR_DIAPOSITIVA - (segundos % SEGUNDOS_POR_DIAPOSITIVA)) : undefined,
    diapositivas,
    pie: generando ? undefined : pieza.datos.idea,
    hashtags: [],
    etiquetaIa: true,
    creadaEn: new Date(pieza.creadaEn).toISOString(),
  };
}

export function regenerarDiapositivaSimulada(id: string, posicion: number): Diapositiva {
  const pieza = buscar(id);
  const i = posicion - 1;
  if (pieza.cambios[i] >= MAX_CAMBIOS) {
    throw new ErrorSociety(429, 'LIMITE_ALCANZADO', 'La diapositiva ya lleva 3 cambios.', false);
  }
  pieza.cambios[i]++;
  pieza.regeneradaEn[i] = Date.now();
  return diapositiva(pieza, i, pieza.cambios.length);
}

function buscar(id: string): PiezaEnMemoria {
  const pieza = piezas.get(id);
  // Al recargar la página se pierde la memoria, como pasaría con una pieza que no es tuya
  if (!pieza) throw new ErrorSociety(404, 'NO_ENCONTRADO', 'Pieza no encontrada.', false);
  return pieza;
}

function diapositiva(pieza: PiezaEnMemoria, i: number, generadas: number): Diapositiva {
  const posicion = i + 1;
  const regenerando = Date.now() - pieza.regeneradaEn[i] < SEGUNDOS_POR_DIAPOSITIVA * 1000;
  const base = { posicion, regeneracionesUsadas: pieza.cambios[i] };

  if (i > generadas) return { ...base, estado: 'PENDIENTE' };
  if (i === generadas || regenerando) return { ...base, estado: 'GENERANDO' };
  return {
    ...base,
    estado: 'GENERADA',
    funcion: posicion === 1 ? 'Portada' : `Diapositiva ${posicion}`,
    texto: pieza.datos.idea,
    imagenUrl: imagen(posicion, pieza.cambios[i], pieza.datos.formato),
  };
}

// Un SVG en vez de una foto, para que se vea que la imagen no es de la IA
function imagen(posicion: number, version: number, formato: PiezaNueva['formato']): string {
  const alto = formato === 'HISTORIA' ? 1920 : 1350;
  const tono = (posicion * 70 + version * 40) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 ${alto}">
    <rect width="1080" height="${alto}" fill="hsl(${tono} 60% 75%)"/>
    <text x="540" y="${alto / 2}" font-family="sans-serif" font-size="80" text-anchor="middle">Diapositiva ${posicion}</text>
    <text x="540" y="${alto / 2 + 100}" font-family="sans-serif" font-size="48" text-anchor="middle">Simulada · versión ${version + 1}</text>
  </svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { API_URL } from '../../core/api/api.config';
import { ErrorSociety } from '../../core/api/error-society';

export interface Atribucion {
  nombre: string;
  uri?: string;
}

// name es una referencia de Google, no una URL: la URL se pide aparte a /places/photo
export interface FotoLugar {
  name: string;
  atribuciones: Atribucion[];
}

export interface LugarRespuesta {
  placeId: string;
  nombre: string;
  direccion?: string;
  valoracion?: number;
  numResenas?: number;
  fotos?: FotoLugar[];
}

// Cada foto es una llamada más a Google (y se paga): con 3 por local basta para reconocerlo
const FOTOS_POR_LOCAL = 3;
const ANCHO_DE_FOTO = 400;

export interface BusquedaRespuesta {
  resultados: LugarRespuesta[];
  nextPageToken?: string;
}

export type TipoLocal = 'RESTAURANTE' | 'BAR' | 'CAFETERIA' | 'OTRO';

export interface AltaGooglePeticion {
  origen: 'GOOGLE';
  googlePlaceId: string;
  declaraGestor: true;
}

export interface AltaManualPeticion {
  origen: 'MANUAL';
  nombre: string;
  direccion: string;
  municipio: string;
  tipo: TipoLocal;
  web?: string;
  instagram?: string;
  declaraGestor: true;
}

// En «creado», id es el del análisis que se acaba de lanzar (la pantalla S03 lo necesita)
export type ResultadoAlta = { tipo: 'creado'; id: string } | { tipo: 'duplicado' } | { tipo: 'error' };

// Alta del local con la API real: buscar en Google, crear el local y lanzar su análisis
@Injectable({ providedIn: 'root' })
export class AltaService {
  constructor(private http: HttpClient) {}

  buscar(texto: string, pageToken?: string): Observable<BusquedaRespuesta> {
    const params: Record<string, string> = { q: texto };
    if (pageToken) {
      params['pageToken'] = pageToken;
    }

    return this.http.get<BusquedaRespuesta>(`${API_URL}/places/search`, { params }).pipe(map(conTresFotos));
  }

  // La URL de una foto para pintarla en un <img>. Caduca, así que no se guarda.
  urlDeFoto(name: string): Observable<string> {
    const params = { name, maxWidthPx: ANCHO_DE_FOTO };
    return this.http
      .get<{ photoUri: string }>(`${API_URL}/places/photo`, { params })
      .pipe(map((respuesta) => respuesta.photoUri));
  }

  // Crea el local y, justo después, lanza su análisis. Devuelve el id del análisis.
  crear(peticion: AltaGooglePeticion | AltaManualPeticion): Observable<ResultadoAlta> {
    return this.http.post<{ id: string }>(`${API_URL}/restaurantes`, peticion).pipe(
      switchMap((local) => this.lanzarAnalisis(local.id)),
      map((analisis): ResultadoAlta => ({ tipo: 'creado', id: analisis.analisisId })),
      catchError((error: unknown) => of(resultadoDelError(error))),
    );
  }

  private lanzarAnalisis(restauranteId: string): Observable<{ analisisId: string }> {
    return this.http.post<{ analisisId: string }>(`${API_URL}/restaurantes/${restauranteId}/analisis`, {});
  }
}

// La API manda hasta 5 fotos por local; la tarjeta solo enseña las 3 primeras
function conTresFotos(respuesta: BusquedaRespuesta): BusquedaRespuesta {
  const resultados = respuesta.resultados.map((lugar) => ({ ...lugar, fotos: lugar.fotos?.slice(0, FOTOS_POR_LOCAL) }));
  return { ...respuesta, resultados };
}

// 409: el usuario ya tiene un local (D-13) o ese local de Google ya está dado de alta
function resultadoDelError(error: unknown): ResultadoAlta {
  if (error instanceof ErrorSociety && error.status === 409) {
    return { tipo: 'duplicado' };
  }
  return { tipo: 'error' };
}

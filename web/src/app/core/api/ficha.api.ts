import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import { components } from './contrato';

export type Ficha = components['schemas']['Ficha'];
export type CambioFicha = components['schemas']['CambioFichaPeticion'];
export type ResumenGoogle = components['schemas']['ResumenGoogle'];
export type Origen = components['schemas']['Origen'];

// Llamadas a la ficha del local (S04)
@Injectable({ providedIn: 'root' })
export class FichaApi {
  constructor(private http: HttpClient) {}

  obtener(restauranteId: string): Observable<Ficha> {
    return this.http.get<Ficha>(`${API_URL}/restaurantes/${restauranteId}/ficha`);
  }

  // Manda la versión que se ve en pantalla y solo lo que cambia.
  // Devuelve la ficha como ha quedado. Si la versión ya no es la guardada: 409.
  cambiar(restauranteId: string, cambio: CambioFicha): Observable<Ficha> {
    return this.http.patch<Ficha>(`${API_URL}/restaurantes/${restauranteId}/ficha`, cambio);
  }

  // Va aparte de la ficha porque la valoración y las reseñas no se guardan (D-06)
  resumenGoogle(restauranteId: string): Observable<ResumenGoogle> {
    return this.http.get<ResumenGoogle>(`${API_URL}/restaurantes/${restauranteId}/resumen-google`);
  }
}

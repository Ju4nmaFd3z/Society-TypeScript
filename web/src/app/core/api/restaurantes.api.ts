import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import { components } from './contrato';

type MiRestaurante = components['schemas']['MiRestaurante'];

const URL_RES = `${API_URL}/restaurantes`;

@Injectable({ providedIn: 'root' })
export class RestauranteApi {
  constructor(private http: HttpClient) {}

  mio(): Observable<MiRestaurante> {
    return this.http.get<MiRestaurante>(`${URL_RES}/mio`);
  }
}

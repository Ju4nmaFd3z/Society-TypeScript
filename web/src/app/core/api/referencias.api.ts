import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import type { components } from './contrato';

export type ReferenciaEstetica = components['schemas']['ReferenciaEstetica'];

@Injectable({ providedIn: 'root' })
export class ReferenciasApi {
  constructor(private http: HttpClient) {}

  listar(): Observable<ReferenciaEstetica[]> {
    return this.http.get<ReferenciaEstetica[]>(`${API_URL}/referencias-esteticas`);
  }
}

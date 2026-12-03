import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from './api.config';
import { components } from './contrato';

type Sesion = components['schemas']['Sesion'];
type RegistroPeticion = components['schemas']['RegistroPeticion'];
type AccesoPeticion = components['schemas']['AccesoPeticion'];
type RefrescoPeticion = components['schemas']['RefrescoPeticion'];

// Versión de los términos que acepta el usuario al crear la cuenta (la misma que Android)
const TERMINOS_VERSION = '1.0';

const URL_AUTH = `${API_URL}/auth`;

@Injectable({ providedIn: 'root' })
export class AuthApi {
  constructor(private http: HttpClient) {}

  registro(email: string, contrasena: string): Observable<Sesion> {
    const peticion: RegistroPeticion = { email, contrasena, terminosVersion: TERMINOS_VERSION };
    return this.http.post<Sesion>(`${URL_AUTH}/registro`, peticion);
  }

  acceso(email: string, contrasena: string): Observable<Sesion> {
    const peticion: AccesoPeticion = { email, contrasena };
    return this.http.post<Sesion>(`${URL_AUTH}/acceso`, peticion);
  }

  refresco(refreshToken: string): Observable<Sesion> {
    const peticion: RefrescoPeticion = { refreshToken };
    return this.http.post<Sesion>(`${URL_AUTH}/refresco`, peticion);
  }
}

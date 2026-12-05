import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { SesionService } from '../sesion/sesion.service';
import { API_URL } from './api.config';

// Copia de la petición con el accessToken (las peticiones no se pueden modificar, se clonan)
function conToken(req: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

// El token solo va en las peticiones a nuestra API, nunca a webs de terceros (como las fotos de Google).
// Las de /auth/ tampoco lo llevan: ahí un 401 significa «contraseña incorrecta» o
// «refreshToken caducado», no «renueva la sesión».
function necesitaToken(req: HttpRequest<unknown>): boolean {
  const esDeLaApi = req.url.startsWith(API_URL);
  const esDeAuth = req.url.startsWith(`${API_URL}/auth/`);
  return esDeLaApi && !esDeAuth;
}

// 401 en una petición con token: el accessToken ha caducado
function esSesionCaducada(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 401;
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const sesion = inject(SesionService);
  const router = inject(Router);

  const token = sesion.token();
  if (!necesitaToken(req) || token === null) {
    return next(req);
  }

  // Se renueva la sesión y la petición se repite UNA vez con el token nuevo.
  // Si no se puede renovar, se borra la sesión y se vuelve a entrar.
  const renovarYRepetir = (error: unknown) =>
    from(sesion.renovar()).pipe(
      switchMap((renovada) => {
        const tokenNuevo = sesion.token();
        if (renovada && tokenNuevo !== null) {
          return next(conToken(req, tokenNuevo));
        }
        sesion.cerrarSesion();
        router.navigateByUrl('/acceso');
        return throwError(() => error);
      }),
    );

  return next(conToken(req, token)).pipe(
    catchError((error: unknown) => {
      if (esSesionCaducada(error)) {
        return renovarYRepetir(error);
      }
      return throwError(() => error);
    }),
  );
};

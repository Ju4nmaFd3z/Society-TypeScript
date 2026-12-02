import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { SesionService } from '../sesion/sesion.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(SesionService).token();
  
  if (token) {
    const reqConToken = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
    return next(reqConToken);
  } else {
    return next(req);
  }
};
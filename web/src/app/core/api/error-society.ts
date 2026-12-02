// define cómo es un error de la API dentro del panel
// Lista de errores que se usa dentro de la aPI
export type CodigoError =
  | 'SESION_CADUCADA'
  | 'CREDENCIALES_INCORRECTAS'
  | 'NO_ENCONTRADO'
  | 'DUPLICADO'
  | 'VALIDACION'
  | 'LIMITE_ALCANZADO'
  | 'PROVEEDOR_NO_DISPONIBLE'
  | 'MODERACION'
  | 'INTERNO'
  | 'SIN_RED';

// Error de una llamada a la API ya traducido; los stores deciden el mensaje por code
export class ErrorSociety extends Error {
  constructor(
    public readonly status: number,
    public readonly code: CodigoError,
    message: string,
    public readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ErrorSociety';
  }
}

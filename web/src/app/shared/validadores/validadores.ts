import { ValidatorFn } from '@angular/forms';

// Mide sin los espacios de los extremos para que no cuenten en los límites
export function textoRecortado(min: number, max: number): ValidatorFn {
  return (control) => {
    const longitud = String(control.value ?? '').trim().length;
    if (longitud === 0 && min > 0) return { vacio: true };
    if (longitud < min) return { corto: true };
    if (longitud > max) return { largo: true };
    return null;
  };
}

// En el grupo porque si la casilla es obligatoria o no depende del contexto, como el modo de acceso
export function casillaMarcada(campo: string, obligatoria = () => true): ValidatorFn {
  return (grupo) => (obligatoria() && !grupo.get(campo)?.value ? { casillaSinMarcar: true } : null);
}

// La IA no inventa precios ni fechas: una oferta o un evento necesita al menos una condición
export const condicionesSegunTipo: ValidatorFn = (grupo) => {
  const tipo = grupo.get('tipo')?.value;
  if (tipo !== 'OFERTA' && tipo !== 'EVENTO') return null;

  const valores = Object.values<string>(grupo.get('condiciones')?.value ?? {}).map((valor) => valor.trim());
  if (valores.every((valor) => !valor)) return { sinCondiciones: true };
  if (valores.some((valor) => valor.length > 120)) return { condicionLarga: true };
  return null;
};

export function separarTonos(texto: string): string[] {
  return texto
    .split(',')
    .map((tono) => tono.trim())
    .filter((tono) => tono !== '');
}

export const tonosValidos: ValidatorFn = (control) => {
  const tonos = separarTonos(control.value ?? '');
  if (tonos.length === 0) return { sinTonos: true };
  if (tonos.length > 5) return { demasiados: true };
  if (tonos.some((tono) => tono.length > 20)) return { tonoLargo: true };
  return null;
};

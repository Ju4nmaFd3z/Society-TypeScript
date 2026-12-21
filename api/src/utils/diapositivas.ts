// Un carrusel tiene al menos 3 diapositivas. Si el dueño sube menos fotos, se vuelven a usar en orden
const MINIMO_CARRUSEL = 3;

export function numeroDeDiapositivas(formato: string, fotos: number): number {
    return formato === 'CARRUSEL' ? Math.max(fotos, MINIMO_CARRUSEL) : fotos;
}

// La foto (1, 2...) que lleva cada diapositiva: con 2 fotos y 3 diapositivas, la 1, la 2 y otra vez la 1
export function fotoDeLaDiapositiva(orden: number, fotos: number): number {
    return ((orden - 1) % fotos) + 1;
}

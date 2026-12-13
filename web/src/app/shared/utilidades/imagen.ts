export interface FotoPreparada {
  jpeg: Blob;
  ancho: number;
  alto: number;
  sha256: string;
}

// La API solo acepta JPEG para las fotos del local, así que PNG y el resto se convierten aquí
export async function prepararFoto(archivo: File): Promise<FotoPreparada> {
  const imagen = await createImageBitmap(archivo);
  const lienzo = new OffscreenCanvas(imagen.width, imagen.height);
  lienzo.getContext('2d')!.drawImage(imagen, 0, 0);
  const jpeg = await lienzo.convertToBlob({ type: 'image/jpeg', quality: 0.9 });

  // La huella deja a la API detectar que la foto ya estaba subida
  const huella = await crypto.subtle.digest('SHA-256', await jpeg.arrayBuffer());
  const sha256 = Array.from(new Uint8Array(huella), (byte) => byte.toString(16).padStart(2, '0')).join('');

  return { jpeg, ancho: imagen.width, alto: imagen.height, sha256 };
}

import { readFile, writeFile } from 'node:fs/promises';
import { generarImagen } from '../src/services/imagen.services.js';
import { componerDiapositiva } from '../src/utils/plantilla.js';

// Prueba Nano Banana 3 con una foto tuya, sin base de datos ni Storage.
// Uso: npm run imagen:probar -- ruta/a/foto.jpg "Texto de la diapositiva"
// Deja ia.jpg (con Nano Banana 3) y plantilla.jpg (sin IA) en la carpeta api.
const [foto, texto = 'Boquerones del día'] = process.argv.slice(2);
if (!foto) {
  console.error('Indica una foto: npm run imagen:probar -- foto.jpg "Texto"');
  process.exit(1);
}
if (!process.env.GEMINI_API_KEY) {
  console.error('Falta GEMINI_API_KEY en api/.env (ver .env.example)');
  process.exit(1);
}

const original = await readFile(foto);
const tipo = foto.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';

await writeFile('plantilla.jpg', await componerDiapositiva(original, texto, 'CARRUSEL'));
console.log('plantilla.jpg lista');

const inicio = Date.now();
const imagen = await generarImagen('Warm natural light, appetizing colours, clean framing.', original, tipo, []);
await writeFile('ia.jpg', await componerDiapositiva(imagen, texto, 'CARRUSEL'));
console.log(`ia.jpg lista en ${Math.round((Date.now() - inicio) / 1000)} s`);

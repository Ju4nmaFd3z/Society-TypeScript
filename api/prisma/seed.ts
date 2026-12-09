import { existsSync, readFileSync } from 'node:fs';
import { prisma } from '../src/db/prisma.js';
import { supabase } from '../src/db/supabase.js';

// Datos de prueba. Se ejecuta con: npx prisma db seed
// Se puede repetir: lo que ya está no se duplica.
//
// De momento carga el catálogo de referencias estéticas del equipo (SOCIETY-77).
// Más adelante irá aquí el local ficticio "Bar El Boquerón Dorado" (D-37).

interface ReferenciaCatalogo {
    archivo: string;
    titulo: string;
    etiquetas: string[];
}

const CARPETA = new URL('./catalogo/', import.meta.url);

// Sube cada imagen de prisma/catalogo/ al bucket referencias (catalogo/<archivo>)
// y guarda su fila sin local: así la ven todos los usuarios en S05 y S07.
async function cargarCatalogo() {
    const lista: ReferenciaCatalogo[] = JSON.parse(readFileSync(new URL('referencias.json', CARPETA), 'utf8'));

    for (const ref of lista) {
        const archivo = new URL(ref.archivo, CARPETA);
        if (!existsSync(archivo)) {
            console.warn(`Falta ${ref.archivo} en prisma/catalogo/: no se carga`);
            continue;
        }

        const ruta = `catalogo/${ref.archivo}`;
        const contentType = ref.archivo.endsWith('.png') ? 'image/png' : 'image/jpeg';
        const { error } = await supabase.storage
            .from('referencias')
            .upload(ruta, readFileSync(archivo), { contentType, upsert: true });
        if (error) {
            throw new Error(`No se ha podido subir ${ref.archivo}: ${error.message}`);
        }

        // upsert por ruta: si ya estaba, solo actualiza el título y las etiquetas
        await prisma.referencia_estetica.upsert({
            where: { ruta },
            create: { ruta, titulo: ref.titulo, etiquetas: ref.etiquetas },
            update: { titulo: ref.titulo, etiquetas: ref.etiquetas },
        });
        console.log(`Referencia del catálogo: ${ref.titulo}`);
    }
}

async function main() {
    await cargarCatalogo();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

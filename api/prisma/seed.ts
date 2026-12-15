import { existsSync, readFileSync } from 'node:fs';
import { prisma } from '../src/db/prisma.js';
import { supabase } from '../src/db/supabase.js';

// Datos de la demo. Se ejecuta con: npx prisma db seed
// Se puede repetir: lo que ya está se actualiza y no se duplica.
//
// 1. El catálogo de referencias estéticas del equipo (SOCIETY-77).
// 2. El local ficticio «Bar El Boquerón Dorado» (D-37) con su usuario, ficha,
//    análisis y oportunidades, para enseñar la app sin depender de un local real.

// ---------- 1. Catálogo de referencias ----------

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

// ---------- 2. El local ficticio de la demo ----------

// Los id son fijos para que, al repetir el seed, se actualicen las mismas filas
const ID_ANALISIS = '0d0b0e00-0000-4000-8000-000000000001';
const ID_OPORTUNIDADES = [
    '0d0b0e00-0000-4000-8000-000000000011',
    '0d0b0e00-0000-4000-8000-000000000012',
    '0d0b0e00-0000-4000-8000-000000000013',
];

// Busca el usuario de la demo en Supabase Auth y, si no existe, lo crea ya confirmado.
// La contraseña viene del .env: nunca se escribe en el código.
async function usuarioDemo(email: string, contrasena: string): Promise<string> {
    const { data, error } = await supabase.auth.admin.createUser({
        email,
        password: contrasena,
        email_confirm: true,
    });
    if (data.user) {
        console.log(`Usuario de la demo creado: ${email}`);
        return data.user.id;
    }

    // Si ya existía, se busca en la lista de usuarios (la demo tiene pocos)
    const { data: lista, error: errorLista } = await supabase.auth.admin.listUsers({ perPage: 1000 });
    const existente = lista?.users.find((u) => u.email === email);
    if (!existente) {
        throw new Error(`No se ha podido crear ni encontrar el usuario de la demo: ${error?.message ?? errorLista?.message}`);
    }
    console.log(`Usuario de la demo ya existía: ${email}`);
    return existente.id;
}

async function cargarLocalDemo() {
    const email = process.env.SEED_DEMO_EMAIL;
    const contrasena = process.env.SEED_DEMO_PASSWORD;
    if (!email || !contrasena) {
        console.warn('Faltan SEED_DEMO_EMAIL o SEED_DEMO_PASSWORD en el .env: no se carga el local de la demo');
        return;
    }

    const userId = await usuarioDemo(email, contrasena);

    await prisma.perfil_usuario.upsert({
        where: { id: userId },
        create: { id: userId, email, nombre: 'Demo Society', terminos_version: '2026-11', terminos_aceptados_en: new Date() },
        update: { email },
    });

    // El local, ya con el alta terminada: la app abre directamente la Home (S05)
    const datosLocal = {
        origen: 'MANUAL',
        nombre: 'Bar El Boquerón Dorado',
        tipo: 'BAR',
        direccion: 'Calle del Ejemplo, 1',
        municipio: 'Málaga',
        provincia: 'Málaga',
        alta_estado: 'COMPLETADA' as const,
        declara_gestor_en: new Date(),
    };
    const local = await prisma.restaurante.upsert({
        where: { owner_id: userId },
        create: { owner_id: userId, ...datosLocal },
        update: datosLocal,
    });

    // Su Instagram es la cuenta de pruebas del equipo, que es tester de la app de Meta
    await prisma.canal.upsert({
        where: { restaurante_id_tipo_valor: { restaurante_id: local.id, tipo: 'INSTAGRAM', valor: '@boqueron.dorado.demo' } },
        create: { restaurante_id: local.id, tipo: 'INSTAGRAM', valor: '@boqueron.dorado.demo', fuente: 'USUARIO' },
        update: {},
    });

    // La ficha de S04, como si el dueño ya la hubiera revisado
    const ficha = {
        descripcion_corta: 'Bar de tapas de toda la vida junto al mercado: pescaíto frito, guisos de cuchara y vermut de grifo.',
        tonos: ['Cercano', 'Tradicional', 'Divertido'],
        frase_ejemplo: '¡Hoy hay boquerones recién fritos! Te esperamos en la barra.',
        colores: [
            { nombre: 'Dorado', hex: '#E8B83A', origen: 'USUARIO', editado: false },
            { nombre: 'Azul mar', hex: '#1F4E79', origen: 'USUARIO', editado: false },
            { nombre: 'Blanco cal', hex: '#F7F4EC', origen: 'USUARIO', editado: false },
        ],
        tipografias: [],
        origen_por_campo: { descripcion_corta: 'USUARIO', tonos: 'USUARIO', frase_ejemplo: 'USUARIO', colores: 'USUARIO' },
    };
    await prisma.ficha_marca.upsert({
        where: { restaurante_id: local.id },
        create: { restaurante_id: local.id, ...ficha },
        update: ficha,
    });

    // Un análisis terminado con sus 5 pasos. Es un local dado de alta a mano: sin Google ni web.
    const ahora = new Date();
    await prisma.analisis.upsert({
        where: { id: ID_ANALISIS },
        create: { id: ID_ANALISIS, restaurante_id: local.id, estado: 'COMPLETADO', iniciado_en: ahora, terminado_en: ahora },
        update: { restaurante_id: local.id, estado: 'COMPLETADO' },
    });
    const pasos = [
        { orden: 1, fuente: 'GOOGLE_MAPS', estado: 'OMITIDO' as const, detalle: 'Local dado de alta a mano' },
        { orden: 2, fuente: 'WEB', estado: 'OMITIDO' as const, detalle: 'El local no tiene web' },
        { orden: 3, fuente: 'INSTAGRAM', estado: 'HECHO' as const, detalle: 'Perfil @boqueron.dorado.demo' },
        { orden: 4, fuente: 'COLORES', estado: 'HECHO' as const, detalle: 'Colores de la marca' },
        { orden: 5, fuente: 'FICHA_IA', estado: 'HECHO' as const, detalle: 'Ficha y oportunidades listas' },
    ];
    for (const paso of pasos) {
        await prisma.paso_analisis.upsert({
            where: { analisis_id_orden: { analisis_id: ID_ANALISIS, orden: paso.orden } },
            create: { analisis_id: ID_ANALISIS, ...paso, iniciado_en: ahora, terminado_en: ahora },
            update: { estado: paso.estado, detalle: paso.detalle },
        });
    }

    // Tres oportunidades para la Home (S05). Sin cifras inventadas (D-11):
    // solo citan los datos del alta, que es lo único que ha leído el análisis.
    const oportunidades = [
        {
            titulo: 'Los boquerones, protagonistas',
            categoria: 'PRODUCTO',
            motivo: 'Es el plato que da nombre al bar y el que más se pide en la barra.',
            confianza: 'ESTIMADO',
            senales: [{ texto: 'El nombre del local', fuente: 'DATOS_ALTA' }],
            piezas_sugeridas: [{ formato: 'CARRUSEL', idea: 'Del mercado a la sartén: así se fríen los boquerones', tipo: 'PLATO_ESTRELLA' }],
        },
        {
            titulo: 'Guisos de cuchara para el invierno',
            categoria: 'NOVEDAD',
            motivo: 'Llega el frío y la carta tiene platos de cuchara que todavía no se han enseñado.',
            confianza: 'HIPOTESIS',
            senales: [{ texto: 'La descripción del local', fuente: 'DATOS_ALTA' }],
            falta_confirmar: ['Qué guisos hay esta semana'],
            piezas_sugeridas: [{ formato: 'HISTORIA', idea: 'El guiso del día, recién salido del fuego', tipo: 'NOVEDAD' }],
        },
        {
            titulo: 'La hora del vermut',
            categoria: 'EXPERIENCIA',
            motivo: 'El vermut de grifo es una costumbre del barrio y atrae al público del mediodía.',
            confianza: 'HIPOTESIS',
            senales: [{ texto: 'La descripción del local', fuente: 'DATOS_ALTA' }],
            piezas_sugeridas: [{ formato: 'CARRUSEL', idea: 'Vermut, aceitunas y boquerones: el aperitivo del sábado', tipo: 'EVENTO' }],
        },
    ];
    for (let i = 0; i < oportunidades.length; i++) {
        const datos = { restaurante_id: local.id, analisis_id: ID_ANALISIS, ...oportunidades[i] };
        await prisma.oportunidad.upsert({
            where: { id: ID_OPORTUNIDADES[i] },
            create: { id: ID_OPORTUNIDADES[i], ...datos },
            update: datos,
        });
    }

    console.log(`Local de la demo listo: ${datosLocal.nombre} (${email})`);
}

async function main() {
    await cargarCatalogo();
    await cargarLocalDemo();
}

main()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());

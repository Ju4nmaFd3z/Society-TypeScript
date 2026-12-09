-- Crea los buckets privados de Supabase Storage (SOCIETY-77). Se ejecuta UNA vez en
-- Supabase → SQL Editor. Se puede volver a ejecutar sin problema.
--
-- No es una migración de Prisma porque el esquema storage solo existe en Supabase,
-- no en la base temporal que crea `prisma migrate dev`.
--
-- Son privados: nadie lee un archivo sin una URL firmada que da la API.
-- La API usa la clave secreta (service_role), que se salta las políticas de Storage.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
    -- Fotos del local (S08): JPEG o PNG de 10 MB como máximo
    ('recursos', 'recursos', false, 10485760, ARRAY['image/jpeg', 'image/png']),
    -- Referencias estéticas (S07): el catálogo del equipo y las que sube el usuario
    ('referencias', 'referencias', false, 10485760, ARRAY['image/jpeg', 'image/png']),
    -- Imágenes que genera la IA para las piezas (SOCIETY-87)
    ('generadas', 'generadas', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

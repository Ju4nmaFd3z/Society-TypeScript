-- SOCIETY-85: modelo completo. Escrita a mano, como las anteriores.
-- 1. Los estados pasan de texto a ENUM.
-- 2. Tablas nuevas: campana, cuenta_social y oauth_estado.
-- 3. Relaciones que faltaban: pieza → campana y trabajo_generacion → restaurante.

-- 1. Estados como ENUM ----------------------------------------------------

CREATE TYPE "estado_alta" AS ENUM ('CREADO', 'ANALIZANDO', 'PENDIENTE_CONFIRMAR', 'COMPLETADA');
CREATE TYPE "estado_analisis" AS ENUM ('EN_COLA', 'EN_CURSO', 'COMPLETADO', 'PARCIAL', 'ERROR', 'CANCELADO');
CREATE TYPE "estado_paso" AS ENUM ('PENDIENTE', 'EN_CURSO', 'HECHO', 'OMITIDO', 'ERROR');
CREATE TYPE "estado_trabajo" AS ENUM ('PENDIENTE', 'EN_CURSO', 'HECHO', 'ERROR', 'CANCELADO');
CREATE TYPE "estado_oportunidad" AS ENUM ('NUEVA', 'GUARDADA', 'DESCARTADA', 'CONVERTIDA');
CREATE TYPE "estado_pieza" AS ENUM ('BORRADOR', 'GENERANDO', 'LISTA', 'ERROR', 'APROBADA', 'PUBLICANDO', 'PUBLICADA', 'ERROR_PUBLICACION');
CREATE TYPE "estado_campana" AS ENUM ('BORRADOR', 'PLANIFICANDO', 'LISTA');
CREATE TYPE "estado_cuenta_social" AS ENUM ('CONECTADA', 'CADUCADA', 'REVOCADA');

-- Para cambiar el tipo de una columna con valor por defecto hay que quitarlo,
-- convertir los valores que ya hay (USING) y volver a ponerlo.
-- Si alguna fila tuviera un estado que no está en la lista, la migración falla y no cambia nada.

ALTER TABLE "restaurante" ALTER COLUMN "alta_estado" DROP DEFAULT;
ALTER TABLE "restaurante" ALTER COLUMN "alta_estado" TYPE "estado_alta" USING "alta_estado"::"estado_alta";
ALTER TABLE "restaurante" ALTER COLUMN "alta_estado" SET DEFAULT 'CREADO';

ALTER TABLE "analisis" ALTER COLUMN "estado" DROP DEFAULT;
ALTER TABLE "analisis" ALTER COLUMN "estado" TYPE "estado_analisis" USING "estado"::"estado_analisis";
ALTER TABLE "analisis" ALTER COLUMN "estado" SET DEFAULT 'EN_COLA';

ALTER TABLE "paso_analisis" ALTER COLUMN "estado" DROP DEFAULT;
ALTER TABLE "paso_analisis" ALTER COLUMN "estado" TYPE "estado_paso" USING "estado"::"estado_paso";
ALTER TABLE "paso_analisis" ALTER COLUMN "estado" SET DEFAULT 'PENDIENTE';

ALTER TABLE "trabajo" ALTER COLUMN "estado" DROP DEFAULT;
ALTER TABLE "trabajo" ALTER COLUMN "estado" TYPE "estado_trabajo" USING "estado"::"estado_trabajo";
ALTER TABLE "trabajo" ALTER COLUMN "estado" SET DEFAULT 'PENDIENTE';

ALTER TABLE "oportunidad" ALTER COLUMN "estado" DROP DEFAULT;
ALTER TABLE "oportunidad" ALTER COLUMN "estado" TYPE "estado_oportunidad" USING "estado"::"estado_oportunidad";
ALTER TABLE "oportunidad" ALTER COLUMN "estado" SET DEFAULT 'NUEVA';

ALTER TABLE "pieza" ALTER COLUMN "estado" DROP DEFAULT;
ALTER TABLE "pieza" ALTER COLUMN "estado" TYPE "estado_pieza" USING "estado"::"estado_pieza";
ALTER TABLE "pieza" ALTER COLUMN "estado" SET DEFAULT 'BORRADOR';

-- 2. Tablas nuevas -----------------------------------------------------------

CREATE TABLE "campana" (
    "id" UUID NOT NULL,
    "restaurante_id" UUID NOT NULL,
    "origen" TEXT NOT NULL,
    "oportunidad_id" UUID,
    "nombre" TEXT NOT NULL,
    "objetivo" TEXT,
    "estado" "estado_campana" NOT NULL DEFAULT 'BORRADOR',
    "idea_sugerida" JSONB,
    "piezas_sugeridas" JSONB NOT NULL DEFAULT '[]',
    "producto" TEXT,
    "mensaje" TEXT,
    "fecha_inicio" DATE,
    "fecha_fin" DATE,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "campana_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "cuenta_social" (
    "id" UUID NOT NULL,
    "restaurante_id" UUID NOT NULL,
    "ig_user_id" TEXT NOT NULL,
    "usuario" TEXT NOT NULL,
    "tipo_cuenta" TEXT NOT NULL,
    "token_cifrado" TEXT NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "estado" "estado_cuenta_social" NOT NULL DEFAULT 'CONECTADA',
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cuenta_social_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "oauth_estado" (
    "id" UUID NOT NULL,
    "state" TEXT NOT NULL,
    "restaurante_id" UUID NOT NULL,
    "cliente" TEXT NOT NULL,
    "retorno" TEXT NOT NULL,
    "pieza_id" UUID,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "usado_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_estado_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "campana_oportunidad_id_key" ON "campana"("oportunidad_id");
CREATE INDEX "campana_restaurante_id_creado_en_idx" ON "campana"("restaurante_id", "creado_en");
CREATE UNIQUE INDEX "cuenta_social_restaurante_id_key" ON "cuenta_social"("restaurante_id");
CREATE UNIQUE INDEX "cuenta_social_ig_user_id_key" ON "cuenta_social"("ig_user_id");
CREATE INDEX "cuenta_social_estado_expira_en_idx" ON "cuenta_social"("estado", "expira_en");
CREATE UNIQUE INDEX "oauth_estado_state_key" ON "oauth_estado"("state");
CREATE INDEX "oauth_estado_restaurante_id_idx" ON "oauth_estado"("restaurante_id");

ALTER TABLE "campana" ADD CONSTRAINT "campana_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "campana" ADD CONSTRAINT "campana_oportunidad_id_fkey" FOREIGN KEY ("oportunidad_id") REFERENCES "oportunidad"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "cuenta_social" ADD CONSTRAINT "cuenta_social_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "oauth_estado" ADD CONSTRAINT "oauth_estado_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Relaciones que faltaban ---------------------------------------------------

-- Una pieza puede ser de una campaña. Si se borra la campaña, la pieza se queda sin ella.
ALTER TABLE "pieza" ADD COLUMN "campana_id" UUID;
CREATE INDEX "pieza_campana_id_idx" ON "pieza"("campana_id");
ALTER TABLE "pieza" ADD CONSTRAINT "pieza_campana_id_fkey" FOREIGN KEY ("campana_id") REFERENCES "campana"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Cada llamada a la IA es de un local. Si quedara alguna fila de un local borrado, se quita
-- antes de crear la relación, porque si no la base de datos no la deja crear.
DELETE FROM "trabajo_generacion" WHERE "restaurante_id" NOT IN (SELECT "id" FROM "restaurante");
ALTER TABLE "trabajo_generacion" ADD CONSTRAINT "trabajo_generacion_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seguridad (añadido a mano): igual que el resto de tablas, RLS activado y sin
-- políticas, para que nadie las lea con la clave pública de Supabase.
ALTER TABLE "campana" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "cuenta_social" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "oauth_estado" ENABLE ROW LEVEL SECURITY;

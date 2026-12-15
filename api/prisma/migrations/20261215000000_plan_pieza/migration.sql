-- SOCIETY-86: lo que guarda el trabajo PLAN_PIEZA. Escrita a mano, como las anteriores.

-- Estado de cada diapositiva, el mismo que el contrato (Diapositiva.estado)
CREATE TYPE "estado_diapositiva" AS ENUM ('PENDIENTE', 'GENERANDO', 'GENERADA', 'ERROR');

-- Textos de cada diapositiva. Las que ya existen quedan PENDIENTE y sin textos
ALTER TABLE "diapositiva"
    ADD COLUMN "estado" "estado_diapositiva" NOT NULL DEFAULT 'PENDIENTE',
    ADD COLUMN "funcion" TEXT,
    ADD COLUMN "texto" TEXT,
    ADD COLUMN "prompt_imagen" TEXT;

-- Pie, hashtags y texto alternativo de la pieza
ALTER TABLE "pieza"
    ADD COLUMN "pie" TEXT,
    ADD COLUMN "hashtags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    ADD COLUMN "texto_alt" TEXT;

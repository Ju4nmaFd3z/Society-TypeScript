-- Datos de las fotos del local (SOCIETY-77). Los valores por defecto solo sirven
-- para las filas de prueba que ya hubiera; después se quitan.
ALTER TABLE "recurso" ADD COLUMN "mime" TEXT NOT NULL DEFAULT 'image/jpeg',
ADD COLUMN "ancho" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "alto" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "bytes" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "sha256" TEXT,
ADD COLUMN "procedencia" TEXT,
ADD COLUMN "naturaleza" TEXT NOT NULL DEFAULT 'REAL';

ALTER TABLE "recurso" ALTER COLUMN "mime" DROP DEFAULT,
ALTER COLUMN "ancho" DROP DEFAULT,
ALTER COLUMN "alto" DROP DEFAULT,
ALTER COLUMN "bytes" DROP DEFAULT;

-- Título y etiquetas de las referencias estéticas
ALTER TABLE "referencia_estetica" ADD COLUMN "titulo" TEXT NOT NULL DEFAULT '',
ADD COLUMN "etiquetas" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "referencia_estetica" ALTER COLUMN "titulo" DROP DEFAULT;

-- CreateIndex
CREATE UNIQUE INDEX "recurso_ruta_key" ON "recurso"("ruta");

-- CreateIndex
CREATE UNIQUE INDEX "recurso_restaurante_id_sha256_key" ON "recurso"("restaurante_id", "sha256");

-- CreateIndex
CREATE UNIQUE INDEX "referencia_estetica_ruta_key" ON "referencia_estetica"("ruta");

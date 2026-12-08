-- CreateTable
CREATE TABLE "recurso" (
    "id" UUID NOT NULL,
    "restaurante_id" UUID NOT NULL,
    "ruta" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recurso_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referencia_estetica" (
    "id" UUID NOT NULL,
    "restaurante_id" UUID,
    "ruta" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referencia_estetica_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pieza" (
    "id" UUID NOT NULL,
    "restaurante_id" UUID NOT NULL,
    "formato" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "idea" TEXT NOT NULL,
    "condiciones" JSONB,
    "referencia_id" UUID NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'BORRADOR',
    "trabajo_id" UUID,
    "derechos_aceptados_en" TIMESTAMPTZ(6) NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pieza_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pieza_recurso" (
    "pieza_id" UUID NOT NULL,
    "recurso_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,

    CONSTRAINT "pieza_recurso_pkey" PRIMARY KEY ("pieza_id","recurso_id")
);

-- CreateTable
CREATE TABLE "diapositiva" (
    "id" UUID NOT NULL,
    "pieza_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "regeneraciones_usadas" INTEGER NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diapositiva_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recurso_restaurante_id_idx" ON "recurso"("restaurante_id");

-- CreateIndex
CREATE UNIQUE INDEX "pieza_trabajo_id_key" ON "pieza"("trabajo_id");

-- CreateIndex
CREATE INDEX "pieza_restaurante_id_estado_idx" ON "pieza"("restaurante_id", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "pieza_recurso_pieza_id_orden_key" ON "pieza_recurso"("pieza_id", "orden");

-- CreateIndex
CREATE UNIQUE INDEX "diapositiva_pieza_id_orden_key" ON "diapositiva"("pieza_id", "orden");

-- AddForeignKey
ALTER TABLE "recurso" ADD CONSTRAINT "recurso_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referencia_estetica" ADD CONSTRAINT "referencia_estetica_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pieza" ADD CONSTRAINT "pieza_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pieza" ADD CONSTRAINT "pieza_referencia_id_fkey" FOREIGN KEY ("referencia_id") REFERENCES "referencia_estetica"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pieza_recurso" ADD CONSTRAINT "pieza_recurso_pieza_id_fkey" FOREIGN KEY ("pieza_id") REFERENCES "pieza"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pieza_recurso" ADD CONSTRAINT "pieza_recurso_recurso_id_fkey" FOREIGN KEY ("recurso_id") REFERENCES "recurso"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diapositiva" ADD CONSTRAINT "diapositiva_pieza_id_fkey" FOREIGN KEY ("pieza_id") REFERENCES "pieza"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seguridad (añadido a mano): igual que el resto de tablas, RLS activado y sin
-- políticas para que nadie las lea con la clave pública de Supabase.
ALTER TABLE "recurso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "referencia_estetica" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pieza" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pieza_recurso" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "diapositiva" ENABLE ROW LEVEL SECURITY;

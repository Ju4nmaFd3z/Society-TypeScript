-- CreateTable
CREATE TABLE "ficha_marca" (
    "id" UUID NOT NULL,
    "restaurante_id" UUID NOT NULL,
    "descripcion_corta" TEXT,
    "tonos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "frase_ejemplo" TEXT,
    "colores" JSONB NOT NULL DEFAULT '[]',
    "tipografias" JSONB NOT NULL DEFAULT '[]',
    "origen_por_campo" JSONB NOT NULL DEFAULT '{}',
    "version" INTEGER NOT NULL DEFAULT 1,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ficha_marca_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ficha_marca_restaurante_id_key" ON "ficha_marca"("restaurante_id");

-- AddForeignKey
ALTER TABLE "ficha_marca" ADD CONSTRAINT "ficha_marca_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seguridad (añadido a mano): igual que el resto de tablas, RLS activado y sin
-- políticas para que nadie la lea con la clave pública de Supabase.
ALTER TABLE "ficha_marca" ENABLE ROW LEVEL SECURITY;

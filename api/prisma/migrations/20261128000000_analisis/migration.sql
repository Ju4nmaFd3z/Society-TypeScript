-- CreateTable
CREATE TABLE "analisis" (
    "id" UUID NOT NULL,
    "restaurante_id" UUID NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'EN_COLA',
    "trabajo_id" UUID,
    "iniciado_en" TIMESTAMPTZ(6),
    "terminado_en" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "analisis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paso_analisis" (
    "id" UUID NOT NULL,
    "analisis_id" UUID NOT NULL,
    "orden" INTEGER NOT NULL,
    "fuente" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "detalle" TEXT,
    "iniciado_en" TIMESTAMPTZ(6),
    "terminado_en" TIMESTAMPTZ(6),

    CONSTRAINT "paso_analisis_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "analisis_trabajo_id_key" ON "analisis"("trabajo_id");

-- CreateIndex
CREATE INDEX "analisis_restaurante_id_estado_idx" ON "analisis"("restaurante_id", "estado");

-- CreateIndex
CREATE UNIQUE INDEX "paso_analisis_analisis_id_orden_key" ON "paso_analisis"("analisis_id", "orden");

-- AddForeignKey
ALTER TABLE "analisis" ADD CONSTRAINT "analisis_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paso_analisis" ADD CONSTRAINT "paso_analisis_analisis_id_fkey" FOREIGN KEY ("analisis_id") REFERENCES "analisis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seguridad (añadido a mano): igual que el resto de tablas, RLS activado y sin
-- políticas para que nadie las lea con la clave pública de Supabase.
ALTER TABLE "analisis" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "paso_analisis" ENABLE ROW LEVEL SECURITY;

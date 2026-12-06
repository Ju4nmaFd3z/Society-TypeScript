-- CreateTable
CREATE TABLE "oportunidad" (
    "id" UUID NOT NULL,
    "restaurante_id" UUID NOT NULL,
    "analisis_id" UUID,
    "titulo" TEXT NOT NULL,
    "categoria" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "confianza" TEXT NOT NULL,
    "senales" JSONB NOT NULL,
    "falta_confirmar" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "objetivo" TEXT,
    "periodo" TEXT,
    "piezas_sugeridas" JSONB NOT NULL DEFAULT '[]',
    "estado" TEXT NOT NULL DEFAULT 'NUEVA',
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "oportunidad_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trabajo_generacion" (
    "id" UUID NOT NULL,
    "trabajo_id" UUID,
    "restaurante_id" UUID NOT NULL,
    "proveedor" TEXT NOT NULL,
    "modelo" TEXT NOT NULL,
    "proposito" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "valida" BOOLEAN NOT NULL,
    "error" TEXT,
    "tokens_entrada" INTEGER,
    "tokens_salida" INTEGER,
    "request_id_remoto" TEXT,
    "coste_estimado_usd" DECIMAL(10,4),
    "duracion_ms" INTEGER,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trabajo_generacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "oportunidad_restaurante_id_estado_idx" ON "oportunidad"("restaurante_id", "estado");

-- CreateIndex
CREATE INDEX "trabajo_generacion_restaurante_id_creado_en_idx" ON "trabajo_generacion"("restaurante_id", "creado_en");

-- AddForeignKey
ALTER TABLE "oportunidad" ADD CONSTRAINT "oportunidad_restaurante_id_fkey" FOREIGN KEY ("restaurante_id") REFERENCES "restaurante"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oportunidad" ADD CONSTRAINT "oportunidad_analisis_id_fkey" FOREIGN KEY ("analisis_id") REFERENCES "analisis"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seguridad (añadido a mano): igual que el resto de tablas, RLS activado y sin
-- políticas para que nadie las lea con la clave pública de Supabase.
ALTER TABLE "oportunidad" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "trabajo_generacion" ENABLE ROW LEVEL SECURITY;

-- SOCIETY-87: la imagen de cada diapositiva. Escrita a mano, como las anteriores.
ALTER TABLE "diapositiva"
    ADD COLUMN "imagen_ruta" TEXT,
    ADD COLUMN "origen_imagen" TEXT,
    ADD COLUMN "error" TEXT;

CREATE SCHEMA IF NOT EXISTS examen_final;

CREATE TABLE IF NOT EXISTS examen_final.oficina (
    id INTEGER PRIMARY KEY,
    nombre VARCHAR(65) NOT NULL
);

CREATE TABLE IF NOT EXISTS examen_final.responsable (
    id INTEGER PRIMARY KEY,
    nombre VARCHAR(35) NOT NULL
);

CREATE TABLE IF NOT EXISTS examen_final.activo (
    codigo VARCHAR(15) PRIMARY KEY,
    descripcion VARCHAR(150) NOT NULL,
    oficina_id INTEGER NOT NULL REFERENCES examen_final.oficina(id),
    responsable_id INTEGER NOT NULL REFERENCES examen_final.responsable(id)
);

ALTER TABLE examen_final.responsable ADD COLUMN IF NOT EXISTS cargo VARCHAR(35);

ALTER TABLE examen_final.activo
    ADD COLUMN IF NOT EXISTS codigo_adicional VARCHAR(15),
    ADD COLUMN IF NOT EXISTS fecha_incorporacion DATE,
    ADD COLUMN IF NOT EXISTS grupo VARCHAR(50),
    ADD COLUMN IF NOT EXISTS auxiliar VARCHAR(50),
    ADD COLUMN IF NOT EXISTS estado_activo VARCHAR(10),
    ADD COLUMN IF NOT EXISTS estado_registro VARCHAR(20),
    ADD COLUMN IF NOT EXISTS observaciones TEXT,
    ADD COLUMN IF NOT EXISTS costo_inicial NUMERIC(15,2),
    ADD COLUMN IF NOT EXISTS depreciacion_inicial NUMERIC(15,2),
    ADD COLUMN IF NOT EXISTS vida_util NUMERIC(6,2),
    ADD COLUMN IF NOT EXISTS depreciar BOOLEAN,
    ADD COLUMN IF NOT EXISTS actualizar BOOLEAN,
    ADD COLUMN IF NOT EXISTS rube VARCHAR(15),
    ADD COLUMN IF NOT EXISTS organismo_financiador VARCHAR(10),
    ADD COLUMN IF NOT EXISTS numero_convenio VARCHAR(10),
    ADD COLUMN IF NOT EXISTS entidad VARCHAR(4),
    ADD COLUMN IF NOT EXISTS unidad VARCHAR(5),
    ADD COLUMN IF NOT EXISTS revision BIGINT NOT NULL DEFAULT 1;

ALTER TABLE examen_final.activo ADD COLUMN IF NOT EXISTS indice_ufv_inicial NUMERIC(12,5);

ALTER TABLE examen_final.activo ALTER COLUMN oficina_id DROP NOT NULL;
ALTER TABLE examen_final.activo ALTER COLUMN responsable_id DROP NOT NULL;

UPDATE examen_final.activo SET estado_registro = 'ELABORADO' WHERE estado_registro IS NULL;

ALTER TABLE examen_final.oficina ADD COLUMN IF NOT EXISTS observacion VARCHAR(4000) NOT NULL DEFAULT '';

ALTER TABLE examen_final.responsable
    ADD COLUMN IF NOT EXISTS oficina_id INTEGER REFERENCES examen_final.oficina(id),
    ADD COLUMN IF NOT EXISTS ci VARCHAR(20);

UPDATE examen_final.responsable r SET oficina_id = origen.oficina_id
FROM (
    SELECT responsable_id, MIN(oficina_id) AS oficina_id
    FROM examen_final.activo
    GROUP BY responsable_id
    HAVING COUNT(*) = COUNT(oficina_id) AND COUNT(DISTINCT oficina_id) = 1
) origen
WHERE r.id = origen.responsable_id AND r.oficina_id IS NULL AND r.ci IS NULL;

UPDATE examen_final.responsable SET ci = '' WHERE ci IS NULL;
ALTER TABLE examen_final.responsable ALTER COLUMN ci SET DEFAULT '', ALTER COLUMN ci SET NOT NULL;

CREATE TABLE IF NOT EXISTS examen_final.auxiliar (
    grupo VARCHAR(50) NOT NULL,
    codigo INTEGER NOT NULL,
    nombre VARCHAR(50) NOT NULL,
    PRIMARY KEY (grupo, codigo)
);
CREATE UNIQUE INDEX IF NOT EXISTS auxiliar_nombre_por_grupo ON examen_final.auxiliar (grupo, lower(nombre));

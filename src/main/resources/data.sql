UPDATE examen_final.responsable SET cargo = 'Encargada de laboratorio'
WHERE id = 1 AND cargo IS NULL;

UPDATE examen_final.activo SET
    codigo_adicional = '', fecha_incorporacion = '2011-11-13',
    grupo = 'MUEBLES Y ENSERES DE OFICINA', auxiliar = 'PROYECTOR',
    estado_activo = 'Bueno', estado_registro = 'ELABORADO',
    observaciones = '', costo_inicial = 3000, depreciacion_inicial = 0,
    vida_util = 8, depreciar = true, actualizar = true,
    rube = '', organismo_financiador = '', numero_convenio = '', entidad = '0143', unidad = '1'
WHERE codigo = 'PROY-001' AND fecha_incorporacion IS NULL;

WITH faltantes AS (
    SELECT a.grupo, MIN(a.auxiliar) AS nombre
    FROM examen_final.activo a
    WHERE a.grupo IS NOT NULL AND NULLIF(TRIM(a.auxiliar), '') IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM examen_final.auxiliar x
          WHERE x.grupo = a.grupo AND lower(x.nombre) = lower(a.auxiliar)
      )
    GROUP BY a.grupo, lower(a.auxiliar)
)
INSERT INTO examen_final.auxiliar (grupo, codigo, nombre)
SELECT f.grupo,
       COALESCE((SELECT MAX(x.codigo) FROM examen_final.auxiliar x WHERE x.grupo = f.grupo), 0)
           + ROW_NUMBER() OVER (PARTITION BY f.grupo ORDER BY f.nombre),
       f.nombre
FROM faltantes f
ON CONFLICT DO NOTHING;

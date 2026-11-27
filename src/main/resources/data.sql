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

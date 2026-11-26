package bo.edu.uatf.activos;

import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class AsignacionController {

    private final JdbcClient jdbc;

    public AsignacionController(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/api/activos/{codigo}/asignacion")
    public ResponseEntity<Asignacion> consultar(
            @PathVariable String codigo) {

        var asignacion = jdbc.sql("""
                SELECT a.codigo, a.descripcion,
                       o.nombre AS oficina,
                       r.nombre AS responsable
                FROM examen_final.activo a
                JOIN examen_final.oficina o ON o.id = a.oficina_id
                JOIN examen_final.responsable r ON r.id = a.responsable_id
                WHERE a.codigo = :codigo
                """)
                .param("codigo", codigo)
                .query(Asignacion.class)
                .optional();

        return ResponseEntity.of(asignacion);
    }
}

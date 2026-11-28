package bo.edu.uatf.activos;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/api")
@Tag(name = "Oficinas y responsables")
public class CatalogoController {
    public record Oficina(@Min(1) @Max(9999) Integer id, @NotBlank @Size(max = 65) String nombre,
                          @Size(max = 4000) String observacion) {}
    public record Responsable(@Min(1) @Max(99999) Integer id, @NotBlank @Size(max = 35) String nombre,
                              @NotBlank @Size(max = 35) String cargo, @Size(max = 20) String ci,
                              @Min(1) @Max(9999) Integer oficinaId) {}

    private final JdbcClient jdbc;

    public CatalogoController(JdbcClient jdbc) { this.jdbc = jdbc; }

    @GetMapping("/oficinas")
    @Operation(summary = "Consultar oficinas")
    public List<Oficina> oficinas() {
        return jdbc.sql("SELECT id, nombre, observacion FROM examen_final.oficina WHERE id > 0 ORDER BY id")
                .query(Oficina.class).list();
    }

    @PostMapping("/oficinas")
    @Transactional
    @Operation(summary = "Nueva oficina")
    public ResponseEntity<Oficina> oficina(@Valid @RequestBody Oficina datos) {
        jdbc.sql("LOCK TABLE examen_final.oficina IN SHARE ROW EXCLUSIVE MODE").update();
        int id = datos.id() != null ? datos.id()
                : jdbc.sql("SELECT COALESCE(MAX(id), 0) + 1 FROM examen_final.oficina").query(Integer.class).single();
        if (id > 9999) throw new ResponseStatusException(HttpStatus.CONFLICT, "No quedan códigos disponibles para oficinas");
        var creada = jdbc.sql("""
                INSERT INTO examen_final.oficina (id, nombre, observacion) VALUES (:id, :nombre, :observacion)
                RETURNING id, nombre, observacion
                """).param("id", id).param("nombre", datos.nombre().strip())
                .param("observacion", datos.observacion() == null ? "" : datos.observacion().strip()).query(Oficina.class).single();
        return ResponseEntity.created(URI.create("/api/oficinas")).body(creada);
    }

    @PutMapping("/oficinas/{id}")
    @Transactional
    @Operation(summary = "Modificar nombre y observación de una oficina")
    public Oficina modificarOficina(@PathVariable int id, @Valid @RequestBody Oficina datos) {
        validarCodigo(id, datos.id());
        String anterior = jdbc.sql("SELECT nombre FROM examen_final.oficina WHERE id = :id FOR NO KEY UPDATE")
                .param("id", id).query(String.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe la oficina"));
        var oficina = jdbc.sql("""
                UPDATE examen_final.oficina SET nombre = :nombre, observacion = COALESCE(:observacion, observacion)
                WHERE id = :id RETURNING id, nombre, observacion
                """).param("id", id).param("nombre", datos.nombre().strip())
                .param("observacion", datos.observacion() == null ? null : datos.observacion().strip())
                .query(Oficina.class).single();
        if (!oficina.nombre().equals(anterior)) {
            jdbc.sql("UPDATE examen_final.activo SET revision = revision + 1 WHERE oficina_id = :id").param("id", id).update();
        }
        return oficina;
    }

    @DeleteMapping("/oficinas/{id}")
    @Transactional
    @Operation(summary = "Eliminar una oficina sin activos ni responsables")
    public ResponseEntity<Void> eliminarOficina(@PathVariable int id) {
        if (jdbc.sql("SELECT id FROM examen_final.oficina WHERE id = :id FOR UPDATE")
                .param("id", id).query(Integer.class).optional().isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe la oficina");
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM examen_final.responsable WHERE oficina_id = :id)")
                .param("id", id).query(Boolean.class).single())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La oficina tiene responsables asignados");
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM examen_final.activo WHERE oficina_id = :id)")
                .param("id", id).query(Boolean.class).single())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La oficina tiene activos asignados");
        jdbc.sql("DELETE FROM examen_final.oficina WHERE id = :id").param("id", id).update();
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/responsables")
    @Operation(summary = "Consultar responsables por oficina o consultar todos")
    public List<Responsable> responsables(@RequestParam(required = false) Integer oficinaId) {
        var consulta = "SELECT id, nombre, cargo, ci, oficina_id FROM examen_final.responsable WHERE id > 0";
        if (oficinaId == null) return jdbc.sql(consulta + " ORDER BY id").query(Responsable.class).list();
        return jdbc.sql(consulta + " AND oficina_id = :oficina ORDER BY id")
                .param("oficina", oficinaId).query(Responsable.class).list();
    }

    @PostMapping("/responsables")
    @Transactional
    @Operation(summary = "Nuevo responsable")
    public ResponseEntity<Responsable> responsable(@Valid @RequestBody Responsable datos) {
        verificarOficina(datos.oficinaId());
        jdbc.sql("LOCK TABLE examen_final.responsable IN SHARE ROW EXCLUSIVE MODE").update();
        int id = datos.id() != null ? datos.id()
                : jdbc.sql("SELECT COALESCE(MAX(id), 0) + 1 FROM examen_final.responsable").query(Integer.class).single();
        if (id > 99999) throw new ResponseStatusException(HttpStatus.CONFLICT, "No quedan códigos disponibles para responsables");
        var creado = jdbc.sql("""
                INSERT INTO examen_final.responsable (id, nombre, cargo, ci, oficina_id)
                VALUES (:id, :nombre, :cargo, :ci, :oficina) RETURNING id, nombre, cargo, ci, oficina_id
                """).param("id", id).param("nombre", datos.nombre().strip()).param("cargo", datos.cargo().strip())
                .param("ci", datos.ci() == null ? "" : datos.ci().strip()).param("oficina", datos.oficinaId())
                .query(Responsable.class).single();
        return ResponseEntity.created(URI.create("/api/responsables")).body(creado);
    }

    @PutMapping("/responsables/{id}")
    @Transactional
    @Operation(summary = "Modificar los datos de un responsable")
    public Responsable modificarResponsable(@PathVariable int id, @Valid @RequestBody Responsable datos) {
        validarCodigo(id, datos.id());
        verificarOficina(datos.oficinaId());
        var anterior = jdbc.sql("SELECT id, nombre, cargo, ci, oficina_id FROM examen_final.responsable WHERE id = :id FOR NO KEY UPDATE")
                .param("id", id).query(Responsable.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe el responsable"));
        if (datos.oficinaId() != null && !datos.oficinaId().equals(anterior.oficinaId())) {
            bloquearResponsable(id);
            if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM examen_final.activo WHERE responsable_id = :id AND oficina_id IS DISTINCT FROM :oficina)")
                    .param("id", id).param("oficina", datos.oficinaId()).query(Boolean.class).single())
                throw new ResponseStatusException(HttpStatus.CONFLICT, "El responsable tiene activos asignados en otra oficina");
        }
        var responsable = jdbc.sql("""
                UPDATE examen_final.responsable SET nombre = :nombre, cargo = :cargo, ci = COALESCE(:ci, ci),
                    oficina_id = COALESCE(:oficina, oficina_id) WHERE id = :id
                RETURNING id, nombre, cargo, ci, oficina_id
                """).param("id", id).param("nombre", datos.nombre().strip()).param("cargo", datos.cargo().strip())
                .param("ci", datos.ci() == null ? null : datos.ci().strip()).param("oficina", datos.oficinaId())
                .query(Responsable.class).single();
        if (!responsable.nombre().equals(anterior.nombre()) || !responsable.cargo().equals(anterior.cargo())) {
            jdbc.sql("UPDATE examen_final.activo SET revision = revision + 1 WHERE responsable_id = :id").param("id", id).update();
        }
        return responsable;
    }

    @DeleteMapping("/responsables/{id}")
    @Transactional
    @Operation(summary = "Eliminar un responsable sin activos asignados")
    public ResponseEntity<Void> eliminarResponsable(@PathVariable int id) {
        bloquearResponsable(id);
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM examen_final.activo WHERE responsable_id = :id)")
                .param("id", id).query(Boolean.class).single())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "El responsable tiene activos asignados");
        jdbc.sql("DELETE FROM examen_final.responsable WHERE id = :id").param("id", id).update();
        return ResponseEntity.noContent().build();
    }

    private void bloquearResponsable(int id) {
        jdbc.sql("SELECT id FROM examen_final.responsable WHERE id = :id FOR UPDATE")
                .param("id", id).query(Integer.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe el responsable"));
    }

    private void verificarOficina(Integer oficina) {
        if (oficina != null && jdbc.sql("SELECT id FROM examen_final.oficina WHERE id = :id FOR KEY SHARE")
                .param("id", oficina).query(Integer.class).optional().isEmpty())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "No existe la oficina indicada");
    }

    private void validarCodigo(int id, Integer recibido) {
        if (recibido != null && recibido != id)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Los códigos deben coincidir");
    }
}

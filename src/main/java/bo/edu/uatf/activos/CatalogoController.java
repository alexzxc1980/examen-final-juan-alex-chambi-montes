package bo.edu.uatf.activos;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/api")
@Tag(name = "Oficinas y responsables")
public class CatalogoController {
    public record Oficina(@Min(1) @Max(9999) Integer id, @NotBlank @Size(max = 65) String nombre) { }
    public record Responsable(@Min(1) @Max(99999) Integer id,
            @NotBlank @Size(max = 35) String nombre, @NotBlank @Size(max = 35) String cargo) { }
    private final JdbcClient jdbc;
    private final Grupos grupos;

    public CatalogoController(JdbcClient jdbc, Grupos grupos) { this.jdbc = jdbc; this.grupos = grupos; }

    @GetMapping("/grupos")
    @Operation(summary = "Consultar los grupos contables y sus opciones de depreciación")
    public List<Grupos.Grupo> grupos() { return grupos.listar(); }

    @GetMapping("/oficinas")
    @Operation(summary = "Listar oficinas para asignar activos")
    public List<Oficina> oficinas() {
        return jdbc.sql("SELECT id, nombre FROM examen_final.oficina WHERE id > 0 ORDER BY id").query(Oficina.class).list();
    }

    @PostMapping("/oficinas")
    @Transactional
    @Operation(summary = "Registrar una oficina; el código se genera si no se envía")
    public ResponseEntity<Oficina> oficina(@Valid @RequestBody Oficina oficina) {
        jdbc.sql("LOCK TABLE examen_final.oficina IN SHARE ROW EXCLUSIVE MODE").update();
        int id = oficina.id() != null ? oficina.id()
                : jdbc.sql("SELECT COALESCE(MAX(id), 0) + 1 FROM examen_final.oficina").query(Integer.class).single();
        if (id > 9999) throw new ResponseStatusException(HttpStatus.CONFLICT, "No quedan códigos disponibles para oficinas");
        var nueva = new Oficina(id, oficina.nombre().strip());
        jdbc.sql("INSERT INTO examen_final.oficina (id, nombre) VALUES (:id, :nombre)")
                .param("id", nueva.id()).param("nombre", nueva.nombre()).update();
        return ResponseEntity.created(URI.create("/api/oficinas")).body(nueva);
    }

    @GetMapping("/responsables")
    @Operation(summary = "Listar responsables para asignar activos")
    public List<Responsable> responsables() {
        return jdbc.sql("SELECT id, nombre, cargo FROM examen_final.responsable WHERE id > 0 ORDER BY id")
                .query(Responsable.class).list();
    }

    @PostMapping("/responsables")
    @Transactional
    @Operation(summary = "Registrar un responsable; el código se genera si no se envía")
    public ResponseEntity<Responsable> responsable(@Valid @RequestBody Responsable responsable) {
        jdbc.sql("LOCK TABLE examen_final.responsable IN SHARE ROW EXCLUSIVE MODE").update();
        int id = responsable.id() != null ? responsable.id()
                : jdbc.sql("SELECT COALESCE(MAX(id), 0) + 1 FROM examen_final.responsable").query(Integer.class).single();
        if (id > 99999) throw new ResponseStatusException(HttpStatus.CONFLICT, "No quedan códigos disponibles para responsables");
        var nuevo = new Responsable(id, responsable.nombre().strip(), responsable.cargo().strip());
        jdbc.sql("INSERT INTO examen_final.responsable (id, nombre, cargo) VALUES (:id, :nombre, :cargo)")
                .param("id", nuevo.id()).param("nombre", nuevo.nombre())
                .param("cargo", nuevo.cargo()).update();
        return ResponseEntity.created(URI.create("/api/responsables")).body(nuevo);
    }

    @PutMapping("/oficinas/{id}")
    @Transactional
    @Operation(summary = "Modificar el nombre de una oficina")
    public Oficina modificarOficina(@PathVariable int id, @Valid @RequestBody Oficina o) {
        if (o.id() == null || id != o.id()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Los códigos deben coincidir");
        if (jdbc.sql("UPDATE examen_final.oficina SET nombre = :nombre WHERE id = :id")
                .param("nombre", o.nombre().strip()).param("id", id).update() == 0)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe la oficina");
        return new Oficina(id, o.nombre().strip());
    }

    @PutMapping("/responsables/{id}")
    @Transactional
    @Operation(summary = "Modificar el nombre y cargo de un responsable")
    public Responsable modificarResponsable(@PathVariable int id, @Valid @RequestBody Responsable r) {
        if (r.id() == null || id != r.id()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Los códigos deben coincidir");
        if (jdbc.sql("UPDATE examen_final.responsable SET nombre = :nombre, cargo = :cargo WHERE id = :id")
                .param("nombre", r.nombre().strip()).param("cargo", r.cargo().strip()).param("id", id).update() == 0)
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe el responsable");
        return new Responsable(id, r.nombre().strip(), r.cargo().strip());
    }

    @DeleteMapping("/oficinas/{id}")
    @Transactional
    @Operation(summary = "Eliminar una oficina que no tenga activos asignados")
    public ResponseEntity<Void> eliminarOficina(@PathVariable int id) {
        if (jdbc.sql("SELECT id FROM examen_final.oficina WHERE id = :id FOR UPDATE").param("id", id)
                .query(Integer.class).optional().isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe la oficina");
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM examen_final.activo WHERE oficina_id = :id)")
                .param("id", id).query(Boolean.class).single())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "La oficina tiene activos asignados. Cambia su oficina antes de eliminarla");
        jdbc.sql("DELETE FROM examen_final.oficina WHERE id = :id").param("id", id).update();
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/responsables/{id}")
    @Transactional
    @Operation(summary = "Eliminar un responsable que no tenga activos asignados")
    public ResponseEntity<Void> eliminarResponsable(@PathVariable int id) {
        if (jdbc.sql("SELECT id FROM examen_final.responsable WHERE id = :id FOR UPDATE").param("id", id)
                .query(Integer.class).optional().isEmpty())
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe el responsable");
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM examen_final.activo WHERE responsable_id = :id)")
                .param("id", id).query(Boolean.class).single())
            throw new ResponseStatusException(HttpStatus.CONFLICT, "El responsable tiene activos asignados. Cambia su responsable antes de eliminarlo");
        jdbc.sql("DELETE FROM examen_final.responsable WHERE id = :id").param("id", id).update();
        return ResponseEntity.noContent().build();
    }
}

package bo.edu.uatf.activos;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api")
@Tag(name = "Grupos y auxiliares")
public class GruposController {
    public record NombreAuxiliar(@NotBlank @Size(max = 50) String nombre) {}
    public record AuxiliarDeGrupo(int grupoCodigo, int codigo, String nombre) {}

    private final Grupos grupos;
    private final Auxiliares auxiliares;

    public GruposController(Grupos grupos, Auxiliares auxiliares) {
        this.grupos = grupos;
        this.auxiliares = auxiliares;
    }

    @GetMapping("/grupos")
    @Operation(summary = "Consultar los grupos contables")
    public List<Grupos.Grupo> grupos() { return grupos.listar(); }

    @GetMapping("/auxiliares")
    @Operation(summary = "Consultar los auxiliares de todos los grupos")
    public List<AuxiliarDeGrupo> todos() {
        Map<String, Integer> codigos = grupos.listar().stream()
                .collect(Collectors.toMap(Grupos.Grupo::nombre, Grupos.Grupo::codigo));
        return auxiliares.todos().stream().filter(a -> codigos.containsKey(a.grupo()))
                .map(a -> new AuxiliarDeGrupo(codigos.get(a.grupo()), a.codigo(), a.nombre())).toList();
    }

    @GetMapping("/grupos/{grupo}/auxiliares")
    @Operation(summary = "Listar los auxiliares del grupo seleccionado")
    public List<Auxiliares.Auxiliar> listar(@PathVariable int grupo) {
        return auxiliares.listar(nombreGrupo(grupo));
    }

    @PostMapping("/grupos/{grupo}/auxiliares")
    @Transactional
    @Operation(summary = "Nuevo auxiliar con código generado dentro del grupo")
    public ResponseEntity<Auxiliares.Auxiliar> crear(@PathVariable int grupo, @Valid @RequestBody NombreAuxiliar datos) {
        String nombreGrupo = nombreGrupo(grupo);
        auxiliares.bloquear();
        var nuevo = auxiliares.crear(nombreGrupo, datos.nombre().strip());
        return ResponseEntity.created(URI.create("/api/grupos/" + grupo + "/auxiliares/" + nuevo.codigo())).body(nuevo);
    }

    @PutMapping("/grupos/{grupo}/auxiliares/{codigo}")
    @Transactional
    @Operation(summary = "Modificar el nombre de un auxiliar")
    public Auxiliares.Auxiliar modificar(@PathVariable int grupo, @PathVariable int codigo, @Valid @RequestBody NombreAuxiliar datos) {
        String nombreGrupo = nombreGrupo(grupo);
        auxiliares.bloquear();
        return auxiliares.modificar(nombreGrupo, codigo, datos.nombre().strip());
    }

    @DeleteMapping("/grupos/{grupo}/auxiliares/{codigo}")
    @Transactional
    @Operation(summary = "Eliminar un auxiliar sin activos asignados")
    public ResponseEntity<Void> eliminar(@PathVariable int grupo, @PathVariable int codigo) {
        String nombreGrupo = nombreGrupo(grupo);
        auxiliares.bloquear();
        auxiliares.eliminar(nombreGrupo, codigo);
        return ResponseEntity.noContent().build();
    }

    private String nombreGrupo(int codigo) {
        return grupos.listar().stream().filter(g -> g.codigo() == codigo).findFirst().map(Grupos.Grupo::nombre)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe el grupo contable"));
    }
}

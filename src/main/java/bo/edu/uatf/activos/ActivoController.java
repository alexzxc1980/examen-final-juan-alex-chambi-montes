package bo.edu.uatf.activos;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.Validator;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import java.net.URI;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;

@RestController
@RequestMapping("/api/activos")
@Tag(name = "Activos fijos")
public class ActivoController {
    private enum Operacion { ASIGNAR, APROBAR }
    record OficinaResponsable(Integer oficinaId) {}

    private final JdbcClient jdbc;
    private final Grupos grupos;
    private final Validator validator;
    private final Auxiliares auxiliares;
    private static final String CONSULTA = """
            SELECT a.codigo, a.descripcion, o.nombre AS oficina, r.nombre AS responsable,
                   r.cargo, a.codigo_adicional, a.fecha_incorporacion, a.grupo, a.auxiliar,
                   a.estado_activo, a.estado_registro, a.observaciones, a.costo_inicial,
                   a.depreciacion_inicial, a.vida_util, a.depreciar, a.actualizar,
                   a.rube, a.organismo_financiador, a.numero_convenio, a.entidad, a.unidad,
                   a.oficina_id, a.responsable_id, a.revision, a.indice_ufv_inicial
            FROM examen_final.activo a
            LEFT JOIN examen_final.oficina o ON o.id = a.oficina_id
            LEFT JOIN examen_final.responsable r ON r.id = a.responsable_id
            """;

    public ActivoController(JdbcClient jdbc, Grupos grupos, Validator validator, Auxiliares auxiliares) {
        this.jdbc = jdbc;
        this.grupos = grupos;
        this.validator = validator;
        this.auxiliares = auxiliares;
    }

    @GetMapping
    @Operation(summary = "Listar todos los activos")
    public List<Asignacion> listar() {
        return jdbc.sql(CONSULTA + " ORDER BY a.codigo").query(Asignacion.class).list();
    }

    @GetMapping({"/{codigo}", "/{codigo}/asignacion"})
    @Operation(summary = "Consultar la ficha de un activo")
    public ResponseEntity<Asignacion> consultar(@Parameter(example = "PROY-001") @PathVariable String codigo) {
        var activo = obtener(codigo, false);
        return ResponseEntity.ok().eTag(activo.revision().toString()).body(activo);
    }

    @PostMapping
    @Transactional
    @Operation(summary = "Nuevo: registrar un activo en estado ELABORADO")
    public ResponseEntity<Asignacion> crear(@Valid @RequestBody Activo activo) {
        auxiliares.bloquear();
        validar(activo, Operacion.ASIGNAR);
        var p = parametros(activo);
        var columnas = String.join(", ", p.keySet());
        var valores = p.keySet().stream().map(k -> ":" + k).toList();
        jdbc.sql("INSERT INTO examen_final.activo (" + columnas + ") VALUES (" + String.join(", ", valores) + ")")
                .params(p).update();
        var creado = obtener(activo.codigo(), false);
        return ResponseEntity.created(URI.create("/api/activos/" + activo.codigo()))
                .eTag(creado.revision().toString()).body(creado);
    }

    @PutMapping("/{codigo}")
    @Transactional
    @Operation(summary = "Modificar: actualizar los datos de un activo elaborado")
    public Asignacion modificar(@PathVariable String codigo, @Valid @RequestBody Activo activo,
            @Parameter(hidden = true) @RequestHeader(value = "If-Match", required = false) String revision) {
        auxiliares.bloquear();
        editable(obtener(codigo, true), revision);
        if (!codigo.equals(activo.codigo())) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "El código de la URL y del cuerpo deben coincidir");
        validar(activo, Operacion.ASIGNAR);
        var p = parametros(activo);
        var cambios = p.keySet().stream().filter(k -> !k.equals("codigo")).map(k -> k + " = :" + k).toList();
        jdbc.sql("UPDATE examen_final.activo SET " + String.join(", ", cambios)
                + ", revision = revision + 1 WHERE codigo = :codigo").params(p).update();
        return obtener(codigo, false);
    }

    @DeleteMapping("/{codigo}")
    @Transactional
    @Operation(summary = "Eliminar: borrar un activo elaborado por su código")
    public ResponseEntity<Void> eliminar(@Parameter(example = "PROY-003") @PathVariable String codigo,
            @Parameter(hidden = true) @RequestHeader(value = "If-Match", required = false) String revision) {
        editable(obtener(codigo, true), revision);
        jdbc.sql("DELETE FROM examen_final.activo WHERE codigo = :codigo").param("codigo", codigo).update();
        return ResponseEntity.noContent().build();
    }

    public record Transferencia(@NotNull @Positive Integer oficinaId, @NotNull @Positive Integer responsableId) {}

    @PutMapping("/{codigo}/transferencia")
    @Transactional
    @Operation(summary = "Transferir: cambiar oficina y responsable", description = "Conserva los demás datos del activo elaborado o aprobado.")
    public Asignacion transferir(@PathVariable String codigo, @Valid @RequestBody Transferencia destino,
            @Parameter(hidden = true) @RequestHeader(value = "If-Match", required = false) String revision) {
        var actual = obtener(codigo, true);
        revisarRevision(actual, revision);
        if (!"ELABORADO".equals(actual.estadoRegistro()) && !"APROBADO".equals(actual.estadoRegistro())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Solo se pueden transferir activos elaborados o aprobados");
        }
        validarAsignacion(destino.oficinaId(), destino.responsableId(), Operacion.ASIGNAR);
        jdbc.sql("UPDATE examen_final.activo SET oficina_id = :oficina, responsable_id = :responsable, revision = revision + 1 WHERE codigo = :codigo")
                .param("oficina", destino.oficinaId()).param("responsable", destino.responsableId()).param("codigo", codigo).update();
        return obtener(codigo, false);
    }

    @PutMapping("/{codigo}/aprobacion")
    @Transactional
    @Operation(summary = "Aprobar: confirmar un activo elaborado", description = "Una vez aprobado, se puede consultar y transferir; no se puede modificar ni eliminar.")
    public Asignacion aprobar(@PathVariable String codigo,
            @Parameter(hidden = true) @RequestHeader(value = "If-Match", required = false) String revision) {
        var actual = obtener(codigo, true);
        editable(actual, revision);
        var datos = new Activo(actual.codigo(), actual.descripcion(), actual.oficinaId(), actual.responsableId(),
                actual.codigoAdicional(), actual.fechaIncorporacion(), actual.grupo(), actual.auxiliar(), actual.estadoActivo(),
                actual.estadoRegistro(), actual.observaciones(), actual.costoInicial(), actual.depreciacionInicial(),
                actual.vidaUtil(), actual.depreciar(), actual.actualizar(), actual.rube(), actual.organismoFinanciador(),
                actual.numeroConvenio(), actual.entidad(), actual.unidad(), actual.indiceUfvInicial());
        if (!validator.validate(datos).isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Completa los datos del activo antes de aprobarlo");
        validar(datos, Operacion.APROBAR);
        jdbc.sql("UPDATE examen_final.activo SET estado_registro = 'APROBADO', revision = revision + 1 WHERE codigo = :codigo")
                .param("codigo", codigo).update();
        return obtener(codigo, false);
    }

    @GetMapping("/{codigo}/valoracion")
    @Operation(summary = "Calcular valores a una fecha", description = "Valoración referencial del final: depreciación lineal por días/365 y residual de Bs 1 limitado al saldo inicial. La UFV se proporciona expresamente; no se consulta ni altera VSIAF de escritorio.")
    public Valoracion valorar(@PathVariable String codigo,
            @RequestParam(required = false) LocalDate fecha, @RequestParam(required = false) BigDecimal ufvActual) {
        return Valoracion.calcular(obtener(codigo, false), fecha == null ? LocalDate.now(ZoneId.of("America/La_Paz")) : fecha, ufvActual);
    }

    private Asignacion obtener(String codigo, boolean bloquear) {
        return jdbc.sql(CONSULTA + " WHERE a.codigo = :codigo" + (bloquear ? " FOR UPDATE OF a" : ""))
                .param("codigo", codigo).query(Asignacion.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No existe el activo " + codigo));
    }

    private void editable(Asignacion activo, String revision) {
        revisarRevision(activo, revision);
        if (!"ELABORADO".equals(activo.estadoRegistro())) throw new ResponseStatusException(HttpStatus.CONFLICT,
                "Solo se pueden modificar o eliminar activos en estado ELABORADO");
    }

    private void revisarRevision(Asignacion activo, String revision) {
        if (revision != null && !revision.equals("\"" + activo.revision() + "\"")) {
            throw new ResponseStatusException(HttpStatus.PRECONDITION_FAILED, "El activo cambió; vuelve a consultar");
        }
    }

    private void validar(Activo activo, Operacion operacion) {
        var grupo = grupos.listar().stream().filter(g -> g.nombre().equals(activo.grupo().strip())).findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Selecciona un grupo de GET /api/grupos"));
        if (grupo.depreciar() != activo.depreciar() || grupo.actualizar() != activo.actualizar()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Depreciar y actualizar deben coincidir con el grupo contable");
        }
        if (activo.fechaIncorporacion().getYear() < 1900 || activo.fechaIncorporacion().getYear() > 9999) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El año debe estar entre 1900 y 9999");
        }
        if (activo.depreciacionInicial().compareTo(activo.costoInicial()) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La depreciación inicial no puede superar el costo");
        }
        validarAsignacion(activo.oficinaId(), activo.responsableId(), operacion);
    }

    private void validarAsignacion(Integer oficina, Integer responsable, Operacion operacion) {
        if (!jdbc.sql("SELECT EXISTS (SELECT 1 FROM examen_final.oficina WHERE id = :id FOR KEY SHARE)")
                .param("id", oficina).query(Boolean.class).single()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "No existe la oficina indicada");
        }
        var catalogo = jdbc.sql("SELECT oficina_id FROM examen_final.responsable WHERE id = :id FOR KEY SHARE")
                .param("id", responsable).query(OficinaResponsable.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "No existe el responsable indicado"));
        if (catalogo.oficinaId() == null) {
            if (operacion == Operacion.APROBAR) return;
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El responsable no tiene oficina asignada");
        }
        if (!oficina.equals(catalogo.oficinaId())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El responsable pertenece a otra oficina");
        }
    }

    private LinkedHashMap<String, Object> parametros(Activo a) {
        var p = new LinkedHashMap<String, Object>();
        p.put("codigo", a.codigo());
        p.put("descripcion", a.descripcion().strip());
        p.put("oficina_id", a.oficinaId());
        p.put("responsable_id", a.responsableId());
        p.put("codigo_adicional", a.codigoAdicional());
        p.put("fecha_incorporacion", a.fechaIncorporacion());
        p.put("grupo", a.grupo().strip());
        p.put("auxiliar", auxiliares.registrarSiFalta(a.grupo().strip(), a.auxiliar().strip()));
        p.put("estado_activo", a.estadoActivo());
        p.put("estado_registro", a.estadoRegistro());
        p.put("observaciones", a.observaciones());
        p.put("costo_inicial", a.costoInicial());
        p.put("depreciacion_inicial", a.depreciacionInicial());
        p.put("vida_util", a.vidaUtil());
        p.put("depreciar", a.depreciar());
        p.put("actualizar", a.actualizar());
        p.put("rube", a.rube());
        p.put("organismo_financiador", a.organismoFinanciador());
        p.put("numero_convenio", a.numeroConvenio());
        p.put("entidad", a.entidad());
        p.put("unidad", a.unidad());
        p.put("indice_ufv_inicial", a.indiceUfvInicial());
        return p;
    }
}

package bo.edu.uatf.activos;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@Repository
public class Auxiliares {
    public record Auxiliar(int codigo, String nombre) {}
    public record Fila(String grupo, int codigo, String nombre) {}

    private final JdbcClient jdbc;

    public Auxiliares(JdbcClient jdbc) { this.jdbc = jdbc; }

    public void bloquear() {
        jdbc.sql("LOCK TABLE examen_final.auxiliar IN SHARE ROW EXCLUSIVE MODE").update();
    }

    public List<Auxiliar> listar(String grupo) {
        return jdbc.sql("SELECT codigo, nombre FROM examen_final.auxiliar WHERE grupo = :grupo ORDER BY codigo")
                .param("grupo", grupo).query(Auxiliar.class).list();
    }

    public List<Fila> todos() {
        return jdbc.sql("SELECT grupo, codigo, nombre FROM examen_final.auxiliar ORDER BY grupo, codigo")
                .query(Fila.class).list();
    }

    private Auxiliar buscar(String grupo, int codigo) {
        return jdbc.sql("SELECT codigo, nombre FROM examen_final.auxiliar WHERE grupo = :grupo AND codigo = :codigo")
                .param("grupo", grupo).param("codigo", codigo).query(Auxiliar.class).optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "El auxiliar no existe en este grupo"));
    }

    public Auxiliar crear(String grupo, String nombre) {
        return jdbc.sql("""
                INSERT INTO examen_final.auxiliar (grupo, codigo, nombre)
                SELECT :grupo, COALESCE(MAX(codigo), 0) + 1, :nombre
                FROM examen_final.auxiliar WHERE grupo = :grupo
                RETURNING codigo, nombre
                """).param("grupo", grupo).param("nombre", nombre).query(Auxiliar.class).single();
    }

    public String registrarSiFalta(String grupo, String nombre) {
        return jdbc.sql("SELECT nombre FROM examen_final.auxiliar WHERE grupo = :grupo AND lower(nombre) = lower(:nombre)")
                .param("grupo", grupo).param("nombre", nombre).query(String.class).optional()
                .orElseGet(() -> crear(grupo, nombre).nombre());
    }

    public Auxiliar modificar(String grupo, int codigo, String nombre) {
        var anterior = buscar(grupo, codigo);
        if (anterior.nombre().equals(nombre)) return anterior;
        jdbc.sql("UPDATE examen_final.auxiliar SET nombre = :nombre WHERE grupo = :grupo AND codigo = :codigo")
                .param("nombre", nombre).param("grupo", grupo).param("codigo", codigo).update();
        jdbc.sql("""
                UPDATE examen_final.activo SET auxiliar = :nombre, revision = revision + 1
                WHERE grupo = :grupo AND lower(auxiliar) = lower(:anterior)
                """).param("nombre", nombre).param("grupo", grupo).param("anterior", anterior.nombre()).update();
        return new Auxiliar(codigo, nombre);
    }

    public void eliminar(String grupo, int codigo) {
        var actual = buscar(grupo, codigo);
        if (jdbc.sql("SELECT EXISTS (SELECT 1 FROM examen_final.activo WHERE grupo = :grupo AND lower(auxiliar) = lower(:nombre))")
                .param("grupo", grupo).param("nombre", actual.nombre()).query(Boolean.class).single()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "El auxiliar está asignado a un activo");
        }
        jdbc.sql("DELETE FROM examen_final.auxiliar WHERE grupo = :grupo AND codigo = :codigo")
                .param("grupo", grupo).param("codigo", codigo).update();
    }
}

package bo.edu.uatf.activos;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Validation;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import java.util.Optional;

class ActivoOperacionesTest {
    private JdbcClient jdbc;
    private JdbcClient.StatementSpec sentencia;
    private JdbcClient.MappedQuerySpec<Asignacion> consulta;
    private JdbcClient.MappedQuerySpec<Boolean> existe;
    private ActivoController controller;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void preparar() throws Exception {
        jdbc = mock(JdbcClient.class);
        sentencia = mock(JdbcClient.StatementSpec.class);
        consulta = mock(JdbcClient.MappedQuerySpec.class);
        existe = mock(JdbcClient.MappedQuerySpec.class);
        when(jdbc.sql(anyString())).thenReturn(sentencia);
        when(sentencia.param(anyString(), any())).thenReturn(sentencia);
        when(sentencia.query(Asignacion.class)).thenReturn(consulta);
        when(sentencia.query(Boolean.class)).thenReturn(existe);
        when(existe.single()).thenReturn(true);
        when(consulta.optional()).thenReturn(Optional.of(DatosPrueba.activo("ELABORADO", true, true, "0", null)));
        controller = new ActivoController(jdbc, new Grupos(new ObjectMapper()),
                Validation.buildDefaultValidatorFactory().getValidator(), new Auxiliares(jdbc));
    }

    @Test
    void transferirSoloActualizaLaAsignacionYLaRevision() {
        controller.transferir("PRUEBA-001", new ActivoController.Transferencia(2, 3), "\"2\"");
        verify(jdbc).sql("UPDATE examen_final.activo SET oficina_id = :oficina, responsable_id = :responsable, revision = revision + 1 WHERE codigo = :codigo");
        verify(sentencia).param("oficina", 2);
        verify(sentencia).param("responsable", 3);
        verify(sentencia, times(1)).update();
    }

    @Test
    void transferenciaConRevisionAntiguaNoEscribe() {
        assertEquals(412, assertThrows(ResponseStatusException.class,
                () -> controller.transferir("PRUEBA-001", new ActivoController.Transferencia(2, 3), "\"1\""))
                .getStatusCode().value());
        verify(sentencia, never()).update();
    }

    @Test
    void rechazaDestinoInexistenteSinCambiarElActivo() {
        when(existe.single()).thenReturn(false);
        assertEquals(400, assertThrows(ResponseStatusException.class,
                () -> controller.transferir("PRUEBA-001", new ActivoController.Transferencia(2, 3), "\"2\""))
                .getStatusCode().value());
        verify(sentencia, never()).update();
    }

    @Test
    void aprobadoSePuedeTransferirPeroNoEliminarNiAprobarDeNuevo() {
        when(consulta.optional()).thenReturn(Optional.of(DatosPrueba.activo("APROBADO", true, true, "0", null)));
        controller.transferir("PRUEBA-001", new ActivoController.Transferencia(2, 3), "\"2\"");
        assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> controller.eliminar("PRUEBA-001", "\"2\"")).getStatusCode().value());
        assertEquals(409, assertThrows(ResponseStatusException.class,
                () -> controller.aprobar("PRUEBA-001", "\"2\"")).getStatusCode().value());
        verify(sentencia, times(1)).update();
    }

    @Test
    void aprobarValidaElActivoYSoloCambiaSuEstadoYRevision() {
        controller.aprobar("PRUEBA-001", "\"2\"");
        verify(jdbc).sql("UPDATE examen_final.activo SET estado_registro = 'APROBADO', revision = revision + 1 WHERE codigo = :codigo");
        verify(sentencia, times(1)).update();
    }
}

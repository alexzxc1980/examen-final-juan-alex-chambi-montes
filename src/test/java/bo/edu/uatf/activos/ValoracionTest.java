package bo.edu.uatf.activos;

import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.time.LocalDate;
import static org.junit.jupiter.api.Assertions.*;

class ValoracionTest {
    @Test
    void calculaUnAnioYElFactorUfvSinInventarIndices() {
        var valor = Valoracion.calcular(DatosPrueba.activo("ELABORADO", true, true, "0", "2"),
                LocalDate.of(2024, 1, 1), new BigDecimal("3"));
        assertEquals(new BigDecimal("1.500000"), valor.factorActual());
        assertEquals(new BigDecimal("5475.00"), valor.valorActual());
        assertEquals(new BigDecimal("547.50"), valor.depreciacionAcumulada());
        assertEquals(new BigDecimal("4927.50"), valor.valorNeto());
        assertEquals(365, valor.diasUso());
    }

    @Test
    void faltanUfvNoDevuelveValoresInventados() {
        var valor = Valoracion.calcular(DatosPrueba.activo("ELABORADO", true, true, "0", null),
                LocalDate.of(2024, 1, 1), null);
        assertNull(valor.factorActual());
        assertNull(valor.valorActual());
        assertNull(valor.valorNeto());
        assertTrue(valor.advertencia().startsWith("Faltan índices UFV"));
    }

    @Test
    void separaLaGestionDelAcumuladoYConservaLaDepreciacionInicial() {
        var valor = Valoracion.calcular(DatosPrueba.activo("ELABORADO", true, false, "100", null),
                LocalDate.of(2024, 1, 31), null);
        assertEquals(new BigDecimal("30.00"), valor.depreciacionGestion());
        assertEquals(new BigDecimal("495.00"), valor.depreciacionAcumulada());
        assertEquals(new BigDecimal("3155.00"), valor.valorNeto());
    }

    @Test
    void laVidaAgotadaNoGeneraSaldosNegativos() {
        var valor = Valoracion.calcular(DatosPrueba.activo("ELABORADO", true, false, "0", null),
                LocalDate.of(2050, 1, 1), null);
        assertEquals(new BigDecimal("1.00"), valor.valorNeto());
        assertEquals(new BigDecimal("3649.00"), valor.depreciacionAcumulada());
        assertTrue(valor.vidaUtilAgotada());
    }

    @Test
    void noDepreciaCuandoElGrupoNoLoPermite() {
        var valor = Valoracion.calcular(DatosPrueba.activo("ELABORADO", false, false, "100", null),
                LocalDate.of(2050, 1, 1), null);
        assertEquals(new BigDecimal("3550.00"), valor.valorNeto());
        assertEquals(new BigDecimal("0.00"), valor.depreciacionGestion());
    }

    @Test
    void saldoInicialAgotadoNoSeRevalorizaArtificialmenteAUnBoliviano() {
        var valor = Valoracion.calcular(DatosPrueba.activo("ELABORADO", true, false, "3650", null),
                LocalDate.of(2024, 1, 1), null);
        assertEquals(new BigDecimal("0.00"), valor.valorNeto());
    }

    @Test
    void rechazaFechasAnterioresEIndicesInvalidos() {
        var activo = DatosPrueba.activo("ELABORADO", true, true, "0", "2");
        assertEquals(400, assertThrows(ResponseStatusException.class,
                () -> Valoracion.calcular(activo, LocalDate.of(2022, 1, 1), new BigDecimal("3"))).getStatusCode().value());
        assertEquals(400, assertThrows(ResponseStatusException.class,
                () -> Valoracion.calcular(activo, LocalDate.of(2024, 1, 1), BigDecimal.ZERO)).getStatusCode().value());
    }
}

class DatosPrueba {
    static Asignacion activo(String estado, boolean depreciar, boolean actualizar, String depreciacion, String ufv) {
        return new Asignacion("PRUEBA-001", "Activo de prueba", "Oficina de prueba", "Responsable de prueba",
                "Docente", "", LocalDate.of(2023, 1, 1), "MUEBLES Y ENSERES DE OFICINA", "PROYECTOR", "Bueno", estado,
                "", new BigDecimal("3650"), new BigDecimal(depreciacion), new BigDecimal("10"), depreciar, actualizar,
                "", "", "", "0143", "1", 1, 1, 2L, ufv == null ? null : new BigDecimal(ufv));
    }
}

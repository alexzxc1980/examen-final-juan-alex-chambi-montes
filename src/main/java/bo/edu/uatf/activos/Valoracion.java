package bo.edu.uatf.activos;

import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;

public record Valoracion(LocalDate fechaCalculo, BigDecimal ufvInicial, BigDecimal ufvActual,
        BigDecimal factorActual, BigDecimal valorActual, BigDecimal porcentajeDepreciacion,
        BigDecimal depreciacionGestion, BigDecimal depreciacionAcumulada, BigDecimal valorNeto,
        long diasUso, boolean vidaUtilAgotada, String advertencia) {

    private static final BigDecimal DIAS_ANIO = new BigDecimal("365");
    private static final String METODO = "Cálculo referencial: depreciación lineal por días/365; "
            + "valor residual de Bs 1, limitado al saldo inicial. No sustituye el cálculo contable de VSIAF.";

    public static Valoracion calcular(Asignacion activo, LocalDate fecha, BigDecimal ufvActual) {
        if (fecha.getYear() < 1900 || fecha.getYear() > 9999) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "El año de cálculo debe estar entre 1900 y 9999");
        }
        if (ufvActual != null && (ufvActual.signum() <= 0 || ufvActual.compareTo(new BigDecimal("9999999.99999")) > 0
                || ufvActual.scale() > 5)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La UFV debe ser positiva y tener como máximo 5 decimales");
        }
        if (activo.fechaIncorporacion() == null || activo.costoInicial() == null || activo.depreciacionInicial() == null
                || activo.vidaUtil() == null || activo.vidaUtil().signum() <= 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Completa fecha, costo, depreciación inicial y vida útil del activo");
        }
        if (fecha.isBefore(activo.fechaIncorporacion())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La fecha de cálculo no puede ser anterior a la incorporación");
        }
        long dias = ChronoUnit.DAYS.between(activo.fechaIncorporacion(), fecha);
        BigDecimal vidaDias = activo.vidaUtil().multiply(DIAS_ANIO);
        boolean agotada = BigDecimal.valueOf(dias).compareTo(vidaDias) >= 0;
        BigDecimal porcentaje = Boolean.TRUE.equals(activo.depreciar())
                ? new BigDecimal("100").divide(activo.vidaUtil(), 4, RoundingMode.HALF_UP) : BigDecimal.ZERO;
        BigDecimal inicial = activo.indiceUfvInicial();
        if (Boolean.TRUE.equals(activo.actualizar()) && (inicial == null || inicial.signum() <= 0 || ufvActual == null)) {
            return new Valoracion(fecha, inicial, ufvActual, null, null, porcentaje, null, null, null,
                    dias, agotada, "Faltan índices UFV: registra el índice de incorporación y escribe la UFV de la fecha de cálculo. " + METODO);
        }
        BigDecimal factor = Boolean.TRUE.equals(activo.actualizar())
                ? ufvActual.divide(inicial, 12, RoundingMode.HALF_UP) : BigDecimal.ONE;
        BigDecimal valor = activo.costoInicial().multiply(factor);
        BigDecimal depreciacionInicial = activo.depreciacionInicial().multiply(factor).min(valor).max(BigDecimal.ZERO);
        BigDecimal limite = valor.subtract(BigDecimal.ONE.min(valor.subtract(depreciacionInicial)));
        BigDecimal acumulada = depreciacion(activo, dias, vidaDias, valor, depreciacionInicial, limite);
        LocalDate inicioGestion = LocalDate.of(fecha.getYear(), 1, 1);
        long diasPrevios = Math.max(0, ChronoUnit.DAYS.between(activo.fechaIncorporacion(), inicioGestion));
        BigDecimal anterior = depreciacion(activo, diasPrevios, vidaDias, valor, depreciacionInicial, limite);
        return new Valoracion(fecha, inicial, ufvActual, factor.setScale(6, RoundingMode.HALF_UP),
                moneda(valor), porcentaje, moneda(acumulada.subtract(anterior).max(BigDecimal.ZERO)),
                moneda(acumulada), moneda(valor.subtract(acumulada).max(BigDecimal.ZERO)), dias, agotada, METODO);
    }

    private static BigDecimal depreciacion(Asignacion activo, long dias, BigDecimal vidaDias, BigDecimal valor,
            BigDecimal inicial, BigDecimal limite) {
        if (!Boolean.TRUE.equals(activo.depreciar())) return inicial;
        return inicial.add(valor.multiply(BigDecimal.valueOf(dias)).divide(vidaDias, 12, RoundingMode.HALF_UP))
                .min(limite).max(BigDecimal.ZERO);
    }

    private static BigDecimal moneda(BigDecimal valor) {
        return valor.setScale(2, RoundingMode.HALF_UP);
    }
}

package bo.edu.uatf.activos;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

@Controller
public class PaginaController {

    @GetMapping({"/login", "/home", "/activos/asignacion", "/activos/reportes"})
    public String mostrar() {
        return "forward:/index.html";
    }
}

function SeleccionAsignacion(system) {
  const { createElement: h, Fragment, useEffect, useRef, useState, useSyncExternalStore } = system.React;
  const api = new URL("../api/", document.baseURI);
  const activo = "/api/activos";
  const ficha = activo + "/{codigo}";
  const fichasCargadas = new Map();
  const eventos = new EventTarget();
  const codigoEnRuta = ruta => (system.specSelectors.parameterValues([ruta, "put"]).get("path.codigo") || "").trim();
  function suscribirFicha(actualizar) {
    const salir = system.getStore().subscribe(actualizar);
    eventos.addEventListener("ficha", actualizar);
    return () => { salir(); eventos.removeEventListener("ficha", actualizar); };
  }

  function objeto(valor) {
    try {
      const dato = typeof valor === "string" ? JSON.parse(valor) : valor;
      return dato && typeof dato === "object" && !Array.isArray(dato) ? dato : null;
    } catch {
      return null;
    }
  }

  async function leerCatalogo(ruta, signal) {
    const respuesta = await fetch(new URL(ruta, api), { signal, cache: "no-store" });
    if (!respuesta.ok) throw new Error();
    const lista = await respuesta.json();
    if (!Array.isArray(lista)) throw new Error();
    return lista;
  }

  function useCatalogo(ruta, intento) {
    const [respuesta, guardar] = useState({});
    useEffect(() => {
      if (!ruta) return;
      const consulta = new AbortController();
      leerCatalogo(ruta, consulta.signal)
        .then(lista => {
          if (!consulta.signal.aborted) guardar({ ruta, intento, lista });
        })
        .catch(() => { if (!consulta.signal.aborted) guardar({ ruta, intento, error: true }); });
      return () => consulta.abort();
    }, [ruta, intento]);
    return respuesta.ruta === ruta && respuesta.intento === intento ? respuesta : {};
  }

  function Selectores({ props, ruta, metodo, modelo, texto }) {
    const [intento, reintentar] = useState(0);
    const [intentoFicha, reintentarFicha] = useState(0);
    const [avisoFicha, avisar] = useState("");
    const datos = objeto(texto);
    const documento = useRef();
    documento.current = { datos, onChange: props.onChange };
    const oficinas = useCatalogo("oficinas", intento);
    const oficina = oficinas.lista?.find(o => o.id === datos?.oficinaId);
    const personas = useCatalogo(oficina ? "responsables?oficinaId=" + oficina.id : null, intento);
    const responsables = (personas.lista || []).filter(p => p.oficinaId === oficina?.id);
    const responsable = responsables.find(p => p.id === datos?.responsableId);
    const codigo = useSyncExternalStore(system.getStore().subscribe, () =>
      metodo === "put" ? codigoEnRuta(ruta) : "");
    const campos = Object.keys(modelo).join("|");

    useEffect(() => {
      avisar("");
      if (!codigo || !campos) return;
      avisar("Cargando ficha…");
      const controlador = new AbortController();
      const alEmpezar = documento.current.datos;
      const espera = setTimeout(async () => {
        try {
          const respuesta = await fetch(new URL("activos/" + encodeURIComponent(codigo), api),
            { signal: controlador.signal, cache: "no-store" });
          if (controlador.signal.aborted) return;
          if (!respuesta.ok) {
            avisar(respuesta.status === 404 ? "No se encontró ese código de activo." : "No se pudo cargar la ficha.");
            return;
          }
          const registro = await respuesta.json();
          if (registro.responsableId != null) {
            const lista = registro.oficinaId == null ? [] : await leerCatalogo(
              "responsables?oficinaId=" + registro.oficinaId, controlador.signal);
            if (!lista.some(p => p.oficinaId === registro.oficinaId && p.id === registro.responsableId))
              registro.responsableId = null;
          }
          const { datos: actual, onChange } = documento.current;
          if (controlador.signal.aborted) return;
          if (actual && alEmpezar) {
            const editado = { ...actual };
            const cambioAsignacion = actual.oficinaId !== alEmpezar.oficinaId || actual.responsableId !== alEmpezar.responsableId;
            for (const campo of campos.split("|")) {
              if (cambioAsignacion && (campo === "oficinaId" || campo === "responsableId")) continue;
              if (Object.hasOwn(registro, campo) && actual[campo] === alEmpezar[campo]) editado[campo] = registro[campo];
            }
            onChange(JSON.stringify(editado, null, 2));
          }
          fichasCargadas.set(ruta, codigo);
          eventos.dispatchEvent(new Event("ficha"));
          avisar("");
        } catch {
          if (!controlador.signal.aborted) avisar("No se pudo cargar la ficha.");
        }
      }, 350);
      return () => {
        clearTimeout(espera);
        controlador.abort();
        fichasCargadas.delete(ruta);
        eventos.dispatchEvent(new Event("ficha"));
      };
    }, [codigo, campos, intentoFicha]);

    function actualizar(cambios) {
      if (datos) props.onChange(JSON.stringify({ ...datos, ...cambios }, null, 2));
    }

    function selector(etiqueta, opciones, valor, deshabilitado, textoInicial, cambiar) {
      return h("label", { style: { display: "grid", gap: "4px", minWidth: "min(220px, 100%)" } }, etiqueta,
        h("select", { value: valor ?? "", disabled: deshabilitado, onChange: e => cambiar(Number(e.target.value) || null) },
          h("option", { value: "" }, textoInicial),
          ...opciones.map(item => h("option", { key: item.id, value: item.id }, item.nombre))));
    }

    const error = oficinas.error || personas.error;
    let estado = avisoFicha;
    if (error) estado = "No se pudo cargar el catálogo.";
    else if (!datos) estado = "Corrige el JSON para seleccionar la asignación.";
    else if (oficinas.lista && datos.oficinaId && !oficina) estado = "La oficina indicada no figura en el catálogo.";
    else if (personas.lista && datos.responsableId && !responsable)
      estado = "El responsable indicado no pertenece a esta oficina.";
    return h("div", { style: { marginBottom: "12px" } },
      h("div", { style: { display: "flex", flexWrap: "wrap", gap: "12px" } },
        selector("Oficina", oficinas.lista || [], oficina?.id, !datos || !oficinas.lista,
          oficinas.lista ? "Selecciona una oficina" : "Cargando oficinas…",
          oficinaId => actualizar({ oficinaId, responsableId: null })),
        selector("Responsable", responsables, responsable?.id, !datos || !responsables.length,
          oficina && personas.lista && !responsables.length ? "Sin responsables en esta oficina" : "Selecciona un responsable",
          responsableId => actualizar({ responsableId }))),
      estado && h("div", { role: "status", style: { marginTop: "8px" } }, estado, " ",
        (error || avisoFicha && avisoFicha !== "Cargando ficha…") && h("button", { type: "button", className: "btn",
          onClick: () => (error ? reintentar : reintentarFicha)(n => n + 1) }, "Reintentar")));
  }

  function BotonFicha({ original, props }) {
    const listo = useSyncExternalStore(suscribirFicha, () =>
      !!codigoEnRuta(props.path) && fichasCargadas.get(props.path) === codigoEnRuta(props.path));
    return h(original, { ...props, disabled: props.disabled || !listo });
  }

  return { wrapComponents: {
    execute: Original => props => props.method === "put" && (props.path === ficha || props.path === ficha + "/transferencia")
      ? h(BotonFicha, { original: Original, props }) : h(Original, props),
    RequestBody: Original => props => {
    const [, ruta, metodo] = props.specPath.toArray();
    if (!(metodo === "post" && ruta === activo ||
        metodo === "put" && (ruta === ficha || ruta === ficha + "/transferencia"))) return h(Original, props);
    const tipo = props.contentType || "application/json";
    const esquema = props.requestBody.getIn(["content", tipo, "schema"]);
    if (!esquema) return h(Original, props);
    const ejemplo = objeto(system.fn.getSampleSchema(esquema, tipo, { includeWriteOnly: true })) || {};
    const modelo = { ...ejemplo, oficinaId: null, responsableId: null };
    const texto = props.requestBodyValue ?? JSON.stringify(modelo, null, 2);
    return h(Fragment, null,
      props.isExecute && h(Selectores, { props, ruta, metodo, modelo, texto }),
      h(Original, { ...props, requestBodyValue: texto }));
  } } };
}

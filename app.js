/* Sistema QR de Equipamiento – Hospital Sabogal (versión completa) */
(function () {
  const cfg = window.APP_CONFIG || {};
  const configurado = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_URL.includes("PEGA_AQUI") && !cfg.SUPABASE_ANON_KEY.includes("PEGA_AQUI");
  const $app = document.getElementById("app");
  const sb = configurado ? supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
  let session = null, rol = "consulta";
  const admin = () => rol === "admin";

  const TIPOS = { PP: "Preventivo Programado", CP: "Correctivo Programado", CI: "Correctivo Imprevisto" };
  const ESTADOS = { C: "Cerrada", E: "En Ejecución", PF: "Pendiente por firma", PR: "Pendiente por repuesto", R: "Reprogramado", A: "Anulado" };
  const opts = (o) => Object.entries(o).map(([k, v]) => [k, `${k} · ${v}`]);

  // Si tus columnas reales se llaman distinto, cámbialas AQUÍ (k = nombre de columna)
  // campo: [columna, etiqueta, tipo, obligatorio, opciones]
  const ENT = {
    equipos: { t: "equipos", key: "codigo_patrimonial", f: [
      ["codigo_patrimonial", "Código patrimonial", "text", 1], ["denominacion_especifica", "Denominación específica", "text", 1],
      ["marca", "Marca", "text"], ["modelo", "Modelo", "text"], ["serie", "Serie", "text"],
      ["unidad_prestadora", "Unidad prestadora", "text"], ["servicio", "Servicio", "text"], ["tipo_equipamiento", "Tipo de equipamiento", "text"],
      ["estado", "Estado", "text"], ["piso", "Piso", "text"], ["bloque", "Bloque", "text"], ["cobertura", "Cobertura", "text"],
      ["ejecutor", "Ejecutor", "text"], ["modalidad_ejecucion", "Modalidad de ejecución", "text"],
      ["fecha_puesta_marcha", "Fecha puesta en marcha", "date"], ["fecha_recepcion", "Fecha de recepción", "date"],
      ["costo_adquisicion", "Costo de adquisición (S/)", "number"], ["antiguedad", "Antigüedad", "text"], ["vida_util_essalud", "Vida útil EsSalud", "text"],
      ["caracteristica_otras_tecnicas", "Características / otras técnicas", "textarea"]] },
    mantenimientos: { t: "mantenimientos", key: "numero_otm", f: [
      ["numero_otm", "N° OTM", "text", 1], ["codigo_patrimonial", "Código patrimonial", "text", 1],
      ["denominacion_equipo", "Denominación del equipo (se completa sola)", "text"],
      ["tipo_mantenimiento", "Tipo", "select", 1, opts(TIPOS)], ["estado_otm", "Estado OTM", "select", 1, opts(ESTADOS)],
      ["unidad_prestadora", "Unidad prestadora", "text"], ["servicio_asistencial", "Servicio asistencial", "text"],
      ["cobertura", "Cobertura", "text"], ["ejecutor", "Ejecutor", "text"],
      ["fecha_inicio", "Fecha inicio", "date"], ["fecha_termino", "Fecha término", "date"],
      ["horas_hombre_programadas", "HH programadas", "number"], ["horas_hombre_ejecutadas", "HH ejecutadas", "number"],
      ["costo_repuesto", "Costo repuestos (S/)", "number"], ["costo_mano_obra", "Costo mano de obra (S/)", "number"],
      ["costo_total", "Costo total (S/) (se suma si lo dejas vacío)", "number"],
      ["descripcion_actividades", "Descripción de actividades", "textarea"]] }
  };

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const svg = (p) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const ICON = {
    home: svg('<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>'),
    box: svg('<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>'),
    wrench: svg('<path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8a2.8 2.8 0 0 1-4-4l8-8z"/>'),
    qr: svg('<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M20 20h1v1"/>'),
    upload: svg('<path d="M12 16V4m0 0l-4 4m4-4l4 4M4 20h16"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
    menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    check: svg('<path d="M20 6L9 17l-5-5"/>'),
    alert: svg('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>'),
    list: svg('<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>')
  };

  async function leerTodo(tabla, cols = "*") {
    let desde = 0, todo = [];
    while (true) {
      const { data, error } = await sb.from(tabla).select(cols).order("id").range(desde, desde + 999);
      if (error) throw error;
      todo = todo.concat(data);
      if (data.length < 1000) break;
      desde += 1000;
    }
    return todo;
  }
  const claseEstado = (e) => { const t = String(e || "").toUpperCase(); return /INOPERATIV|BAJA|MALOGR|AVERI/.test(t) ? "bad" : /OPERATIV/.test(t) ? "ok" : "warn"; };
  const claseOTM = (e) => ({ C: "ok", E: "", PF: "warn", PR: "warn", R: "warn", A: "bad" }[e] ?? "");
  const money = (v) => (v === null || v === undefined || v === "" ? "—" : "S/ " + Number(v).toLocaleString("es-PE", { minimumFractionDigits: 2 }));
  const fdate = (v) => (v ? String(v).slice(0, 10).split("-").reverse().join("/") : "—");
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const urlEquipo = (id) => location.origin + location.pathname + "#/equipo/" + id;

  function toast(msg, err) {
    const t = document.createElement("div"); t.className = "toast" + (err ? " err" : ""); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  }
  function modal(titulo, html) {
    const v = document.createElement("div"); v.className = "modal-velo";
    v.innerHTML = `<div class="modal"><h2><span>${esc(titulo)}</span><button class="x" aria-label="Cerrar">×</button></h2><div class="mb">${html}</div></div>`;
    const cerrar = () => v.remove();
    v.querySelector(".x").onclick = cerrar;
    v.addEventListener("mousedown", (e) => { if (e.target === v) cerrar(); });
    document.body.appendChild(v); v.close = cerrar; return v;
  }

  // ---------- formulario genérico ----------
  function formEntidad(ent, valores, onGuardado, bloquear) {
    const E = ENT[ent], nuevo = !valores || !valores.id;
    const campos = E.f.map(([k, l, t, req, o]) => {
      const val = valores?.[k] ?? "", dis = bloquear && bloquear.includes(k) ? "disabled" : "";
      const ancho = t === "textarea" ? " ancho" : "";
      let inp;
      if (t === "textarea") inp = `<textarea name="${k}" ${dis}>${esc(val)}</textarea>`;
      else if (t === "select") inp = `<select name="${k}" ${req ? "required" : ""}><option value="">—</option>${o.map(([a, b]) => `<option value="${a}" ${a === val ? "selected" : ""}>${esc(b)}</option>`).join("")}</select>`;
      else inp = `<input name="${k}" type="${t}" ${t === "number" ? 'step="0.01" min="0"' : ""} value="${esc(val)}" ${req ? "required" : ""} ${dis}>`;
      return `<div class="campo${ancho}"><label>${esc(l)}${req ? " *" : ""}</label>${inp}</div>`;
    }).join("");
    const m = modal((nuevo ? "Nuevo registro" : "Editar registro"), `<form class="fm">${campos}<div class="acciones ancho" style="grid-column:1/-1"><button type="button" class="btn ghost" id="cn">Cancelar</button><button class="btn" type="submit">Guardar</button></div></form>`);
    m.querySelector("#cn").onclick = m.close;
    m.querySelector("form").onsubmit = async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.target), reg = {};
      E.f.forEach(([k, , t]) => {
        if (bloquear?.includes(k)) return;
        let v = (fd.get(k) ?? "").toString().trim();
        reg[k] = v === "" ? null : t === "number" ? Number(v) : v;
      });
      if (ent === "mantenimientos" && reg.fecha_inicio && reg.fecha_termino && reg.fecha_termino < reg.fecha_inicio) return toast("La fecha de término no puede ser anterior al inicio", 1);
      if (ent === "mantenimientos") {
        const { data: eqx } = await sb.from("equipos").select("denominacion_especifica").eq("codigo_patrimonial", reg.codigo_patrimonial).maybeSingle();
        if (!eqx) return toast("El código patrimonial no existe en el inventario", 1);
        if (!reg.denominacion_equipo) reg.denominacion_equipo = eqx.denominacion_especifica;
        if (reg.costo_total === null && (reg.costo_repuesto !== null || reg.costo_mano_obra !== null)) reg.costo_total = (reg.costo_repuesto || 0) + (reg.costo_mano_obra || 0);
      }
      const btn = ev.target.querySelector("[type=submit]"); btn.disabled = true;
      let r;
      if (nuevo) r = await sb.from(E.t).insert(reg).select().single();
      else r = await sb.from(E.t).update(reg).eq("id", valores.id).select().single();
      if (r.error) { btn.disabled = false; return toast(/duplicate|unique/i.test(r.error.message) ? "Ya existe un registro con ese código/OTM" : r.error.message, 1); }
      toast("Guardado"); m.close(); onGuardado(r.data);
    };
  }
  async function eliminar(ent, reg, despues) {
    if (!confirm("¿Eliminar este registro de forma permanente?")) return;
    const { error } = await sb.from(ENT[ent].t).delete().eq("id", reg.id);
    if (error) return toast(error.message, 1);
    toast("Eliminado"); despues();
  }

  // ---------- pantallas base ----------
  function pantallaSinConfig() {
    $app.innerHTML = `<div class="login-panel" style="min-height:100vh"><div class="login-box"><h2>Falta configurar Supabase</h2><p class="sub">Abre <b>config.js</b> y pega la Project URL y la clave <b>anon public</b>.</p></div></div>`;
  }
  function pantallaLogin(mensaje) {
    $app.innerHTML = `
      <div class="login-wrap"><div class="login-hero">
        <div class="brand"><div class="logo">QR</div><div><b>EsSalud</b><span>Hospital Alberto Sabogal Sologuren</span></div></div>
        <div><h1>Gestión del equipamiento hospitalario</h1><p>Consulta la ficha técnica y el historial de mantenimiento de cada equipo escaneando su código QR.</p></div>
        <small>Acceso restringido a personal autorizado</small></div>
        <div class="login-panel"><form class="login-box" id="f-login">
          <h2>Iniciar sesión</h2><p class="sub">Ingresa con tu correo institucional autorizado.</p>
          <div id="msg">${mensaje ? `<div class="alerta info">${esc(mensaje)}</div>` : ""}</div>
          <div class="campo"><label for="email">Correo electrónico</label><input id="email" type="email" required autocomplete="username"></div>
          <div class="campo"><label for="pass">Contraseña</label><input id="pass" type="password" required autocomplete="current-password"></div>
          <button class="btn block" id="btn-login" type="submit">Ingresar</button></form></div></div>`;
    document.getElementById("f-login").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = document.getElementById("btn-login"), msg = document.getElementById("msg");
      btn.disabled = true; btn.textContent = "Ingresando…"; msg.innerHTML = "";
      const { error } = await sb.auth.signInWithPassword({ email: document.getElementById("email").value.trim(), password: document.getElementById("pass").value });
      if (error) {
        btn.disabled = false; btn.textContent = "Ingresar";
        msg.innerHTML = `<div class="alerta">${esc(/invalid login/i.test(error.message) ? "Correo o contraseña incorrectos." : "No se pudo iniciar sesión: " + error.message)}</div>`;
      }
    });
  }
  function shell(titulo, activa, cuerpo) {
    const mail = session.user.email || "";
    const nav = (href, ico, txt, k) => `<a href="${href}" class="${activa === k ? "activo" : ""}">${ICON[ico]}<span>${txt}</span></a>`;
    $app.innerHTML = `
      <div class="shell"><aside class="side" id="side">
        <div class="brand"><div class="logo">QR</div><div><b>Equipamiento</b><span>Hospital Sabogal</span></div></div>
        <nav class="nav">${nav("#/", "home", "Panel principal", "d")}${nav("#/inventario", "box", "Inventario", "i")}${nav("#/mantenimientos", "wrench", "Mantenimientos", "m")}${nav("#/qr", "qr", "Códigos QR", "q")}${admin() ? nav("#/importar", "upload", "Importaciones", "x") : ""}</nav>
        <div class="pie">EsSalud · ${admin() ? "Administrador" : "Consulta"}</div></aside>
        <div class="velo" id="velo"></div>
        <div class="main"><header class="top"><button class="menu-btn" id="menu-btn" aria-label="Menú">${ICON.menu}</button>
          <h1>${esc(titulo)}</h1><div class="espacio"></div>
          <div class="usuario"><span class="mail">${esc(mail)}</span><div class="avatar">${esc(mail.charAt(0).toUpperCase())}</div>
          <button class="btn ghost" id="btn-salir" style="padding:8px 14px">Salir</button></div></header>
          <main class="contenido">${cuerpo}</main></div></div>`;
    const side = document.getElementById("side"), velo = document.getElementById("velo");
    document.getElementById("menu-btn").onclick = () => { side.classList.add("abierto"); velo.classList.add("on"); };
    velo.onclick = () => { side.classList.remove("abierto"); velo.classList.remove("on"); };
    document.getElementById("btn-salir").onclick = async () => { await sb.auth.signOut(); location.hash = "#/"; };
  }
  const cargando = (t, a) => shell(t, a, `<div class="splash" style="height:50vh"><div class="spinner"></div></div>`);
  const $c = () => document.querySelector(".contenido");
  const errorPantalla = (e) => ($c().innerHTML = `<div class="alerta">No se pudieron leer los datos: ${esc(e.message)}. Ejecuta la migración SQL y revisa las políticas RLS.</div>`);

  // ---------- Dashboard ----------
  async function pantallaDashboard() {
    cargando("Panel principal", "d");
    let eq, mt;
    try { [eq, mt] = await Promise.all([leerTodo("equipos"), leerTodo("mantenimientos")]); } catch (e) { return errorPantalla(e); }
    const conHist = new Set(mt.map((m) => m.codigo_patrimonial));
    const con = eq.filter((e) => conHist.has(e.codigo_patrimonial)).length;
    const contar = (lista, f, nombre) => { const m = {}; lista.forEach((x) => { const k = String(f(x) || "SIN DATO").trim(); m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => [nombre ? nombre(k) : k, v, k]); };
    const barras = (lista, tono) => { const max = Math.max(1, ...lista.map((x) => x[1])); return lista.map(([k, v, raw]) => `<div class="barra"><div class="fila"><span>${esc(k)}</span><span>${v}</span></div><div class="pista"><div class="relleno ${tono ? tono(raw) : ""}" style="width:${(v / max) * 100}%"></div></div></div>`).join("") || '<div class="vacio">Sin datos</div>'; };
    const card = (cls, ico, num, lbl) => `<div class="stat ${cls}"><div class="ico">${ICON[ico]}</div><div class="num">${num}</div><div class="lbl">${lbl}</div></div>`;
    const costoTot = mt.reduce((a, m) => a + (Number(m.costo_total) || 0), 0);
    const cerr = mt.filter((m) => m.estado_otm === "C").length;
    $c().innerHTML = `
      <div class="buscador">${ICON.search}<input id="q" type="search" placeholder="Buscar equipo por código, denominación, marca, modelo o serie…" autocomplete="off"><div id="res"></div></div>
      <div class="stats">${card("", "box", eq.length, "Equipos registrados")}${card("ok", "check", con, "Con historial de mantenimiento")}${card("warn", "alert", eq.length - con, "Sin historial de mantenimiento")}${card("", "list", mt.length, "Registros de mantenimiento (OTM)")}</div>
      <div class="stats">${card("ok", "check", cerr, "OTM cerradas")}${card("warn", "alert", mt.length - cerr, "OTM no cerradas")}${card("", "wrench", money(costoTot), "Costo total registrado")}${card("", "wrench", mt.length ? Math.round((cerr / mt.length) * 100) + "%" : "0%", "Cumplimiento (cerradas)")}</div>
      <div class="grid2" style="margin-bottom:16px">
        <div class="panel"><h3>Equipos por servicio</h3>${barras(contar(eq, (e) => e.servicio))}</div>
        <div class="panel"><h3>Equipos por estado</h3>${barras(contar(eq, (e) => e.estado), claseEstado)}</div></div>
      <div class="grid2">
        <div class="panel"><h3>Mantenimientos por tipo</h3>${barras(contar(mt, (m) => m.tipo_mantenimiento, (k) => (TIPOS[k] ? `${k} · ${TIPOS[k]}` : k)))}</div>
        <div class="panel"><h3>Mantenimientos por estado OTM</h3>${barras(contar(mt, (m) => m.estado_otm, (k) => (ESTADOS[k] ? `${k} · ${ESTADOS[k]}` : k)), (k) => ({ C: "ok", A: "bad", PF: "warn", PR: "warn", R: "warn" }[k] || ""))}</div></div>`;
    const $q = document.getElementById("q"), $res = document.getElementById("res"); let t;
    $q.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const q = norm($q.value);
        if (q.length < 2) { $res.innerHTML = ""; return; }
        const r = eq.filter((e) => norm([e.codigo_patrimonial, e.denominacion_especifica, e.marca, e.modelo, e.serie].join(" ")).includes(q)).slice(0, 15);
        $res.innerHTML = `<div class="resultados">${r.length ? r.map((e) => `<a class="res" href="#/equipo/${esc(e.id)}"><div><b>${esc(e.denominacion_especifica)}</b><small>${esc([e.marca, e.modelo, e.serie && "S/N " + e.serie, e.servicio].filter(Boolean).join(" · "))}</small></div><span class="cod">${esc(e.codigo_patrimonial)}</span></a>`).join("") : '<div class="vacio">Sin resultados</div>'}</div>`;
      }, 200);
    });
  }

  // ---------- Inventario ----------
  async function pantallaInventario() {
    cargando("Inventario", "i");
    let eq; try { eq = await leerTodo("equipos"); } catch (e) { return errorPantalla(e); }
    const uniq = (k) => [...new Set(eq.map((e) => e[k]).filter(Boolean))].sort();
    const sel = (id, k, tit) => `<select id="${id}"><option value="">${tit}</option>${uniq(k).map((v) => `<option>${esc(v)}</option>`).join("")}</select>`;
    $c().innerHTML = `<div class="barra-herr"><input id="q" type="search" placeholder="Código, denominación, marca, modelo o serie…">${sel("fs", "servicio", "Todos los servicios")}${sel("fe", "estado", "Todos los estados")}${sel("ft", "tipo_equipamiento", "Todos los tipos")}${admin() ? '<button class="btn" id="nuevo">+ Nuevo equipo</button>' : ""}</div><p class="cuenta" id="cta"></p><div class="tabla-wrap"><table><thead><tr><th>Código</th><th>Denominación</th><th>Marca / Modelo</th><th>Serie</th><th>Servicio</th><th>Estado</th></tr></thead><tbody id="tb"></tbody></table></div>`;
    const pintar = () => {
      const q = norm(document.getElementById("q").value);
const s = document.getElementById("fs").value;
const e = document.getElementById("fe").value;
const t = document.getElementById("ft").value;
      const r = eq.filter((x) => (!s || x.servicio === s) && (!e || x.estado === e) && (!t || x.tipo_equipamiento === t) && (!q || norm([x.codigo_patrimonial, x.denominacion_especifica, x.marca, x.modelo, x.serie].join(" ")).includes(q)));
      document.getElementById("cta").textContent = `${r.length} de ${eq.length} equipos`;
      document.getElementById("tb").innerHTML = r.map((x) => `<tr class="clic" data-id="${esc(x.id)}"><td class="mono">${esc(x.codigo_patrimonial)}</td><td><b>${esc(x.denominacion_especifica)}</b></td><td>${esc([x.marca, x.modelo].filter(Boolean).join(" · "))}</td><td>${esc(x.serie)}</td><td>${esc(x.servicio)}</td><td><span class="chip ${claseEstado(x.estado)}">${esc(x.estado || "SIN DATO")}</span></td></tr>`).join("") || `<tr><td colspan="6" class="vacio">Sin resultados</td></tr>`;
      document.querySelectorAll("#tb tr.clic").forEach((tr) => (tr.onclick = () => (location.hash = "#/equipo/" + tr.dataset.id)));
    };
    ["q", "fs", "fe", "ft"].forEach((id) => document.getElementById(id).addEventListener("input", pintar));
    if (admin()) document.getElementById("nuevo").onclick = () => formEntidad("equipos", null, (r) => (location.hash = "#/equipo/" + r.id));
    pintar();
  }

  // ---------- Ficha del equipo ----------
  async function pantallaFicha(id) {
    cargando("Ficha del equipo", "i");
    const { data: e, error } = await sb.from("equipos").select("*").eq("id", id).maybeSingle();
    if (error) return errorPantalla(error);
    if (!e) return ($c().innerHTML = `<div class="alerta">No se encontró el equipo. <a href="#/inventario">Volver</a></div>`);
    const { data: mts } = await sb.from("mantenimientos").select("*").eq("codigo_patrimonial", e.codigo_patrimonial).order("fecha_inicio", { ascending: false });
    const lab = Object.fromEntries(ENT.equipos.f.map((f) => [f[0], f[1]]));
    const campos = Object.entries(e).filter(([k]) => k !== "id" && !/^(created|updated)_?/.test(k) && e[k] !== null && e[k] !== "")
      .map(([k, v]) => `<div class="${String(v).length > 60 ? "ancho" : ""}"><small>${esc(lab[k] || k.replace(/_/g, " "))}</small>${esc(v)}</div>`).join("");
    $c().innerHTML = `
      <div class="barra-herr"><a class="btn ghost sm" href="#/inventario">← Inventario</a><span style="flex:1"></span>
        <a class="btn ghost sm" href="#/qr/${esc(e.id)}">Ver QR</a>${admin() ? '<button class="btn sm" id="ed">Editar</button><button class="btn rojo sm" id="del">Eliminar</button>' : ""}</div>
      <div class="panel" style="margin-bottom:16px"><h3>${esc(e.denominacion_especifica)} <span class="chip ${claseEstado(e.estado)}">${esc(e.estado || "SIN DATO")}</span></h3><div class="ficha">${campos}</div></div>
      <div class="barra-herr"><h3 style="color:var(--azul-osc);flex:1">Historial de mantenimiento (${(mts || []).length})</h3>${admin() ? '<button class="btn sm" id="nm">+ Registrar mantenimiento</button>' : ""}</div>
      ${tablaMant(mts || [])}`;
    enlazarMant(mts || [], () => pantallaFicha(id));
    if (admin()) {
      document.getElementById("ed").onclick = () => formEntidad("equipos", e, () => pantallaFicha(id), ["codigo_patrimonial"]);
      document.getElementById("del").onclick = () => eliminar("equipos", e, () => (location.hash = "#/inventario"));
      document.getElementById("nm").onclick = () => formEntidad("mantenimientos", { codigo_patrimonial: e.codigo_patrimonial, denominacion_equipo: e.denominacion_especifica, servicio_asistencial: e.servicio, unidad_prestadora: e.unidad_prestadora, cobertura: e.cobertura, ejecutor: e.ejecutor }, () => pantallaFicha(id), null);
    }
  }

  // ---------- Mantenimientos ----------
  const tablaMant = (r, nombres) => `<div class="tabla-wrap"><table><thead><tr><th>OTM</th>${nombres ? "<th>Equipo</th>" : ""}<th>Tipo</th><th>Estado</th><th>Inicio</th><th>Término</th><th>Ejecutor</th><th>Costo total</th></tr></thead><tbody>${r.map((m, i) => `<tr class="clic" data-i="${i}"><td class="mono">${esc(m.numero_otm)}</td>${nombres ? `<td><span class="mono">${esc(m.codigo_patrimonial)}</span><br><small>${esc(nombres[m.codigo_patrimonial] || "")}</small></td>` : ""}<td>${esc(m.tipo_mantenimiento || "—")}</td><td><span class="chip ${claseOTM(m.estado_otm)}">${esc(m.estado_otm || "—")}</span></td><td>${fdate(m.fecha_inicio)}</td><td>${fdate(m.fecha_termino)}</td><td>${esc(m.ejecutor || "—")}</td><td>${money(m.costo_total)}</td></tr>`).join("") || `<tr><td colspan="8" class="vacio">Sin registros</td></tr>`}</tbody></table></div>`;
  function enlazarMant(lista, recargar) {
    document.querySelectorAll("tr.clic[data-i]").forEach((tr) => (tr.onclick = () => detalleMant(lista[tr.dataset.i], recargar)));
  }
  function detalleMant(m, recargar) {
    const c = (l, v, w) => `<div${w ? ' class="ancho"' : ""}><small>${l}</small>${v || "—"}</div>`;
    const v = modal("OTM " + m.numero_otm, `<div class="ficha">${c("Código patrimonial", esc(m.codigo_patrimonial))}${c("Equipo", esc(m.denominacion_equipo))}${c("Tipo", esc(TIPOS[m.tipo_mantenimiento] || m.tipo_mantenimiento))}${c("Estado OTM", esc(ESTADOS[m.estado_otm] || m.estado_otm))}${c("Unidad prestadora", esc(m.unidad_prestadora))}${c("Servicio asistencial", esc(m.servicio_asistencial))}${c("Cobertura", esc(m.cobertura))}${c("Ejecutor", esc(m.ejecutor))}${c("Fecha inicio", fdate(m.fecha_inicio))}${c("Fecha término", fdate(m.fecha_termino))}${c("HH programadas / ejecutadas", esc((m.horas_hombre_programadas ?? "—") + " / " + (m.horas_hombre_ejecutadas ?? "—")))}${c("Costo repuestos", money(m.costo_repuesto))}${c("Costo mano de obra", money(m.costo_mano_obra))}${c("Costo total", money(m.costo_total))}${c("Descripción de actividades", esc(m.descripcion_actividades), 1)}</div>
      <div class="acciones">${admin() ? '<button class="btn rojo sm" id="dm">Eliminar</button><button class="btn sm" id="em">Editar</button>' : ""}<button class="btn ghost sm" id="cm">Cerrar</button></div>`);
    v.querySelector("#cm").onclick = v.close;
    if (admin()) {
      v.querySelector("#em").onclick = () => { v.close(); formEntidad("mantenimientos", m, recargar); };
      v.querySelector("#dm").onclick = () => { v.close(); eliminar("mantenimientos", m, recargar); };
    }
  }
  async function pantallaMantenimientos() {
    cargando("Mantenimientos", "m");
    let mt, eq; try { [mt, eq] = await Promise.all([leerTodo("mantenimientos"), leerTodo("equipos", "codigo_patrimonial,denominacion_especifica")]); } catch (e) { return errorPantalla(e); }
    const nombres = Object.fromEntries(eq.map((e) => [e.codigo_patrimonial, e.denominacion_especifica]));
    mt.sort((a, b) => String(b.fecha_inicio || "").localeCompare(String(a.fecha_inicio || "")));
    const so = (o) => Object.entries(o).map(([k, v]) => `<option value="${k}">${k} · ${v}</option>`).join("");
    $c().innerHTML = `<div class="barra-herr"><input id="q" type="search" placeholder="Código patrimonial o N° OTM…"><select id="ft"><option value="">Todos los tipos</option>${so(TIPOS)}</select><select id="fe"><option value="">Todos los estados</option>${so(ESTADOS)}</select>${admin() ? '<button class="btn" id="nuevo">+ Nuevo mantenimiento</button>' : ""}</div><p class="cuenta" id="cta"></p><div id="tab"></div>`;
    const recargar = () => pantallaMantenimientos();
    const pintar = () => {
      const q = norm(document.getElementById("q").value);
     const tipo = document.getElementById("ft").value;
const estado = document.getElementById("fe").value;
const r = mt.filter((m) => (!tipo || m.tipo_mantenimiento === tipo) && (!estado || m.estado_otm === estado) && (!q || norm(m.codigo_patrimonial + " " + m.numero_otm).includes(q)));
      document.getElementById("cta").textContent = `${r.length} de ${mt.length} registros · Costo: ${money(r.reduce((a, m) => a + (Number(m.costo_total) || 0), 0))}`;
      document.getElementById("tab").innerHTML = tablaMant(r, nombres); enlazarMant(r, recargar);
    };
    ["q", "ft", "fe"].forEach((id) => document.getElementById(id).addEventListener("input", pintar));
    if (admin()) document.getElementById("nuevo").onclick = () => formEntidad("mantenimientos", null, recargar);
    pintar();
  }

  // ---------- Códigos QR ----------
  const qrImg = (id, w = 320) => QRCode.toDataURL(urlEquipo(id), { width: w, margin: 2, errorCorrectionLevel: "M" });
  async function pantallaQR(foco) {
    cargando("Códigos QR", "q");
    let eq; try { eq = await leerTodo("equipos", "id,codigo_patrimonial,denominacion_especifica,servicio"); } catch (e) { return errorPantalla(e); }
    $c().innerHTML = `<div class="barra-herr"><input id="q" type="search" placeholder="Buscar equipo…"><button class="btn" id="imp">Imprimir etiquetas visibles</button></div><p class="alerta info">Cada QR contiene el identificador interno (UUID) del equipo. Quien lo escanee deberá iniciar sesión para ver la ficha.</p><div class="qr-grid" id="g"></div>`;
    let vis = [];
    const pintar = async () => {
      const q = norm(document.getElementById("q").value);
      vis = eq.filter((e) => (foco ? e.id === foco && !q : true) && (!q || norm(e.codigo_patrimonial + " " + e.denominacion_especifica).includes(q)));
      const imgs = await Promise.all(vis.map((e) => qrImg(e.id)));
      vis.forEach((e, i) => (e.img = imgs[i]));
      document.getElementById("g").innerHTML = vis.map((e) => `<div class="qr-card"><img src="${e.img}" alt="QR"><b>${esc(e.denominacion_especifica)}</b><small class="mono">${esc(e.codigo_patrimonial)}</small><div class="acciones" style="justify-content:center"><a class="btn sm" download="QR_${esc(e.codigo_patrimonial)}.png" href="${e.img}">Descargar</a></div></div>`).join("") || '<div class="vacio">Sin equipos</div>';
    };
    document.getElementById("q").addEventListener("input", pintar);
    document.getElementById("imp").onclick = () => {
      const w = window.open("", "_blank");
      if (!w) return toast("Permite las ventanas emergentes para imprimir", 1);
      w.document.write(`<html><head><title>Etiquetas QR</title><style>body{font-family:Arial;margin:12px}.g{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.t{border:1px dashed #888;padding:10px;text-align:center;page-break-inside:avoid}.t img{width:170px}.t b{display:block;font-size:12px}.t small{font-size:11px}</style></head><body><div class="g">${vis.map((e) => `<div class="t"><div style="font-size:11px;color:#0a3d8f"><b>EsSalud · Hosp. Sabogal</b></div><img src="${e.img}"><b>${esc(e.denominacion_especifica)}</b><small>${esc(e.codigo_patrimonial)}</small></div>`).join("")}</div><script>window.onload=()=>setTimeout(()=>print(),300)<\/script></body></html>`);
      w.document.close();
    };
    pintar();
  }

  // ---------- Importaciones ----------
  const ALIAS = { codigo: "codigo_patrimonial", cod_patrimonial: "codigo_patrimonial", denominacion: "denominacion_especifica", otm: "numero_otm", n_otm: "numero_otm", nro_otm: "numero_otm", n_de_otm: "numero_otm", tipo_de_mantenimiento: "tipo_mantenimiento", estado_de_otm: "estado_otm", actividades: "descripcion_actividades", fecha_termino: "fecha_termino", fecha_fin: "fecha_termino", costo: "costo_total", denominacion_del_equipo: "denominacion_equipo", tipo_equipo: "tipo_equipamiento" };
  function aFecha(v) {
    if (v === null || v === undefined || v === "") return [null, 0];
    if (v instanceof Date && !isNaN(v)) return [new Date(v.getTime() + 43200000).toISOString().slice(0, 10), 0];
    const s = String(v).trim(); let m;
    if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return [`${m[1]}-${m[2]}-${m[3]}`, 0];
    if ((m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/))) return [`${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`, 0];
    return [null, 1];
  }
  let impEstado = null;
  function pantallaImportar() {
    if (!admin()) return pantallaAcceso();
    shell("Importaciones", "x", `
      <div class="zona"><div class="barra-herr" style="justify-content:center">
        <select id="ti"><option value="equipos">Inventario de equipos</option><option value="mantenimientos">Mantenimientos</option></select>
        <input id="fi" type="file" accept=".xlsx,.xls,.csv"></div>
        <p class="cuenta">Obligatorios — equipos: codigo_patrimonial, denominacion_especifica · mantenimientos: numero_otm, codigo_patrimonial, tipo_mantenimiento (PP/CP/CI), estado_otm (C/E/PF/PR/R/A). Usa como encabezados los nombres reales de las columnas (p. ej. numero_otm, tipo_mantenimiento, fecha_termino, costo_total).</p></div>
      <div id="prev"></div><h3 style="color:var(--azul-osc);margin:24px 0 10px">Historial de importaciones</h3><div id="hist"></div>`);
    document.getElementById("fi").onchange = (ev) => analizar(ev.target.files[0], document.getElementById("ti").value);
    histImp();
  }
  async function histImp() {
    const { data, error } = await sb.from("importaciones").select("*").order("fecha_importacion", { ascending: false }).limit(20);
    document.getElementById("hist").innerHTML = error ? `<div class="alerta">${esc(error.message)}</div>` : `<div class="tabla-wrap"><table><thead><tr><th>Fecha</th><th>Usuario</th><th>Tipo</th><th>Archivo</th><th>Servicio</th><th>Registros</th><th>Detalle</th></tr></thead><tbody>${(data || []).map((h) => `<tr><td>${h.fecha_importacion ? new Date(h.fecha_importacion).toLocaleString("es-PE") : "—"}</td><td>${esc(h.usuario_importacion || "—")}</td><td>${esc(h.tipo_importacion || "—")}</td><td>${esc(h.nombre_archivo || "—")}</td><td>${esc(h.servicio || "—")}</td><td>${h.cantidad_registros ?? "—"}</td><td>${esc(h.observaciones || "")}</td></tr>`).join("") || '<tr><td colspan="7" class="vacio">Sin importaciones registradas</td></tr>'}</tbody></table></div>`;
  }
  async function analizar(file, tipo) {
    if (!file) return;
    const $p = document.getElementById("prev"); $p.innerHTML = '<div class="splash" style="height:20vh"><div class="spinner"></div></div>';
    let filas;
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
      filas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: true });
    } catch (e) { return ($p.innerHTML = `<div class="alerta">No se pudo leer el archivo: ${esc(e.message)}</div>`); }
    if (!filas.length) return ($p.innerHTML = '<div class="alerta">El archivo no tiene filas.</div>');
    const E = ENT[tipo], cols = E.f.map((f) => f[0]);
    let existentes, equiposCods, eqMap = {};
    try {
      existentes = new Set((await leerTodo(tipo, E.key)).map((x) => x[E.key]));
      if (tipo === "mantenimientos") { const l = await leerTodo("equipos", "codigo_patrimonial,denominacion_especifica"); equiposCods = new Set(l.map((x) => x.codigo_patrimonial)); eqMap = Object.fromEntries(l.map((x) => [x.codigo_patrimonial, x.denominacion_especifica])); }
    } catch (e) { return ($p.innerHTML = `<div class="alerta">${esc(e.message)}</div>`); }
    const vistos = new Set(), res = [];
    filas.forEach((raw, i) => {
      const r = {}, msgs = [], rech = [];
      Object.entries(raw).forEach(([h, v]) => { let k = norm(h).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""); k = ALIAS[k] || (k === "tipo" ? (tipo === "equipos" ? "tipo_equipamiento" : "tipo_mantenimiento") : k); if (cols.includes(k)) r[k] = v instanceof Date ? v : v === null ? null : typeof v === "string" ? v.trim() || null : v; });
      E.f.forEach(([k, , t, req, o]) => {
        let v = r[k] ?? null;
        if (t === "date") { const [f, mal] = aFecha(v); if (mal) msgs.push(`${k} con formato inválido (se omite)`); r[k] = f; }
        else if (t === "number") { if (v !== null) { const n = Number(String(v).replace(/[^\d.\-]/g, "")); if (isNaN(n)) { msgs.push(`${k} inválido (se omite)`); r[k] = null; } else r[k] = n; } }
        else if (t === "select") { v = v === null ? null : String(v).toUpperCase(); r[k] = v; if (v && !o.some((x) => x[0] === v)) rech.push(`${k} "${v}" no válido`); }
        else r[k] = v === null ? null : String(v);
        if (req && (r[k] === null || r[k] === "")) rech.push(`falta ${k}`);
      });
      const clave = r[E.key];
      if (clave) { if (vistos.has(clave)) rech.push("duplicado dentro del archivo"); vistos.add(clave); }
      if (tipo === "mantenimientos" && r.codigo_patrimonial && !equiposCods.has(r.codigo_patrimonial)) rech.push("el código patrimonial no existe en inventario");
      if (tipo === "mantenimientos") {
        if (!r.denominacion_equipo && eqMap[r.codigo_patrimonial]) r.denominacion_equipo = eqMap[r.codigo_patrimonial];
        if (r.costo_total === null && (r.costo_repuesto != null || r.costo_mano_obra != null)) r.costo_total = (r.costo_repuesto || 0) + (r.costo_mano_obra || 0);
      }
      if (r.fecha_inicio && r.fecha_termino && r.fecha_termino < r.fecha_inicio) msgs.push("fecha término anterior al inicio");
      const existe = clave && existentes.has(clave);
      if (existe) msgs.unshift("ya existe (se puede actualizar)");
      res.push({ fila: i + 2, r, existe, estado: rech.length ? "rechazado" : msgs.length ? "observado" : "correcto", msgs: rech.concat(msgs) });
    });
    impEstado = { tipo, file: file.name, res };
    const n = (s) => res.filter((x) => x.estado === s).length;
    $p.innerHTML = `<div class="resumen"><span class="chip ok">${n("correcto")} correctos</span><span class="chip warn">${n("observado")} observados</span><span class="chip bad">${n("rechazado")} rechazados</span><span class="chip">${res.length} filas</span></div>
      <div class="barra-herr"><label><input type="checkbox" id="upd"> Actualizar registros que ya existen (si no, se omiten)</label><span style="flex:1"></span><button class="btn" id="go" ${n("rechazado") === res.length ? "disabled" : ""}>Confirmar importación</button></div>
      <div class="tabla-wrap" style="max-height:420px;overflow:auto"><table><thead><tr><th>Fila</th><th>Estado</th><th>${esc(E.key)}</th><th>Detalle</th></tr></thead><tbody>${res.map((x) => `<tr><td>${x.fila}</td><td><span class="chip ${x.estado === "correcto" ? "ok" : x.estado === "observado" ? "warn" : "bad"}">${x.estado}</span></td><td class="mono">${esc(x.r[E.key] || "—")}</td><td>${esc(x.msgs.join("; "))}</td></tr>`).join("")}</tbody></table></div>`;
    document.getElementById("go").onclick = ejecutarImport;
  }
  async function ejecutarImport() {
    const { tipo, file, res } = impEstado, E = ENT[tipo], upd = document.getElementById("upd").checked;
    const go = document.getElementById("go"); go.disabled = true; go.textContent = "Importando…";
    const nuevos = res.filter((x) => x.estado !== "rechazado" && !x.existe).map((x) => x.r);
    const aActualizar = upd ? res.filter((x) => x.estado !== "rechazado" && x.existe) : [];
    let fallos = 0;
    for (let i = 0; i < nuevos.length; i += 200) {
      const { error } = await sb.from(E.t).insert(nuevos.slice(i, i + 200));
      if (error) { fallos += nuevos.slice(i, i + 200).length; toast(error.message, 1); }
    }
    for (const x of aActualizar) {
      const { [E.key]: k, ...resto } = x.r;
      Object.keys(resto).forEach((c) => resto[c] === null && delete resto[c]); // no borra datos con celdas vacías
      const { error } = await sb.from(E.t).update(resto).eq(E.key, k);
      if (error) fallos++;
    }
    const hechos = nuevos.length + aActualizar.length - fallos;
    const n = (s) => res.filter((x) => x.estado === s).length;
    const serv = [...new Set(res.map((x) => x.r.servicio || x.r.servicio_asistencial).filter(Boolean))].join(", ").slice(0, 200) || null;
    await sb.from("importaciones").insert({ nombre_archivo: file, tipo_importacion: tipo, servicio: serv, cantidad_registros: hechos, fecha_importacion: new Date().toISOString(), usuario_importacion: session.user.email,
      observaciones: `Filas: ${res.length}. Correctas: ${n("correcto")}, observadas: ${n("observado")}, rechazadas: ${n("rechazado")}. Nuevos: ${nuevos.length - fallos}, actualizados: ${aActualizar.length}, con error: ${fallos}.` });
    toast(`Importación terminada: ${hechos} registros guardados${fallos ? `, ${fallos} con error` : ""}`, fallos > 0);
    document.getElementById("prev").innerHTML = ""; impEstado = null; histImp();
  }
  function pantallaAcceso() { shell("Acceso restringido", "", `<div class="alerta">Esta sección es solo para administradores.</div>`); }

  // ---------- router ----------
  async function render() {
    if (!configurado) return pantallaSinConfig();
    if (!session) return pantallaLogin();
    const h = location.hash || "#/";
    let m;
    if ((m = h.match(/^#\/equipo\/([0-9a-fA-F-]{36})$/))) return pantallaFicha(m[1]);
    if (h.startsWith("#/inventario")) return pantallaInventario();
    if (h.startsWith("#/mantenimientos")) return pantallaMantenimientos();
    if ((m = h.match(/^#\/qr\/([0-9a-fA-F-]{36})$/))) return pantallaQR(m[1]);
    if (h.startsWith("#/qr")) return pantallaQR();
    if (h.startsWith("#/importar")) return pantallaImportar();
    return pantallaDashboard();
  }
  async function cargarRol() {
    rol = "consulta";
    if (!session) return;
    const { data } = await sb.from("perfiles").select("rol").eq("id", session.user.id).maybeSingle();
    if (data?.rol === "admin") rol = "admin";
  }
  async function iniciar() {
    if (!configurado) return render();
    session = (await sb.auth.getSession()).data.session;
    await cargarRol();
    sb.auth.onAuthStateChange(async (_e, s) => {
      const cambio = (!!s) !== (!!session) || s?.user.id !== session?.user.id;
      session = s;
      if (cambio) { await cargarRol(); render(); }
    });
    window.addEventListener("hashchange", render);
    render();
  }
  iniciar();
})();

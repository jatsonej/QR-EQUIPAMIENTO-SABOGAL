/* ============================================================
   Sistema QR de Equipamiento – Hospital Sabogal
   Paso 1: conexión, login, rutas protegidas y dashboard
   ============================================================ */
(function () {
  const cfg = window.APP_CONFIG || {};
  const configurado = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("PEGA_AQUI") && !cfg.SUPABASE_ANON_KEY.includes("PEGA_AQUI");

  const $app = document.getElementById("app");
  const sb = configurado ? supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;
  let session = null;

  // ---------- utilidades ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ICON = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/></svg>',
    box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/></svg>',
    wrench: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0 5 5L21 13l-8 8a2.8 2.8 0 0 1-4-4l8-8z"/></svg>',
    qr: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M20 20h1v1"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4m0 0l-4 4m4-4l4 4M4 20h16"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>'
  };

  // Lee TODAS las filas de una tabla (Supabase devuelve máx. 1000 por consulta)
  async function leerTodo(tabla, columnas) {
    const paso = 1000; let desde = 0; let todo = [];
    while (true) {
      const { data, error } = await sb.from(tabla).select(columnas).range(desde, desde + paso - 1);
      if (error) throw error;
      todo = todo.concat(data);
      if (data.length < paso) break;
      desde += paso;
    }
    return todo;
  }

  function claseEstado(e) {
    const t = String(e || "").toUpperCase();
    if (/INOPERATIV|BAJA|MALOGR|AVERI/.test(t)) return "bad";
    if (/OPERATIV/.test(t)) return "ok";
    return "warn";
  }

  // ---------- pantallas ----------
  function pantallaSinConfig() {
    $app.innerHTML = `
      <div class="login-panel" style="min-height:100vh"><div class="login-box">
        <h2>Falta configurar Supabase</h2>
        <p class="sub">Abre el archivo <b>config.js</b> y pega la <b>Project URL</b> y la clave <b>anon public</b> de tu proyecto QR-EQUIPAMIENTO-SABOGAL (Supabase › Project Settings › API).</p>
      </div></div>`;
  }

  function pantallaLogin(mensaje) {
    $app.innerHTML = `
      <div class="login-wrap">
        <div class="login-hero">
          <div class="brand"><div class="logo">QR</div><div><b>EsSalud</b><span>Hospital Alberto Sabogal Sologuren</span></div></div>
          <div>
            <h1>Gestión del equipamiento hospitalario</h1>
            <p>Consulta la ficha técnica y el historial de mantenimiento de cada equipo escaneando su código QR.</p>
          </div>
          <small>Acceso restringido a personal autorizado</small>
        </div>
        <div class="login-panel">
          <form class="login-box" id="f-login" autocomplete="on">
            <h2>Iniciar sesión</h2>
            <p class="sub">Ingresa con tu correo institucional autorizado.</p>
            <div id="msg">${mensaje ? `<div class="alerta info">${esc(mensaje)}</div>` : ""}</div>
            <div class="campo"><label for="email">Correo electrónico</label><input id="email" type="email" required autocomplete="username"></div>
            <div class="campo"><label for="pass">Contraseña</label><input id="pass" type="password" required autocomplete="current-password"></div>
            <button class="btn block" id="btn-login" type="submit">Ingresar</button>
          </form>
        </div>
      </div>`;
    document.getElementById("f-login").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const btn = document.getElementById("btn-login");
      const msg = document.getElementById("msg");
      btn.disabled = true; btn.textContent = "Ingresando…"; msg.innerHTML = "";
      const { error } = await sb.auth.signInWithPassword({
        email: document.getElementById("email").value.trim(),
        password: document.getElementById("pass").value
      });
      if (error) {
        btn.disabled = false; btn.textContent = "Ingresar";
        const m = /invalid login/i.test(error.message) ? "Correo o contraseña incorrectos." : "No se pudo iniciar sesión: " + error.message;
        msg.innerHTML = `<div class="alerta">${esc(m)}</div>`;
      }
      // si fue exitoso, onAuthStateChange vuelve a renderizar y se respeta el hash (#/equipo/<id>) del QR
    });
  }

  function shell(titulo, rutaActiva, cuerpo) {
    const mail = session.user.email || "";
    const nav = (href, ico, txt, activo, pronto) =>
      `<a href="${href}" class="${activo ? "activo" : ""} ${pronto ? "pronto" : ""}">${ICON[ico]}<span>${txt}</span>${pronto ? '<span class="tag">pronto</span>' : ""}</a>`;
    $app.innerHTML = `
      <div class="shell">
        <aside class="side" id="side">
          <div class="brand"><div class="logo">QR</div><div><b>Equipamiento</b><span>Hospital Sabogal</span></div></div>
          <nav class="nav">
            ${nav("#/", "home", "Panel principal", rutaActiva === "dashboard")}
            ${nav("#/inventario", "box", "Inventario", false, true)}
            ${nav("#/mantenimientos", "wrench", "Mantenimientos", false, true)}
            ${nav("#/qr", "qr", "Códigos QR", false, true)}
            ${nav("#/importar", "upload", "Importaciones", false, true)}
          </nav>
          <div class="pie">EsSalud · Piloto Hematología</div>
        </aside>
        <div class="velo" id="velo"></div>
        <div class="main">
          <header class="top">
            <button class="menu-btn" id="menu-btn" aria-label="Menú">${ICON.menu}</button>
            <h1>${esc(titulo)}</h1><div class="espacio"></div>
            <div class="usuario"><span class="mail">${esc(mail)}</span><div class="avatar">${esc(mail.charAt(0).toUpperCase())}</div>
              <button class="btn ghost" id="btn-salir" style="padding:8px 14px">Salir</button></div>
          </header>
          <main class="contenido">${cuerpo}</main>
        </div>
      </div>`;
    const side = document.getElementById("side"), velo = document.getElementById("velo");
    document.getElementById("menu-btn").onclick = () => { side.classList.add("abierto"); velo.classList.add("on"); };
    velo.onclick = () => { side.classList.remove("abierto"); velo.classList.remove("on"); };
    document.getElementById("btn-salir").onclick = async () => { await sb.auth.signOut(); location.hash = "#/"; };
  }

  // ---------- Dashboard ----------
  async function pantallaDashboard() {
    shell("Panel principal", "dashboard", `<div class="splash" style="height:50vh"><div class="spinner"></div></div>`);
    let equipos, mants;
    try {
      [equipos, mants] = await Promise.all([
        leerTodo("equipos", "id,servicio,estado,codigo_patrimonial"),
        leerTodo("mantenimientos", "codigo_patrimonial")
      ]);
    } catch (e) {
      document.querySelector(".contenido").innerHTML =
        `<div class="alerta">No se pudieron leer los datos: ${esc(e.message)}. Revisa las políticas RLS (archivo verificar_rls.sql).</div>`;
      return;
    }

    const conHist = new Set(mants.map((m) => m.codigo_patrimonial));
    const con = equipos.filter((e) => conHist.has(e.codigo_patrimonial)).length;
    const sin = equipos.length - con;
    const contar = (campo) => {
      const m = {};
      equipos.forEach((e) => { const k = (e[campo] || "SIN DATO").trim(); m[k] = (m[k] || 0) + 1; });
      return Object.entries(m).sort((a, b) => b[1] - a[1]);
    };
    const barras = (lista, tono) => {
      const max = Math.max(1, ...lista.map((x) => x[1]));
      return lista.map(([k, v]) => `
        <div class="barra"><div class="fila"><span>${esc(k)}</span><span>${v}</span></div>
        <div class="pista"><div class="relleno ${tono ? claseEstado(k) : ""}" style="width:${(v / max) * 100}%"></div></div></div>`).join("") || '<div class="vacio">Sin datos</div>';
    };
    const card = (cls, ico, num, lbl) => `<div class="stat ${cls}"><div class="ico">${ICON[ico]}</div><div class="num">${num}</div><div class="lbl">${lbl}</div></div>`;

    document.querySelector(".contenido").innerHTML = `
      <div class="buscador">${ICON.search}
        <input id="q" type="search" placeholder="Buscar por código patrimonial, denominación, marca, modelo o serie…" autocomplete="off">
        <div id="res"></div>
      </div>
      <div class="stats">
        ${card("", "box", equipos.length, "Equipos registrados")}
        ${card("ok", "check", con, "Con historial de mantenimiento")}
        ${card("warn", "alert", sin, "Sin historial de mantenimiento")}
        ${card("", "list", mants.length, "Registros de mantenimiento (OTM)")}
      </div>
      <div class="grid2">
        <div class="panel"><h3>Equipos por servicio</h3>${barras(contar("servicio"), false)}</div>
        <div class="panel"><h3>Equipos por estado operativo</h3>${barras(contar("estado"), true)}</div>
      </div>`;

    // buscador
    const $q = document.getElementById("q"), $res = document.getElementById("res");
    let t;
    $q.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const q = $q.value.trim().replace(/[%,()*\\]/g, " ").trim();
        if (q.length < 2) { $res.innerHTML = ""; return; }
        const campos = ["codigo_patrimonial", "denominacion_especifica", "marca", "modelo", "serie"];
        const { data, error } = await sb.from("equipos")
          .select("id,codigo_patrimonial,denominacion_especifica,marca,modelo,serie,servicio")
          .or(campos.map((c) => `${c}.ilike.%${q}%`).join(",")).limit(15);
        if (error) { $res.innerHTML = `<div class="resultados"><div class="vacio">Error: ${esc(error.message)}</div></div>`; return; }
        $res.innerHTML = `<div class="resultados">` + (data.length ? data.map((e) => `
          <a class="res" href="#/equipo/${esc(e.id)}"><div><b>${esc(e.denominacion_especifica)}</b>
          <small>${esc([e.marca, e.modelo, e.serie && "S/N " + e.serie, e.servicio].filter(Boolean).join(" · "))}</small></div>
          <span class="cod">${esc(e.codigo_patrimonial)}</span></a>`).join("") : '<div class="vacio">Sin resultados</div>') + `</div>`;
      }, 250);
    });
  }

  // Marcador de posición: la ficha se construye en el Paso 2
  function pantallaEquipoPendiente(id) {
    shell("Ficha del equipo", "", `<div class="placeholder"><h3 style="color:var(--azul-osc);margin-bottom:8px">Sesión verificada ✔</h3>
      <p>Esta es la URL que abrirá cada QR:</p><p style="margin:10px 0"><code>${esc(location.origin + location.pathname)}#/equipo/${esc(id)}</code></p>
      <p>La ficha técnica completa se construye en el siguiente paso.</p>
      <p style="margin-top:16px"><a class="btn ghost" href="#/">Volver al panel</a></p></div>`);
  }

  // ---------- router ----------
  function render() {
    if (!configurado) return pantallaSinConfig();
    if (!session) return pantallaLogin();            // el hash (#/equipo/<id>) se conserva para después del login
    const h = location.hash || "#/";
    const m = h.match(/^#\/equipo\/([0-9a-fA-F-]{36})$/);
    if (m) return pantallaEquipoPendiente(m[1]);
    return pantallaDashboard();
  }

  async function iniciar() {
    if (!configurado) return render();
    const { data } = await sb.auth.getSession();
    session = data.session;
    sb.auth.onAuthStateChange((evento, s) => {
      const cambio = (!!s) !== (!!session);
      session = s;
      if (cambio) render();                           // evita re-renderizar en refrescos de token
    });
    window.addEventListener("hashchange", render);
    render();
  }
  iniciar();
})();

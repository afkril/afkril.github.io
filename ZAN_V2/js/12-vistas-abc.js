// ===== ZAN 2.8 — MODOS DE VISTA A / B / C =====
// A · Planilla Densa   B · Carril por Proveedor   C · Solo con Datos (por defecto)
// + 4 clásicos que se conservan: Pestañas, Tarjetas, Lista y Acordeón
// Regla de oro: NO se toca el modelo de datos. Los tres modos trabajan sobre
// el mismo DOM que genera initGrid() (mismos IDs fac-/cant-/val-/punit-),
// así que calcular(), Guardar, Exportar, Resumen y Validar Facturas no cambian.
// Solo se muestra/oculta y se agregan controles de navegación.

var MODOS_VISTA_ABC = ['planilla', 'carril', 'solo-datos', 'tabs', 'cards', 'list', 'accordion'];
var VISTA_POR_DEFECTO = 'solo-datos';

function migrarVistaGuardada(v) {
    // Los 7 modos son válidos: 3 nuevos (A/B/C) + 4 clásicos. Solo un valor
    // desconocido migra a C, que es el modo por defecto.
    return MODOS_VISTA_ABC.indexOf(v) !== -1 ? v : VISTA_POR_DEFECTO;
}

// Estado propio de los modos (no se guarda en Firebase, es solo vista)
var mostrarVaciosPorSemana = {};   // { semana: true } en modo C
var carrilSeleccionado = {};       // { semana: provId } en modo B

// ---------- Cambio de modo (reemplaza al de 09-ui-drawers.js) ----------
function setVistaMode(modo) {
    modo = migrarVistaGuardada(modo);
    vistaActual = modo;
    try { localStorage.setItem('zan_vista', modo); } catch (e) {}
    applyVistaMode(modo);
    MODOS_VISTA_ABC.forEach(function (m) {
        var card = document.getElementById('vista-card-' + m);
        if (card) card.classList.toggle('activo', m === modo);
    });
}

function applyVistaMode(modo) {
    modo = migrarVistaGuardada(modo);
    vistaActual = modo;
    document.body.setAttribute('data-view', modo);
    // El modo clásico Acordeón sigue necesitando su configuración de headers.
    if (modo === 'accordion') {
        if (typeof setupAccordionMode === 'function') setupAccordionMode();
    } else if (typeof cleanupAccordionMode === 'function') {
        cleanupAccordionMode();
    }
    MODOS_VISTA_ABC.forEach(function (m) {
        var card = document.getElementById('vista-card-' + m);
        if (card) card.classList.toggle('activo', m === modo);
    });
    aplicarVistaActual();
}

// Se llama después de cada render (initGrid), cambio de semana y cada cálculo.
function aplicarVistaActual() {
    if (typeof vistaActual === 'undefined') return;
    asegurarControlesVista();
    var semanas = parseInt(document.getElementById('num-semanas')?.value) || 4;
    // Al regenerar el grid los paneles pierden el envoltorio del acordeón: rehacerlo.
    if (vistaActual === 'accordion' && typeof setupAccordionMode === 'function') setupAccordionMode();
    for (var s = 1; s <= semanas; s++) {
        if (vistaActual === 'carril') actualizarCarril(s);
        if (vistaActual === 'solo-datos') aplicarSoloDatos(s);
        if (vistaActual !== 'solo-datos') {
            // En A y B no se oculta nada: limpiar marcas de C para no dejar estado viejo.
            var panel = document.getElementById('panel-' + s);
            if (panel) {
                panel.querySelectorAll('tr.fila-vacia').forEach(function (tr) { tr.classList.remove('fila-vacia'); });
                panel.querySelectorAll('.provider-section.prov-sin-datos').forEach(function (sec) { sec.classList.remove('prov-sin-datos'); });
            }
        }
    }
}

// Hook que se invoca al final de calcular(s): re-evalúa la semana sin
// esconder jamás la fila que se está editando en ese momento.
function onCalcularVista(s) {
    if (vistaActual === 'solo-datos') aplicarSoloDatos(s);
    if (vistaActual === 'carril') actualizarCarrilCuentas(s);
}

// ---------- Controles inyectados (se recrean con cada initGrid) ----------
function asegurarControlesVista() {
    document.querySelectorAll('.semana-panel').forEach(function (panel) {
        var s = parseInt(panel.id.replace('panel-', ''), 10);
        if (!s) return;

        // Botón "Ver vacíos" en el encabezado de la semana (solo visible en C)
        var infoRow = panel.querySelector('.panel-info-row');
        if (infoRow && !infoRow.querySelector('.solo-toggle')) {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'solo-toggle';
            btn.title = 'Mostrar u ocultar los productos sin datos de esta semana';
            btn.onclick = function () { toggleMostrarVacios(s); };
            infoRow.appendChild(btn);
        }
        var toggle = panel.querySelector('.solo-toggle');
        if (toggle) {
            toggle.classList.toggle('activo', !!mostrarVaciosPorSemana[s]);
            toggle.innerHTML = mostrarVaciosPorSemana[s]
                ? '<i class="fa-solid fa-eye"></i> Ocultar vacíos'
                : '<i class="fa-solid fa-eye-slash"></i> Ver vacíos';
        }

        // Carril de proveedores (solo visible en B)
        if (!panel.querySelector('.carril-nav')) {
            var nav = document.createElement('div');
            nav.className = 'carril-nav';
            var primerProv = panel.querySelector('.provider-section');
            if (primerProv) panel.insertBefore(nav, primerProv);
            else panel.appendChild(nav);
        }
        var navEl = panel.querySelector('.carril-nav');
        if (navEl && !navEl.dataset.poblado) {
            navEl.dataset.poblado = '1';
            navEl.innerHTML = '<span class="carril-label">Proveedor</span>';
            getProveedoresOrdenados().forEach(function (prov) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'carril-btn';
                b.dataset.prov = prov.id;
                b.dataset.semana = s;
                b.onclick = function () { setCarrilProveedor(s, prov.id); };
                navEl.appendChild(b);
            });
            var sig = document.createElement('button');
            sig.type = 'button';
            sig.className = 'carril-btn-siguiente';
            sig.innerHTML = 'Siguiente proveedor <i class="fa-solid fa-chevron-right"></i>';
            sig.onclick = function () { siguienteProveedorCarril(s); };
            navEl.appendChild(sig);
        }

        // Contenedor de chips "+ producto" por proveedor (solo visible en C)
        panel.querySelectorAll('.provider-section').forEach(function (sec) {
            if (!sec.querySelector('.solo-agregar')) {
                var cont = sec.querySelector('.provider-content');
                if (cont) {
                    var div = document.createElement('div');
                    div.className = 'solo-agregar';
                    cont.appendChild(div);
                }
            }
        });
    });
}

// ---------- C · SOLO CON DATOS ----------
function filaTieneDatos(s, pid) {
    var fac = document.getElementById('fac-' + s + '-' + pid);
    var cant = document.getElementById('cant-' + s + '-' + pid);
    var val = document.getElementById('val-' + s + '-' + pid);
    var tieneFac = !!(fac && fac.value && fac.value.trim() !== '');
    var tieneCant = !!(cant && (parseFloat(cant.value) || 0) > 0);
    var tieneVal = false;
    if (val && val.value) {
        try { tieneVal = limpiarNum(val.value) > 0; } catch (e) { tieneVal = false; }
    }
    return tieneFac || tieneCant || tieneVal;
}

function aplicarSoloDatos(s) {
    var panel = document.getElementById('panel-' + s);
    if (!panel) return;
    var verVacios = !!mostrarVaciosPorSemana[s];

    panel.querySelectorAll('.provider-section').forEach(function (sec) {
        var content = sec.querySelector('.provider-content');
        var provId = content ? (content.id || '').replace('prov-content-' + s + '-', '') : '';
        var visibles = 0;
        var ocultos = [];

        sec.querySelectorAll('tbody tr').forEach(function (tr) {
            var cantInput = tr.querySelector('[id^="cant-' + s + '-"]');
            if (!cantInput) return;
            var pid = cantInput.id.replace('cant-' + s + '-', '');
            var conDatos = filaTieneDatos(s, pid);
            var forzada = tr.classList.contains('fila-forzada');
            var editando = tr.contains(document.activeElement);
            if (verVacios || conDatos || forzada || editando) {
                tr.classList.remove('fila-vacia');
                if (conDatos) visibles++;
            } else {
                tr.classList.add('fila-vacia');
                ocultos.push(pid);
            }
        });

        sec.classList.toggle('prov-sin-datos', visibles === 0 && !verVacios);

        // Chips para agregar los productos ocultos de este proveedor
        var chips = sec.querySelector('.solo-agregar');
        if (chips) {
            chips.innerHTML = '';
            if (!verVacios && ocultos.length > 0) {
                var label = document.createElement('span');
                label.className = 'solo-agregar-label';
                label.textContent = 'Agregar:';
                chips.appendChild(label);
                ocultos.forEach(function (pid) {
                    var p = (typeof productosBase !== 'undefined')
                        ? productosBase.find(function (x) { return x.id === pid; }) : null;
                    if (!p) return;
                    var chip = document.createElement('button');
                    chip.type = 'button';
                    chip.className = 'solo-chip';
                    chip.textContent = '+ ' + p.nombre;
                    chip.onclick = function () { mostrarFilaProducto(s, pid); };
                    chips.appendChild(chip);
                });
            }
        }
    });
}

function mostrarFilaProducto(s, pid) {
    var cantInput = document.getElementById('cant-' + s + '-' + pid);
    if (!cantInput) return;
    var tr = cantInput.closest('tr');
    if (tr) { tr.classList.remove('fila-vacia'); tr.classList.add('fila-forzada'); }
    aplicarSoloDatos(s);
    if (vistaActual === 'carril') {
        var p = productosBase.find(function (x) { return x.id === pid; });
        if (p) setCarrilProveedor(s, p.proveedor);
    }
    cantInput.focus();
}

function toggleMostrarVacios(s) {
    mostrarVaciosPorSemana[s] = !mostrarVaciosPorSemana[s];
    aplicarVistaActual();
}

// ---------- B · CARRIL POR PROVEEDOR ----------
function proveedoresDeSemana(s) {
    var panel = document.getElementById('panel-' + s);
    if (!panel) return [];
    var ids = [];
    panel.querySelectorAll('.provider-section').forEach(function (sec) {
        var content = sec.querySelector('.provider-content');
        if (content && content.id) ids.push(content.id.replace('prov-content-' + s + '-', ''));
    });
    return ids;
}

function setCarrilProveedor(s, provId) {
    carrilSeleccionado[s] = provId;
    actualizarCarril(s);
}

function siguienteProveedorCarril(s) {
    var ids = proveedoresDeSemana(s);
    if (ids.length === 0) return;
    var actual = carrilSeleccionado[s];
    var idx = ids.indexOf(actual);
    setCarrilProveedor(s, ids[(idx + 1) % ids.length]);
}

function actualizarCarril(s) {
    var panel = document.getElementById('panel-' + s);
    if (!panel) return;
    var ids = proveedoresDeSemana(s);
    if (ids.length === 0) return;
    if (!carrilSeleccionado[s] || ids.indexOf(carrilSeleccionado[s]) === -1) {
        // Preferir el primer proveedor que ya tenga datos; si no, el primero.
        var conDatos = ids.find(function (id) {
            return getProductosByProveedor(id, s).some(function (p) { return filaTieneDatos(s, p.id); });
        });
        carrilSeleccionado[s] = conDatos || ids[0];
    }
    panel.querySelectorAll('.provider-section').forEach(function (sec) {
        var content = sec.querySelector('.provider-content');
        var id = content ? content.id.replace('prov-content-' + s + '-', '') : '';
        var activo = id === carrilSeleccionado[s];
        sec.classList.toggle('carril-activo', activo);
        if (activo && content) content.classList.remove('collapsed');
    });
    actualizarCarrilCuentas(s);
}

function actualizarCarrilCuentas(s) {
    var panel = document.getElementById('panel-' + s);
    if (!panel) return;
    panel.querySelectorAll('.carril-btn[data-prov]').forEach(function (b) {
        var provId = b.dataset.prov;
        var prov = (typeof getProveedorById === 'function') ? getProveedorById(provId) : null;
        var totalEl = document.getElementById('prov-total-' + s + '-' + provId);
        var nConDatos = getProductosByProveedor(provId, s)
            .filter(function (p) { return filaTieneDatos(s, p.id); }).length;
        var total = getProductosByProveedor(provId, s).length;
        b.classList.toggle('activo', carrilSeleccionado[s] === provId);
        b.innerHTML = '<span class="carril-dot" style="background:' + (prov ? prov.color : '#888') + '"></span>'
            + '<span>' + (prov ? prov.nombre : provId) + '</span>'
            + '<span class="carril-count">' + nConDatos + '/' + total + ' · ' + (totalEl ? totalEl.textContent : '$0') + '</span>';
    });
}

// ---------- Duplicar fila: la fila nueva siempre queda visible para llenarla ----------
if (typeof duplicarProductoSemana === 'function') {
    var _duplicarOriginal = duplicarProductoSemana;
    duplicarProductoSemana = function (idOriginal, semana) {
        var antes = (typeof productosBase !== 'undefined') ? productosBase.length : 0;
        _duplicarOriginal(idOriginal, semana);
        setTimeout(function () {
            var nuevos = (typeof productosBase !== 'undefined') ? productosBase.slice(antes) : [];
            if (nuevos.length > 0) {
                var n = nuevos[nuevos.length - 1];
                mostrarFilaProducto(semana, n.id);
            }
        }, 0);
    };
}

// Al cargar, migrar cualquier vista vieja guardada y dejar C por defecto.
(function initVistasABC() {
    try {
        vistaActual = migrarVistaGuardada(localStorage.getItem('zan_vista'));
        localStorage.setItem('zan_vista', vistaActual);
    } catch (e) {
        vistaActual = VISTA_POR_DEFECTO;
    }
    applyVistaMode(vistaActual);
})();

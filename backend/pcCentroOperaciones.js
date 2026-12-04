/**
 * Centro de operaciones PIPC — ciclo activo por empresa y documentos de workflow.
 */

const { repararPadresPipcHuerfanos } = require('./pcPipcAsignacionService');

const PC_OPS_PASOS = ['asignar', 'directorio', 'recorrido', 'documentacion', 'oficio', 'observaciones', 'recorrido_doc', 'resolutivo', 'finalizar'];
const PC_OPS_PASOS_OBLIGATORIOS_FINAL = ['asignar', 'directorio', 'documentacion', 'oficio', 'recorrido_doc', 'resolutivo'];

/** Claves legacy (compatibilidad con ciclos antiguos). */
const PC_WORKFLOW_CLAVES_LEGACY = {
    ops_oficio_ingreso: 'Oficio de Ingreso',
    ops_observacion_1: 'Observación 1',
    ops_observacion_2: 'Observación 2',
    ops_resolutivo_pipc: 'Resolutivo PIPC',
    ops_resolutivo_factibilidad: 'Resolutivo Factibilidad',
    ops_resolutivo_otms: 'Resolutivo OTMS',
    ops_recorrido_doc: 'Recorrido PC'
};

/** @deprecated Usar claves dinámicas ops_oficio_{id} / ops_obs_{id} / ops_resolutivo_{id} */
const PC_WORKFLOW_CLAVES = PC_WORKFLOW_CLAVES_LEGACY;

const CAMPOS_FECHA_CICLO = new Set([
    'fecha_ingreso_tramite',
    'fecha_oficio_observaciones',
    'fecha_aprobacion',
    'fecha_aprobacion_pipc',
    'fecha_aprobacion_factibilidad',
    'fecha_aprobacion_otms'
]);

function parseFechasWorkflow(raw) {
    if (!raw) return {};
    try {
        const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    } catch {
        return {};
    }
}

function parseNotasWorkflow(raw) {
    if (!raw) return {};
    try {
        const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    } catch {
        return {};
    }
}

const CLAVE_RECORRIDO_DOC = 'ops_recorrido_doc';

function claveOficioPipc(padreId) {
    return `ops_oficio_${padreId}`;
}

function claveObs1Pipc(padreId) {
    return `ops_obs1_${padreId}`;
}

function claveObs2Pipc(padreId) {
    return `ops_obs2_${padreId}`;
}

/** Clave de fecha de observaciones por PIPC (en fechas_workflow). */
function claveFechaObsPipc(padreId) {
    return `ops_obs_${padreId}`;
}

/** Clave de origen Cliente/Biznaga por PIPC (en notas_workflow). */
function claveOrigenObsPipc(padreId) {
    return `origen_obs_${padreId}`;
}

function esClaveOrigenObs(clave) {
    return /^origen_obs_\d+$/.test(String(clave || '').trim());
}

function normalizarOrigenObs(valor) {
    const origen = String(valor || '').trim().toLowerCase();
    if (origen === 'cliente' || origen === 'biznaga') return origen;
    return null;
}

function claveResolutivoTipoPipc(padreId, tipo) {
    return `ops_resolutivo_${tipo}_${padreId}`;
}

const RESOLUTIVO_TIPOS = [
    { tipo: 'pipc', label: 'PIPC', tipoSpf29: 'PIPC' },
    { tipo: 'factibilidad', label: 'Factibilidad', tipoSpf29: 'Factibilidad' },
    { tipo: 'otms', label: 'OTMS', tipoSpf29: 'OTMS' }
];

/**
 * Parsea campos de fecha dinámicos del workflow.
 * fecha_oficio_123 → ops_oficio_123
 * fecha_obs_123 → ops_obs_123
 * fecha_resolutivo_pipc_123 → ops_resolutivo_pipc_123
 * (legacy) fecha_resolutivo_123 → ops_resolutivo_pipc_123
 * fecha_recorrido_doc → ops_recorrido_doc
 */
function parseCampoFechaWorkflowDinamico(campo) {
    const c = String(campo || '');
    if (c === 'fecha_recorrido_doc') {
        return { padreId: null, claveWorkflow: CLAVE_RECORRIDO_DOC };
    }

    let m = c.match(/^fecha_oficio_(\d+)$/);
    if (m) return { padreId: Number(m[1]), claveWorkflow: claveOficioPipc(m[1]) };

    m = c.match(/^fecha_obs_(\d+)$/);
    if (m) return { padreId: Number(m[1]), claveWorkflow: claveFechaObsPipc(m[1]) };

    m = c.match(/^fecha_resolutivo_(pipc|factibilidad|otms)_(\d+)$/);
    if (m) return { padreId: Number(m[2]), claveWorkflow: claveResolutivoTipoPipc(m[2], m[1]) };

    // Legacy: fecha_resolutivo_{id} → slot PIPC
    m = c.match(/^fecha_resolutivo_(\d+)$/);
    if (m) return { padreId: Number(m[1]), claveWorkflow: claveResolutivoTipoPipc(m[1], 'pipc') };

    return null;
}

/** @deprecated usar parseCampoFechaWorkflowDinamico */
function parseCampoFechaResolutivoDinamico(campo) {
    return parseCampoFechaWorkflowDinamico(campo);
}

/** Padres PIPC activos (con requisitos reales) asignados a la empresa. */
function listarPipcAsignadosActivos(allDocs = []) {
    const normales = (allDocs || []).filter((doc) => !doc.clave_workflow);
    const hijos = normales.filter((doc) => Number(doc.documento_padre_id || 0) > 0);
    const padresPipc = normales.filter(
        (doc) => !Number(doc.documento_padre_id || 0) && Number(doc.catalogo_documento_id || 0) > 0
    );
    return padresPipc
        .filter((padre) => {
            const subs = hijos
                .filter((hijo) => mismoPadreId(hijo.documento_padre_id, padre.documento_id))
                .filter((hijo) => !esSubtituloOperativo(hijo.nombre_documento));
            return subs.length > 0;
        })
        .map((padre) => {
            const id = Number(padre.documento_id);
            const nombre = String(padre.nombre_documento || `PIPC ${id}`).trim();
            return {
                documento_id: id,
                catalogo_documento_id: Number(padre.catalogo_documento_id) || null,
                nombre_documento: nombre,
                clave_oficio: claveOficioPipc(id),
                clave_obs_1: claveObs1Pipc(id),
                clave_obs_2: claveObs2Pipc(id),
                clave_fecha_obs: claveFechaObsPipc(id),
                clave_resolutivo_pipc: claveResolutivoTipoPipc(id, 'pipc'),
                clave_resolutivo_factibilidad: claveResolutivoTipoPipc(id, 'factibilidad'),
                clave_resolutivo_otms: claveResolutivoTipoPipc(id, 'otms'),
                /** @deprecated compat lectura antigua */
                clave_obs: claveObs1Pipc(id),
                clave_resolutivo: claveResolutivoTipoPipc(id, 'pipc')
            };
        })
        .sort((a, b) => a.nombre_documento.localeCompare(b.nombre_documento, 'es'));
}

function tieneArchivoWorkflow(archivosWorkflow, clave) {
    const a = archivosWorkflow?.[clave];
    return !!(a?.archivo_url || a?.nombre_archivo);
}

function pipcTieneObservacionCargada(archivosWorkflow, pipc) {
    return tieneArchivoWorkflow(archivosWorkflow, pipc?.clave_obs_1)
        || tieneArchivoWorkflow(archivosWorkflow, pipc?.clave_obs_2);
}

/** True si el PIPC está marcado Biznaga y ya tiene al menos un oficio de observaciones. */
function esObservacionBiznagaContable(pipc, notasWorkflow, archivosWorkflow) {
    const notas = notasWorkflow && typeof notasWorkflow === 'object' ? notasWorkflow : {};
    const origen = normalizarOrigenObs(notas[claveOrigenObsPipc(pipc.documento_id)]);
    if (origen !== 'biznaga') return false;
    return pipcTieneObservacionCargada(archivosWorkflow, pipc);
}

function parsePasosCompletados(raw) {
    if (!raw) return [];
    try {
        const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!Array.isArray(arr)) return [];
        return arr
            .map((p) => String(p || '').trim())
            .filter((p) => PC_OPS_PASOS.includes(p));
    } catch {
        return [];
    }
}

function esSubtituloOperativo(nombre = '') {
    const n = String(nombre).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\s]/gi, '').replace(/\s+/g, ' ').trim().toLowerCase();
    return n === 'fisico' || n === 'usb' || n === 'presentar';
}

function tieneContenidoEntregable(doc) {
    if (String(doc.tipo_entrada || '').toLowerCase() === 'texto') {
        return !!String(doc.valor_texto || '').trim();
    }
    return !!(doc.archivo_url || doc.nombre_archivo);
}

function mismoPadreId(hijoPadreId, padreId) {
    return Number(hijoPadreId || 0) === Number(padreId || 0);
}

function agruparDocumentosAsignacion(allDocs) {
    const normales = allDocs.filter((d) => !d.clave_workflow);
    const padres = normales.filter((d) => !Number(d.documento_padre_id || 0));
    const hijos = normales.filter((d) => Number(d.documento_padre_id || 0) > 0);
    return padres.map((padre) => ({
        ...padre,
        subdocumentos: hijos
            .filter((h) => mismoPadreId(h.documento_padre_id, padre.documento_id))
            .filter((h) => !esSubtituloOperativo(h.nombre_documento))
    }));
}

function todosDocumentosAsignacionCargados(allDocs) {
    const grupos = agruparDocumentosAsignacion(allDocs);
    if (!grupos.length) return false;

    for (const padre of grupos) {
        const subs = padre.subdocumentos || [];
        if (subs.length > 0) {
            for (const sub of subs) {
                if (!tieneContenidoEntregable(sub)) return false;
            }
        } else if (!tieneContenidoEntregable(padre)) {
            return false;
        }
    }
    return true;
}

/** Misma regla que el stepper «Subir documentación» en el frontend. */
function esElementoCompletadoSubir(doc) {
    const tipo =
        doc.tipo_entrada === 'texto' || /\*\s*$/.test(String(doc.nombre_documento || ''))
            ? 'texto'
            : 'archivo';
    if (tipo === 'texto') {
        const tieneTexto = !!String(doc.valor_texto || '').trim();
        return doc.estatus === 'aprobado' || (doc.estatus === 'revision' && tieneTexto);
    }
    return (
        doc.estatus === 'aprobado' ||
        (doc.estatus === 'revision' && !!(doc.archivo_url || doc.nombre_archivo))
    );
}

function esPadreCompletadoSubir(padre, hijos) {
    const subs = hijos
        .filter((h) => mismoPadreId(h.documento_padre_id, padre.documento_id))
        .filter((h) => !esSubtituloOperativo(h.nombre_documento));
    if (subs.length > 0) {
        return subs.every((sub) => esElementoCompletadoSubir(sub));
    }
    return esElementoCompletadoSubir(padre);
}

/** Conteo por empresa: ítems individuales de subir documentación (hijos PIPC o padre suelto). */
function contarProgresoDocumentacionSubir(allDocs = []) {
    const normales = allDocs.filter((d) => !d.clave_workflow);
    const padres = normales.filter((d) => !Number(d.documento_padre_id || 0));
    const hijos = normales.filter((d) => Number(d.documento_padre_id || 0) > 0);
    let documentos_totales = 0;
    let documentos_completos = 0;
    for (const padre of padres) {
        const subs = hijos
            .filter((h) => mismoPadreId(h.documento_padre_id, padre.documento_id))
            .filter((h) => !esSubtituloOperativo(h.nombre_documento));
        if (subs.length > 0) {
            documentos_totales += subs.length;
            documentos_completos += subs.filter((sub) => esElementoCompletadoSubir(sub)).length;
        } else {
            documentos_totales += 1;
            if (esElementoCompletadoSubir(padre)) {
                documentos_completos += 1;
            }
        }
    }
    return { documentos_totales, documentos_completos };
}

function evaluarSlotResolutivo(archivo, fechaAprobacion) {
    const hasFile = !!(archivo?.archivo_url || archivo?.nombre_archivo);
    const hasAprobacion = !!fechaAprobacion;
    if (!hasFile && !hasAprobacion) return 'empty';
    if (hasFile && hasAprobacion) return 'complete';
    return 'incomplete';
}

function evaluarReglas(ciclo, allDocs, archivosWorkflow, pipcCobertura = null, fechasWorkflow = {}, recorridoEstado = null, directorioEstado = null) {
    const pasos = parsePasosCompletados(ciclo?.pasos_completados);
    const docsCargados = todosDocumentosAsignacionCargados(allDocs);
    const pipcAsignados = listarPipcAsignadosActivos(allDocs);
    const fechasWf = fechasWorkflow && typeof fechasWorkflow === 'object' ? fechasWorkflow : parseFechasWorkflow(ciclo?.fechas_workflow);

    let oficioOk = false;
    if (pipcAsignados.length > 0) {
        oficioOk = pipcAsignados.every(
            (p) =>
                tieneArchivoWorkflow(archivosWorkflow, p.clave_oficio) &&
                !!fechasWf[p.clave_oficio]
        );
    } else {
        oficioOk = !!archivosWorkflow.ops_oficio_ingreso?.archivo_url && !!ciclo?.fecha_ingreso_tramite;
    }

    let obsCompleto = false;
    let obsVacio = true;
    let obsValidoPorPipc = true;
    if (pipcAsignados.length > 0) {
        const estados = pipcAsignados.map((p) => {
            const a1 = tieneArchivoWorkflow(archivosWorkflow, p.clave_obs_1);
            const a2 = tieneArchivoWorkflow(archivosWorkflow, p.clave_obs_2);
            const fecha = !!fechasWf[p.clave_fecha_obs];
            const tieneArchivo = a1 || a2;
            const vacio = !tieneArchivo && !fecha;
            // Basta un oficio (obs 1 u obs 2) + fecha; el segundo archivo es opcional.
            const completo = tieneArchivo && fecha;
            const parcial = !vacio && !completo;
            return { a1, a2, fecha, vacio, completo, parcial };
        });
        obsCompleto = estados.every((e) => e.completo);
        obsVacio = estados.every((e) => e.vacio);
        obsValidoPorPipc = estados.every((e) => e.vacio || e.completo);
    } else {
        const obs1 = archivosWorkflow.ops_observacion_1?.archivo_url;
        const obs2 = archivosWorkflow.ops_observacion_2?.archivo_url;
        const obsFecha = !!ciclo?.fecha_oficio_observaciones;
        // Basta un oficio + fecha; el segundo archivo es opcional.
        obsCompleto = !!(obs1 || obs2) && obsFecha;
        obsVacio = !obs1 && !obs2 && !obsFecha;
        obsValidoPorPipc = obsVacio || obsCompleto;
    }

    const resolutivoEstadoPorPipc = {};
    let resolutivoOk = false;
    if (pipcAsignados.length > 0) {
        const allSlotStates = [];
        for (const p of pipcAsignados) {
            const porTipo = {};
            for (const rt of RESOLUTIVO_TIPOS) {
                const clave = claveResolutivoTipoPipc(p.documento_id, rt.tipo);
                const estado = evaluarSlotResolutivo(archivosWorkflow[clave], fechasWf[clave] || null);
                porTipo[rt.tipo] = estado;
                allSlotStates.push(estado);
            }
            resolutivoEstadoPorPipc[p.documento_id] = porTipo;
        }
        resolutivoOk = allSlotStates.includes('complete') && !allSlotStates.includes('incomplete');
    } else {
        const pipcSlot = evaluarSlotResolutivo(
            archivosWorkflow.ops_resolutivo_pipc,
            ciclo?.fecha_aprobacion_pipc
        );
        const factSlot = evaluarSlotResolutivo(
            archivosWorkflow.ops_resolutivo_factibilidad,
            ciclo?.fecha_aprobacion_factibilidad
        );
        const otmsSlot = evaluarSlotResolutivo(
            archivosWorkflow.ops_resolutivo_otms,
            ciclo?.fecha_aprobacion_otms
        );
        const resolutivoSlots = [pipcSlot, factSlot, otmsSlot];
        resolutivoOk = resolutivoSlots.includes('complete') && !resolutivoSlots.includes('incomplete');
        resolutivoEstadoPorPipc.legacy = { pipc: pipcSlot, factibilidad: factSlot, otms: otmsSlot };
    }

    const asignarCompleto = pipcCobertura
        ? Number(pipcCobertura.total_asignadas || 0) > 0
        : pipcAsignados.length > 0 || agruparDocumentosAsignacion(allDocs).length > 0;

    const recorridoOk = pipcAsignados.length > 0 && !!(recorridoEstado?.recorrido_completo);
    // Reporte de recorrido: opcional temporalmente (se puede completar el nodo sin llenar SP-F-02).
    const recorridoCompletable = true;

    // Directorio: se puede completar el nodo aunque falten asociaciones en Gestión de Directorios.
    const directorioCompletable = true;

    // Nodo «Recorrido» post-resolutivo: documento + fecha; observaciones de texto son opcionales.
    const recorridoDocOk =
        tieneArchivoWorkflow(archivosWorkflow, CLAVE_RECORRIDO_DOC) && !!fechasWf[CLAVE_RECORRIDO_DOC];

    const puedeCompletar = {
        asignar: asignarCompleto,
        directorio: directorioCompletable,
        recorrido: recorridoCompletable,
        documentacion: docsCargados,
        oficio: oficioOk,
        observaciones: obsValidoPorPipc,
        resolutivo: resolutivoOk,
        recorrido_doc: recorridoDocOk,
        finalizar: PC_OPS_PASOS_OBLIGATORIOS_FINAL.every((p) => pasos.includes(p))
            && (pasos.includes('observaciones') || obsVacio)
    };

    return {
        pasos_completados: pasos,
        puede_completar: puedeCompletar,
        documentacion_cargada: docsCargados,
        observaciones_opcional_vacio: obsVacio,
        observaciones_omitible: obsVacio,
        recorrido_opcional: true,
        directorio_cobertura: directorioEstado || null,
        resolutivo_slots: resolutivoEstadoPorPipc,
        pipc_cobertura: pipcCobertura,
        pipc_asignados: pipcAsignados,
        recorrido_estado: recorridoEstado
    };
}

async function evaluarCoberturaPipcAsignacion(poolProteccionCivil, empresaId, allDocs = []) {
    const [catRows] = await poolProteccionCivil.query(
        `SELECT d.documento_id
         FROM pc_catalogo_documento d
         INNER JOIN pc_catalogo_categoria c ON c.categoria_id = d.categoria_id AND c.slug = 'pipc'
         WHERE d.activo = 1 AND TRIM(COALESCE(d.hoja_nombre, '')) <> ''
         ORDER BY d.nombre ASC`
    );
    const catalogoIds = catRows.map((row) => Number(row.documento_id)).filter((id) => id > 0);
    const totalCatalogo = catalogoIds.length;

    const normales = (allDocs || []).filter((doc) => !doc.clave_workflow);
    const hijos = normales.filter((doc) => Number(doc.documento_padre_id || 0) > 0);
    const padresPipc = normales.filter(
        (doc) => !Number(doc.documento_padre_id || 0) && Number(doc.catalogo_documento_id || 0) > 0
    );
    const padresPipcActivos = padresPipc.filter((padre) => {
        const subs = hijos
            .filter((hijo) => mismoPadreId(hijo.documento_padre_id, padre.documento_id))
            .filter((hijo) => !esSubtituloOperativo(hijo.nombre_documento));
        return subs.length > 0;
    });
    const asignadosIds = new Set(
        padresPipcActivos.map((doc) => Number(doc.catalogo_documento_id)).filter((id) => id > 0)
    );

    if (!totalCatalogo) {
        const asignadas = agruparDocumentosAsignacion(allDocs).length;
        return {
            total_catalogo: 0,
            total_asignadas: asignadas,
            todas_asignadas: asignadas > 0,
            faltantes_ids: []
        };
    }

    const faltantesIds = catalogoIds.filter((id) => !asignadosIds.has(id));

    return {
        total_catalogo: totalCatalogo,
        total_asignadas: asignadosIds.size,
        todas_asignadas: faltantesIds.length === 0,
        faltantes_ids: faltantesIds
    };
}

async function syncPasoAsignarSegunCobertura(poolProteccionCivil, empresaId, allDocs = []) {
    const ciclo = await obtenerCicloActivo(poolProteccionCivil, empresaId);
    if (!ciclo) {
        return { pasos_completados: [], pipc_cobertura: null };
    }

    const pipcCobertura = await evaluarCoberturaPipcAsignacion(poolProteccionCivil, empresaId, allDocs);
    let pasos = parsePasosCompletados(ciclo.pasos_completados);
    const teniaAsignar = pasos.includes('asignar');

    const tieneAlMenosUna = Number(pipcCobertura.total_asignadas || 0) > 0;
    if (tieneAlMenosUna && !teniaAsignar) {
        pasos.push('asignar');
    } else if (!tieneAlMenosUna && teniaAsignar) {
        pasos = pasos.filter((paso) => paso !== 'asignar');
    }

    const pasosPrevios = parsePasosCompletados(ciclo.pasos_completados);
    if (JSON.stringify(pasos) !== JSON.stringify(pasosPrevios)) {
        await poolProteccionCivil.query(
            `UPDATE pc_centro_operaciones SET pasos_completados = ?, fecha_actualizacion = NOW() WHERE operacion_id = ?`,
            [JSON.stringify(pasos), ciclo.operacion_id]
        );
    }

    return { pasos_completados: pasos, pipc_cobertura: pipcCobertura };
}

async function ensureCentroOperacionesTable(poolProteccionCivil) {
    await poolProteccionCivil.query(`
        CREATE TABLE IF NOT EXISTS pc_centro_operaciones (
            operacion_id INT AUTO_INCREMENT PRIMARY KEY,
            empresa_id INT NOT NULL,
            activo TINYINT(1) NOT NULL DEFAULT 1,
            pasos_completados JSON NULL,
            fecha_ingreso_tramite DATE NULL,
            fecha_oficio_observaciones DATE NULL,
            fecha_aprobacion DATE NULL,
            fecha_aprobacion_pipc DATE NULL,
            fecha_aprobacion_factibilidad DATE NULL,
            fecha_aprobacion_otms DATE NULL,
            fecha_vencimiento_pipc DATE NULL,
            fecha_vencimiento_factibilidad DATE NULL,
            fecha_vencimiento_otms DATE NULL,
            ciclo_cerrado_at DATETIME NULL,
            fecha_creacion DATETIME DEFAULT CURRENT_TIMESTAMP,
            fecha_actualizacion DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_pc_ops_empresa (empresa_id),
            INDEX idx_pc_ops_activo (empresa_id, activo)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
}

async function ensureResponsablePipcColumn(poolProteccionCivil, addColumnIfNotExists) {
    if (!addColumnIfNotExists) return;
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'responsable_pipc_usuario_id',
        'INT NULL AFTER pasos_completados'
    );
}

/** Soft-hide en PIPC Activos; no borra datos ni afecta asignación de nuevos PIPC. */
async function ensureMostrarEnActivosColumn(poolProteccionCivil, addColumnIfNotExists) {
    if (!addColumnIfNotExists) return;
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'mostrar_en_activos',
        'TINYINT(1) NOT NULL DEFAULT 1 AFTER activo'
    );
}

function cicloVisibleEnActivos(ciclo) {
    if (!ciclo) return true;
    // Sin columna / NULL → visible (compatibilidad)
    if (ciclo.mostrar_en_activos == null) return true;
    return Number(ciclo.mostrar_en_activos) !== 0;
}

function nombreCompletoUsuarioRow(row = {}) {
    const partes = [row.nombre, row.apellido]
        .map((p) => String(p || '').trim())
        .filter(Boolean);
    if (partes.length) return partes.join(' ');
    return String(row.username || row.email || '').trim();
}

async function obtenerNombresUsuariosPorIds(poolBiznaga, usuarioIds = []) {
    const ids = [...new Set((usuarioIds || []).map((id) => Number(id)).filter((id) => id > 0))];
    const mapa = new Map();
    if (!poolBiznaga?.query || !ids.length) {
        return mapa;
    }

    const placeholders = ids.map(() => '?').join(', ');
    // Tabla usuario solo tiene nombre/apellido (no apellido_paterno/materno)
    const [rows] = await poolBiznaga.query(
        `SELECT id, username, nombre, apellido, email
         FROM usuario
         WHERE id IN (${placeholders}) AND activo = 1`,
        ids
    );

    for (const row of rows) {
        const nombre = nombreCompletoUsuarioRow(row);
        if (nombre) {
            mapa.set(Number(row.id), nombre);
        }
    }
    return mapa;
}

async function ensureCentroOperacionesFechasColumns(poolProteccionCivil, addColumnIfNotExists) {
    if (!addColumnIfNotExists) return;
    await addColumnIfNotExists(poolProteccionCivil, 'pc_centro_operaciones', 'fecha_aprobacion_pipc', 'DATE NULL AFTER fecha_aprobacion');
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'fecha_aprobacion_factibilidad',
        'DATE NULL AFTER fecha_aprobacion_pipc'
    );
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'fecha_aprobacion_otms',
        'DATE NULL AFTER fecha_aprobacion_factibilidad'
    );
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'fecha_vencimiento_pipc',
        'DATE NULL AFTER fecha_aprobacion_otms'
    );
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'fecha_vencimiento_factibilidad',
        'DATE NULL AFTER fecha_vencimiento_pipc'
    );
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'fecha_vencimiento_otms',
        'DATE NULL AFTER fecha_vencimiento_factibilidad'
    );
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'fechas_workflow',
        'JSON NULL AFTER fecha_vencimiento_otms'
    );
    await addColumnIfNotExists(
        poolProteccionCivil,
        'pc_centro_operaciones',
        'notas_workflow',
        'JSON NULL AFTER fechas_workflow'
    );
}

async function ensureClaveWorkflowColumn(poolProteccionCivil, addColumnIfNotExists) {
    await addColumnIfNotExists(
        poolProteccionCivil,
        'documento_proteccion_civil',
        'clave_workflow',
        'VARCHAR(80) NULL AFTER catalogo_documento_id'
    );
    try {
        await poolProteccionCivil.query(
            'ALTER TABLE documento_proteccion_civil ADD INDEX idx_dpc_clave_workflow (clave_workflow)'
        );
    } catch (e) {
        if (!String(e.message).includes('Duplicate')) {
            console.warn('[PC-OPS] idx clave_workflow:', e.message);
        }
    }
}

async function resolvePool(deps) {
    await deps.poolProteccionCivilReady;
    const pool = deps.getPoolProteccionCivil ? deps.getPoolProteccionCivil() : deps.poolProteccionCivil;
    if (!pool || typeof pool.query !== 'function') {
        throw new Error('Pool de proteccion_civil no disponible');
    }
    return pool;
}

async function obtenerCicloActivo(poolProteccionCivil, empresaId) {
    const [rows] = await poolProteccionCivil.query(
        `SELECT * FROM pc_centro_operaciones
         WHERE empresa_id = ? AND activo = 1 AND ciclo_cerrado_at IS NULL
         ORDER BY operacion_id DESC LIMIT 1`,
        [empresaId]
    );
    return rows[0] || null;
}

async function crearCicloActivo(poolProteccionCivil, empresaId) {
    // Heredar responsable PIPC del ciclo más reciente para no perderlo al reiniciar
    let responsableHeredado = null;
    try {
        const [prev] = await poolProteccionCivil.query(
            `SELECT responsable_pipc_usuario_id
             FROM pc_centro_operaciones
             WHERE empresa_id = ? AND responsable_pipc_usuario_id IS NOT NULL
             ORDER BY operacion_id DESC
             LIMIT 1`,
            [empresaId]
        );
        responsableHeredado = Number(prev[0]?.responsable_pipc_usuario_id || 0) || null;
    } catch (_err) {
        responsableHeredado = null;
    }

    const [result] = await poolProteccionCivil.query(
        `INSERT INTO pc_centro_operaciones (empresa_id, activo, pasos_completados, responsable_pipc_usuario_id)
         VALUES (?, 1, '[]', ?)`,
        [empresaId, responsableHeredado]
    );
    const [rows] = await poolProteccionCivil.query(
        'SELECT * FROM pc_centro_operaciones WHERE operacion_id = ?',
        [result.insertId]
    );
    return rows[0];
}

async function ensureWorkflowDocRow(poolProteccionCivil, empresaId, clave, nombre) {
    const [existentes] = await poolProteccionCivil.query(
        `SELECT documento_id, nombre_documento, estatus, archivo_url, nombre_archivo, fecha_subida, clave_workflow
         FROM documento_proteccion_civil
         WHERE empresa_id = ? AND clave_workflow = ? LIMIT 1`,
        [empresaId, clave]
    );
    if (existentes.length) {
        return existentes[0];
    }
    const [ins] = await poolProteccionCivil.query(
        `INSERT INTO documento_proteccion_civil
            (empresa_id, clave_workflow, nombre_documento, especificacion, obligatorio, estatus, tipo_entrada, fecha_creacion)
         VALUES (?, ?, ?, ?, 0, 'pendiente', 'archivo', NOW())`,
        [empresaId, clave, nombre, 'Documento del centro de operaciones']
    );
    return {
        documento_id: ins.insertId,
        nombre_documento: nombre,
        estatus: 'pendiente',
        archivo_url: null,
        nombre_archivo: null,
        fecha_subida: null,
        clave_workflow: clave
    };
}

async function copiarArchivoWorkflowSiVacio(pool, destino, origen) {
    if (!destino || !origen) return destino;
    if (destino.archivo_url || destino.nombre_archivo) return destino;
    if (!origen.archivo_url && !origen.nombre_archivo) return destino;
    await pool.query(
        `UPDATE documento_proteccion_civil
         SET archivo_url = ?, nombre_archivo = ?, fecha_subida = COALESCE(?, NOW()), estatus = 'aprobado'
         WHERE documento_id = ?`,
        [origen.archivo_url || null, origen.nombre_archivo || null, origen.fecha_subida || null, destino.documento_id]
    );
    return {
        ...destino,
        archivo_url: origen.archivo_url || null,
        nombre_archivo: origen.nombre_archivo || null,
        fecha_subida: origen.fecha_subida || destino.fecha_subida,
        estatus: 'aprobado'
    };
}

/**
 * Crea/asegura documentos de workflow por cada PIPC asignado.
 * Migra archivos legacy y slots antiguos (ops_obs_{id}, ops_resolutivo_{id}) a la nueva estructura.
 */
async function ensureWorkflowDocuments(poolProteccionCivil, empresaId, allDocs = null) {
    let docs = allDocs;
    if (!docs) {
        const [rows] = await poolProteccionCivil.query(
            `SELECT documento_id, documento_padre_id, catalogo_documento_id, clave_workflow, tipo_entrada,
                    nombre_documento, archivo_url, nombre_archivo, valor_texto, estatus
             FROM documento_proteccion_civil WHERE empresa_id = ?`,
            [empresaId]
        );
        docs = rows;
    }

    const archivos = {};
    const pipcAsignados = listarPipcAsignadosActivos(docs);

    for (const [clave, nombre] of Object.entries(PC_WORKFLOW_CLAVES_LEGACY)) {
        archivos[clave] = await ensureWorkflowDocRow(poolProteccionCivil, empresaId, clave, nombre);
    }

    for (const pipc of pipcAsignados) {
        archivos[pipc.clave_oficio] = await ensureWorkflowDocRow(
            poolProteccionCivil,
            empresaId,
            pipc.clave_oficio,
            `Oficio de Ingreso — ${pipc.nombre_documento}`
        );
        archivos[pipc.clave_obs_1] = await ensureWorkflowDocRow(
            poolProteccionCivil,
            empresaId,
            pipc.clave_obs_1,
            `Observaciones 1 — ${pipc.nombre_documento}`
        );
        archivos[pipc.clave_obs_2] = await ensureWorkflowDocRow(
            poolProteccionCivil,
            empresaId,
            pipc.clave_obs_2,
            `Observaciones 2 — ${pipc.nombre_documento}`
        );
        for (const rt of RESOLUTIVO_TIPOS) {
            const clave = claveResolutivoTipoPipc(pipc.documento_id, rt.tipo);
            archivos[clave] = await ensureWorkflowDocRow(
                poolProteccionCivil,
                empresaId,
                clave,
                `Resolutivo ${rt.label} — ${pipc.nombre_documento}`
            );
        }
    }

    if (pipcAsignados.length > 0) {
        // Legacy global → primer PIPC
        archivos[pipcAsignados[0].clave_oficio] = await copiarArchivoWorkflowSiVacio(
            poolProteccionCivil,
            archivos[pipcAsignados[0].clave_oficio],
            archivos.ops_oficio_ingreso
        );
        archivos[pipcAsignados[0].clave_obs_1] = await copiarArchivoWorkflowSiVacio(
            poolProteccionCivil,
            archivos[pipcAsignados[0].clave_obs_1],
            archivos.ops_observacion_1
        );
        archivos[pipcAsignados[0].clave_obs_2] = await copiarArchivoWorkflowSiVacio(
            poolProteccionCivil,
            archivos[pipcAsignados[0].clave_obs_2],
            archivos.ops_observacion_2
        );
        archivos[pipcAsignados[0].clave_resolutivo_pipc] = await copiarArchivoWorkflowSiVacio(
            poolProteccionCivil,
            archivos[pipcAsignados[0].clave_resolutivo_pipc],
            archivos.ops_resolutivo_pipc
        );
        if (pipcAsignados[0]) {
            archivos[pipcAsignados[0].clave_resolutivo_factibilidad] = await copiarArchivoWorkflowSiVacio(
                poolProteccionCivil,
                archivos[pipcAsignados[0].clave_resolutivo_factibilidad],
                archivos.ops_resolutivo_factibilidad
            );
            archivos[pipcAsignados[0].clave_resolutivo_otms] = await copiarArchivoWorkflowSiVacio(
                poolProteccionCivil,
                archivos[pipcAsignados[0].clave_resolutivo_otms],
                archivos.ops_resolutivo_otms
            );
        }

        // Migración slots v1 (ops_obs_{id}, ops_resolutivo_{id}) → v2
        for (const pipc of pipcAsignados) {
            const id = pipc.documento_id;
            const obsLegacy = await ensureWorkflowDocRow(
                poolProteccionCivil,
                empresaId,
                `ops_obs_${id}`,
                `Observaciones — ${pipc.nombre_documento}`
            );
            archivos[pipc.clave_obs_1] = await copiarArchivoWorkflowSiVacio(
                poolProteccionCivil,
                archivos[pipc.clave_obs_1],
                obsLegacy
            );
            const resLegacy = await ensureWorkflowDocRow(
                poolProteccionCivil,
                empresaId,
                `ops_resolutivo_${id}`,
                `Resolutivo — ${pipc.nombre_documento}`
            );
            archivos[pipc.clave_resolutivo_pipc] = await copiarArchivoWorkflowSiVacio(
                poolProteccionCivil,
                archivos[pipc.clave_resolutivo_pipc],
                resLegacy
            );
        }
    }

    return archivos;
}

function fechaDiaMexico(valor) {
    if (!valor) return null;
    if (!(valor instanceof Date)) {
        const texto = String(valor).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) return texto;
    }
    const fecha = valor instanceof Date ? valor : new Date(valor);
    if (Number.isNaN(fecha.getTime())) {
        const texto = String(valor);
        return /^\d{4}-\d{2}-\d{2}/.test(texto) ? texto.slice(0, 10) : null;
    }
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Mexico_City',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(fecha);
}

function buildCicloResponse(ciclo, reglas, extras = {}) {
    const fechasWf = parseFechasWorkflow(ciclo.fechas_workflow);
    const notasWf = parseNotasWorkflow(ciclo.notas_workflow);
    const responsableId = Number(ciclo.responsable_pipc_usuario_id || 0) || null;
    return {
        operacion_id: ciclo.operacion_id,
        pasos_completados: reglas.pasos_completados,
        responsable_pipc_usuario_id: responsableId,
        responsable_pipc_nombre: extras.responsable_pipc_nombre || null,
        fecha_creacion: fechaDiaMexico(ciclo.fecha_creacion),
        fecha_ingreso_tramite: ciclo.fecha_ingreso_tramite,
        fecha_oficio_observaciones: ciclo.fecha_oficio_observaciones,
        fecha_aprobacion_pipc: ciclo.fecha_aprobacion_pipc || ciclo.fecha_aprobacion || null,
        fecha_aprobacion_factibilidad: ciclo.fecha_aprobacion_factibilidad || null,
        fecha_aprobacion_otms: ciclo.fecha_aprobacion_otms || null,
        fechas_workflow: fechasWf,
        notas_workflow: notasWf,
        ciclo_cerrado: !!ciclo.ciclo_cerrado_at,
        mostrar_en_activos: cicloVisibleEnActivos(ciclo)
    };
}

async function intentarSincronizarResolutivosOps(deps, req, empresaId, poolPC) {
    const { pcResolutivosService, getPoolBiznaga, poolReady } = deps;
    if (!pcResolutivosService || !poolPC?.query) {
        return { sincronizados: 0, registros: [] };
    }
    try {
        if (poolReady) await poolReady;
        const poolBiznaga = getPoolBiznaga ? getPoolBiznaga() : null;
        if (!poolBiznaga?.query) {
            throw new Error('Conexiones a base de datos no disponibles para el control SP-F-29');
        }
        const ciclo = await obtenerCicloActivo(poolPC, empresaId);
        const responsablePipcId = Number(ciclo?.responsable_pipc_usuario_id || 0) || null;
        return await pcResolutivosService.sincronizarResolutivosCentroOperaciones({
            // Control SP-F-29 vive en proteccion_civil (primer pool = almacenamiento)
            poolSgc: poolPC,
            poolBiznaga,
            poolPC,
            empresaId,
            // Preferir responsable asignado en PIPC; solo si no hay, el usuario en sesión
            responsableUsuarioId: responsablePipcId || req.user?.id || null
        });
    } catch (syncErr) {
        console.warn('[PC-OPS] Sincronización resolutivos SP-F-29:', syncErr.message);
        throw syncErr;
    }
}

function esCampoFechaResolutivoOps(campo) {
    const dinamico = parseCampoFechaWorkflowDinamico(campo);
    if (dinamico && String(dinamico.claveWorkflow).startsWith('ops_resolutivo_')) return true;
    const pcResolutivosService = require('./pcResolutivosService');
    return pcResolutivosService.CAMPOS_FECHA_RESOLUTIVO_OPS.has(campo);
}

/**
 * Gestiona documentos de asignación PIPC al finalizar revisión o cerrar ciclo.
 * - conservar (default): NO elimina aprobados; siguen visibles en «Subir documentación».
 * - cerrar-ciclo: limpia la asignación activa (no workflow) tras el snapshot de historial.
 */
async function finalizarRevisionEmpresaPC(poolProteccionCivil, empresaId, opciones = {}) {
    const modo = opciones.modo === 'cerrar-ciclo' ? 'cerrar-ciclo' : 'conservar';

    if (modo === 'conservar') {
        const [rows] = await poolProteccionCivil.query(
            `SELECT estatus
             FROM documento_proteccion_civil
             WHERE empresa_id = ?
               AND (clave_workflow IS NULL OR clave_workflow = '')`,
            [empresaId]
        );
        const aprobados = (rows || []).filter((r) => r.estatus === 'aprobado').length;
        const rechazados = (rows || []).filter((r) => r.estatus === 'rechazado').length;
        return { eliminados: 0, conservados: aprobados + rechazados, modo };
    }

    const [docs] = await poolProteccionCivil.query(
        `SELECT documento_id
         FROM documento_proteccion_civil
         WHERE empresa_id = ?
           AND (clave_workflow IS NULL OR clave_workflow = '')`,
        [empresaId]
    );
    const ids = (docs || []).map((d) => Number(d.documento_id)).filter((id) => id > 0);
    if (!ids.length) {
        return { eliminados: 0, conservados: 0, modo };
    }

    try {
        await poolProteccionCivil.query(
            'DELETE FROM documento_proteccion_civil_archivo WHERE documento_id IN (?)',
            [ids]
        );
    } catch {
        // tabla puede no existir
    }
    await poolProteccionCivil.query(
        'DELETE FROM documento_proteccion_civil WHERE documento_id IN (?)',
        [ids]
    );
    return { eliminados: ids.length, conservados: 0, modo };
}

function registerPcCentroOperacionesRoutes(app, deps) {
    const {
        requireAdminOrPC,
        verificarServicioProteccionCivilEmpresa,
        handleError,
        poolBiznagaSgcReady,
        getPoolBiznagaSgc,
        getPoolBiznaga,
        poolBiznaga: poolBiznagaDep,
        pcResolutivosService
    } = deps;
    // Preferir getter (pool listo en runtime); fallback a pool inyectado.
    const resolvePoolBiznaga = () =>
        (typeof getPoolBiznaga === 'function' ? getPoolBiznaga() : null) || poolBiznagaDep || null;
    const poolBiznaga = resolvePoolBiznaga();

    app.get('/api/proteccion-civil/empresas/:empresaId/centro-operaciones', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            let ciclo = await obtenerCicloActivo(pool, empresaId);
            if (!ciclo) {
                ciclo = await crearCicloActivo(pool, empresaId);
            }

            const reparacion = await repararPadresPipcHuerfanos(pool, empresaId);
            if (reparacion.eliminados > 0) {
                console.log(`[PC-REPARAR] empresa_id=${empresaId}: ${reparacion.eliminados} plantilla(s) PIPC huérfana(s) eliminada(s)`);
            }

            const [allDocs] = await pool.query(
                `SELECT documento_id, documento_padre_id, catalogo_documento_id, clave_workflow, tipo_entrada,
                        nombre_documento, archivo_url, nombre_archivo, valor_texto, estatus
                 FROM documento_proteccion_civil WHERE empresa_id = ?`,
                [empresaId]
            );

            const archivosWorkflow = await ensureWorkflowDocuments(pool, empresaId, allDocs);
            const pipcCobertura = await evaluarCoberturaPipcAsignacion(pool, empresaId, allDocs);
            await syncPasoAsignarSegunCobertura(pool, empresaId, allDocs);
            // Releer ciclo por si sync actualizó pasos
            ciclo = (await obtenerCicloActivo(pool, empresaId)) || ciclo;
            const fechasWf = parseFechasWorkflow(ciclo.fechas_workflow);
            const pcRecorridoService = require('./pcRecorridoService');
            const recorridoEstado = await pcRecorridoService.listarEstadoRecorrido(
                pool,
                empresaId,
                ciclo.operacion_id,
                allDocs,
                poolBiznaga
            );
            const pcDirectoriosService = require('./pcDirectoriosService');
            const directorioEstado = await pcDirectoriosService.evaluarCoberturaDirectoriosPipc(
                pool,
                listarPipcAsignadosActivos(allDocs)
            );
            const reglas = evaluarReglas(ciclo, allDocs, archivosWorkflow, pipcCobertura, fechasWf, recorridoEstado, directorioEstado);
            const responsableId = Number(ciclo.responsable_pipc_usuario_id || 0) || null;
            let responsableNombre = null;
            if (responsableId && poolBiznaga?.query) {
                const nombres = await obtenerNombresUsuariosPorIds(poolBiznaga, [responsableId]);
                responsableNombre = nombres.get(responsableId) || null;
            }

            res.json({
                success: true,
                ciclo: buildCicloResponse(ciclo, reglas, { responsable_pipc_nombre: responsableNombre }),
                archivos_workflow: archivosWorkflow,
                puede_completar: reglas.puede_completar,
                documentacion_cargada: reglas.documentacion_cargada,
                observaciones_omitible: reglas.observaciones_omitible,
                recorrido_opcional: reglas.recorrido_opcional,
                directorio_cobertura: reglas.directorio_cobertura,
                resolutivo_slots: reglas.resolutivo_slots,
                pipc_cobertura: pipcCobertura,
                pipc_asignados: reglas.pipc_asignados,
                recorrido_estado: reglas.recorrido_estado,
                pasos: PC_OPS_PASOS
            });
        } catch (error) {
            handleError(res, error, 'Error al obtener centro de operaciones');
        }
    });

    app.put('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/responsable-pipc', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            const rawUsuarioId = req.body?.usuario_id;
            const usuarioId = rawUsuarioId === null || rawUsuarioId === undefined || rawUsuarioId === ''
                ? null
                : Number(rawUsuarioId);

            if (usuarioId !== null && (!Number.isInteger(usuarioId) || usuarioId <= 0)) {
                return res.status(400).json({ success: false, message: 'Usuario no válido' });
            }

            let ciclo = await obtenerCicloActivo(pool, empresaId);
            if (!ciclo) {
                ciclo = await crearCicloActivo(pool, empresaId);
            }

            if (usuarioId && poolBiznaga?.query) {
                const [usuarios] = await poolBiznaga.query(
                    'SELECT id FROM usuario WHERE id = ? AND activo = 1 LIMIT 1',
                    [usuarioId]
                );
                if (!usuarios.length) {
                    return res.status(400).json({ success: false, message: 'Usuario no encontrado o inactivo' });
                }
            }

            await pool.query(
                `UPDATE pc_centro_operaciones
                 SET responsable_pipc_usuario_id = ?, fecha_actualizacion = NOW()
                 WHERE operacion_id = ?`,
                [usuarioId, ciclo.operacion_id]
            );

            let responsableNombre = null;
            if (usuarioId && poolBiznaga?.query) {
                const nombres = await obtenerNombresUsuariosPorIds(poolBiznaga, [usuarioId]);
                responsableNombre = nombres.get(usuarioId) || null;
            }

            // Propagar al control SP-F-29 (proteccion_civil.pc_control_resolutivos)
            try {
                if (pool?.query) {
                    await pool.query(
                        `UPDATE pc_control_resolutivos
                         SET responsable = ?, responsable_usuario_id = ?, updated_at = NOW()
                         WHERE empresa_id_biznaga = ? AND activo = 1`,
                        [responsableNombre || '—', usuarioId, empresaId]
                    );
                }
            } catch (syncRespErr) {
                console.warn('[PC-OPS] No se pudo sincronizar responsable PIPC al control:', syncRespErr.message);
            }

            res.json({
                success: true,
                responsable_pipc_usuario_id: usuarioId,
                responsable_pipc_nombre: responsableNombre
            });
        } catch (error) {
            handleError(res, error, 'Error al guardar responsable de PIPC');
        }
    });

    app.put('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/fechas', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            const { campo, valor } = req.body || {};
            const campoFechaDinamico = parseCampoFechaResolutivoDinamico(campo);
            const columna = CAMPOS_FECHA_CICLO.has(campo) ? campo : null;
            if (!columna && !campoFechaDinamico) {
                return res.status(400).json({ success: false, message: 'Campo de fecha no válido' });
            }

            const fechasObligatorias = new Set(['fecha_ingreso_tramite']);
            const valorNorm = valor ? String(valor).trim() : null;
            if (!valorNorm && columna && fechasObligatorias.has(columna)) {
                return res.status(400).json({ success: false, message: 'La fecha es obligatoria' });
            }

            let ciclo = await obtenerCicloActivo(pool, empresaId);
            if (!ciclo) ciclo = await crearCicloActivo(pool, empresaId);

            if (campoFechaDinamico) {
                const fechasWf = parseFechasWorkflow(ciclo.fechas_workflow);
                if (valorNorm) {
                    fechasWf[campoFechaDinamico.claveWorkflow] = valorNorm;
                } else {
                    delete fechasWf[campoFechaDinamico.claveWorkflow];
                }
                await pool.query(
                    `UPDATE pc_centro_operaciones SET fechas_workflow = ?, fecha_actualizacion = NOW() WHERE operacion_id = ?`,
                    [JSON.stringify(fechasWf), ciclo.operacion_id]
                );
            } else {
                await pool.query(
                    `UPDATE pc_centro_operaciones SET ${columna} = ?, fecha_actualizacion = NOW() WHERE operacion_id = ?`,
                    [valorNorm, ciclo.operacion_id]
                );
            }

            let resolutivosSincronizados = null;
            if (esCampoFechaResolutivoOps(campo)) {
                try {
                    resolutivosSincronizados = await intentarSincronizarResolutivosOps(deps, req, empresaId, pool);
                } catch (syncErr) {
                    return res.status(500).json({
                        success: false,
                        message: `Fecha guardada, pero no se pudo actualizar el control SP-F-29: ${syncErr.message}`
                    });
                }
            }

            res.json({
                success: true,
                message: 'Fecha guardada',
                resolutivos_sincronizados: resolutivosSincronizados?.sincronizados ?? 0
            });
        } catch (error) {
            handleError(res, error, 'Error al guardar fecha del centro de operaciones');
        }
    });

    app.put('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/notas', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            const clave = String(req.body?.clave || '').trim();
            const valor = String(req.body?.valor ?? '');
            const clavesPermitidas = new Set([CLAVE_RECORRIDO_DOC]);
            const esOrigenObs = esClaveOrigenObs(clave);
            if (!clavesPermitidas.has(clave) && !esOrigenObs) {
                return res.status(400).json({ success: false, message: 'Clave de nota no válida' });
            }

            let ciclo = await obtenerCicloActivo(pool, empresaId);
            if (!ciclo) ciclo = await crearCicloActivo(pool, empresaId);

            const notasWf = parseNotasWorkflow(ciclo.notas_workflow);
            if (esOrigenObs) {
                const origenNorm = normalizarOrigenObs(valor);
                if (!origenNorm) {
                    return res.status(400).json({
                        success: false,
                        message: 'Origen de observaciones no válido (cliente o biznaga)'
                    });
                }
                notasWf[clave] = origenNorm;
            } else {
                const valorNorm = valor.trim();
                if (valorNorm) {
                    notasWf[clave] = valorNorm;
                } else {
                    delete notasWf[clave];
                }
            }

            await pool.query(
                `UPDATE pc_centro_operaciones SET notas_workflow = ?, fecha_actualizacion = NOW() WHERE operacion_id = ?`,
                [JSON.stringify(notasWf), ciclo.operacion_id]
            );

            res.json({ success: true, message: 'Nota guardada', notas_workflow: notasWf });
        } catch (error) {
            handleError(res, error, 'Error al guardar nota del centro de operaciones');
        }
    });

    app.post(
        '/api/proteccion-civil/empresas/:empresaId/centro-operaciones/sincronizar-resolutivos',
        requireAdminOrPC,
        verificarServicioProteccionCivilEmpresa,
        async (req, res) => {
            try {
                const pool = await resolvePool(deps);
                const empresaId = Number(req.params.empresaId);
                const resultado = await intentarSincronizarResolutivosOps(deps, req, empresaId, pool);
                res.json({
                    success: true,
                    message: resultado.sincronizados > 0
                        ? `${resultado.sincronizados} registro(s) actualizado(s) en el control SP-F-29`
                        : 'No hay resolutivos completos (archivo + fechas) para sincronizar',
                    ...resultado
                });
            } catch (error) {
                handleError(res, error, 'Error al sincronizar resolutivos con SP-F-29');
            }
        }
    );

    app.post('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/completar-paso', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            const paso = String(req.body?.paso || '');
            if (!PC_OPS_PASOS.includes(paso) || paso === 'finalizar') {
                return res.status(400).json({ success: false, message: 'Paso no válido' });
            }

            let ciclo = await obtenerCicloActivo(pool, empresaId);
            if (!ciclo) ciclo = await crearCicloActivo(pool, empresaId);

            const [allDocs] = await pool.query(
                `SELECT documento_id, documento_padre_id, catalogo_documento_id, clave_workflow, tipo_entrada,
                        nombre_documento, archivo_url, nombre_archivo, valor_texto
                 FROM documento_proteccion_civil WHERE empresa_id = ?`,
                [empresaId]
            );
            const archivosWorkflow = await ensureWorkflowDocuments(pool, empresaId, allDocs);
            const pipcCobertura = await evaluarCoberturaPipcAsignacion(pool, empresaId, allDocs);
            const fechasWf = parseFechasWorkflow(ciclo.fechas_workflow);
            const pcRecorridoService = require('./pcRecorridoService');
            const recorridoEstado = await pcRecorridoService.listarEstadoRecorrido(
                pool,
                empresaId,
                ciclo.operacion_id,
                allDocs,
                poolBiznaga
            );
            const pcDirectoriosService = require('./pcDirectoriosService');
            const directorioEstado = await pcDirectoriosService.evaluarCoberturaDirectoriosPipc(
                pool,
                listarPipcAsignadosActivos(allDocs)
            );
            const reglas = evaluarReglas(ciclo, allDocs, archivosWorkflow, pipcCobertura, fechasWf, recorridoEstado, directorioEstado);

            if (!reglas.puede_completar[paso]) {
                return res.status(400).json({
                    success: false,
                    message: paso === 'directorio'
                        ? 'Asocia al menos un directorio a cada PIPC en «Gestión de Directorios» antes de completar este paso.'
                        : paso === 'recorrido_doc'
                            ? 'Sube el documento de Recorrido PC y registra la fecha de ingreso para completar este paso.'
                        : 'Aún no se cumplen los requisitos para completar este paso'
                });
            }

            const pasos = parsePasosCompletados(ciclo.pasos_completados);
            if (!pasos.includes(paso)) pasos.push(paso);

            await pool.query(
                `UPDATE pc_centro_operaciones SET pasos_completados = ?, fecha_actualizacion = NOW() WHERE operacion_id = ?`,
                [JSON.stringify(pasos), ciclo.operacion_id]
            );

            let resolutivosSincronizados = null;
            if (paso === 'resolutivo') {
                try {
                    resolutivosSincronizados = await intentarSincronizarResolutivosOps(deps, req, empresaId, pool);
                } catch (syncErr) {
                    console.warn('[PC-OPS] No se pudieron sincronizar resolutivos SP-F-29:', syncErr.message);
                }
            }

            res.json({
                success: true,
                pasos_completados: pasos,
                resolutivos_sincronizados: resolutivosSincronizados?.sincronizados ?? 0
            });
        } catch (error) {
            handleError(res, error, 'Error al completar paso');
        }
    });

    app.post('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/desbloquear-paso', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            const paso = String(req.body?.paso || '');
            if (!PC_OPS_PASOS.includes(paso)) {
                return res.status(400).json({ success: false, message: 'Paso no válido' });
            }

            const ciclo = await obtenerCicloActivo(pool, empresaId);
            if (!ciclo) {
                return res.json({ success: true, pasos_completados: [] });
            }

            const pasos = parsePasosCompletados(ciclo.pasos_completados).filter((p) => p !== paso);
            await pool.query(
                `UPDATE pc_centro_operaciones SET pasos_completados = ?, fecha_actualizacion = NOW() WHERE operacion_id = ?`,
                [JSON.stringify(pasos), ciclo.operacion_id]
            );

            res.json({ success: true, pasos_completados: pasos });
        } catch (error) {
            handleError(res, error, 'Error al desbloquear paso');
        }
    });

    /** Ocultar ciclo activo de PIPC Activos (soft-hide; no borra ni cierra el ciclo). */
    app.post('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/ocultar', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            if (!Number.isInteger(empresaId) || empresaId <= 0) {
                return res.status(400).json({ success: false, message: 'empresaId inválido' });
            }

            let ciclo = await obtenerCicloActivo(pool, empresaId);
            if (!ciclo) {
                return res.status(404).json({
                    success: false,
                    message: 'No hay un PIPC activo para ocultar'
                });
            }

            await pool.query(
                `UPDATE pc_centro_operaciones
                 SET mostrar_en_activos = 0, fecha_actualizacion = NOW()
                 WHERE operacion_id = ? AND empresa_id = ?`,
                [ciclo.operacion_id, empresaId]
            );

            res.json({
                success: true,
                message: 'PIPC ocultado de Activos. Los datos se conservan; el superadministrador puede restablecerlo.',
                operacion_id: Number(ciclo.operacion_id),
                mostrar_en_activos: false
            });
        } catch (error) {
            handleError(res, error, 'Error al ocultar PIPC de Activos');
        }
    });

    /** Restablecer visibilidad en PIPC Activos (solo root). */
    app.post('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/restablecer', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const userRoles = Array.isArray(req.user?.roles)
                ? req.user.roles.map((r) => String(r).toLowerCase())
                : (req.user?.rol ? [String(req.user.rol).toLowerCase()] : []);
            if (!userRoles.includes('root')) {
                return res.status(403).json({
                    success: false,
                    message: 'Solo el superadministrador puede restablecer un PIPC oculto'
                });
            }

            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            const operacionId = Number(req.body?.operacion_id || req.body?.operacionId || 0);

            if (!Number.isInteger(empresaId) || empresaId <= 0) {
                return res.status(400).json({ success: false, message: 'empresaId inválido' });
            }

            let ciclo = null;
            if (Number.isInteger(operacionId) && operacionId > 0) {
                const [rows] = await pool.query(
                    `SELECT * FROM pc_centro_operaciones
                     WHERE operacion_id = ? AND empresa_id = ?
                     LIMIT 1`,
                    [operacionId, empresaId]
                );
                ciclo = rows?.[0] || null;
            } else {
                // Preferir el ciclo activo oculto; si no, el activo actual
                const [ocultos] = await pool.query(
                    `SELECT * FROM pc_centro_operaciones
                     WHERE empresa_id = ?
                       AND activo = 1
                       AND ciclo_cerrado_at IS NULL
                       AND COALESCE(mostrar_en_activos, 1) = 0
                     ORDER BY operacion_id DESC
                     LIMIT 1`,
                    [empresaId]
                );
                ciclo = ocultos?.[0] || (await obtenerCicloActivo(pool, empresaId));
            }

            if (!ciclo) {
                return res.status(404).json({
                    success: false,
                    message: 'No se encontró el PIPC a restablecer'
                });
            }

            await pool.query(
                `UPDATE pc_centro_operaciones
                 SET mostrar_en_activos = 1, fecha_actualizacion = NOW()
                 WHERE operacion_id = ? AND empresa_id = ?`,
                [ciclo.operacion_id, empresaId]
            );

            res.json({
                success: true,
                message: 'PIPC restablecido en Activos.',
                operacion_id: Number(ciclo.operacion_id),
                mostrar_en_activos: true
            });
        } catch (error) {
            handleError(res, error, 'Error al restablecer PIPC en Activos');
        }
    });

    /** Listado de PIPC ocultos (ciclo abierto) para restablecer — solo root. */
    app.get('/api/proteccion-civil/pipc-ocultos', requireAdminOrPC, async (req, res) => {
        try {
            const userRoles = Array.isArray(req.user?.roles)
                ? req.user.roles.map((r) => String(r).toLowerCase())
                : (req.user?.rol ? [String(req.user.rol).toLowerCase()] : []);
            if (!userRoles.includes('root')) {
                return res.status(403).json({
                    success: false,
                    message: 'Solo el superadministrador puede ver PIPC ocultos'
                });
            }

            const pool = await resolvePool(deps);
            const poolBiz = resolvePoolBiznaga();
            const [ciclos] = await pool.query(`
                SELECT operacion_id, empresa_id, fecha_creacion, fecha_actualizacion,
                       responsable_pipc_usuario_id, pasos_completados
                FROM pc_centro_operaciones
                WHERE activo = 1
                  AND ciclo_cerrado_at IS NULL
                  AND COALESCE(mostrar_en_activos, 1) = 0
                ORDER BY fecha_actualizacion DESC, operacion_id DESC
            `);

            if (!ciclos?.length) {
                return res.json({ success: true, ocultos: [] });
            }

            const empresaIds = [...new Set(ciclos.map((c) => Number(c.empresa_id)).filter((id) => id > 0))];
            const responsableIds = [...new Set(
                ciclos.map((c) => Number(c.responsable_pipc_usuario_id || 0)).filter((id) => id > 0)
            )];

            let empresasMap = new Map();
            if (poolBiz?.query && empresaIds.length) {
                const [empresasRows] = await poolBiz.query(
                    `SELECT empresa_id, nombre_empresa, rfc, ciudad, estado, logo
                     FROM empresa
                     WHERE empresa_id IN (?)`,
                    [empresaIds]
                );
                empresasMap = new Map((empresasRows || []).map((e) => [Number(e.empresa_id), e]));
            }
            const nombresResponsables = await obtenerNombresUsuariosPorIds(poolBiz, responsableIds);

            const ocultos = ciclos.map((ciclo) => {
                const emp = empresasMap.get(Number(ciclo.empresa_id)) || {};
                const responsableId = Number(ciclo.responsable_pipc_usuario_id || 0) || null;
                return {
                    operacion_id: Number(ciclo.operacion_id),
                    empresa_id: Number(ciclo.empresa_id),
                    nombre_empresa: emp.nombre_empresa || `Empresa ${ciclo.empresa_id}`,
                    rfc: emp.rfc || '',
                    ciudad: emp.ciudad || '',
                    estado: emp.estado || '',
                    logo: emp.logo || null,
                    logo_url: emp.logo || null,
                    fecha_inicio: ciclo.fecha_creacion || null,
                    ocultado_at: ciclo.fecha_actualizacion || null,
                    responsable_pipc_usuario_id: responsableId,
                    responsable_pipc_nombre: responsableId
                        ? (nombresResponsables.get(responsableId) || null)
                        : null,
                    pasos_completados: parsePasosCompletados(ciclo.pasos_completados),
                    mostrar_en_activos: false
                };
            });

            res.json({ success: true, ocultos });
        } catch (error) {
            handleError(res, error, 'Error al listar PIPC ocultos');
        }
    });

    app.post('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/reabrir-ciclo', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            const operacionId = Number(req.body?.operacion_id || req.body?.operacionId || 0);

            if (!Number.isInteger(empresaId) || empresaId <= 0 || !Number.isInteger(operacionId) || operacionId <= 0) {
                return res.status(400).json({
                    success: false,
                    message: 'empresaId y operacion_id son requeridos'
                });
            }

            const activo = await obtenerCicloActivo(pool, empresaId);
            if (activo && Number(activo.operacion_id) !== operacionId) {
                return res.status(409).json({
                    success: false,
                    message: 'Esta empresa ya tiene un PIPC activo. Ciérralo antes de reabrir otro ciclo.'
                });
            }

            const [rows] = await pool.query(
                `SELECT operacion_id, empresa_id, activo, ciclo_cerrado_at, pasos_completados
                 FROM pc_centro_operaciones
                 WHERE operacion_id = ? AND empresa_id = ?
                 LIMIT 1`,
                [operacionId, empresaId]
            );
            const ciclo = rows?.[0];
            if (!ciclo) {
                return res.status(404).json({ success: false, message: 'Ciclo no encontrado' });
            }

            if (!ciclo.ciclo_cerrado_at && Number(ciclo.activo) === 1) {
                return res.json({
                    success: true,
                    ya_activo: true,
                    message: 'El ciclo ya está abierto para seguimiento.',
                    operacion_id: operacionId
                });
            }

            const pasos = parsePasosCompletados(ciclo.pasos_completados)
                .filter((paso) => paso !== 'finalizar');

            await pool.query(
                `UPDATE pc_centro_operaciones
                 SET activo = 1,
                     ciclo_cerrado_at = NULL,
                     mostrar_en_activos = 1,
                     pasos_completados = ?,
                     fecha_actualizacion = NOW()
                 WHERE operacion_id = ? AND empresa_id = ?`,
                [JSON.stringify(pasos), operacionId, empresaId]
            );

            res.json({
                success: true,
                ya_activo: false,
                message: 'PIPC reabierto. Puedes darle seguimiento y volver a cerrarlo cuando termine.',
                operacion_id: operacionId,
                pasos_completados: pasos
            });
        } catch (error) {
            handleError(res, error, 'Error al reabrir ciclo de operaciones');
        }
    });

    app.post('/api/proteccion-civil/empresas/:empresaId/centro-operaciones/cerrar-ciclo', requireAdminOrPC, verificarServicioProteccionCivilEmpresa, async (req, res) => {
        try {
            const pool = await resolvePool(deps);
            const empresaId = Number(req.params.empresaId);
            const forzar = !!req.body?.forzar;

            if (forzar) {
                const userRoles = Array.isArray(req.user?.roles)
                    ? req.user.roles.map((r) => String(r).toLowerCase())
                    : (req.user?.rol ? [String(req.user.rol).toLowerCase()] : []);
                if (!userRoles.includes('root')) {
                    return res.status(403).json({
                        success: false,
                        message: 'Solo super administradores pueden forzar el finalizado del ciclo'
                    });
                }
            }

            let ciclo = await obtenerCicloActivo(pool, empresaId);
            if (!ciclo) ciclo = await crearCicloActivo(pool, empresaId);

            const [allDocs] = await pool.query(
                `SELECT documento_id, documento_padre_id, catalogo_documento_id, clave_workflow, tipo_entrada,
                        nombre_documento, archivo_url, nombre_archivo, valor_texto, fecha_subida
                 FROM documento_proteccion_civil WHERE empresa_id = ?`,
                [empresaId]
            );
            const archivosWorkflow = await ensureWorkflowDocuments(pool, empresaId, allDocs);
            const pipcCobertura = await evaluarCoberturaPipcAsignacion(pool, empresaId, allDocs);
            const fechasWf = parseFechasWorkflow(ciclo.fechas_workflow);
            const pcDirectoriosService = require('./pcDirectoriosService');
            const directorioEstado = await pcDirectoriosService.evaluarCoberturaDirectoriosPipc(
                pool,
                listarPipcAsignadosActivos(allDocs)
            );
            const reglas = evaluarReglas(ciclo, allDocs, archivosWorkflow, pipcCobertura, fechasWf, null, directorioEstado);

            if (!forzar && !reglas.puede_completar.finalizar) {
                return res.status(400).json({
                    success: false,
                    message: 'Completa los pasos obligatorios antes de finalizar el ciclo'
                });
            }

            const pcHistorialCicloService = require('./pcHistorialCicloService');
            const historialResumen = await pcHistorialCicloService.snapshotCicloAlCerrar(pool, {
                ciclo,
                empresaId,
                allDocs
            });

            await finalizarRevisionEmpresaPC(pool, empresaId, { modo: 'cerrar-ciclo' });
            await pcHistorialCicloService.limpiarDocumentosWorkflowTrasCierre(pool, empresaId);

            const pasos = parsePasosCompletados(ciclo.pasos_completados);
            if (!pasos.includes('finalizar')) pasos.push('finalizar');

            await pool.query(
                `UPDATE pc_centro_operaciones
                 SET pasos_completados = ?, ciclo_cerrado_at = NOW(), activo = 0, fecha_actualizacion = NOW()
                 WHERE operacion_id = ?`,
                [JSON.stringify(pasos), ciclo.operacion_id]
            );

            res.json({
                success: true,
                message: forzar
                    ? 'Ciclo forzado a finalizado. El expediente quedó en Historial PC y ya puedes iniciar una nueva asignación.'
                    : 'Ciclo de Protección Civil cerrado. El expediente quedó en Historial PC y ya puedes iniciar una nueva asignación.',
                forzado: forzar,
                pasos_completados: pasos,
                historial_resumen: historialResumen
            });
        } catch (error) {
            handleError(res, error, 'Error al cerrar ciclo de operaciones');
        }
    });
}

/** Conteo de documentación solo para un padre PIPC. */
function contarProgresoDocumentacionPadre(allDocs = [], padreId) {
    const id = Number(padreId);
    const normales = (allDocs || []).filter((d) => !d.clave_workflow);
    const padre = normales.find((d) => Number(d.documento_id) === id);
    if (!padre) {
        return { documentos_totales: 0, documentos_completos: 0 };
    }
    const hijos = normales
        .filter((h) => mismoPadreId(h.documento_padre_id, id))
        .filter((h) => !esSubtituloOperativo(h.nombre_documento));
    if (hijos.length > 0) {
        return {
            documentos_totales: hijos.length,
            documentos_completos: hijos.filter((sub) => esElementoCompletadoSubir(sub)).length
        };
    }
    return {
        documentos_totales: 1,
        documentos_completos: esElementoCompletadoSubir(padre) ? 1 : 0
    };
}

function indexArchivosWorkflowDesdeDocs(allDocs = []) {
    const map = {};
    for (const doc of allDocs || []) {
        const clave = String(doc.clave_workflow || '').trim();
        if (clave) map[clave] = doc;
    }
    return map;
}

/**
 * Detalle de pasos por PIPC (para fichas independientes en PIPC Activos).
 * Observaciones se muestra en hover pero no define el «paso actual».
 */
function construirDetallePasosPipc({
    pipc,
    allDocs,
    archivosWorkflow,
    fechasWorkflow,
    pasosCiclo = []
}) {
    const fechasWf = fechasWorkflow && typeof fechasWorkflow === 'object' ? fechasWorkflow : {};
    const pasos = Array.isArray(pasosCiclo) ? pasosCiclo : [];
    const docs = contarProgresoDocumentacionPadre(allDocs, pipc.documento_id);
    const docsPct = docs.documentos_totales
        ? Math.round((docs.documentos_completos / docs.documentos_totales) * 100)
        : 0;
    const docsOk = docs.documentos_totales > 0 && docs.documentos_completos >= docs.documentos_totales;

    const oficioOk =
        tieneArchivoWorkflow(archivosWorkflow, pipc.clave_oficio) && !!fechasWf[pipc.clave_oficio];

    const a1 = tieneArchivoWorkflow(archivosWorkflow, pipc.clave_obs_1);
    const a2 = tieneArchivoWorkflow(archivosWorkflow, pipc.clave_obs_2);
    const fechaObs = !!fechasWf[pipc.clave_fecha_obs];
    const obsVacio = !a1 && !a2 && !fechaObs;
    // Basta un oficio + fecha; el segundo archivo es opcional.
    const obsOk = (a1 || a2) && fechaObs;

    const slotsRes = RESOLUTIVO_TIPOS.map((rt) => {
        const clave = claveResolutivoTipoPipc(pipc.documento_id, rt.tipo);
        return evaluarSlotResolutivo(archivosWorkflow[clave], fechasWf[clave] || null);
    });
    const resolutivoOk = slotsRes.includes('complete') && !slotsRes.includes('incomplete');
    const recorridoOk = pasos.includes('recorrido');
    const directorioOk = pasos.includes('directorio');
    const recorridoDocOk =
        tieneArchivoWorkflow(archivosWorkflow, CLAVE_RECORRIDO_DOC) && !!fechasWf[CLAVE_RECORRIDO_DOC];

    const pasosDetalle = [
        {
            id: 'directorio',
            label: 'Directorio',
            estado: directorioOk ? 'ok' : 'pendiente',
            detalle: null,
            pct: directorioOk ? 100 : 0
        },
        {
            id: 'recorrido',
            label: 'Reporte de Recorrido',
            estado: recorridoOk ? 'ok' : 'pendiente',
            detalle: null,
            pct: recorridoOk ? 100 : 0
        },
        {
            id: 'documentacion',
            label: 'Subir Documentación',
            estado: docsOk ? 'ok' : 'pendiente',
            detalle: `${docs.documentos_completos}/${docs.documentos_totales}`,
            pct: docsPct
        },
        {
            id: 'oficio',
            label: 'Oficio de Ingreso',
            estado: oficioOk ? 'ok' : 'pendiente',
            detalle: null,
            pct: oficioOk ? 100 : 0
        },
        {
            id: 'observaciones',
            label: 'Observaciones',
            estado: obsOk ? 'ok' : (obsVacio ? 'pendiente' : 'parcial'),
            detalle: null,
            pct: obsOk ? 100 : 0
        },
        {
            id: 'recorrido_doc',
            label: 'Recorrido PC',
            estado: recorridoDocOk || pasos.includes('recorrido_doc') ? 'ok' : 'pendiente',
            detalle: null,
            pct: recorridoDocOk || pasos.includes('recorrido_doc') ? 100 : 0
        },
        {
            id: 'resolutivo',
            label: 'Resolutivo',
            estado: resolutivoOk ? 'ok' : 'pendiente',
            detalle: null,
            pct: resolutivoOk ? 100 : 0
        }
    ];

    // Paso actual: no cuenta observaciones ni asignar
    const ordenActual = ['directorio', 'recorrido', 'documentacion', 'oficio', 'recorrido_doc', 'resolutivo'];
    let pasoActual = 'Finalizado';
    let pasoActualId = 'finalizar';
    for (const id of ordenActual) {
        const p = pasosDetalle.find((x) => x.id === id);
        if (p && p.estado !== 'ok') {
            pasoActual = p.label;
            pasoActualId = p.id;
            break;
        }
    }

    const requeridos = ['directorio', 'documentacion', 'oficio', 'recorrido_doc', 'resolutivo'];
    const doneReq = requeridos.filter((id) => pasosDetalle.find((p) => p.id === id)?.estado === 'ok').length;
    const progresoPct = Math.round((doneReq / requeridos.length) * 100);

    return {
        ...docs,
        pasos_detalle: pasosDetalle,
        paso_actual: pasoActual,
        paso_actual_id: pasoActualId,
        progreso_pct: progresoPct
    };
}

/**
 * Expande empresas a fichas independientes (1 ficha = 1 PIPC padre activo).
 */
function construirFichasPipcActivos({ empresaBase, allDocsEmpresa, ciclo }) {
    const pasosCiclo = parsePasosCompletados(ciclo?.pasos_completados);
    const fechasWf = parseFechasWorkflow(ciclo?.fechas_workflow);
    const notasWf = parseNotasWorkflow(ciclo?.notas_workflow);
    const archivosWf = indexArchivosWorkflowDesdeDocs(allDocsEmpresa);
    const pipcs = listarPipcAsignadosActivos(allDocsEmpresa);

    if (!pipcs.length) {
        const conteo = contarProgresoDocumentacionSubir(allDocsEmpresa);
        return [{
            ...empresaBase,
            ...conteo,
            pipc_documento_id: null,
            pipc_nombre: null,
            ficha_key: `e-${empresaBase.empresa_id}`,
            pasos_completados: pasosCiclo,
            pasos_detalle: [],
            paso_actual: (Number(conteo.documentos_totales) || 0) > 0 ? 'Subir Documentación' : 'Sin PIPC',
            paso_actual_id: 'documentacion',
            progreso_pct: 0,
            observaciones_biznaga: 0
        }];
    }

    return pipcs.map((pipc) => {
        const detalle = construirDetallePasosPipc({
            pipc,
            allDocs: allDocsEmpresa,
            archivosWorkflow: archivosWf,
            fechasWorkflow: fechasWf,
            pasosCiclo
        });
        return {
            ...empresaBase,
            ...detalle,
            pipc_documento_id: pipc.documento_id,
            pipc_nombre: pipc.nombre_documento,
            ficha_key: `e-${empresaBase.empresa_id}-p-${pipc.documento_id}`,
            pasos_completados: pasosCiclo,
            observaciones_biznaga: esObservacionBiznagaContable(pipc, notasWf, archivosWf) ? 1 : 0
        };
    });
}

module.exports = {
    PC_OPS_PASOS,
    PC_WORKFLOW_CLAVES,
    RESOLUTIVO_TIPOS,
    listarPipcAsignadosActivos,
    claveOrigenObsPipc,
    claveResolutivoTipoPipc,
    parseFechasWorkflow,
    parseNotasWorkflow,
    ensureCentroOperacionesTable,
    ensureCentroOperacionesFechasColumns,
    ensureResponsablePipcColumn,
    ensureMostrarEnActivosColumn,
    ensureClaveWorkflowColumn,
    cicloVisibleEnActivos,
    obtenerNombresUsuariosPorIds,
    registerPcCentroOperacionesRoutes,
    finalizarRevisionEmpresaPC,
    parsePasosCompletados,
    agruparDocumentosAsignacion,
    contarProgresoDocumentacionSubir,
    contarProgresoDocumentacionPadre,
    construirFichasPipcActivos,
    construirDetallePasosPipc,
    evaluarCoberturaPipcAsignacion,
    syncPasoAsignarSegunCobertura,
    obtenerCicloActivo
};

/**
 * SP-F-26 · Resultados de la medición (iluminación)
 * Sync plantilla Excel → archivo sistema en Drive + PDF cache.
 *
 * Plantilla externa (solo lectura / copy):
 *   https://docs.google.com/spreadsheets/d/1QgOAX7krODG-KvHut_iTGanUzgtzmjBhDEESqHkjeHk
 *
 * Archivo sistema: se crea por estudio en Repositorio/
 *   (mismo patrón de carpeta que SP-F-25; nunca se escribe en la plantilla).
 */

const crypto = require('crypto');
const { google } = require('googleapis');
const driveService = require('./driveService');
const pdfDescargaCache = require('./sgcPdfDescargaCache');
const catalog = require('./medicionesIluminacionCatalog');
const medicionesService = require('./medicionesIluminacionService');
const spF25 = require('./medicionesIluminacionSpF25Service');

const CODIGO_FORMATO = 'SP-F-26';
/** Plantilla maestra (solo lectura / copy). */
const TEMPLATE_DRIVE_ID = '1QgOAX7krODG-KvHut_iTGanUzgtzmjBhDEESqHkjeHk';
const TEMPLATE_SHEET_TITLE = 'Plantilla';
const PLANTILLA_CONTENIDO_VERSION = 3;
const NOMBRE_SHEET_SISTEMA = 'SP-F-26 Resultados de la medición (sistema)';
const NOMBRE_PDF = 'SP-F-26 Resultados de la medición.pdf';
/** Tope de seguridad; la plantilla crece filas dinámicamente. */
const MAX_FILAS_DATOS = 40;
const FILA_DATOS_INICIO = 16; // 1-based · primera fila de datos (plantilla trae 1)
const COL_FIN_DATOS = 52; // A..AZ

/** Defaults NOM-025-STPS-2008 · niveles máximos factor de reflexión. */
const DEFAULT_PAREDES = 60;
const DEFAULT_PLANO = 50;
/** Luxómetro fijo del formato SP-F-26. */
const LUXOMETRO_FIJO = {
    marca: 'LUTRON',
    modelo: 'LX-1108',
    serie: 'S.007722'
};

function authClient() {
    const auth = driveService.getAuthClient();
    if (!auth) throw new Error('Google Drive no está autenticado.');
    return auth;
}

function driveApi() {
    return google.drive({ version: 'v3', auth: authClient() });
}

function hashContenido(payload) {
    return crypto.createHash('sha256').update(JSON.stringify(payload || {})).digest('hex');
}

function numOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

function texto(v) {
    return String(v ?? '').trim();
}

function calcularKf(e1, e2) {
    const a = numOrNull(e1);
    const b = numOrNull(e2);
    if (a == null || a === 0 || b == null) return null;
    return Math.round((b / a) * 1000) / 10;
}

function resultadoIluminacion(nmi, medicion) {
    const n = numOrNull(nmi);
    const m = numOrNull(medicion);
    if (n == null || m == null) return '';
    return m >= n ? 'Cumple' : 'No cumple';
}

function resultadoReflexion(kf, maxPlano) {
    const k = numOrNull(kf);
    const max = numOrNull(maxPlano);
    if (k == null || max == null) return '';
    return k <= max ? 'Cumple' : 'No cumple';
}

function normalizarFila(fila, idx = 0) {
    const clave = texto(fila?.clave || fila?.areaClave);
    const area = clave ? catalog.obtenerPorClave(clave) : null;
    const e1 = numOrNull(fila?.e1);
    const e2 = numOrNull(fila?.e2);
    const nmi = numOrNull(fila?.nmi ?? fila?.luxMinimos) ?? area?.luxMinimos ?? null;
    const medicionLux = numOrNull(fila?.medicionLux ?? fila?.medicion);
    const kf = numOrNull(fila?.kf) ?? calcularKf(e1, e2);
    return {
        orden: Number(fila?.orden) || idx + 1,
        clave,
        areaTrabajo: area?.areaTrabajo || texto(fila?.areaTrabajo),
        tareaVisual: texto(fila?.tareaVisual) || area?.tareaVisual || '',
        nmi,
        medicionLux,
        resultadoIlum: texto(fila?.resultadoIlum) || resultadoIluminacion(nmi, medicionLux),
        e1,
        e2,
        kf,
        resultadoRefl: texto(fila?.resultadoRefl) || '',
        manual: !!fila?.manual
    };
}

function enriquecerFilasConLimites(filas, maxPlano) {
    return (filas || []).map((f, i) => {
        const n = normalizarFila(f, i);
        n.resultadoIlum = resultadoIluminacion(n.nmi, n.medicionLux);
        n.kf = n.kf ?? calcularKf(n.e1, n.e2);
        n.resultadoRefl = resultadoReflexion(n.kf, maxPlano);
        return n;
    });
}

function snapshotContenido(medicion) {
    return {
        empresa: medicion.empresa || '',
        departamento: medicion.departamento || '',
        fecha: medicion.fecha || '',
        observador: medicion.observador || '',
        horaInicio: medicion.horaInicio || '',
        horaFin: medicion.horaFin || '',
        luxometroMarca: LUXOMETRO_FIJO.marca,
        luxometroModelo: LUXOMETRO_FIJO.modelo,
        luxometroSerie: LUXOMETRO_FIJO.serie,
        maxParedes: medicion.maxParedes,
        maxPlanoTrabajo: medicion.maxPlanoTrabajo,
        filas: medicion.filas || [],
        version: PLANTILLA_CONTENIDO_VERSION
    };
}

function fechaHoyMexico() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Mexico_City',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
}

/** YYYY-MM-DD o ISO → DD-MM-YY para la celda del formato. */
function fechaParaHoja(valor) {
    const raw = String(valor || '').trim();
    if (!raw) return '';
    const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}-${m[2]}-${m[1].slice(-2)}`;
    return raw;
}

function construirFilasDesdeReconocimiento(reconocimiento) {
    const base = (reconocimiento?.potenciaFilas || []).filter((f) => f?.clave);
    return base.slice(0, MAX_FILAS_DATOS).map((f, i) => {
        const area = catalog.obtenerPorClave(f.clave);
        return normalizarFila({
            orden: i + 1,
            clave: f.clave,
            areaTrabajo: f.areaTrabajo || area?.areaTrabajo || '',
            tareaVisual: area?.tareaVisual || '',
            nmi: area?.luxMinimos ?? null,
            medicionLux: null,
            e1: null,
            e2: null,
            kf: null
        }, i);
    });
}

/**
 * Filas = áreas NOM-025 del reconocimiento + evaluaciones manuales;
 * conserva mediciones previas por clave.
 */
function fusionarFilasConReconocimiento(medicionFilas, reconocimiento, maxPlano) {
    const base = construirFilasDesdeReconocimiento(reconocimiento);
    const prevList = medicionFilas || [];
    const prev = new Map(
        prevList
            .filter((f) => f?.clave)
            .map((f) => [String(f.clave), f])
    );
    const fusion = base.map((b, i) => {
        const p = prev.get(String(b.clave));
        if (!p) return { ...b, manual: false };
        return normalizarFila({
            ...b,
            tareaVisual: p.tareaVisual || b.tareaVisual,
            nmi: p.nmi ?? b.nmi,
            medicionLux: p.medicionLux,
            e1: p.e1,
            e2: p.e2,
            kf: p.kf,
            manual: false
        }, i);
    });
    const baseClaves = new Set(base.map((b) => String(b.clave)));
    const extras = prevList
        .filter((f) => f?.manual || (f?.clave && !baseClaves.has(String(f.clave))))
        .map((f, i) => normalizarFila({ ...f, manual: true }, fusion.length + i));
    return enriquecerFilasConLimites([...fusion, ...extras], maxPlano);
}

async function obtenerSheetIdPorTitulo(spreadsheetId, sheetTitle) {
    const meta = await driveService.obtenerMetadatosHojasGoogleSheet(spreadsheetId);
    const hit = (meta || []).find((s) => String(s.title || '').trim() === String(sheetTitle).trim());
    return hit?.sheetId ?? null;
}

async function detectarFilasDatosActuales(spreadsheetId, sheetTitle) {
    const fin = FILA_DATOS_INICIO + MAX_FILAS_DATOS + 5;
    const rows = await driveService.leerRangoGoogleSheet(
        spreadsheetId,
        rango(sheetTitle, `A${FILA_DATOS_INICIO}:A${fin}`)
    );
    // Filas de datos = todo lo anterior a la nota *NMI (plantilla trae ≥1 fila).
    for (let i = 0; i < (rows || []).length; i += 1) {
        const v = String(rows[i]?.[0] ?? '').trim();
        if (v.startsWith('*NMI')) {
            return Math.max(1, i);
        }
    }
    const conTexto = (rows || []).filter((r) => String(r?.[0] ?? '').trim()).length;
    return Math.max(1, conTexto || 1);
}

/**
 * Inserta/elimina filas de datos según cantidad de áreas (plantilla dinámica).
 * Copia formato/merges de la fila plantilla (16).
 */
async function asegurarFilasDatos(spreadsheetId, sheetTitle, totalFilas) {
    const n = Math.max(1, Math.min(MAX_FILAS_DATOS, Number(totalFilas) || 1));
    const sheetId = await obtenerSheetIdPorTitulo(spreadsheetId, sheetTitle);
    if (sheetId == null) {
        throw new Error(`Hoja "${sheetTitle}" no encontrada`);
    }

    let actuales = 1;
    try {
        actuales = await detectarFilasDatosActuales(spreadsheetId, sheetTitle);
    } catch (err) {
        console.warn('[SP-F-26] No se pudo detectar filas de datos:', err.message);
    }

    const delta = n - actuales;
    const dataStart0 = FILA_DATOS_INICIO - 1; // 15

    if (delta > 0) {
        const idxPrimeraNueva = dataStart0 + actuales;
        await driveService.insertarFilasGoogleSheet(spreadsheetId, sheetId, idxPrimeraNueva, delta, {
            inheritFromBefore: true
        });
        try {
            const sheetsApi = google.sheets({ version: 'v4', auth: authClient() });
            await sheetsApi.spreadsheets.batchUpdate({
                spreadsheetId,
                requestBody: {
                    requests: [{
                        copyPaste: {
                            source: {
                                sheetId,
                                startRowIndex: dataStart0,
                                endRowIndex: dataStart0 + 1,
                                startColumnIndex: 0,
                                endColumnIndex: COL_FIN_DATOS
                            },
                            destination: {
                                sheetId,
                                startRowIndex: idxPrimeraNueva,
                                endRowIndex: idxPrimeraNueva + delta,
                                startColumnIndex: 0,
                                endColumnIndex: COL_FIN_DATOS
                            },
                            pasteType: 'PASTE_NORMAL',
                            pasteOrientation: 'NORMAL'
                        }
                    }]
                }
            });
        } catch (err) {
            console.warn('[SP-F-26] copyPaste formato filas:', err.message);
        }
    } else if (delta < 0) {
        const sobrantes = -delta;
        const startIndex = dataStart0 + n;
        await driveService.eliminarFilasGoogleSheet(spreadsheetId, sheetId, startIndex, sobrantes);
    }

    return n;
}

async function buscarSheetSistemaEnCarpeta(repositorioFolderId) {
    if (!repositorioFolderId) return null;
    const archivos = await driveService.listarArchivosCarpeta(repositorioFolderId);
    const hit = (archivos || []).find((f) => {
        const name = String(f.name || '');
        return name === NOMBRE_SHEET_SISTEMA
            || (name.startsWith('SP-F-26') && String(f.mimeType || '').includes('spreadsheet'));
    });
    return hit?.id || null;
}

async function crearSheetSistemaDesdePlantilla(repositorioFolderId) {
    if (String(TEMPLATE_DRIVE_ID || '') === '') {
        throw new Error('TEMPLATE_DRIVE_ID de SP-F-26 no configurado');
    }
    const creado = await driveService.copiarGoogleSheetACarpeta(
        TEMPLATE_DRIVE_ID,
        NOMBRE_SHEET_SISTEMA,
        repositorioFolderId
    );
    // Asegurar que la hoja de trabajo se llame como la plantilla (por si Drive renombra).
    try {
        const hojas = await driveService.listarHojasGoogleSheet(creado.id);
        if (Array.isArray(hojas) && hojas.length && !hojas.includes(TEMPLATE_SHEET_TITLE)) {
            // Mantener el título que venga; sync usa el primero si no hay Plantilla.
        }
    } catch (_) { /* ignore */ }
    return creado;
}

function tituloHojaTrabajo(hojas) {
    if (Array.isArray(hojas) && hojas.includes(TEMPLATE_SHEET_TITLE)) {
        return TEMPLATE_SHEET_TITLE;
    }
    return (Array.isArray(hojas) && hojas[0]) || TEMPLATE_SHEET_TITLE;
}

function rango(hoja, a1) {
    return `'${String(hoja).replace(/'/g, "''")}'!${a1}`;
}

/**
 * Las celdas AR11/AR12 de la plantilla están en formato porcentaje.
 * En Sheets, 60 se muestra como 6000%; hay que escribir 0.60.
 */
function pctParaCeldaPorcentaje(v, fallback) {
    const n = numOrNull(v);
    const base = n != null ? n : fallback;
    return Number(base) / 100;
}

/** Estima alto de fila (px) según texto de área/tarea, para que no se corte. */
function estimarAltoFilaDatos(fila) {
    const area = String(fila?.areaTrabajo || '').trim();
    const tarea = String(fila?.tareaVisual || '').trim();
    const charsPorLinea = 46;
    const lineasDe = (t) => {
        if (!t) return 1;
        return String(t).split(/\n/).reduce((acc, parte) => (
            acc + Math.max(1, Math.ceil(parte.length / charsPorLinea))
        ), 0);
    };
    const lineas = Math.max(lineasDe(area), lineasDe(tarea), 2);
    return Math.min(240, Math.max(48, Math.round(lineas * 17 + 16)));
}

/**
 * Alineación vertical media, ajuste de texto, fuente 11 y alto dinámico
 * en las filas de evaluación (como en la plantilla / imagen de referencia).
 */
async function aplicarFormatoYAltoFilasDatos(spreadsheetId, sheetTitle, filas, slots) {
    const sheetId = await obtenerSheetIdPorTitulo(spreadsheetId, sheetTitle);
    if (sheetId == null) return;

    const n = Math.max(1, Math.min(MAX_FILAS_DATOS, Number(slots) || (filas || []).length || 1));
    const start = FILA_DATOS_INICIO - 1;
    const end = start + n;
    const requests = [{
        repeatCell: {
            range: {
                sheetId,
                startRowIndex: start,
                endRowIndex: end,
                startColumnIndex: 0,
                endColumnIndex: COL_FIN_DATOS
            },
            cell: {
                userEnteredFormat: {
                    verticalAlignment: 'MIDDLE',
                    wrapStrategy: 'WRAP',
                    textFormat: { fontSize: 11 }
                }
            },
            fields: 'userEnteredFormat(verticalAlignment,wrapStrategy,textFormat.fontSize)'
        }
    }];

    for (let i = 0; i < n; i += 1) {
        requests.push({
            updateDimensionProperties: {
                range: {
                    sheetId,
                    dimension: 'ROWS',
                    startIndex: start + i,
                    endIndex: start + i + 1
                },
                properties: { pixelSize: estimarAltoFilaDatos((filas || [])[i]) },
                fields: 'pixelSize'
            }
        });
    }

    await driveService.batchUpdateGoogleSheet(
        spreadsheetId,
        requests,
        'SP-F-26.formatoFilasDatos'
    );
}

function construirActualizaciones(hoja, medicion, numFilasSheet) {
    const maxPlano = numOrNull(medicion.maxPlanoTrabajo) ?? DEFAULT_PLANO;
    const filas = enriquecerFilasConLimites(medicion.filas || [], maxPlano);
    const slots = Math.max(1, Number(numFilasSheet) || filas.length || 1);
    const updates = [
        { range: rango(hoja, 'F5'), values: [[medicion.empresa || '']] },
        { range: rango(hoja, 'AC5'), values: [[medicion.departamento || '']] },
        { range: rango(hoja, 'AV5'), values: [[fechaParaHoja(medicion.fecha)]] },
        { range: rango(hoja, 'F7'), values: [[medicion.observador || '']] },
        { range: rango(hoja, 'AD7'), values: [[medicion.horaInicio || '']] },
        { range: rango(hoja, 'AM7'), values: [[medicion.horaFin || '']] },
        { range: rango(hoja, 'E11'), values: [[LUXOMETRO_FIJO.marca]] },
        { range: rango(hoja, 'O11'), values: [[LUXOMETRO_FIJO.modelo]] },
        { range: rango(hoja, 'Y11'), values: [[LUXOMETRO_FIJO.serie]] },
        {
            range: rango(hoja, 'AR11'),
            values: [[pctParaCeldaPorcentaje(medicion.maxParedes, DEFAULT_PAREDES)]]
        },
        {
            range: rango(hoja, 'AR12'),
            values: [[pctParaCeldaPorcentaje(maxPlano, DEFAULT_PLANO)]]
        }
    ];

    for (let i = 0; i < slots; i += 1) {
        const row = FILA_DATOS_INICIO + i;
        const f = filas[i] || null;
        updates.push(
            // Área de trabajo siempre al Excel (aunque la UI no la muestre).
            { range: rango(hoja, `A${row}`), values: [[f?.areaTrabajo || '']] },
            { range: rango(hoja, `K${row}`), values: [[f?.tareaVisual || '']] },
            { range: rango(hoja, `U${row}`), values: [[f?.nmi ?? '']] },
            { range: rango(hoja, `X${row}`), values: [[f?.medicionLux ?? '']] },
            { range: rango(hoja, `AC${row}`), values: [[f?.resultadoIlum || '']] },
            { range: rango(hoja, `AH${row}`), values: [[f?.e1 ?? '']] },
            { range: rango(hoja, `AK${row}`), values: [[f?.e2 ?? '']] },
            { range: rango(hoja, `AN${row}`), values: [[f?.kf ?? '']] },
            { range: rango(hoja, `AQ${row}`), values: [[f?.resultadoRefl || '']] }
        );
    }
    return updates;
}

async function escribirDatosEnSheet(spreadsheetId, medicion) {
    const hojas = await driveService.listarHojasGoogleSheet(spreadsheetId);
    const hoja = tituloHojaTrabajo(hojas);
    const filas = medicion.filas || [];
    const n = Math.max(1, filas.length);
    const slots = await asegurarFilasDatos(spreadsheetId, hoja, n);
    const actualizaciones = construirActualizaciones(hoja, medicion, slots);
    await driveService.actualizarCeldasGoogleSheet(spreadsheetId, actualizaciones);
    try {
        await aplicarFormatoYAltoFilasDatos(spreadsheetId, hoja, filas, slots);
    } catch (err) {
        console.warn('[SP-F-26] Formato/alto filas de datos:', err.message);
    }
    return hoja;
}

async function exportarPdfDesdeSheet(drive, spreadsheetId) {
    const pdfResp = await drive.files.export(
        { fileId: spreadsheetId, mimeType: 'application/pdf' },
        { responseType: 'arraybuffer' }
    );
    return Buffer.from(pdfResp.data);
}

async function publicarPdf(repositorioFolderId, pdfBuffer) {
    const existentes = await driveService.listarArchivosCarpeta(repositorioFolderId);
    const prev = (existentes || []).find((f) => String(f.name || '') === NOMBRE_PDF);
    if (prev?.id) {
        await driveService.eliminarArchivo(prev.id).catch(() => null);
    }
    return driveService.subirArchivoNuevo(
        pdfBuffer,
        NOMBRE_PDF,
        'application/pdf',
        repositorioFolderId
    );
}

/**
 * Carga medición; si no hay filas aún, las deriva del reconocimiento SP-F-25.
 */
async function cargar(pool, medicionId) {
    const estudio = await medicionesService.obtenerEstudio(pool, medicionId);
    if (!estudio) {
        const err = new Error('Estudio no encontrado');
        err.status = 404;
        throw err;
    }
    let medicion = await medicionesService.obtenerMedicion(pool, medicionId);
    const reconocimiento = await medicionesService.obtenerReconocimiento(pool, medicionId);
    const maxPlano = medicion.maxPlanoTrabajo ?? DEFAULT_PLANO;

    medicion = {
        ...medicion,
        empresa: medicion.empresa || estudio.nombreEmpresa || '',
        fecha: medicion.fecha || fechaHoyMexico(),
        luxometroMarca: LUXOMETRO_FIJO.marca,
        luxometroModelo: LUXOMETRO_FIJO.modelo,
        luxometroSerie: LUXOMETRO_FIJO.serie,
        maxParedes: medicion.maxParedes ?? DEFAULT_PAREDES,
        maxPlanoTrabajo: maxPlano,
        // Áreas del reconocimiento + evaluaciones manuales.
        filas: fusionarFilasConReconocimiento(medicion.filas, reconocimiento, maxPlano)
    };

    return {
        estudio,
        medicion,
        reconocimiento,
        areas: medicionesService.listarAreas()
    };
}

/**
 * Guarda medición en BD, asegura carpetas Drive, sync Excel y PDF.
 */
async function guardarYSincronizar(pool, medicionId, payload, usuario) {
    const estudioPre = await medicionesService.obtenerEstudio(pool, medicionId);
    if (!estudioPre) {
        const err = new Error('Estudio no encontrado');
        err.status = 404;
        throw err;
    }
    const reconocimiento = await medicionesService.obtenerReconocimiento(pool, medicionId);
    const payloadNorm = { ...(payload || {}) };

    if (!payloadNorm.empresa) {
        payloadNorm.empresa = estudioPre.nombreEmpresa || '';
    }
    if (!payloadNorm.fecha) {
        payloadNorm.fecha = fechaHoyMexico();
    }
    if (payloadNorm.maxParedes == null) payloadNorm.maxParedes = DEFAULT_PAREDES;
    if (payloadNorm.maxPlanoTrabajo == null) payloadNorm.maxPlanoTrabajo = DEFAULT_PLANO;
    payloadNorm.luxometroMarca = LUXOMETRO_FIJO.marca;
    payloadNorm.luxometroModelo = LUXOMETRO_FIJO.modelo;
    payloadNorm.luxometroSerie = LUXOMETRO_FIJO.serie;

    // Persistir mediciones del usuario, pero reanclar a áreas del reconocimiento.
    payloadNorm.filas = fusionarFilasConReconocimiento(
        Array.isArray(payloadNorm.filas) ? payloadNorm.filas : [],
        reconocimiento,
        payloadNorm.maxPlanoTrabajo
    );

    const medicion = await medicionesService.guardarMedicion(
        pool,
        medicionId,
        payloadNorm,
        usuario
    );

    const estudio = await medicionesService.obtenerEstudio(pool, medicionId);
    const carpetas = await spF25.asegurarEstructuraDrive(estudio);
    await medicionesService.actualizarCarpetasDrive(pool, medicionId, carpetas);

    const syncSnap = snapshotContenido(medicion);
    const claveCache = hashContenido(syncSnap);
    const hashPrevio = String(medicion.plantillaSync?.contenidoHash || '');

    let sheetId = medicion.sheetSistemaDriveId;
    if (sheetId) {
        const ok = await driveService.verificarArchivoExiste(sheetId).catch(() => false);
        if (!ok) sheetId = null;
    }
    if (!sheetId) {
        sheetId = await buscarSheetSistemaEnCarpeta(carpetas.repositorioFolderId);
    }

    // Nunca usar el ID de la plantilla como archivo de trabajo.
    if (sheetId && String(sheetId) === String(TEMPLATE_DRIVE_ID)) {
        sheetId = null;
    }

    const debeRegenerar =
        !sheetId
        || Number(medicion.plantillaContenidoVersion || 0) < PLANTILLA_CONTENIDO_VERSION
        || String(medicion.plantillaOrigenDriveId || '') !== TEMPLATE_DRIVE_ID;

    const contenidoIgual = !!hashPrevio && hashPrevio === claveCache;
    if (!debeRegenerar && contenidoIgual && medicion.pdfDriveFileId) {
        const cached = pdfDescargaCache.leer(CODIGO_FORMATO, claveCache);
        if (!cached && medicion.pdfDriveFileId) {
            try {
                const buf = await driveService.descargarArchivo(medicion.pdfDriveFileId);
                pdfDescargaCache.guardar(CODIGO_FORMATO, claveCache, buf);
            } catch (_) { /* sin caché aún */ }
        }
        return {
            estudio: await medicionesService.obtenerEstudio(pool, medicionId),
            medicion,
            carpetas,
            sheetUrl: medicion.sheetSistemaUrl
                || (sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : null),
            pdfDriveFileId: medicion.pdfDriveFileId,
            syncOmitido: true
        };
    }

    const drive = driveApi();

    if (debeRegenerar) {
        if (sheetId) {
            try {
                const histId = await driveService.obtenerOCrearCarpeta(
                    'Historial de Versiones',
                    carpetas.estudioFolderId
                );
                const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
                await driveService.renombrarArchivoPorId(
                    sheetId,
                    `SP-F-26 Resultados (sistema) - ${stamp}`
                ).catch(() => null);
                await driveService.moverArchivoDrive(sheetId, histId).catch(() => null);
            } catch (err) {
                console.warn('[SP-F-26] Archivo previo no archivado:', err.message);
            }
        }
        const creado = await crearSheetSistemaDesdePlantilla(carpetas.repositorioFolderId);
        sheetId = creado.id;
    }

    await escribirDatosEnSheet(sheetId, medicion);

    const pdfBuffer = await exportarPdfDesdeSheet(drive, sheetId);
    const pdfSubido = await publicarPdf(carpetas.repositorioFolderId, pdfBuffer);
    pdfDescargaCache.guardar(CODIGO_FORMATO, claveCache, pdfBuffer);

    const sheetUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;
    await medicionesService.persistirMetaSheetMedicion(pool, medicionId, {
        sheetSistemaDriveId: sheetId,
        sheetSistemaUrl: sheetUrl,
        pdfDriveFileId: pdfSubido?.id || pdfSubido?.fileId || null,
        pdfNombre: NOMBRE_PDF,
        plantillaOrigenDriveId: TEMPLATE_DRIVE_ID,
        plantillaContenidoVersion: PLANTILLA_CONTENIDO_VERSION,
        plantillaSync: { ...syncSnap, contenidoHash: claveCache }
    });

    const actualizado = await medicionesService.obtenerMedicion(pool, medicionId);
    return {
        estudio: await medicionesService.obtenerEstudio(pool, medicionId),
        medicion: actualizado,
        carpetas,
        sheetUrl,
        pdfDriveFileId: actualizado.pdfDriveFileId
    };
}

async function descargarPdf(pool, medicionId) {
    const medicion = await medicionesService.obtenerMedicion(pool, medicionId);
    const snap = snapshotContenido(medicion);
    const clave = hashContenido(snap);
    const cached = pdfDescargaCache.leer(CODIGO_FORMATO, clave);
    if (cached) {
        return { buffer: cached, nombre: NOMBRE_PDF, desdeCache: true };
    }

    if (
        medicion.pdfDriveFileId
        && medicion.plantillaSync?.contenidoHash === clave
    ) {
        const buf = await driveService.descargarArchivo(medicion.pdfDriveFileId);
        pdfDescargaCache.guardar(CODIGO_FORMATO, clave, buf);
        return { buffer: buf, nombre: NOMBRE_PDF, desdeCache: false };
    }

    const result = await guardarYSincronizar(pool, medicionId, {
        empresa: medicion.empresa,
        departamento: medicion.departamento,
        fecha: medicion.fecha,
        observador: medicion.observador,
        horaInicio: medicion.horaInicio,
        horaFin: medicion.horaFin,
        luxometroMarca: medicion.luxometroMarca,
        luxometroModelo: medicion.luxometroModelo,
        luxometroSerie: medicion.luxometroSerie,
        maxParedes: medicion.maxParedes,
        maxPlanoTrabajo: medicion.maxPlanoTrabajo,
        filas: medicion.filas,
        completado: medicion.completado
    }, null);

    const clave2 = hashContenido(snapshotContenido(result.medicion));
    const cached2 = pdfDescargaCache.leer(CODIGO_FORMATO, clave2);
    if (cached2) {
        return { buffer: cached2, nombre: NOMBRE_PDF, desdeCache: false };
    }
    if (result.pdfDriveFileId) {
        const buf = await driveService.descargarArchivo(result.pdfDriveFileId);
        return { buffer: buf, nombre: NOMBRE_PDF, desdeCache: false };
    }
    throw new Error('No se pudo generar el PDF de SP-F-26');
}

module.exports = {
    CODIGO_FORMATO,
    TEMPLATE_DRIVE_ID,
    TEMPLATE_SHEET_TITLE,
    PLANTILLA_CONTENIDO_VERSION,
    DEFAULT_PAREDES,
    DEFAULT_PLANO,
    LUXOMETRO_FIJO,
    calcularKf,
    resultadoIluminacion,
    resultadoReflexion,
    cargar,
    guardarYSincronizar,
    descargarPdf
};

/**
 * SP-F-25 · Hoja de reconocimiento de condiciones de iluminación
 * Sync plantilla Word → documento sistema en Drive + PDF cache.
 *
 * Estructura Drive:
 *   {ROOT}/{Empresa}/SPF25_{Empresa}_{año}_{N}/Repositorio/
 */

const crypto = require('crypto');
const { google } = require('googleapis');
const driveService = require('./driveService');
const pdfDescargaCache = require('./sgcPdfDescargaCache');
const catalog = require('./medicionesIluminacionCatalog');
const medicionesService = require('./medicionesIluminacionService');

const CODIGO_FORMATO = 'SP-F-25';
// Google Doc nativo editable (no .docx Office): Docs API requiere este mime.
const TEMPLATE_DRIVE_ID = '1GTADzcSBjg0h7p54FTblgGN50QWPiivgPqloFng8-kE';
const CARPETA_ROOT_DRIVE_ID = '1_0kXdlMLJXnyU0FLGJNWzK66X6-CZgz5';
const PLANTILLA_CONTENIDO_VERSION = 3;
const NOMBRE_WORD_SISTEMA = 'SP-F-25 Reconocimiento (sistema)';
const NOMBRE_PDF = 'SP-F-25 Reconocimiento.pdf';
const GOOGLE_DOC_MIME = 'application/vnd.google-apps.document';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function authClient() {
    const auth = driveService.getAuthClient();
    if (!auth) throw new Error('Google Drive no está autenticado.');
    return auth;
}

function driveApi() {
    return google.drive({ version: 'v3', auth: authClient() });
}

function docsApi() {
    return google.docs({ version: 'v1', auth: authClient() });
}

function hashContenido(payload) {
    return crypto.createHash('sha256').update(JSON.stringify(payload || {})).digest('hex');
}

function snapshotContenido(reconocimiento) {
    return {
        potenciaFilas: reconocimiento.potenciaFilas || [],
        tipoIluminacion: reconocimiento.tipoIluminacion || [],
        puestosLocalizada: reconocimiento.puestosLocalizada || [],
        observaciones: reconocimiento.observaciones || '',
        planosLista: (reconocimiento.planosLista || []).map((p) => ({
            id: p.driveFileId,
            titulo: String(p.titulo || '').trim()
        })),
        version: PLANTILLA_CONTENIDO_VERSION
    };
}

/** Firma de las imágenes del apartado A (compatible con syncs previos de una sola imagen). */
function firmaImagenes(snap) {
    const lista = Array.isArray(snap?.planosLista)
        ? snap.planosLista
        : (snap?.planosId ? [{ id: snap.planosId, titulo: '' }] : []);
    return JSON.stringify(lista);
}

async function asegurarEstructuraDrive(estudio) {
    const nombreEmpresa = String(estudio.nombreEmpresa || 'Empresa').trim();
    const empresaFolderId = await driveService.obtenerOCrearCarpeta(
        nombreEmpresa,
        CARPETA_ROOT_DRIVE_ID
    );
    const estudioFolderId = await driveService.obtenerOCrearCarpeta(
        estudio.codigoCarpeta,
        empresaFolderId
    );
    const repositorioFolderId = await driveService.obtenerOCrearCarpeta(
        'Repositorio',
        estudioFolderId
    );
    return { empresaFolderId, estudioFolderId, repositorioFolderId };
}

function crearReplaceRequest(textoAnterior, textoNuevo) {
    const anterior = String(textoAnterior ?? '');
    const nuevo = String(textoNuevo ?? '');
    if (!anterior.trim() || anterior === nuevo) return null;
    return {
        replaceAllText: {
            containsText: { text: anterior, matchCase: true },
            replaceText: nuevo
        }
    };
}

function normalizarTexto(t) {
    return String(t || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim();
}

function textoCelda(cell) {
    const parts = [];
    for (const block of cell?.content || []) {
        for (const pe of block?.paragraph?.elements || []) {
            if (pe.textRun?.content) parts.push(pe.textRun.content);
        }
    }
    return parts.join('');
}

function encabezadoTabla(tableEl) {
    const header = tableEl?.table?.tableRows?.[0]?.tableCells || [];
    return header.map((c) => normalizarTexto(textoCelda(c))).join(' | ');
}

function localizarTablas(body = []) {
    const tablas = [];
    for (const el of body) {
        if (!el?.table?.tableRows?.length) continue;
        const header = encabezadoTabla(el);
        let tipo = null;
        if (header.includes('numero de lamparas') || header.includes('potencia')) {
            tipo = 'potencia';
        } else if (header.includes('tipo de iluminacion')) {
            tipo = 'tipo';
        } else if (header.includes('tarea visual')) {
            tipo = 'tarea';
        } else if (header.includes('descripcion de puesto') || header.includes('puesto de trabajo')) {
            tipo = 'puestos';
        }
        if (tipo) {
            tablas.push({ tipo, el, startIndex: Number(el.startIndex) });
        }
    }
    return tablas;
}

async function ajustarFilasTabla(docs, documentId, tableStartIndex, necesarias) {
    let doc = await docs.documents.get({ documentId });
    let body = doc?.data?.body?.content || [];
    let tabla = body.find((el) => Number(el.startIndex) === tableStartIndex);
    if (!tabla?.table?.tableRows) {
        // re-localizar por proximidad
        tabla = body.find((el) => el.table && Math.abs(Number(el.startIndex) - tableStartIndex) < 5);
    }
    if (!tabla?.table?.tableRows) return null;

    let start = Number(tabla.startIndex);
    let filasActuales = Math.max(0, (tabla.table.tableRows.length || 1) - 1);
    const n = Math.max(1, necesarias);

    if (filasActuales > n) {
        const deletes = [];
        for (let rowIndex = filasActuales; rowIndex > n; rowIndex -= 1) {
            deletes.push({
                deleteTableRow: {
                    tableCellLocation: {
                        tableStartLocation: { index: start },
                        rowIndex
                    }
                }
            });
        }
        await docs.documents.batchUpdate({ documentId, requestBody: { requests: deletes } });
        filasActuales = n;
    }

    while (filasActuales < n) {
        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: [{
                    insertTableRow: {
                        tableCellLocation: {
                            tableStartLocation: { index: start },
                            rowIndex: Math.max(1, filasActuales)
                        },
                        insertBelow: true
                    }
                }]
            }
        });
        filasActuales += 1;
        doc = await docs.documents.get({ documentId });
        body = doc?.data?.body?.content || [];
        tabla = body.find((el) => Number(el.startIndex) === start)
            || body.find((el) => el.table && Math.abs(Number(el.startIndex) - start) < 5);
        if (!tabla?.table) return null;
        start = Number(tabla.startIndex);
        filasActuales = Math.max(0, (tabla.table.tableRows.length || 1) - 1);
    }

    doc = await docs.documents.get({ documentId });
    body = doc?.data?.body?.content || [];
    return body.find((el) => Number(el.startIndex) === start)
        || body.find((el) => el.table && Math.abs(Number(el.startIndex) - start) < 5)
        || null;
}

function encolarTextoCelda(remplazos, cell, text) {
    if (!cell) return;
    const valor = String(text ?? '').trim() || ' ';
    const content = Array.isArray(cell.content) ? cell.content : [];
    const startIndex = Number(content[0]?.startIndex);
    const endIndexRaw = Number(content[content.length - 1]?.endIndex || 0);
    const endIndex = endIndexRaw - 1;
    if (!Number.isFinite(startIndex)) return;
    remplazos.push({
        startIndex,
        endIndex: Number.isFinite(endIndex) && endIndex > startIndex ? endIndex : startIndex,
        text: valor
    });
}

async function aplicarRemplazosCelda(docs, documentId, remplazos) {
    if (!remplazos.length) return;
    const requests = [];
    for (const r of [...remplazos].sort((a, b) => b.startIndex - a.startIndex)) {
        if (r.endIndex > r.startIndex) {
            requests.push({
                deleteContentRange: {
                    range: { startIndex: r.startIndex, endIndex: r.endIndex }
                }
            });
        }
        requests.push({
            insertText: {
                location: { index: r.startIndex },
                text: r.text
            }
        });
    }
    await docs.documents.batchUpdate({ documentId, requestBody: { requests } });
}

async function rellenarTablasDocumento(docs, documentId, reconocimiento) {
    const filas = reconocimiento.potenciaFilas?.length
        ? reconocimiento.potenciaFilas
        : [{ clave: '', areaTrabajo: ' ', numLamparas: '', potencia: '' }];

    const tipoMap = new Map((reconocimiento.tipoIluminacion || []).map((f) => [f.clave, f]));
    const puestosMap = new Map((reconocimiento.puestosLocalizada || []).map((f) => [f.clave, f]));
    const ordenTipos = ['potencia', 'tipo', 'tarea', 'puestos'];

    for (const tipoTabla of ordenTipos) {
        const doc = await docs.documents.get({ documentId });
        const info = localizarTablas(doc?.data?.body?.content || []).find((t) => t.tipo === tipoTabla);
        if (!info) continue;

        const tablaActualizada = await ajustarFilasTabla(docs, documentId, info.startIndex, filas.length);
        if (!tablaActualizada?.table?.tableRows) continue;

        const remplazos = [];
        const dataRows = tablaActualizada.table.tableRows.slice(1);
        for (let i = 0; i < Math.min(dataRows.length, filas.length); i += 1) {
            const fila = filas[i];
            const cells = dataRows[i]?.tableCells || [];
            const area = fila.areaTrabajo || catalog.etiquetaArea(fila.clave) || ' ';
            if (tipoTabla === 'potencia') {
                encolarTextoCelda(remplazos, cells[0], area);
                encolarTextoCelda(remplazos, cells[1], fila.numLamparas === '' ? ' ' : String(fila.numLamparas));
                encolarTextoCelda(remplazos, cells[2], fila.potencia === '' ? ' ' : String(fila.potencia));
            } else if (tipoTabla === 'tipo') {
                encolarTextoCelda(remplazos, cells[0], area);
                encolarTextoCelda(remplazos, cells[1], tipoMap.get(fila.clave)?.tipoIluminacion || ' ');
            } else if (tipoTabla === 'tarea') {
                encolarTextoCelda(remplazos, cells[0], area);
                encolarTextoCelda(remplazos, cells[1], catalog.tareaVisualDeArea(fila.clave) || ' ');
            } else if (tipoTabla === 'puestos') {
                encolarTextoCelda(remplazos, cells[0], area);
                encolarTextoCelda(remplazos, cells[1], puestosMap.get(fila.clave)?.descripcion || ' ');
            }
        }
        await aplicarRemplazosCelda(docs, documentId, remplazos);
    }
}

function aplanarTituloImagen(titulo) {
    return String(titulo || '').replace(/\s+/g, ' ').trim();
}

/** Ubica el marcador en párrafos del cuerpo (incluye los dentro de tablas). */
function localizarMarcador(contenido, marker) {
    let plain = '';
    const starts = [];
    const visitar = (elementos) => {
        for (const el of elementos || []) {
            if (el.paragraph) {
                for (const pe of el.paragraph.elements || []) {
                    if (!pe.textRun?.content) continue;
                    const start = pe.startIndex ?? 0;
                    for (let i = 0; i < pe.textRun.content.length; i += 1) {
                        starts.push(start + i);
                    }
                    plain += pe.textRun.content;
                }
            } else if (el.table) {
                for (const row of el.table.tableRows || []) {
                    for (const cell of row.tableCells || []) {
                        visitar(cell.content);
                    }
                }
            }
        }
    };
    visitar(contenido);
    const idx = plain.indexOf(marker);
    if (idx < 0 || starts[idx] == null) return null;
    return {
        startIndex: starts[idx],
        endIndex: starts[idx + marker.length - 1] + 1
    };
}

/**
 * Apartado A: por cada imagen se inserta su texto (arriba) y luego la imagen.
 * Reemplaza el placeholder {{img_planos}} de la plantilla.
 */
async function insertarImagenesPlanosSiHay(docs, drive, documentId, lista) {
    const imagenes = Array.isArray(lista) ? lista.filter((p) => p?.driveFileId) : [];
    const placeholders = ['{{img_planos}}', '{{IMG_PLANOS}}'];

    if (!imagenes.length) {
        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: placeholders.map((p) => crearReplaceRequest(p, ' ')).filter(Boolean)
            }
        }).catch(() => null);
        return;
    }

    const marker = '[[IMG_PLANOS_SPF25]]';
    const tempIds = [];
    const items = [];

    try {
        for (const img of imagenes) {
            const titulo = aplanarTituloImagen(img.titulo);
            const esImagen = String(img.mime || '').toLowerCase().startsWith('image/');
            let uri = null;
            if (esImagen) {
                try {
                    const publicada = await driveService.resolverUrlFirmaParaSlides(
                        img.driveFileId,
                        'spf25_planos'
                    );
                    uri = publicada?.url || null;
                    if (publicada?.tempFileId) tempIds.push(publicada.tempFileId);
                } catch (err) {
                    console.warn('[SP-F-25] Imagen no publicable:', img.nombre, err.message);
                }
            }
            items.push({
                titulo,
                uri,
                respaldo: img.nombre ? `[Plano: ${img.nombre}]` : '[Plano adjunto en Repositorio]'
            });
        }

        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: placeholders.map((p) => crearReplaceRequest(p, marker)).filter(Boolean)
            }
        });

        const doc = await docs.documents.get({ documentId });
        const rango = localizarMarcador(doc?.data?.body?.content || [], marker);
        if (!rango) return;

        const construir = (conImagenes) => {
            const requests = [{
                deleteContentRange: { range: { startIndex: rango.startIndex, endIndex: rango.endIndex } }
            }];
            const negritas = [];
            let idx = rango.startIndex;
            for (const it of items) {
                if (it.titulo) {
                    requests.push({ insertText: { location: { index: idx }, text: `${it.titulo}\n` } });
                    negritas.push({ startIndex: idx, endIndex: idx + it.titulo.length });
                    idx += it.titulo.length + 1;
                }
                if (conImagenes && it.uri) {
                    requests.push({
                        insertInlineImage: {
                            location: { index: idx },
                            uri: it.uri,
                            objectSize: {
                                height: { magnitude: 280, unit: 'PT' },
                                width: { magnitude: 420, unit: 'PT' }
                            }
                        }
                    });
                    idx += 1;
                    requests.push({ insertText: { location: { index: idx }, text: '\n' } });
                    idx += 1;
                } else {
                    requests.push({ insertText: { location: { index: idx }, text: `${it.respaldo}\n` } });
                    idx += it.respaldo.length + 1;
                }
            }
            for (const r of negritas) {
                requests.push({
                    updateTextStyle: {
                        range: r,
                        textStyle: { bold: true },
                        fields: 'bold'
                    }
                });
            }
            return requests;
        };

        try {
            await docs.documents.batchUpdate({
                documentId,
                requestBody: { requests: construir(true) }
            });
        } catch (err) {
            console.warn('[SP-F-25] No se pudieron insertar las imágenes de planos:', err.message);
            // El lote es atómico: el marcador sigue en el documento; reintenta solo con texto.
            await docs.documents.batchUpdate({
                documentId,
                requestBody: { requests: construir(false) }
            });
        }
    } catch (err) {
        console.warn('[SP-F-25] Error en imágenes de planos:', err.message);
        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: [
                    crearReplaceRequest(marker, ' '),
                    ...placeholders.map((p) => crearReplaceRequest(p, ' '))
                ].filter(Boolean)
            }
        }).catch(() => null);
    } finally {
        for (const id of tempIds) {
            drive.files.delete({ fileId: id }).catch(() => null);
        }
    }
}

async function aplicarPlaceholdersSimples(docs, documentId, reconocimiento, opciones = {}) {
    const syncAnterior = opciones.syncAnterior || null;
    const obs = String(reconocimiento.observaciones || '').trim();
    const obsDoc = obs || ' ';
    const obsPrev = String(syncAnterior?.observaciones || '').trim();

    // La plantilla editable usa {{desc_percepcion}} en la tabla "Condiciones de Iluminación".
    const requests = [
        crearReplaceRequest('{{codigo}}', CODIGO_FORMATO),
        crearReplaceRequest('{{CODIGO}}', CODIGO_FORMATO),
        crearReplaceRequest('{{num_rev}}', '00'),
        crearReplaceRequest('{{NUM_REV}}', '00'),
        crearReplaceRequest('{{fecha}}', '15-08-25'),
        crearReplaceRequest('{{FECHA}}', '15-08-25'),
        crearReplaceRequest('{{desc_percepcion}}', obsDoc),
        crearReplaceRequest('{{DESC_PERCEPCION}}', obsDoc),
        crearReplaceRequest('{{observaciones}}', obsDoc),
        crearReplaceRequest('{{OBSERVACIONES}}', obsDoc),
        crearReplaceRequest('{{area_trabajo}}', ' '),
        crearReplaceRequest('{{num_lamparas}}', ' '),
        crearReplaceRequest('{{potencia}}', ' '),
        crearReplaceRequest('{{caracteristicas}}', ' '),
        crearReplaceRequest('{{tarea_visual}}', ' ')
    ].filter(Boolean);

    // Si el placeholder ya se sustituyó en un guardado previo, actualiza el texto anterior.
    if (obsPrev && obsPrev !== obs) {
        requests.push(crearReplaceRequest(obsPrev, obsDoc));
    }

    const finalRequests = requests.filter(Boolean);
    if (finalRequests.length) {
        await docs.documents.batchUpdate({ documentId, requestBody: { requests: finalRequests } });
    }
}

async function buscarWordSistemaEnCarpeta(repositorioFolderId) {
    const archivos = await driveService.listarArchivosCarpeta(repositorioFolderId);
    const hit = (archivos || []).find((f) => {
        const name = String(f.name || '').toLowerCase();
        return name.includes('sp-f-25') && name.includes('sistema');
    });
    return hit?.id || null;
}

async function crearWordSistemaDesdePlantilla(repositorioFolderId) {
    const drive = driveApi();
    const nombre = NOMBRE_WORD_SISTEMA.replace(/\.docx$/i, '');
    const baseBody = { name: nombre, parents: [repositorioFolderId] };
    let copyResp;
    try {
        // Fuerza Doc nativo si la origen aún fuera un .docx de Office.
        copyResp = await drive.files.copy({
            fileId: TEMPLATE_DRIVE_ID,
            requestBody: { ...baseBody, mimeType: GOOGLE_DOC_MIME },
            fields: 'id, name, webViewLink, mimeType',
            supportsAllDrives: true
        });
    } catch (_) {
        copyResp = await drive.files.copy({
            fileId: TEMPLATE_DRIVE_ID,
            requestBody: baseBody,
            fields: 'id, name, webViewLink, mimeType',
            supportsAllDrives: true
        });
    }
    const mime = copyResp.data.mimeType || '';
    if (mime && mime !== GOOGLE_DOC_MIME) {
        throw new Error(
            'La plantilla SP-F-25 no es un Google Doc editable. '
            + 'Abre el archivo en docs.google.com y vuelve a compartir el enlace del documento nativo.'
        );
    }
    return {
        id: copyResp.data.id,
        url: copyResp.data.webViewLink
            || `https://docs.google.com/document/d/${copyResp.data.id}/edit`,
        mimeType: mime || GOOGLE_DOC_MIME
    };
}

async function exportarPdfDesdeDoc(drive, docId) {
    // Si es Google Doc nativo, export directo; si es docx, convertir vía copia temporal
    const meta = await drive.files.get({ fileId: docId, fields: 'id, mimeType' });
    const mime = meta?.data?.mimeType || '';
    let exportId = docId;
    let tmpId = null;
    try {
        if (mime !== GOOGLE_DOC_MIME) {
            const copy = await drive.files.copy({
                fileId: docId,
                requestBody: {
                    name: `tmp-spf25-pdf-${Date.now()}`,
                    mimeType: GOOGLE_DOC_MIME
                },
                fields: 'id'
            });
            tmpId = copy.data.id;
            exportId = tmpId;
        }
        const pdfResp = await drive.files.export(
            { fileId: exportId, mimeType: 'application/pdf' },
            { responseType: 'arraybuffer' }
        );
        return Buffer.from(pdfResp.data);
    } finally {
        if (tmpId) {
            await drive.files.delete({ fileId: tmpId }).catch(() => null);
        }
    }
}

async function publicarPdf(repositorioFolderId, pdfBuffer) {
    // Reemplazar PDF previo con mismo nombre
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
 * Guarda reconocimiento en BD, asegura carpetas Drive, sync Word y PDF.
 * Si el contenido no cambió y ya hay Word/PDF vigentes, solo persiste BD.
 */
async function guardarYSincronizar(pool, medicionId, payload, usuario) {
    const previoRec = await medicionesService.obtenerReconocimiento(pool, medicionId);
    const reconocimiento = await medicionesService.guardarReconocimiento(
        pool,
        medicionId,
        payload,
        usuario
    );
    // Imágenes quitadas del apartado A: borrarlas del Repositorio para no dejar basura.
    const idsVigentes = new Set((reconocimiento.planosLista || []).map((p) => p.driveFileId));
    for (const previa of previoRec.planosLista || []) {
        if (previa.driveFileId && !idsVigentes.has(previa.driveFileId)) {
            driveService.eliminarArchivo(previa.driveFileId).catch((err) => {
                console.warn('[SP-F-25] No se pudo borrar imagen quitada en Drive:', err.message);
            });
        }
    }
    const estudio = await medicionesService.obtenerEstudio(pool, medicionId);
    const carpetas = await asegurarEstructuraDrive(estudio);
    await medicionesService.actualizarCarpetasDrive(pool, medicionId, carpetas);

    const syncSnap = snapshotContenido(reconocimiento);
    const claveCache = hashContenido(syncSnap);
    const hashPrevio = String(reconocimiento.plantillaSync?.contenidoHash || '');
    let wordId = reconocimiento.wordSistemaDriveId;
    if (wordId) {
        const ok = await driveService.verificarArchivoExiste(wordId).catch(() => false);
        if (!ok) wordId = null;
    }
    if (!wordId) {
        wordId = await buscarWordSistemaEnCarpeta(carpetas.repositorioFolderId);
    }

    const versionObsoleta =
        Number(reconocimiento.plantillaContenidoVersion || 0) < PLANTILLA_CONTENIDO_VERSION
        || String(reconocimiento.plantillaOrigenDriveId || '') !== TEMPLATE_DRIVE_ID;
    // El placeholder de imágenes solo existe en una copia nueva de la plantilla.
    const imagenesCambiaron = !!wordId
        && firmaImagenes(reconocimiento.plantillaSync) !== firmaImagenes(syncSnap);
    const debeRegenerar = !wordId || versionObsoleta || imagenesCambiaron;

    const contenidoIgual = !!hashPrevio && hashPrevio === claveCache;
    if (!debeRegenerar && contenidoIgual && reconocimiento.pdfDriveFileId) {
        const cached = pdfDescargaCache.leer(CODIGO_FORMATO, claveCache);
        if (!cached && reconocimiento.pdfDriveFileId) {
            try {
                const buf = await driveService.descargarArchivo(reconocimiento.pdfDriveFileId);
                pdfDescargaCache.guardar(CODIGO_FORMATO, claveCache, buf);
            } catch (_) { /* sin caché aún */ }
        }
        return {
            estudio: await medicionesService.obtenerEstudio(pool, medicionId),
            reconocimiento,
            carpetas,
            wordUrl: reconocimiento.wordSistemaUrl
                || (wordId ? `https://docs.google.com/document/d/${wordId}/edit` : null),
            pdfDriveFileId: reconocimiento.pdfDriveFileId,
            syncOmitido: true
        };
    }

    const drive = driveApi();
    const docs = docsApi();

    if (debeRegenerar) {
        if (wordId && !versionObsoleta) {
            // Solo cambiaron las imágenes del apartado A: se rehace el Word sin acumular historial.
            await driveService.eliminarArchivo(wordId).catch((err) => {
                console.warn('[SP-F-25] Word previo no eliminado:', err.message);
            });
        } else if (wordId) {
            try {
                const histId = await driveService.obtenerOCrearCarpeta(
                    'Historial de Versiones',
                    carpetas.estudioFolderId
                );
                const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
                await driveService.renombrarArchivoPorId(
                    wordId,
                    `SP-F-25 Reconocimiento (sistema) - ${stamp}`
                ).catch(() => null);
                await driveService.moverArchivoDrive(wordId, histId).catch(() => null);
            } catch (err) {
                console.warn('[SP-F-25] Archivo previo no archivado:', err.message);
            }
        }
        const creado = await crearWordSistemaDesdePlantilla(carpetas.repositorioFolderId);
        wordId = creado.id;
    }

    await rellenarTablasDocumento(docs, wordId, reconocimiento);
    await insertarImagenesPlanosSiHay(docs, drive, wordId, reconocimiento.planosLista);
    await aplicarPlaceholdersSimples(docs, wordId, reconocimiento, {
        syncAnterior: reconocimiento.plantillaSync || null
    });

    const pdfBuffer = await exportarPdfDesdeDoc(drive, wordId);
    const pdfSubido = await publicarPdf(carpetas.repositorioFolderId, pdfBuffer);
    pdfDescargaCache.guardar(CODIGO_FORMATO, claveCache, pdfBuffer);

    const wordUrl = `https://docs.google.com/document/d/${wordId}/edit`;
    await medicionesService.persistirMetaWord(pool, medicionId, {
        wordSistemaDriveId: wordId,
        wordSistemaUrl: wordUrl,
        pdfDriveFileId: pdfSubido?.id || pdfSubido?.fileId || null,
        pdfNombre: NOMBRE_PDF,
        plantillaOrigenDriveId: TEMPLATE_DRIVE_ID,
        plantillaContenidoVersion: PLANTILLA_CONTENIDO_VERSION,
        plantillaSync: { ...syncSnap, contenidoHash: claveCache }
    });

    const actualizado = await medicionesService.obtenerReconocimiento(pool, medicionId);
    return {
        estudio: await medicionesService.obtenerEstudio(pool, medicionId),
        reconocimiento: actualizado,
        carpetas,
        wordUrl,
        pdfDriveFileId: actualizado.pdfDriveFileId
    };
}

async function descargarPdf(pool, medicionId) {
    const reconocimiento = await medicionesService.obtenerReconocimiento(pool, medicionId);
    if (!reconocimiento?.medicionId && !reconocimiento?.id) {
        // mapReconocimiento sin fila aún
    }
    const snap = snapshotContenido(reconocimiento);
    const clave = hashContenido(snap);
    const cached = pdfDescargaCache.leer(CODIGO_FORMATO, clave);
    if (cached) {
        return { buffer: cached, nombre: NOMBRE_PDF, desdeCache: true };
    }

    // Si hay PDF en Drive y el sync coincide, descargarlo
    if (
        reconocimiento.pdfDriveFileId
        && reconocimiento.plantillaSync?.contenidoHash === clave
    ) {
        const buf = await driveService.descargarArchivo(reconocimiento.pdfDriveFileId);
        pdfDescargaCache.guardar(CODIGO_FORMATO, clave, buf);
        return { buffer: buf, nombre: NOMBRE_PDF, desdeCache: false };
    }

    // Regenerar sync + PDF
    const result = await guardarYSincronizar(pool, medicionId, {
        potenciaFilas: reconocimiento.potenciaFilas,
        tipoIluminacion: reconocimiento.tipoIluminacion,
        puestosLocalizada: reconocimiento.puestosLocalizada,
        observaciones: reconocimiento.observaciones,
        planosLista: reconocimiento.planosLista,
        completado: reconocimiento.completado
    }, null);

    const clave2 = hashContenido(snapshotContenido(result.reconocimiento));
    const cached2 = pdfDescargaCache.leer(CODIGO_FORMATO, clave2);
    if (cached2) {
        return { buffer: cached2, nombre: NOMBRE_PDF, desdeCache: false };
    }
    if (result.pdfDriveFileId) {
        const buf = await driveService.descargarArchivo(result.pdfDriveFileId);
        return { buffer: buf, nombre: NOMBRE_PDF, desdeCache: false };
    }
    throw new Error('No se pudo generar el PDF de SP-F-25');
}

async function subirPlanos(pool, medicionId, file) {
    const estudio = await medicionesService.obtenerEstudio(pool, medicionId);
    if (!estudio) {
        const err = new Error('Estudio no encontrado');
        err.status = 404;
        throw err;
    }
    const carpetas = await asegurarEstructuraDrive(estudio);
    await medicionesService.actualizarCarpetasDrive(pool, medicionId, carpetas);

    // Cada imagen se suma a la lista del apartado A (no reemplaza a las anteriores).
    const nombre = file.originalname || `planos-spf25-${Date.now()}`;
    // Nombre único en Drive para que varias imágenes con el mismo nombre no se pisen.
    const nombreDrive = `SPF25_plano_${Date.now()}_${nombre}`;
    const subido = await driveService.subirArchivoNuevo(
        file.buffer,
        nombreDrive,
        file.mimetype || 'application/octet-stream',
        carpetas.repositorioFolderId
    );
    const nuevoId = String(subido?.id || subido?.fileId || '').trim();

    return {
        driveFileId: nuevoId || null,
        nombre,
        mime: file.mimetype || null,
        titulo: '',
        carpetas
    };
}

module.exports = {
    CODIGO_FORMATO,
    TEMPLATE_DRIVE_ID,
    CARPETA_ROOT_DRIVE_ID,
    PLANTILLA_CONTENIDO_VERSION,
    asegurarEstructuraDrive,
    guardarYSincronizar,
    descargarPdf,
    subirPlanos
};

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
        planosId: reconocimiento.planos?.driveFileId || null,
        version: PLANTILLA_CONTENIDO_VERSION
    };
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

async function insertarImagenPlanosSiHay(docs, drive, documentId, planos) {
    if (!planos?.driveFileId) {
        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: [
                    crearReplaceRequest('{{img_planos}}', ' '),
                    crearReplaceRequest('{{IMG_PLANOS}}', ' ')
                ].filter(Boolean)
            }
        }).catch(() => null);
        return;
    }

    const mime = String(planos.mime || '').toLowerCase();
    const esImagen = mime.startsWith('image/');
    if (!esImagen) {
        const texto = planos.nombre
            ? `[Planos: ${planos.nombre}]`
            : '[Planos adjuntos en Repositorio]';
        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: [
                    crearReplaceRequest('{{img_planos}}', texto),
                    crearReplaceRequest('{{IMG_PLANOS}}', texto)
                ].filter(Boolean)
            }
        });
        return;
    }

    let tempPublicId = null;
    try {
        const publicada = await driveService.resolverUrlFirmaParaSlides(
            planos.driveFileId,
            'spf25_planos'
        );
        const uri = publicada?.url;
        tempPublicId = publicada?.tempFileId || null;
        if (!uri) throw new Error('Sin URI pública de imagen');

        const marker = '[[IMG_PLANOS_SPF25]]';
        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: [
                    crearReplaceRequest('{{img_planos}}', marker),
                    crearReplaceRequest('{{IMG_PLANOS}}', marker)
                ].filter(Boolean)
            }
        });

        const doc = await docs.documents.get({ documentId });
        let plain = '';
        const starts = [];
        for (const el of doc?.data?.body?.content || []) {
            if (!el.paragraph) continue;
            for (const pe of el.paragraph.elements || []) {
                if (!pe.textRun?.content) continue;
                const start = pe.startIndex ?? 0;
                for (let i = 0; i < pe.textRun.content.length; i += 1) {
                    starts.push(start + i);
                }
                plain += pe.textRun.content;
            }
        }
        const idx = plain.indexOf(marker);
        if (idx < 0 || starts[idx] == null) {
            return;
        }
        const startIndex = starts[idx];
        const endIndex = starts[idx + marker.length - 1] + 1;
        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: [
                    {
                        deleteContentRange: {
                            range: { startIndex, endIndex }
                        }
                    },
                    {
                        insertInlineImage: {
                            location: { index: startIndex },
                            uri,
                            objectSize: {
                                height: { magnitude: 280, unit: 'PT' },
                                width: { magnitude: 420, unit: 'PT' }
                            }
                        }
                    }
                ]
            }
        });
    } catch (err) {
        console.warn('[SP-F-25] No se pudo insertar imagen de planos:', err.message);
        const texto = planos.nombre ? `[Planos: ${planos.nombre}]` : '[Planos]';
        await docs.documents.batchUpdate({
            documentId,
            requestBody: {
                requests: [
                    crearReplaceRequest('{{img_planos}}', texto),
                    crearReplaceRequest('[[IMG_PLANOS_SPF25]]', texto)
                ].filter(Boolean)
            }
        }).catch(() => null);
    } finally {
        if (tempPublicId) {
            drive.files.delete({ fileId: tempPublicId }).catch(() => null);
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
    const reconocimiento = await medicionesService.guardarReconocimiento(
        pool,
        medicionId,
        payload,
        usuario
    );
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

    const debeRegenerar =
        !wordId
        || Number(reconocimiento.plantillaContenidoVersion || 0) < PLANTILLA_CONTENIDO_VERSION
        || String(reconocimiento.plantillaOrigenDriveId || '') !== TEMPLATE_DRIVE_ID;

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
        if (wordId) {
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
    await insertarImagenPlanosSiHay(docs, drive, wordId, reconocimiento.planos);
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
        planos: reconocimiento.planos,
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

    const previo = await medicionesService.obtenerReconocimiento(pool, medicionId);
    const previoId = String(previo?.planos?.driveFileId || '').trim();

    const nombre = file.originalname || `planos-spf25-${Date.now()}`;
    const subido = await driveService.subirArchivoNuevo(
        file.buffer,
        nombre,
        file.mimetype || 'application/octet-stream',
        carpetas.repositorioFolderId
    );
    const nuevoId = String(subido?.id || subido?.fileId || '').trim();

    // Evitar basura en Repositorio: borrar la imagen/archivo anterior al reemplazar.
    if (previoId && nuevoId && previoId !== nuevoId) {
        try {
            await driveService.eliminarArchivo(previoId);
        } catch (err) {
            console.warn('[SP-F-25] No se pudo borrar planos previos en Drive:', err.message);
        }
    }

    return {
        driveFileId: nuevoId || null,
        nombre,
        mime: file.mimetype || null,
        carpetas,
        reemplazo: !!previoId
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

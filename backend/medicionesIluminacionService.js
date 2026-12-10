/**
 * Estudios de iluminación — persistencia en BD biznaga.
 */

const catalog = require('./medicionesIluminacionCatalog');

const TABLA_ESTUDIOS = 'mediciones_iluminacion';
const TABLA_RECONOCIMIENTO = 'medicion_iluminacion_reconocimiento';
const TABLA_MEDICION = 'medicion_iluminacion_resultados';

let tablaLista = false;

function safeJsonParse(raw, fallback) {
    if (raw == null || raw === '') return fallback;
    if (typeof raw === 'object') return raw;
    try {
        return JSON.parse(raw);
    } catch {
        return fallback;
    }
}

function sanitizarNombreEmpresaCarpeta(nombre) {
    return String(nombre || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 60) || 'Empresa';
}

function anioActualMexico() {
    return Number(
        new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Mexico_City',
            year: 'numeric'
        }).format(new Date())
    );
}

async function asegurarTablas(pool) {
    if (!pool || tablaLista) return;
    await pool.query(`
        CREATE TABLE IF NOT EXISTS \`${TABLA_ESTUDIOS}\` (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            empresa_id INT NOT NULL,
            nombre_empresa VARCHAR(255) NOT NULL,
            anio SMALLINT UNSIGNED NOT NULL,
            sumatorio SMALLINT UNSIGNED NOT NULL DEFAULT 1,
            codigo_carpeta VARCHAR(160) NOT NULL,
            drive_empresa_folder_id VARCHAR(128) NULL,
            drive_estudio_folder_id VARCHAR(128) NULL,
            drive_repositorio_folder_id VARCHAR(128) NULL,
            nodos_estado JSON NULL,
            activo TINYINT(1) NOT NULL DEFAULT 1,
            creado_por VARCHAR(120) NULL,
            creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uk_med_ilu_codigo (codigo_carpeta),
            KEY idx_med_ilu_empresa (empresa_id),
            KEY idx_med_ilu_anio (anio)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.query(`
        CREATE TABLE IF NOT EXISTS \`${TABLA_RECONOCIMIENTO}\` (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            medicion_id INT UNSIGNED NOT NULL,
            planos_drive_file_id VARCHAR(128) NULL,
            planos_nombre VARCHAR(255) NULL,
            planos_mime VARCHAR(120) NULL,
            potencia_filas JSON NULL,
            tipo_iluminacion JSON NULL,
            puestos_localizada JSON NULL,
            observaciones TEXT NULL,
            word_sistema_drive_id VARCHAR(128) NULL,
            word_sistema_url VARCHAR(512) NULL,
            pdf_drive_file_id VARCHAR(128) NULL,
            pdf_nombre VARCHAR(255) NULL,
            plantilla_origen_drive_id VARCHAR(128) NULL,
            plantilla_contenido_version INT NOT NULL DEFAULT 0,
            plantilla_sync JSON NULL,
            completado TINYINT(1) NOT NULL DEFAULT 0,
            actualizado_por VARCHAR(120) NULL,
            creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uk_med_ilu_rec_medicion (medicion_id),
            CONSTRAINT fk_med_ilu_rec_estudio
                FOREIGN KEY (medicion_id) REFERENCES \`${TABLA_ESTUDIOS}\` (id)
                ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.query(`
        CREATE TABLE IF NOT EXISTS \`${TABLA_MEDICION}\` (
            id INT UNSIGNED NOT NULL AUTO_INCREMENT,
            medicion_id INT UNSIGNED NOT NULL,
            empresa VARCHAR(255) NULL,
            departamento VARCHAR(255) NULL,
            fecha VARCHAR(32) NULL,
            observador VARCHAR(255) NULL,
            hora_inicio VARCHAR(32) NULL,
            hora_fin VARCHAR(32) NULL,
            luxometro_marca VARCHAR(120) NULL,
            luxometro_modelo VARCHAR(120) NULL,
            luxometro_serie VARCHAR(120) NULL,
            max_paredes DECIMAL(8,2) NULL,
            max_plano_trabajo DECIMAL(8,2) NULL,
            filas JSON NULL,
            sheet_sistema_drive_id VARCHAR(128) NULL,
            sheet_sistema_url VARCHAR(512) NULL,
            pdf_drive_file_id VARCHAR(128) NULL,
            pdf_nombre VARCHAR(255) NULL,
            plantilla_origen_drive_id VARCHAR(128) NULL,
            plantilla_contenido_version INT NOT NULL DEFAULT 0,
            plantilla_sync JSON NULL,
            completado TINYINT(1) NOT NULL DEFAULT 0,
            actualizado_por VARCHAR(120) NULL,
            creado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            actualizado_en DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            UNIQUE KEY uk_med_ilu_res_medicion (medicion_id),
            CONSTRAINT fk_med_ilu_res_estudio
                FOREIGN KEY (medicion_id) REFERENCES \`${TABLA_ESTUDIOS}\` (id)
                ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    // Migración: lista de imágenes del apartado A (varias imágenes, cada una con texto superior).
    const [colImg] = await pool.query(
        `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = 'planos_imagenes'`,
        [TABLA_RECONOCIMIENTO]
    );
    if (!Number(colImg?.[0]?.n || 0)) {
        await pool.query(
            `ALTER TABLE \`${TABLA_RECONOCIMIENTO}\` ADD COLUMN planos_imagenes JSON NULL AFTER planos_mime`
        );
    }
    tablaLista = true;
}

function normalizarImagenPlano(item) {
    const driveFileId = String(item?.driveFileId || '').trim();
    if (!driveFileId) return null;
    return {
        driveFileId,
        nombre: item?.nombre ? String(item.nombre).slice(0, 255) : null,
        mime: item?.mime ? String(item.mime).slice(0, 120) : null,
        titulo: String(item?.titulo || '').trim().slice(0, 600)
    };
}

function normalizarListaPlanos(lista) {
    if (!Array.isArray(lista)) return [];
    return lista.map(normalizarImagenPlano).filter(Boolean);
}

function nodosEstadoDefault() {
    return {
        reconocimiento: 'pendiente',
        medicion: 'bloqueado',
        informe: 'bloqueado'
    };
}

function mapEstudio(row) {
    if (!row) return null;
    return {
        id: row.id,
        empresaId: row.empresa_id,
        nombreEmpresa: row.nombre_empresa,
        anio: row.anio,
        sumatorio: row.sumatorio,
        codigoCarpeta: row.codigo_carpeta,
        driveEmpresaFolderId: row.drive_empresa_folder_id || null,
        driveEstudioFolderId: row.drive_estudio_folder_id || null,
        driveRepositorioFolderId: row.drive_repositorio_folder_id || null,
        nodosEstado: safeJsonParse(row.nodos_estado, nodosEstadoDefault()),
        activo: !!row.activo,
        creadoPor: row.creado_por || null,
        creadoEn: row.creado_en,
        actualizadoEn: row.actualizado_en
    };
}

function normalizarFilaPotencia(fila) {
    const clave = String(fila?.clave || fila?.areaClave || '').trim();
    const area = catalog.obtenerPorClave(clave);
    return {
        clave,
        areaTrabajo: area?.areaTrabajo || String(fila?.areaTrabajo || '').trim(),
        numLamparas: Number(fila?.numLamparas ?? fila?.numeroLamparas ?? 0) || 0,
        potencia: Number(fila?.potencia ?? 0) || 0
    };
}

function normalizarFilaTexto(fila, campoTexto) {
    const clave = String(fila?.clave || fila?.areaClave || '').trim();
    const area = catalog.obtenerPorClave(clave);
    return {
        clave,
        areaTrabajo: area?.areaTrabajo || String(fila?.areaTrabajo || '').trim(),
        [campoTexto]: String(fila?.[campoTexto] || fila?.caracteristicas || fila?.descripcion || '').trim()
    };
}

function mapReconocimiento(row) {
    if (!row) {
        return {
            id: null,
            medicionId: null,
            planos: null,
            planosLista: [],
            potenciaFilas: [],
            tipoIluminacion: [],
            tareasVisuales: [],
            puestosLocalizada: [],
            observaciones: '',
            wordSistemaDriveId: null,
            wordSistemaUrl: null,
            pdfDriveFileId: null,
            pdfNombre: null,
            plantillaOrigenDriveId: null,
            plantillaContenidoVersion: 0,
            plantillaSync: null,
            completado: false
        };
    }
    const potenciaFilas = (safeJsonParse(row.potencia_filas, []) || []).map(normalizarFilaPotencia);
    const tipoIluminacion = (safeJsonParse(row.tipo_iluminacion, []) || []).map((f) =>
        normalizarFilaTexto(f, 'tipoIluminacion')
    );
    const puestosLocalizada = (safeJsonParse(row.puestos_localizada, []) || []).map((f) =>
        normalizarFilaTexto(f, 'descripcion')
    );
    const tareasVisuales = potenciaFilas.map((f) => ({
        clave: f.clave,
        areaTrabajo: f.areaTrabajo,
        tareaVisual: catalog.tareaVisualDeArea(f.clave),
        luxMinimos: catalog.obtenerPorClave(f.clave)?.luxMinimos || null
    }));
    let planosLista;
    if (row.planos_imagenes != null && row.planos_imagenes !== '') {
        planosLista = normalizarListaPlanos(safeJsonParse(row.planos_imagenes, []));
    } else {
        // Registros anteriores: una sola imagen en las columnas planos_*.
        planosLista = normalizarListaPlanos(row.planos_drive_file_id
            ? [{
                driveFileId: row.planos_drive_file_id,
                nombre: row.planos_nombre,
                mime: row.planos_mime,
                titulo: ''
            }]
            : []);
    }
    return {
        id: row.id,
        medicionId: row.medicion_id,
        planos: planosLista[0] || null,
        planosLista,
        potenciaFilas,
        tipoIluminacion,
        tareasVisuales,
        puestosLocalizada,
        observaciones: row.observaciones || '',
        wordSistemaDriveId: row.word_sistema_drive_id || null,
        wordSistemaUrl: row.word_sistema_url || null,
        pdfDriveFileId: row.pdf_drive_file_id || null,
        pdfNombre: row.pdf_nombre || null,
        plantillaOrigenDriveId: row.plantilla_origen_drive_id || null,
        plantillaContenidoVersion: Number(row.plantilla_contenido_version || 0),
        plantillaSync: safeJsonParse(row.plantilla_sync, null),
        completado: !!row.completado,
        actualizadoPor: row.actualizado_por || null,
        actualizadoEn: row.actualizado_en
    };
}

async function listarEmpresasConEstudios(pool) {
    await asegurarTablas(pool);
    const [empresas] = await pool.query(`
        SELECT
            e.empresa_id,
            e.nombre_empresa,
            e.rfc,
            e.estado,
            e.ciudad,
            e.logo,
            (SELECT COUNT(*) FROM \`${TABLA_ESTUDIOS}\` m
             WHERE m.empresa_id = e.empresa_id AND m.activo = 1) AS estudios_totales
        FROM empresa e
        WHERE e.activo = TRUE
        ORDER BY e.nombre_empresa
    `);
    return empresas;
}

async function listarEstudiosEmpresa(pool, empresaId) {
    await asegurarTablas(pool);
    const id = Number(empresaId);
    const [rows] = await pool.query(
        `SELECT * FROM \`${TABLA_ESTUDIOS}\`
         WHERE empresa_id = ? AND activo = 1
         ORDER BY anio DESC, sumatorio DESC, id DESC`,
        [id]
    );
    return rows.map(mapEstudio);
}

async function obtenerEstudio(pool, medicionId) {
    await asegurarTablas(pool);
    const [rows] = await pool.query(
        `SELECT * FROM \`${TABLA_ESTUDIOS}\` WHERE id = ? AND activo = 1 LIMIT 1`,
        [Number(medicionId)]
    );
    return mapEstudio(rows[0] || null);
}

async function obtenerReconocimiento(pool, medicionId) {
    await asegurarTablas(pool);
    const [rows] = await pool.query(
        `SELECT * FROM \`${TABLA_RECONOCIMIENTO}\` WHERE medicion_id = ? LIMIT 1`,
        [Number(medicionId)]
    );
    return mapReconocimiento(rows[0] || null);
}

async function siguienteSumatorio(pool, empresaId, anio) {
    const [rows] = await pool.query(
        `SELECT COALESCE(MAX(sumatorio), 0) AS max_sum
         FROM \`${TABLA_ESTUDIOS}\`
         WHERE empresa_id = ? AND anio = ? AND activo = 1`,
        [Number(empresaId), Number(anio)]
    );
    return Number(rows[0]?.max_sum || 0) + 1;
}

async function crearEstudio(pool, { empresaId, nombreEmpresa, usuario }) {
    await asegurarTablas(pool);
    const idEmpresa = Number(empresaId);
    if (!Number.isInteger(idEmpresa) || idEmpresa <= 0) {
        const err = new Error('Empresa inválida');
        err.status = 400;
        throw err;
    }

    let nombre = String(nombreEmpresa || '').trim();
    if (!nombre) {
        const [emp] = await pool.query(
            'SELECT nombre_empresa FROM empresa WHERE empresa_id = ? LIMIT 1',
            [idEmpresa]
        );
        nombre = emp[0]?.nombre_empresa || '';
    }
    if (!nombre) {
        const err = new Error('No se encontró el nombre de la empresa');
        err.status = 404;
        throw err;
    }

    const anio = anioActualMexico();
    const sumatorio = await siguienteSumatorio(pool, idEmpresa, anio);
    const slug = sanitizarNombreEmpresaCarpeta(nombre);
    const codigoCarpeta = `SPF25_${slug}_${anio}_${sumatorio}`;

    const [result] = await pool.query(
        `INSERT INTO \`${TABLA_ESTUDIOS}\`
         (empresa_id, nombre_empresa, anio, sumatorio, codigo_carpeta, nodos_estado, creado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            idEmpresa,
            nombre,
            anio,
            sumatorio,
            codigoCarpeta,
            JSON.stringify(nodosEstadoDefault()),
            usuario || null
        ]
    );

    await pool.query(
        `INSERT INTO \`${TABLA_RECONOCIMIENTO}\` (medicion_id, potencia_filas, tipo_iluminacion, puestos_localizada)
         VALUES (?, '[]', '[]', '[]')`,
        [result.insertId]
    );

    return obtenerEstudio(pool, result.insertId);
}

async function actualizarCarpetasDrive(pool, medicionId, carpetas) {
    await pool.query(
        `UPDATE \`${TABLA_ESTUDIOS}\`
         SET drive_empresa_folder_id = ?,
             drive_estudio_folder_id = ?,
             drive_repositorio_folder_id = ?
         WHERE id = ?`,
        [
            carpetas.empresaFolderId || null,
            carpetas.estudioFolderId || null,
            carpetas.repositorioFolderId || null,
            Number(medicionId)
        ]
    );
}

async function guardarReconocimiento(pool, medicionId, payload = {}, usuario = null) {
    await asegurarTablas(pool);
    const estudio = await obtenerEstudio(pool, medicionId);
    if (!estudio) {
        const err = new Error('Estudio no encontrado');
        err.status = 404;
        throw err;
    }

    const actual = await obtenerReconocimiento(pool, medicionId);

    const potenciaFilas = Array.isArray(payload.potenciaFilas)
        ? payload.potenciaFilas.map(normalizarFilaPotencia).filter((f) => f.clave)
        : (actual.potenciaFilas || []);

    // c y e se alinean a las áreas de b
    const tipoFuente = Array.isArray(payload.tipoIluminacion)
        ? payload.tipoIluminacion
        : (actual.tipoIluminacion || []);
    const puestosFuente = Array.isArray(payload.puestosLocalizada)
        ? payload.puestosLocalizada
        : (actual.puestosLocalizada || []);

    const tipoMap = new Map(
        tipoFuente.map((f) => {
            const n = normalizarFilaTexto(f, 'tipoIluminacion');
            return [n.clave, n];
        })
    );
    const puestosMap = new Map(
        puestosFuente.map((f) => {
            const n = normalizarFilaTexto(f, 'descripcion');
            return [n.clave, n];
        })
    );

    const tipoIluminacion = potenciaFilas.map((f) => ({
        clave: f.clave,
        areaTrabajo: f.areaTrabajo,
        tipoIluminacion: tipoMap.get(f.clave)?.tipoIluminacion || ''
    }));
    const puestosLocalizada = potenciaFilas.map((f) => ({
        clave: f.clave,
        areaTrabajo: f.areaTrabajo,
        descripcion: puestosMap.get(f.clave)?.descripcion || ''
    }));

    const observaciones = payload.observaciones !== undefined
        ? String(payload.observaciones || '').trim()
        : String(actual.observaciones || '').trim();
    const completado = payload.completado !== undefined
        ? !!payload.completado
        : !!actual.completado;

    let planosLista;
    if (Array.isArray(payload.planosLista)) {
        planosLista = normalizarListaPlanos(payload.planosLista);
    } else if (payload.planos === null) {
        planosLista = [];
    } else if (payload.planos?.driveFileId) {
        // Compatibilidad con borradores antiguos de una sola imagen.
        const unica = normalizarImagenPlano(payload.planos);
        const previa = (actual.planosLista || []).find((p) => p.driveFileId === unica.driveFileId);
        planosLista = previa ? actual.planosLista : [...(actual.planosLista || []), unica];
    } else {
        planosLista = actual.planosLista || [];
    }
    const planos = planosLista[0] || { driveFileId: null, nombre: null, mime: null };

    await pool.query(
        `INSERT INTO \`${TABLA_RECONOCIMIENTO}\`
         (medicion_id, planos_drive_file_id, planos_nombre, planos_mime, planos_imagenes,
          potencia_filas, tipo_iluminacion, puestos_localizada, observaciones,
          completado, actualizado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
            planos_drive_file_id = VALUES(planos_drive_file_id),
            planos_nombre = VALUES(planos_nombre),
            planos_mime = VALUES(planos_mime),
            planos_imagenes = VALUES(planos_imagenes),
            potencia_filas = VALUES(potencia_filas),
            tipo_iluminacion = VALUES(tipo_iluminacion),
            puestos_localizada = VALUES(puestos_localizada),
            observaciones = VALUES(observaciones),
            completado = VALUES(completado),
            actualizado_por = VALUES(actualizado_por)`,
        [
            Number(medicionId),
            planos.driveFileId,
            planos.nombre,
            planos.mime,
            JSON.stringify(planosLista),
            JSON.stringify(potenciaFilas),
            JSON.stringify(tipoIluminacion),
            JSON.stringify(puestosLocalizada),
            observaciones,
            completado ? 1 : 0,
            usuario || null
        ]
    );

    const nodos = {
        ...estudio.nodosEstado,
        reconocimiento: completado ? 'completo' : 'en_proceso'
    };
    if (completado && (nodos.medicion === 'bloqueado' || !nodos.medicion)) {
        nodos.medicion = 'pendiente';
    }
    await pool.query(
        `UPDATE \`${TABLA_ESTUDIOS}\` SET nodos_estado = ? WHERE id = ?`,
        [JSON.stringify(nodos), Number(medicionId)]
    );

    return obtenerReconocimiento(pool, medicionId);
}

function mapMedicion(row) {
    if (!row) {
        return {
            id: null,
            medicionId: null,
            empresa: '',
            departamento: '',
            fecha: '',
            observador: '',
            horaInicio: '',
            horaFin: '',
            luxometroMarca: '',
            luxometroModelo: '',
            luxometroSerie: '',
            maxParedes: 60,
            maxPlanoTrabajo: 50,
            filas: [],
            sheetSistemaDriveId: null,
            sheetSistemaUrl: null,
            pdfDriveFileId: null,
            pdfNombre: null,
            plantillaOrigenDriveId: null,
            plantillaContenidoVersion: 0,
            plantillaSync: null,
            completado: false
        };
    }
    return {
        id: row.id,
        medicionId: row.medicion_id,
        empresa: row.empresa || '',
        departamento: row.departamento || '',
        fecha: row.fecha || '',
        observador: row.observador || '',
        horaInicio: row.hora_inicio || '',
        horaFin: row.hora_fin || '',
        luxometroMarca: row.luxometro_marca || '',
        luxometroModelo: row.luxometro_modelo || '',
        luxometroSerie: row.luxometro_serie || '',
        maxParedes: row.max_paredes != null ? Number(row.max_paredes) : 60,
        maxPlanoTrabajo: row.max_plano_trabajo != null ? Number(row.max_plano_trabajo) : 50,
        filas: safeJsonParse(row.filas, []) || [],
        sheetSistemaDriveId: row.sheet_sistema_drive_id || null,
        sheetSistemaUrl: row.sheet_sistema_url || null,
        pdfDriveFileId: row.pdf_drive_file_id || null,
        pdfNombre: row.pdf_nombre || null,
        plantillaOrigenDriveId: row.plantilla_origen_drive_id || null,
        plantillaContenidoVersion: Number(row.plantilla_contenido_version || 0),
        plantillaSync: safeJsonParse(row.plantilla_sync, null),
        completado: !!row.completado,
        actualizadoPor: row.actualizado_por || null,
        actualizadoEn: row.actualizado_en
    };
}

async function obtenerMedicion(pool, medicionId) {
    await asegurarTablas(pool);
    const [rows] = await pool.query(
        `SELECT * FROM \`${TABLA_MEDICION}\` WHERE medicion_id = ? LIMIT 1`,
        [Number(medicionId)]
    );
    return mapMedicion(rows[0] || null);
}

async function guardarMedicion(pool, medicionId, payload = {}, usuario = null) {
    await asegurarTablas(pool);
    const estudio = await obtenerEstudio(pool, medicionId);
    if (!estudio) {
        const err = new Error('Estudio no encontrado');
        err.status = 404;
        throw err;
    }

    const actual = await obtenerMedicion(pool, medicionId);
    const filas = Array.isArray(payload.filas) ? payload.filas : (actual.filas || []);
    const completado = payload.completado !== undefined
        ? !!payload.completado
        : !!actual.completado;

    const pick = (key, fallback = '') => (
        payload[key] !== undefined ? String(payload[key] ?? '').trim() : String(actual[key] || fallback)
    );
    const pickNum = (key, fallback) => {
        if (payload[key] !== undefined && payload[key] !== null && payload[key] !== '') {
            const n = Number(payload[key]);
            return Number.isFinite(n) ? n : fallback;
        }
        return actual[key] != null ? Number(actual[key]) : fallback;
    };

    await pool.query(
        `INSERT INTO \`${TABLA_MEDICION}\`
         (medicion_id, empresa, departamento, fecha, observador, hora_inicio, hora_fin,
          luxometro_marca, luxometro_modelo, luxometro_serie,
          max_paredes, max_plano_trabajo, filas, completado, actualizado_por)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
            empresa = VALUES(empresa),
            departamento = VALUES(departamento),
            fecha = VALUES(fecha),
            observador = VALUES(observador),
            hora_inicio = VALUES(hora_inicio),
            hora_fin = VALUES(hora_fin),
            luxometro_marca = VALUES(luxometro_marca),
            luxometro_modelo = VALUES(luxometro_modelo),
            luxometro_serie = VALUES(luxometro_serie),
            max_paredes = VALUES(max_paredes),
            max_plano_trabajo = VALUES(max_plano_trabajo),
            filas = VALUES(filas),
            completado = VALUES(completado),
            actualizado_por = VALUES(actualizado_por)`,
        [
            Number(medicionId),
            pick('empresa', estudio.nombreEmpresa || ''),
            pick('departamento'),
            pick('fecha'),
            pick('observador'),
            pick('horaInicio'),
            pick('horaFin'),
            pick('luxometroMarca'),
            pick('luxometroModelo'),
            pick('luxometroSerie'),
            pickNum('maxParedes', 60),
            pickNum('maxPlanoTrabajo', 50),
            JSON.stringify(filas),
            completado ? 1 : 0,
            usuario || null
        ]
    );

    const nodos = {
        ...estudio.nodosEstado,
        medicion: completado ? 'completo' : 'en_proceso'
    };
    if (completado && (nodos.informe === 'bloqueado' || !nodos.informe)) {
        nodos.informe = 'pendiente';
    }
    await pool.query(
        `UPDATE \`${TABLA_ESTUDIOS}\` SET nodos_estado = ? WHERE id = ?`,
        [JSON.stringify(nodos), Number(medicionId)]
    );

    return obtenerMedicion(pool, medicionId);
}

async function persistirMetaSheetMedicion(pool, medicionId, meta = {}) {
    await pool.query(
        `UPDATE \`${TABLA_MEDICION}\`
         SET sheet_sistema_drive_id = COALESCE(?, sheet_sistema_drive_id),
             sheet_sistema_url = COALESCE(?, sheet_sistema_url),
             pdf_drive_file_id = COALESCE(?, pdf_drive_file_id),
             pdf_nombre = COALESCE(?, pdf_nombre),
             plantilla_origen_drive_id = COALESCE(?, plantilla_origen_drive_id),
             plantilla_contenido_version = COALESCE(?, plantilla_contenido_version),
             plantilla_sync = COALESCE(?, plantilla_sync)
         WHERE medicion_id = ?`,
        [
            meta.sheetSistemaDriveId ?? null,
            meta.sheetSistemaUrl ?? null,
            meta.pdfDriveFileId ?? null,
            meta.pdfNombre ?? null,
            meta.plantillaOrigenDriveId ?? null,
            meta.plantillaContenidoVersion ?? null,
            meta.plantillaSync ? JSON.stringify(meta.plantillaSync) : null,
            Number(medicionId)
        ]
    );
}

async function persistirMetaWord(pool, medicionId, meta = {}) {
    await pool.query(
        `UPDATE \`${TABLA_RECONOCIMIENTO}\`
         SET word_sistema_drive_id = COALESCE(?, word_sistema_drive_id),
             word_sistema_url = COALESCE(?, word_sistema_url),
             pdf_drive_file_id = COALESCE(?, pdf_drive_file_id),
             pdf_nombre = COALESCE(?, pdf_nombre),
             plantilla_origen_drive_id = COALESCE(?, plantilla_origen_drive_id),
             plantilla_contenido_version = COALESCE(?, plantilla_contenido_version),
             plantilla_sync = COALESCE(?, plantilla_sync)
         WHERE medicion_id = ?`,
        [
            meta.wordSistemaDriveId ?? null,
            meta.wordSistemaUrl ?? null,
            meta.pdfDriveFileId ?? null,
            meta.pdfNombre ?? null,
            meta.plantillaOrigenDriveId ?? null,
            meta.plantillaContenidoVersion ?? null,
            meta.plantillaSync ? JSON.stringify(meta.plantillaSync) : null,
            Number(medicionId)
        ]
    );
}

module.exports = {
    asegurarTablas,
    normalizarListaPlanos,
    listarAreas: catalog.listarAreas,
    listarEmpresasConEstudios,
    listarEstudiosEmpresa,
    obtenerEstudio,
    obtenerReconocimiento,
    obtenerMedicion,
    crearEstudio,
    actualizarCarpetasDrive,
    guardarReconocimiento,
    guardarMedicion,
    persistirMetaWord,
    persistirMetaSheetMedicion,
    sanitizarNombreEmpresaCarpeta,
    anioActualMexico,
    nodosEstadoDefault
};

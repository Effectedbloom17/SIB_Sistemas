/**
 * Rutas API · Mediciones Ambientales / Estudios de Iluminación
 * SP-F-25 (Reconocimiento) · SP-F-26 (Resultados de la medición)
 */

const multer = require('multer');
const medicionesService = require('./medicionesIluminacionService');
const spF25 = require('./medicionesIluminacionSpF25Service');
const spF26 = require('./medicionesIluminacionSpF26Service');

const uploadMemoria = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 }
});

function usuarioDe(req) {
    return req.user?.username || req.user?.nombre || req.user?.email || null;
}

function registrarRutasMedicionesIluminacion(app, deps) {
    const getPool = deps.getPool;
    const requireAuth = deps.requireAdminOrAmbiental;

    app.get('/api/mediciones-ambientales/iluminacion/areas', requireAuth, async (_req, res) => {
        try {
            res.json({ success: true, areas: medicionesService.listarAreas() });
        } catch (error) {
            console.error('[Mediciones Iluminación] áreas:', error.message);
            res.status(500).json({ success: false, message: 'Error al listar áreas' });
        }
    });

    app.get('/api/mediciones-ambientales/iluminacion/empresas', requireAuth, async (_req, res) => {
        try {
            const pool = getPool();
            await medicionesService.asegurarTablas(pool);
            const empresas = await medicionesService.listarEmpresasConEstudios(pool);
            res.json({ success: true, empresas });
        } catch (error) {
            console.error('[Mediciones Iluminación] empresas:', error.message);
            res.status(500).json({ success: false, message: 'Error al listar empresas' });
        }
    });

    app.get('/api/mediciones-ambientales/iluminacion/empresas/:empresaId/estudios', requireAuth, async (req, res) => {
        try {
            const pool = getPool();
            const estudios = await medicionesService.listarEstudiosEmpresa(pool, req.params.empresaId);
            res.json({ success: true, estudios });
        } catch (error) {
            console.error('[Mediciones Iluminación] estudios empresa:', error.message);
            res.status(error.status || 500).json({
                success: false,
                message: error.status ? error.message : 'Error al listar estudios'
            });
        }
    });

    app.post('/api/mediciones-ambientales/iluminacion/estudios', requireAuth, async (req, res) => {
        try {
            const pool = getPool();
            const estudio = await medicionesService.crearEstudio(pool, {
                empresaId: req.body?.empresaId,
                nombreEmpresa: req.body?.nombreEmpresa,
                usuario: usuarioDe(req)
            });
            // Pre-crear carpetas Drive
            try {
                const carpetas = await spF25.asegurarEstructuraDrive(estudio);
                await medicionesService.actualizarCarpetasDrive(pool, estudio.id, carpetas);
                estudio.driveEmpresaFolderId = carpetas.empresaFolderId;
                estudio.driveEstudioFolderId = carpetas.estudioFolderId;
                estudio.driveRepositorioFolderId = carpetas.repositorioFolderId;
            } catch (driveErr) {
                console.warn('[Mediciones Iluminación] carpetas Drive diferidas:', driveErr.message);
            }
            res.json({ success: true, estudio });
        } catch (error) {
            console.error('[Mediciones Iluminación] crear estudio:', error.message);
            res.status(error.status || 500).json({
                success: false,
                message: error.status ? error.message : 'Error al crear el estudio'
            });
        }
    });

    app.get('/api/mediciones-ambientales/iluminacion/estudios/:id', requireAuth, async (req, res) => {
        try {
            const pool = getPool();
            const estudio = await medicionesService.obtenerEstudio(pool, req.params.id);
            if (!estudio) {
                return res.status(404).json({ success: false, message: 'Estudio no encontrado' });
            }
            const reconocimiento = await medicionesService.obtenerReconocimiento(pool, estudio.id);
            const medicion = await medicionesService.obtenerMedicion(pool, estudio.id);
            res.json({
                success: true,
                estudio,
                reconocimiento,
                medicion,
                areas: medicionesService.listarAreas()
            });
        } catch (error) {
            console.error('[Mediciones Iluminación] obtener estudio:', error.message);
            res.status(500).json({ success: false, message: 'Error al obtener el estudio' });
        }
    });

    app.get(
        '/api/mediciones-ambientales/iluminacion/estudios/:id/reconocimiento',
        requireAuth,
        async (req, res) => {
            try {
                const pool = getPool();
                const estudio = await medicionesService.obtenerEstudio(pool, req.params.id);
                if (!estudio) {
                    return res.status(404).json({ success: false, message: 'Estudio no encontrado' });
                }
                const reconocimiento = await medicionesService.obtenerReconocimiento(pool, estudio.id);
                res.json({ success: true, estudio, reconocimiento, areas: medicionesService.listarAreas() });
            } catch (error) {
                console.error('[Mediciones Iluminación] get reconocimiento:', error.message);
                res.status(500).json({ success: false, message: 'Error al obtener reconocimiento' });
            }
        }
    );

    app.put(
        '/api/mediciones-ambientales/iluminacion/estudios/:id/reconocimiento',
        requireAuth,
        async (req, res) => {
            try {
                const pool = getPool();
                const result = await spF25.guardarYSincronizar(
                    pool,
                    req.params.id,
                    req.body || {},
                    usuarioDe(req)
                );
                res.json({ success: true, ...result });
            } catch (error) {
                console.error('[Mediciones Iluminación] guardar reconocimiento:', error.message);
                res.status(error.status || 500).json({
                    success: false,
                    message: error.status ? error.message : 'Error al guardar reconocimiento'
                });
            }
        }
    );

    app.post(
        '/api/mediciones-ambientales/iluminacion/estudios/:id/reconocimiento/planos',
        requireAuth,
        uploadMemoria.single('planos'),
        async (req, res) => {
            try {
                if (!req.file) {
                    return res.status(400).json({ success: false, message: 'Archivo de planos requerido' });
                }
                const pool = getPool();
                const { carpetas, ...imagen } = await spF25.subirPlanos(pool, req.params.id, req.file);
                // Persistir referencia (se suma a la lista) sin forzar sync Word completo
                const actual = await medicionesService.obtenerReconocimiento(pool, req.params.id);
                await medicionesService.guardarReconocimiento(
                    pool,
                    req.params.id,
                    { planosLista: [...(actual.planosLista || []), imagen] },
                    usuarioDe(req)
                );
                res.json({ success: true, imagen });
            } catch (error) {
                console.error('[Mediciones Iluminación] subir planos:', error.message);
                res.status(error.status || 500).json({
                    success: false,
                    message: error.status ? error.message : 'Error al subir planos'
                });
            }
        }
    );

    app.get(
        '/api/mediciones-ambientales/iluminacion/estudios/:id/reconocimiento/pdf',
        requireAuth,
        async (req, res) => {
            try {
                const pool = getPool();
                const { buffer, nombre, desdeCache } = await spF25.descargarPdf(pool, req.params.id);
                res.setHeader('Content-Type', 'application/pdf');
                res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
                res.setHeader('X-PDF-Cache', desdeCache ? 'HIT' : 'MISS');
                res.send(buffer);
            } catch (error) {
                console.error('[Mediciones Iluminación] PDF:', error.message);
                res.status(error.status || 500).json({
                    success: false,
                    message: error.status ? error.message : 'Error al descargar PDF'
                });
            }
        }
    );

    // ── SP-F-26 · Resultados de la medición ──────────────────────────────

    app.get(
        '/api/mediciones-ambientales/iluminacion/estudios/:id/medicion',
        requireAuth,
        async (req, res) => {
            try {
                const pool = getPool();
                const payload = await spF26.cargar(pool, req.params.id);
                res.json({ success: true, ...payload });
            } catch (error) {
                console.error('[Mediciones Iluminación] get medición:', error.message);
                res.status(error.status || 500).json({
                    success: false,
                    message: error.status ? error.message : 'Error al obtener la medición'
                });
            }
        }
    );

    app.put(
        '/api/mediciones-ambientales/iluminacion/estudios/:id/medicion',
        requireAuth,
        async (req, res) => {
            try {
                const pool = getPool();
                const result = await spF26.guardarYSincronizar(
                    pool,
                    req.params.id,
                    req.body || {},
                    usuarioDe(req)
                );
                res.json({ success: true, ...result });
            } catch (error) {
                console.error('[Mediciones Iluminación] guardar medición:', error.message);
                res.status(error.status || 500).json({
                    success: false,
                    message: error.status ? error.message : 'Error al guardar la medición'
                });
            }
        }
    );

    app.get(
        '/api/mediciones-ambientales/iluminacion/estudios/:id/medicion/pdf',
        requireAuth,
        async (req, res) => {
            try {
                const pool = getPool();
                const { buffer, nombre, desdeCache } = await spF26.descargarPdf(pool, req.params.id);
                res.setHeader('Content-Type', 'application/pdf');
                res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
                res.setHeader('X-PDF-Cache', desdeCache ? 'HIT' : 'MISS');
                res.send(buffer);
            } catch (error) {
                console.error('[Mediciones Iluminación] PDF medición:', error.message);
                res.status(error.status || 500).json({
                    success: false,
                    message: error.status ? error.message : 'Error al descargar PDF de medición'
                });
            }
        }
    );
}

module.exports = { registrarRutasMedicionesIluminacion };

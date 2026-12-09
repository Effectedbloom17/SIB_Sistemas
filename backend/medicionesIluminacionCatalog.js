/**
 * Tabla 1 · NOM-025-STPS-2008 (Capítulo 7) — niveles mínimos de iluminación.
 * Fuente de áreas seleccionables y tarea visual asociada.
 */

const NIVELES_ILUMINACION = [
    {
        clave: 'exteriores-general',
        etiquetaCorta: 'Exteriores generales',
        areaTrabajo: 'Áreas generales exteriores: patios y estacionamientos.',
        tareaVisual:
            'En exteriores: distinguir el área de tránsito, desplazarse caminando, vigilancia y movimiento de vehículos.',
        luxMinimos: 20
    },
    {
        clave: 'interiores-general',
        etiquetaCorta: 'Interiores generales',
        areaTrabajo:
            'Áreas generales interiores: almacenes de poco movimiento, pasillos, escaleras, estacionamientos cubiertos, labores en minas subterráneas, iluminación de emergencia.',
        tareaVisual:
            'En interiores: distinguir el área de tránsito, desplazarse caminando, vigilancia y movimiento de vehículos.',
        luxMinimos: 50
    },
    {
        clave: 'circulacion-espera',
        etiquetaCorta: 'Circulación y espera',
        areaTrabajo:
            'Áreas de circulación y corredores; salas de espera; salas de descanso; almacenes de servicio; plataformas; cuartos de calderas.',
        tareaVisual: 'En interiores.',
        luxMinimos: 100
    },
    {
        clave: 'servicios-personal',
        etiquetaCorta: 'Servicios al personal',
        areaTrabajo:
            'Servicios al personal: almacenaje rudo, recepción y despacho, casetas de vigilancia, cuartos de compresores y calderas.',
        tareaVisual:
            'Requerimiento visual simple: inspección visual, recuento de piezas, trabajo en banco y máquina.',
        luxMinimos: 200
    },
    {
        clave: 'talleres-oficinas',
        etiquetaCorta: 'Talleres y oficinas',
        areaTrabajo: 'Talleres: áreas de empaque y ensamble, aulas y oficinas.',
        tareaVisual:
            'Distinción moderada de detalles: ensamble simple, trabajo medio en banco y máquina, inspección simple, empaque y trabajo de oficina.',
        luxMinimos: 300
    },
    {
        clave: 'talleres-precision',
        etiquetaCorta: 'Talleres de precisión',
        areaTrabajo: 'Talleres de precisión: salas de cómputo, áreas de dibujo, laboratorios.',
        tareaVisual:
            'Distinción clara de detalles: maquinado y acabados delicados, ensamble de inspección moderadamente difícil, captura y procesamiento de datos, manejo de instrumentos y equipo de laboratorio.',
        luxMinimos: 500
    },
    {
        clave: 'alta-precision',
        etiquetaCorta: 'Alta precisión',
        areaTrabajo:
            'Talleres de alta precisión: de pintura y acabado de superficies y laboratorios de control de calidad.',
        tareaVisual:
            'Distinción fina de detalles: maquinado de precisión, ensamble e inspección de trabajos delicados, manejo de instrumentos y equipo de precisión, manejo de piezas pequeñas.',
        luxMinimos: 750
    },
    {
        clave: 'proceso-complejo',
        etiquetaCorta: 'Proceso complejo',
        areaTrabajo:
            'Proceso: ensamble e inspección de partes complejas y acabados con pulido fino y medio.',
        tareaVisual:
            'Alta exactitud en la distinción de detalles: ensamble, proceso e inspección de partes complejas y acabados con pulido fino.',
        luxMinimos: 1000
    },
    {
        clave: 'alta-exactitud',
        etiquetaCorta: 'Alta exactitud',
        areaTrabajo:
            'Proceso de alta exactitud. Ejecución de tareas visuales: de bajo contraste y tamaño muy pequeño por periodos prolongados; exactas y muy prolongadas; muy especiales de contraste extremadamente bajo y tamaño pequeño.',
        tareaVisual: 'Alto grado de especialización en la distinción de detalles.',
        luxMinimos: 2000
    }
];

function listarAreas() {
    return NIVELES_ILUMINACION.map((row) => ({
        clave: row.clave,
        etiquetaCorta: row.etiquetaCorta,
        areaTrabajo: row.areaTrabajo,
        tareaVisual: row.tareaVisual,
        luxMinimos: row.luxMinimos
    }));
}

function obtenerPorClave(clave) {
    const key = String(clave || '').trim();
    return NIVELES_ILUMINACION.find((row) => row.clave === key) || null;
}

function tareaVisualDeArea(clave) {
    return obtenerPorClave(clave)?.tareaVisual || '';
}

function etiquetaArea(clave) {
    return obtenerPorClave(clave)?.areaTrabajo || '';
}

module.exports = {
    NIVELES_ILUMINACION,
    listarAreas,
    obtenerPorClave,
    tareaVisualDeArea,
    etiquetaArea
};

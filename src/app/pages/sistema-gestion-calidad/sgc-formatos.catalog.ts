export type IconoPlantillaSgc = 'excel' | 'word' | 'pdf';

/** Plantilla en carpeta Google Drive (nombre debe coincidir con el archivo en Drive). */
export interface PlantillaFormato {
  /** Código del formato (p. ej. DG-F-04, ATH-F-02). */
  codigo: string;
  /** Nombre legible para la interfaz. */
  titulo: string;
  /** Nombre del archivo en Drive. */
  nombre: string;
  /**
   * Icono de la tarjeta cuando el formato no tiene carátula.
   * Si no se indica, se infiere de la extensión de `nombre`.
   */
  icono?: IconoPlantillaSgc;
  driveFileId?: string;
  /** Ruta relativa: /sistema-gestion-calidad/{slug}/plantilla/{previewSlug} */
  previewSlug?: string;
  /** embed = visor Drive; form = maqueta interactiva en el sistema. */
  previewMode?: 'embed' | 'form';
  /** Ruta en assets/ para imagen estática de la vista (respaldo local). */
  imagenVistaAssetPath?: string;
  /** ID del JPG en Drive que se reemplaza al subir una nueva imagen. */
  imagenVistaDriveFileId?: string;
  /** Descarga directa en PDF (sin abrir formulario). */
  descargaPdf?: { driveFileId: string; nombre: string };
  /** Descarga directa en Word (sin abrir formulario). */
  descargaWord?: { driveFileId: string; nombre: string };
  /** Sigue en el sistema, pero solo lo ve el Administrador SU (rol root). */
  soloSuperusuario?: boolean;
}

/** Códigos que permanecen en el sistema y solo ve el Administrador SU. */
export const SGC_FORMATOS_SOLO_SUPERUSUARIO = new Set(['SGC-DI-06']);

export function tipoIconoPlantilla(p: {
  nombre?: string;
  icono?: IconoPlantillaSgc | null;
}): IconoPlantillaSgc | 'otro' {
  if (p?.icono === 'excel' || p?.icono === 'word' || p?.icono === 'pdf') {
    return p.icono;
  }
  const n = String(p?.nombre || '').toLowerCase();
  if (n.endsWith('.xlsx') || n.endsWith('.xls')) return 'excel';
  if (n.endsWith('.docx') || n.endsWith('.doc')) return 'word';
  if (n.endsWith('.pdf')) return 'pdf';
  return 'otro';
}

export function formatoSgcVisibleParaUsuario(codigo: string | undefined, esSuperusuario: boolean): boolean {
  const c = String(codigo || '').trim().toUpperCase();
  if (!c || esSuperusuario) return true;
  return !SGC_FORMATOS_SOLO_SUPERUSUARIO.has(c);
}

export interface CapituloFormatoConfig {
  slug: string;
  numero: number;
  titulo: string;
  /** Clases completas del icono Font Awesome en el hero. */
  heroIconClass: string;
  carpetaDrive?: string;
  plantillas: PlantillaFormato[];
}

export const SGC_CAPITULOS_CATALOG: Record<string, CapituloFormatoConfig> = {
  'capitulo-4': {
    slug: 'capitulo-4',
    numero: 4,
    titulo: 'Contexto de la organización',
    heroIconClass: 'fas fa-sitemap',
    carpetaDrive:
      'https://drive.google.com/drive/folders/1W9Zxve87e85bkWeRpy-0P-QuMh1IeOT4?usp=drive_link',
    plantillas: [
      {
        codigo: 'DG-F-04',
        titulo: 'Análisis FODA',
        nombre: 'DG-F-04 Análisis FODA.xlsx',
        driveFileId: '1SMkPlfUpFctTjesbStrD7P_t9Q5fA_tG',
        previewSlug: 'dg-f-04',
        previewMode: 'form'
      },
      {
        codigo: 'DG-F-05',
        titulo: 'Listado de partes interesadas',
        nombre: 'DG-F-05 Listado de partes interesadas.xlsx',
        driveFileId: '1TztLGOGdIW6P-zhjy_kBYAK4GfmX5nPF',
        previewSlug: 'dg-f-05',
        previewMode: 'form'
      },
      {
        codigo: 'DG-F-02',
        titulo: 'Alcance',
        nombre: 'DG-F-02 Alcance.docx',
        driveFileId: '1u6lOOpunb83isnYK__wG9IV9iH14eEzH',
        previewSlug: 'dg-f-02',
        previewMode: 'form'
      },
      {
        codigo: 'DG-F-01',
        titulo: 'Mapa de procesos',
        nombre: 'DG-F-01 Mapa de procesos.docx',
        driveFileId: '1pGjp2vs-r-usYl160g2O4N8zfgSAkSYR',
        previewSlug: 'dg-f-01',
        previewMode: 'form',
        imagenVistaAssetPath: 'assets/img/img_SGC/dg-f-01-mapa-procesos.jpg',
        imagenVistaDriveFileId: '1VBnj5OeYjqcyrymrQrLOs68wsS1aLrzJ'
      },
      {
        codigo: 'DG-F-07',
        titulo: 'Caracterización de procesos',
        nombre: 'DG-F-07 Caracterización de procesos.xlsx',
        driveFileId: '1Iyr5StRrsuDWHkSN-7MbiLswUwb01kzO',
        previewSlug: 'dg-f-07',
        previewMode: 'form'
      }
    ]
  },

  'capitulo-5': {
    slug: 'capitulo-5',
    numero: 5,
    titulo: 'Liderazgo',
    heroIconClass: 'fas fa-user-tie',
    carpetaDrive:
      'https://drive.google.com/drive/folders/1IIlNXxAE2h-AiVbZDDr6zuGa87NXdFLm?usp=drive_link',
    plantillas: [
      {
        codigo: 'SGC-F-18',
        titulo: 'Tabla de requisitos legales y reglamentarios',
        nombre: 'Tabla de requisitos legales y reglamentarios (Rev 00 03-07-25).xlsx',
        driveFileId: '1Ge8QOuUhgrnpEWBH4oTXi4orwDuLsXZKz-ApaLWErSk',
        previewSlug: 'sgc-f-18',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-PO-01',
        titulo: 'Política de calidad',
        nombre: 'SGC-PO-01 Politica de calidad_Biznaga.docx',
        driveFileId: '1lTfkG06cJxVKx4oQWtwXkCojVGnDByNZ',
        previewSlug: 'sgc-po-01',
        previewMode: 'form'
      },
      {
        codigo: 'DG-F-08',
        titulo: 'Filosofía Biznaga Risk and Tech',
        nombre: 'DG-F-08 Filosofía Biznaga Risk and Tech.docx',
        driveFileId: '1I_w2I7K2cm4HSsqnF1xk7Zz1OsXGldLq',
        previewSlug: 'dg-f-08',
        previewMode: 'form'
      }
    ]
  },

  'capitulo-6': {
    slug: 'capitulo-6',
    numero: 6,
    titulo: 'Planificación',
    heroIconClass: 'fas fa-calendar-check',
    carpetaDrive:
      'https://drive.google.com/drive/folders/1v2IBrryAJg5fILPH602gm_CZhJNyia82?usp=drive_link',
    plantillas: [
      {
        codigo: 'SGC-F-11',
        titulo: 'AMEF',
        nombre: 'SGC-F-11 AMEF.xlsx',
        driveFileId: '1WMWdR8NbUXoBRANEPXBp5uMES2l5ekwQ',
        previewSlug: 'sgc-f-11',
        previewMode: 'form'
      },
      {
        codigo: 'DG-F-03',
        titulo: 'Objetivos de calidad',
        nombre: 'DG-F-03 Objetivos de calidad.docx',
        driveFileId: '1WfvG2rQKY_Hugj65BhNbEnxhpGznDmBg',
        previewSlug: 'dg-f-03',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-12',
        titulo: 'Notificación de cambios al SGC',
        nombre: 'SGC-F-12 Notificacion de cambios al SGC.xlsx',
        driveFileId: '1Disbn6atnNc6L56D6axW0Y4hCSqspK2SfStbujGQf78',
        previewSlug: 'sgc-f-12',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-DI-06',
        titulo: 'Metodología AMEF',
        nombre: 'Metodología AMEF.pptx',
        driveFileId: '1xZV8qrebRvCovN1cXOXO3EcCZhCjs-Ck',
        previewSlug: 'metodologia-amef',
        previewMode: 'form',
        soloSuperusuario: true
      }
    ]
  },

  'capitulo-7': {
    slug: 'capitulo-7',
    numero: 7,
    titulo: 'Apoyo',
    heroIconClass: 'fas fa-hands-helping',
    carpetaDrive:
      'https://drive.google.com/drive/folders/1IIlNXxAE2h-AiVbZDDr6zuGa87NXdFLm?usp=drive_link',
    plantillas: [
      {
        codigo: 'SGC-F-01',
        titulo: 'Lista maestra de documentos controlados',
        nombre: 'SGC-F-01 Lista maestra de documentos controlados REV 00',
        driveFileId: '1NAgUvvargXH3dkICZ0WQePJvt2Q3zUmbApAbwBhr6WY',
        previewSlug: 'sgc-f-01',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-02',
        titulo: 'Solicitud de cambios a documentos',
        nombre: 'SGC-F-02 Solicitud de cambios a documentos',
        icono: 'excel',
        driveFileId: '1HIOltlUF0O9zxZ6tedSSCZgzuG0eSw45iHe3IKdF9xQ',
        previewSlug: 'sgc-f-02',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-03',
        titulo: 'Lista de distribución de documentos',
        nombre: 'SGC-F-03 Lista de distribución de documentos REV 00 (sistema)',
        icono: 'excel',
        driveFileId: '1XpcTc_ZzNMf747KGejC3D4NM67hwHTIpPJ3--mRKtsA',
        previewSlug: 'sgc-f-03',
        previewMode: 'form'
      },
      {
        codigo: 'AF-F-02',
        titulo: 'Contrato',
        nombre: 'AF-F-02 Contrato.docx',
        driveFileId: '1BUj1qEMZGx6rdPSQgECn6paM72cnTfgBUbdkGQjngGk',
        previewSlug: 'af-f-02',
        previewMode: 'form'
      },
      {
        codigo: 'ATH-F-06',
        titulo: 'DNC',
        nombre: 'ATH-F-06 DNC (sistema)',
        icono: 'excel',
        driveFileId: '1ozFzD61H4fiskcLExEPF0TiNoLQqEfmtqsfkGPL4lxc',
        previewSlug: 'ath-f-06',
        previewMode: 'form'
      },
      {
        codigo: 'ATH-F-07',
        titulo: 'Programa de capacitación',
        nombre: 'ATH-F-07 Programa de Capacitación (sistema)',
        icono: 'word',
        driveFileId: '1r2jJZXzF6-9z2upxZW03U9fR54vJOg52Oo0JTvag4Jc',
        previewSlug: 'ath-f-07',
        previewMode: 'form'
      },
      {
        codigo: 'ATH-F-08',
        titulo: 'Índice de Aprobación de la capacitación',
        nombre: 'ATH-F-08 Índice de Aprobación de la capacitación',
        icono: 'excel',
        driveFileId: '1-tq5eEeFmUPk8cJXOmPEXpycthXTXwe6kwK_-M-7kww',
        previewSlug: 'ath-f-08',
        previewMode: 'form'
      },
      {
        codigo: 'ATH-F-02',
        titulo: 'Descripción y perfil de puesto',
        nombre: 'ATH-F-02 Descripción y perfil de puesto.xlsx',
        driveFileId: '1uyxfaSKI_TzBwMeoWHK34pCOyAGusujC',
        previewSlug: 'ath-f-02',
        previewMode: 'form'
      },
      {
        codigo: 'ATH-F-11',
        titulo: 'Evaluación de desempeño',
        nombre: 'ATH-F-11 Evaluación de desempeño (sistema)',
        icono: 'word',
        driveFileId: '10fvVzAiuTVoCva9QAYufIJmGbK1gMdZF3uBvW6Ohxyk',
        previewSlug: 'ath-f-11',
        previewMode: 'form'
      },
      {
        codigo: 'ATH-F-03',
        titulo: 'Entrega - Recepción de EPP',
        nombre: 'ATH-F-03 Entrega - Recepción de EPP',
        icono: 'word',
        driveFileId: '1wb0UqwXAF2-f-0qmX2RnBroD9mRF8UZg-qQetBhEElE',
        previewSlug: 'ath-f-03',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-17',
        titulo: 'Bitácora de calibración y verificación de equipos de medición',
        nombre: 'SGC-F-17 Bitácora de calibración y verificación de equipos de medición.xlsx',
        driveFileId: '1XzxX2gRHUSf0z2ToPp1YCvzD6IOzzRUlpsEsY62takk',
        previewSlug: 'sgc-f-17',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-19',
        titulo: 'Listado de conocimientos de la organización',
        nombre: 'SGC-F-19 Listado de conocimientos de la organización (sistema)',
        icono: 'excel',
        driveFileId: '1ExqXpnX4J617v1V2JimjEzg1VN_sV0XJOHQnaCxTLMA',
        previewSlug: 'sgc-f-19',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-20',
        titulo: 'Ficha de conocimientos',
        nombre: 'SGC-F-20 Ficha de conocimientos (sistema)',
        icono: 'excel',
        driveFileId: '1we0bWgQpKUKybvveOrqmmrWdtfwFFIdbFMjWQs1Oxm4',
        previewSlug: 'sgc-f-20',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-27',
        titulo: 'Reporte de verificación de equipos de medición',
        nombre: 'SGC-F-27 Reporte de verificación de equipos de medición.xlsx',
        driveFileId: '1EK1xd8hJtpkDs_H7F_aoprV3eAz7bAmzIp9Fy0kHZy0',
        previewSlug: 'sgc-f-27-medicion',
        previewMode: 'form'
      },
      {
        codigo: 'ATH-F-13',
        titulo: 'Solicitud de vacaciones',
        nombre: 'ATH-F-13 Solicitud de vacaciones.docx',
        driveFileId: '14MCp6YsY4Gf82TcPRzmNlwLPhifytDbG_9kklYhLWk4',
        previewSlug: 'ath-f-13',
        previewMode: 'form'
      },
      {
        codigo: 'ATH-F-14',
        titulo: 'Control de vacaciones',
        nombre: 'ATH-F-14 Control de vacaciones (Sistema)',
        icono: 'excel',
        driveFileId: '1Fxn1FNWcByT3RcinuVmmf4IgPR4g1AVksYF149-YvBc',
        previewSlug: 'ath-f-14',
        previewMode: 'form'
      }
    ]
  },

  'capitulo-8': {
    slug: 'capitulo-8',
    numero: 8,
    titulo: 'Operación',
    heroIconClass: 'fas fa-cogs',
    plantillas: [
      {
        codigo: 'ATH-F-09',
        titulo: 'Cotización',
        nombre: 'ATH-F-09 Cotización Rev 2.docx',
        driveFileId: '1hvmnBHHyGmNDnHEaAmXiwNup3m5PL2yu',
        previewSlug: 'ath-f-09',
        previewMode: 'form'
      },
      {
        codigo: 'SP-F-04',
        titulo: 'Control de Proyectos Biznaga 2026',
        nombre: 'SP-F-04 Control de Proyectos Biznaga 2026',
        icono: 'excel',
        driveFileId: '1efmyxhAYxuN-H0BxGpUlSsYb3uhutWKDYBTHh8SfnMo',
        previewSlug: 'sp-f-04',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-22',
        titulo: 'Reporte de daño o perdida de propiedad del cliente o proveedor',
        nombre: 'SGC-F-22 Reporte de daño o perdida de propiedad del cliente o proveedor.xlsx',
        driveFileId: '1asICBqzuBkhpvD4tXdfB1VIkFNPyhiOGNv6SxaEcYMw',
        previewSlug: 'sgc-f-22',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-23',
        titulo: 'Aviso de privacidad de datos personales (Biznaga)',
        nombre: 'SGC-F-23 Aviso de privacidad de datos personales (Biznaga).docx',
        driveFileId: '1eU3QvmhqRhh0hQh3v3rzihE3nFyYRVZN9pKxb0gGZ8Q',
        previewSlug: 'sgc-f-23',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-24',
        titulo: 'Control de cambios',
        nombre: 'SGC-F-24 Control de cambios.xlsx',
        driveFileId: '1ynjots5lpgG9misbTjnw5g6aJy9pB7mkD0tyTMVNfqY',
        previewSlug: 'sgc-f-24',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-25',
        titulo: 'Actividades posteriores a la entrega',
        nombre: 'SGC-F-25 Actividades posteriores a la entrega.xlsx',
        driveFileId: '1tXQx1lxhdHas40sS2tF97HoBOypwGP8Qjfrv5aM41Mk',
        previewSlug: 'sgc-f-25',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-27',
        titulo: 'Orden de compra',
        nombre: 'SGC-F-27 Orden de compra.xlsx',
        driveFileId: '1Pb8M0vH5hIPpoTUoLcAUJkljIQ7g1041xVSGpy3ZrCQ',
        previewSlug: 'sgc-f-27',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-28',
        titulo: 'Comparativa de proveedores',
        nombre: 'SGC-F-28 Comparativa de proveedores.xlsx',
        driveFileId: '1PxxA5U1Z0tOpbaj1eH8agdxOuQVgF8ya8VU2Uc9BhOI',
        previewSlug: 'sgc-f-28',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-29',
        titulo: 'Evaluación de proveedores',
        nombre: 'SGC-F-29 Evaluación de Proveedores.xlsx',
        driveFileId: '1_MsV1j-HuRUr8mdJogU0NmZL0j0zb35Ty5EtQ0cbCfQ',
        previewSlug: 'sgc-f-29',
        previewMode: 'form'
      },
      {
        codigo: 'SP-F-02',
        titulo: 'Reporte de visita y recorrido',
        nombre: 'SP-F-02 Reporte de visita y recorrido.xlsx',
        driveFileId: '1lZOjlr7PAvoudcOJF5Qz28x3ok88UUEb32L1YnxUAZI',
        previewSlug: 'sp-f-02',
        previewMode: 'form'
      }
    ]
  },

  'capitulo-9': {
    slug: 'capitulo-9',
    numero: 9,
    titulo: 'Evaluación del desempeño',
    heroIconClass: 'fas fa-chart-line',
    plantillas: [
      {
        codigo: 'SP-F-07',
        titulo: 'Plan del curso',
        nombre: 'SP-F-07 Plan del curso.xlsx',
        driveFileId: '1p0XiIIwWth04aKYTs6XYldsy4yNvHGdbJWfWEfYVs4w',
        previewSlug: 'sp-f-07',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-06',
        titulo: 'Lista y calificación de auditores',
        nombre: 'SGC-F-06 Lista y calificación de auditores.xlsx',
        driveFileId: '172FXnaaY-62DluYGLjZRogqZF3ZZ_aFwCf4Ww-31T2A',
        previewSlug: 'sgc-f-06',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-07',
        titulo: 'Programa de auditoría',
        nombre: 'SGC-F-07 Programa de auditoría.xlsx',
        driveFileId: '1JeFz9EUCEPfRcFw90vSO8PHTq9TMX_Jr',
        previewSlug: 'sgc-f-07',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-08',
        titulo: 'Plan de auditoría',
        nombre: 'SGC-F-08 Plan de auditoría.xlsx',
        driveFileId: '19R5biJd2EHKN6OURoSEpvLnDWQSDi8YjfL9PhVdla-0',
        previewSlug: 'sgc-f-08',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-09',
        titulo: 'Lista de verificación de auditoría',
        nombre: 'SGC-F-09 Lista de verificación de auditoría.docx',
        driveFileId: '1QP_CEWuDTRJbZiOth-JLxQvw713mSxbp',
        previewSlug: 'sgc-f-09',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-10',
        titulo: 'Informe de auditoría',
        nombre: 'SGC-F-10 Informe de auditoría.docx',
        driveFileId: '1xHRlZqE7k733GqeeELyjwDHY2ljHViG5K3p9ArstWc4',
        previewSlug: 'sgc-f-10',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-16',
        titulo: 'Minuta',
        nombre: 'SGC-F-16 Minuta.xlsx',
        driveFileId: '1Rc-mprKV22mONhk81zHjPTChaEgF0HBiUESRx8D_y-M',
        previewSlug: 'sgc-f-16',
        previewMode: 'form'
      },
      {
        codigo: 'DG-F-06',
        titulo: 'Cuadro de mando',
        nombre: 'DG-F-06 Cuadro de mando.xlsx',
        driveFileId: '1e3UsatVLswQPzVRs5tVCdd95OAPsFwxCRSfgYx3UMBA',
        previewSlug: 'dg-f-06',
        previewMode: 'form'
      }
    ]
  },

  'capitulo-10': {
    slug: 'capitulo-10',
    numero: 10,
    titulo: 'Mejora',
    heroIconClass: 'fas fa-sync-alt',
    plantillas: [
      {
        codigo: 'SGC-F-04',
        titulo: 'Reporte de no conformidad',
        nombre: 'SGC-F-04 Reporte de no conformidad Rev 02.xlsx',
        driveFileId: '1QdDYj8DlY4cAsWpF0UZd7SnoJ2t52WzhnXgrKQ80GvU',
        previewSlug: 'sgc-f-04',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-05',
        titulo: 'Bitácora de no conformidades',
        nombre: 'SGC-F-05 Bitacora de no conformidades.xlsx',
        driveFileId: '17Rd37pyaQqubyndRcouc1TwOEgn6myZWlN0t05MW7MY',
        previewSlug: 'sgc-f-05',
        previewMode: 'form'
      },
      {
        codigo: 'SGC-F-14',
        titulo: 'Bitácora de proyectos de mejora',
        nombre: 'SGC-F-14 Bitácora de proyectos de mejora.xlsx',
        driveFileId: '139p7a689G58heuOBYV7Z93KErY_PENgdY97EOvrcZNk',
        previewSlug: 'sgc-f-14',
        previewMode: 'form'
      }
    ]
  }
};

/** Capítulos ISO 9001 disponibles en el sistema (4 al 10), en orden. */
export const SGC_CAPITULOS_ORDEN: CapituloFormatoConfig[] = [
  SGC_CAPITULOS_CATALOG['capitulo-4'],
  SGC_CAPITULOS_CATALOG['capitulo-5'],
  SGC_CAPITULOS_CATALOG['capitulo-6'],
  SGC_CAPITULOS_CATALOG['capitulo-7'],
  SGC_CAPITULOS_CATALOG['capitulo-8'],
  SGC_CAPITULOS_CATALOG['capitulo-9'],
  SGC_CAPITULOS_CATALOG['capitulo-10']
];

export interface PlantillaCentroSgcRef {
  capituloSlug: string;
  previewSlug: string;
  plantilla: PlantillaFormato;
}

/**
 * Resuelve un código de documento (p. ej. DG-F-04) a su plantilla dinámica en Centro SGC.
 * Solo considera plantillas con previewSlug (formato en pantalla).
 * Preferencia: previewMode === 'form'; si hay varios (p. ej. SGC-F-27), el primero en orden de capítulos.
 */
export function resolverPlantillaCentroSgcPorCodigo(
  codigoDoc: string | null | undefined,
  esSuperusuario = false
): PlantillaCentroSgcRef | null {
  const target = String(codigoDoc || '').trim().toUpperCase();
  if (!target) {
    return null;
  }
  let fallback: PlantillaCentroSgcRef | null = null;
  for (const cap of SGC_CAPITULOS_ORDEN) {
    for (const p of cap.plantillas || []) {
      if (String(p.codigo || '').trim().toUpperCase() !== target || !p.previewSlug) {
        continue;
      }
      if (!formatoSgcVisibleParaUsuario(p.codigo, esSuperusuario)) {
        continue;
      }
      const ref: PlantillaCentroSgcRef = {
        capituloSlug: cap.slug,
        previewSlug: String(p.previewSlug).trim().toLowerCase(),
        plantilla: p
      };
      if (p.previewMode === 'form') {
        return ref;
      }
      if (!fallback) {
        fallback = ref;
      }
    }
  }
  return fallback;
}

/**
 * Cláusula ISO del encabezado documental (texto original del formato).
 * Cada formato tiene su referencia; si no hay mapa, se usa el nº de capítulo.
 */
const CLAUSULAS_ENCABEZADO_FORMATO: Record<string, string> = {
  'DG-F-01': '4.4',
  'DG-F-04': '4.1',
  'DG-F-05': '4.2',
  'DG-F-07': '4.4',
  'SGC-F-01': '7.5',
  'SGC-F-02': '7.5',
  'SGC-F-03': '7.5',
  'SGC-F-04': '10.2',
  'SGC-F-05': '10.2',
  'SGC-F-06': '9.2',
  'SGC-F-07': '9.2',
  'SGC-F-11': '8.5.1',
  'SGC-F-14': '10.3',
  'SGC-F-18': '8.4.2',
  'SGC-F-25': '8.5.5',
  'SGC-F-28': '8.4',
  'ATH-F-07': '7.2',
  'ATH-F-08': '7.2',
  'ATH-F-13': '7.1.2'
};

/** Subtítulo de cabecera: «SISTEMA DE GESTIÓN DE CALIDAD [cláusula]». */
export function subtituloEncabezadoFormato(codigoDoc: string | null | undefined): string {
  const codigo = String(codigoDoc || '').trim().toUpperCase();
  if (!codigo) {
    return 'SISTEMA DE GESTIÓN DE CALIDAD';
  }
  const clausula = CLAUSULAS_ENCABEZADO_FORMATO[codigo];
  if (clausula) {
    return `SISTEMA DE GESTIÓN DE CALIDAD [${clausula}]`;
  }
  const ref = resolverPlantillaCentroSgcPorCodigo(codigo);
  if (ref) {
    const cap = SGC_CAPITULOS_CATALOG[ref.capituloSlug];
    if (cap?.numero != null) {
      return `SISTEMA DE GESTIÓN DE CALIDAD [${cap.numero}]`;
    }
  }
  return 'SISTEMA DE GESTIÓN DE CALIDAD';
}

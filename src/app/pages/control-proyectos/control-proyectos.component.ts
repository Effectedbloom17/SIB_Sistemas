import { Component, ElementRef, HostBinding, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { EChartsOption } from 'echarts';
import Swal from 'sweetalert2';
import { BackendServices } from 'src/app/services/backend.services';
import { AuthService } from 'src/app/services/auth.service';
import { AvisosPopupService } from 'src/app/services/avisos-popup.service';
import { DocumentPreviewService } from 'src/app/services/document-preview.service';

type VistaControlProyectos = 'dashboard' | 'gestion' | 'solicitudes' | 'tablero' | 'cronograma' | 'actividades' | 'eliminados';
type ColumnaTableroId = 'por-hacer' | 'en-curso' | 'revision' | 'listo';
type EscalaCronograma = 'semanas' | 'meses' | 'trimestres';

interface MenuOpcion {
  id: VistaControlProyectos;
  label: string;
  icon: string;
  soloRoot?: boolean;
  soloAprobador?: boolean;
}

interface ProyectoEliminadoGrupo {
  clave: string;
  empresaId?: number | null;
  empresaNombre?: string;
  folio: string;
  nombreProyecto: string;
  totalActividades: number;
  eliminadoPor?: string | null;
  eliminadoEn?: string | null;
  actividades: ProyectoTableroItem[];
  expandido?: boolean;
}

interface KpiCard {
  title: string;
  value: string;
  subtitle: string;
  icon: string;
}

interface CargaEquipoItem {
  responsable: string;
  total: number;
  maxProyectos: number;
  avancePromedio: number;
}

interface ProgresoActividadesItem {
  responsable: string;
  totalActividades: number;
  concluidas: number;
  avancePromedio: number;
}

interface ProyectoTableroItem {
  id?: number;
  empresaId?: number | null;
  empresaNombre?: string;
  folio: string;
  nombreProyecto: string;
  item?: string;
  condicionRequerimiento?: string;
  actividadesAccion?: string;
  referenciaNormativa?: string;
  responsable: string;
  /** IDs de usuario (trabajador) asociados a los responsables — ownership infalible. */
  responsableUsuarioIds?: number[];
  fechaInicio?: string;
  fechaCompromiso?: string;
  /** Mensual | Trimestral | Cuatrimestral | Semestral */
  duracionEstimada?: string;
  entregables?: string;
  observaciones?: string;
  prioridad: string;
  estatus: string;
  avance: number;
  /** Orden de visualización dentro del proyecto (drag-and-drop). */
  orden?: number;
  activo?: boolean;
  modificadoPor?: string | null;
  modificadoEn?: string | null;
  creadoPor?: string | null;
  eliminadoPor?: string | null;
  eliminadoEn?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

interface FormRegistroProyecto {
  empresaId: number | null;
  empresaNombre: string;
  nombreProyecto: string;
  folio: string;
  item: string;
  condicionRequerimiento: string;
  actividadesAccion: string;
  referenciaNormativa: string;
  /** Responsable principal del proyecto (uno solo). */
  responsable: string;
  responsableUsuarioId: number | null;
  /** Personas adicionales; no se confunden con el responsable principal. */
  colaboradores: string[];
  colaboradoresUsuarioIds: number[];
  fechaInicio: string;
  fechaCompromiso: string;
  duracionEstimada: string;
  avance: number;
  entregables: string;
  prioridad: string;
  estatus: string;
}

interface UsuarioInternoControl {
  id: number;
  nombre: string;
  apellido: string;
  nombreCompleto: string;
}

interface ProyectoCronogramaItem extends Omit<ProyectoTableroItem, 'fechaInicio'> {
  fechaInicio: Date;
  fechaFin: Date;
}

interface PeriodoCronograma {
  label: string;
  anchoPx: number;
}

interface ActividadResponsableItem {
  clave: string;
  proyectoId?: number;
  proyectoNombre: string;
  folio: string;
  actividad: string;
  numero: number;
  totalEnProyecto: number;
  condicionRequerimiento: string;
  fechaInicio: string;
  fechaCompromiso: string;
  prioridad: string;
  estatus: 'concluida' | 'en-curso' | 'pendiente';
}

interface GrupoActividadesProyecto {
  folio: string;
  proyectoNombre: string;
  actividades: ActividadResponsableItem[];
}

interface ActividadTablaFila {
  actividad: ProyectoTableroItem;
  mostrarProyecto: boolean;
  rowspan: number;
  indiceOriginal: number;
}

interface ColumnaTablero {
  id: ColumnaTableroId;
  titulo: string;
  estatuses: string[];
}

interface EmpresaControlProyecto {
  empresaId: number;
  nombreEmpresa: string;
  logoUrl?: string | null;
}

interface PizarronNota {
  id: string;
  texto: string;
  autor: string;
  color: string;
  createdAt: string;
}

interface GrupoProyectoBacklog {
  clave: string;
  folio: string;
  nombreProyecto: string;
  prioridad: string;
  actividades: ProyectoTableroItem[];
}

interface GrupoGestionProyecto {
  clave: string;
  folio: string;
  nombreProyecto: string;
  empresaId?: number | null;
  empresaNombre: string;
  actividades: Array<{ proyecto: ProyectoTableroItem; indice: number }>;
}

interface PedidoCambioPendiente {
  id: number;
  empresaId: number | null;
  folio: string;
  nombreProyecto: string;
  nota: string;
  solicitadoPor: string;
}

interface EncargadoPedidoCambio {
  usuarioId: number;
  username: string;
  nombre: string;
}

interface ProyectoPedidoOpcion {
  empresaId: number | null;
  folio: string;
  nombreProyecto: string;
}

interface AccionCambioFila {
  descripcion: string;
  responsable: string;
  responsableUsuarioId: number | null;
  fechaCompromiso: string;
}

type EstatusCambioProyecto = 'borrador' | 'en_espera' | 'aprobado' | 'no_aprobado';

interface CambioProyectoFila {
  id: number | null;
  tipoRequisitos: boolean;
  tipoDiseno: boolean;
  tipoProduccion: boolean;
  descripcion: string;
  motivo: string;
  creadoEn: string;
  creadoPor: string;
  solicitadoUsuarioId: number | null;
  estatus: EstatusCambioProyecto;
  solicitadoEn: string;
  editadoEn: string;
  resueltoPor: string;
  resueltoEn: string;
  accionesFilas: AccionCambioFila[];
}

@Component({
  selector: 'app-control-proyectos',
  templateUrl: './control-proyectos.component.html',
  styleUrls: ['./control-proyectos.component.scss']
})
export class ControlProyectosComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  @ViewChild('timelineScroll') timelineScroll?: ElementRef<HTMLDivElement>;

  @HostBinding('class.cp-modal-open') get modalRegistroAbierto(): boolean {
    return this.mostrarRegistro || this.panelActividadAbierto || this.cambiosProyectoAbierto || this.pedidoDialogoAbierto;
  }

  readonly menuOpciones: MenuOpcion[] = [
    { id: 'dashboard', label: 'Dashboard', icon: 'fa-chart-pie' },
    { id: 'gestion', label: 'Gestión', icon: 'fa-edit' },
    { id: 'solicitudes', label: 'Solicitudes de cambio', icon: 'fa-file-signature', soloAprobador: true },
    { id: 'tablero', label: 'Tablero', icon: 'fa-columns' },
    { id: 'cronograma', label: 'Cronograma', icon: 'fa-stream' },
    { id: 'actividades', label: 'Actividades', icon: 'fa-list' },
    { id: 'eliminados', label: 'Eliminados', icon: 'fa-trash-restore', soloRoot: true }
  ];

  readonly escalasCronograma: { id: EscalaCronograma; label: string }[] = [
    { id: 'semanas', label: 'Semanas' },
    { id: 'meses', label: 'Meses' },
    { id: 'trimestres', label: 'Trimestres' }
  ];

  readonly columnasTablero: ColumnaTablero[] = [
    { id: 'por-hacer', titulo: 'No Iniciado', estatuses: ['No iniciado', ''] },
    { id: 'en-curso', titulo: 'En curso', estatuses: ['En proceso'] },
    { id: 'revision', titulo: 'En revisión', estatuses: ['En revisión'] },
    { id: 'listo', titulo: 'Listo', estatuses: ['Concluido'] }
  ];

  readonly opcionesEstatusActividadGestion = [
    { value: 'No iniciado', label: 'No iniciado', icon: 'fa-circle', tone: 'todo' },
    { value: 'En proceso', label: 'En curso', icon: 'fa-play-circle', tone: 'progress' },
    { value: 'En revisión', label: 'En revisión', icon: 'fa-search', tone: 'review' },
    { value: 'Concluido', label: 'Listo', icon: 'fa-check-circle', tone: 'done' }
  ];

  private readonly RESPONSABLE_SEP = ' | ';
  readonly MAX_AVATARES_VISIBLES = 3;

  vistaActiva: VistaControlProyectos = 'dashboard';
  cargando = true;
  errorCarga = false;

  kpis: KpiCard[] = [];
  cargaEquipo: CargaEquipoItem[] = [];
  cargaEquipoEnriquecida: Array<CargaEquipoItem & {
    anchoConcluidos: number;
    anchoEnCurso: number;
    anchoPendientes: number;
    concluidos: number;
    enCurso: number;
    pendientes: number;
  }> = [];
  progresoActividades: ProgresoActividadesItem[] = [];
  proyectos: ProyectoTableroItem[] = [];
  proyectosResumen: any[] = [];
  proyectosCronograma: ProyectoCronogramaItem[] = [];
  responsablesTablero: string[] = [];
  empresasControl: EmpresaControlProyecto[] = [];
  empresaSeleccionadaId: number | null = null;
  empresaDashboardBusqueda = '';
  empresaDashboardDropdownAbierto = false;
  actividadesDashboardPagina = 1;
  readonly actividadesDashboardTamanoPagina = 6;
  proyectosActivosPagina = 1;
  readonly proyectosActivosTamanoPagina = 4;

  busquedaTablero = '';
  busquedaCronograma = '';
  busquedaActividades = '';
  busquedaBacklog = '';
  busquedaGestion = '';
  busquedaActividadesGestion = '';
  busquedaEliminados = '';
  ordenVencimientoActividadesGestion: '' | 'proxima' | 'lejana' = '';
  /** True mientras se arrastra una fila para reordenar (oculta preview/detalle). */
  draggingActividadGestion = false;
  private gestionGuardadoEnCola = false;
  busquedaProyectoDashboard = '';
  filtroResponsable = '';
  /** Filtro lateral de Gestión por responsable principal. */
  filtroResponsableGestion = '';
  filtroPrioridadDashboard = '';
  filtroEstatusActividades = '';
  filtroEstatusCronograma = '';
  escalaCronograma: EscalaCronograma = 'meses';

  /** Adjuntos Drive por actividad (clave = actividadId o temp). */
  adjuntosProyecto: Array<{
    id: string;
    nombre: string;
    mimeType?: string;
    size?: number | null;
    modifiedTime?: string | null;
    webViewLink?: string;
  }> = [];
  adjuntosCarpetaId: string | null = null;
  cargandoAdjuntos = false;
  subiendoAdjunto = false;
  errorAdjuntos = '';
  exitoAdjuntos = '';
  nombreAdjuntoEnCurso = '';
  private adjuntosClaveCargada: string | null = null;
  /** Conteos cacheados por clave de actividad. */
  conteosAdjuntosActividad: Record<string, number> = {};
  cargandoConteoAdjuntos: Record<string, boolean> = {};
  erroresConteoAdjuntos: Record<string, string> = {};
  private detalleHoverTimer: ReturnType<typeof setTimeout> | null = null;
  private detalleHoverOpenTimer: ReturnType<typeof setTimeout> | null = null;
  private exitoAdjuntosTimer: ReturnType<typeof setTimeout> | null = null;

  /** Panel lateral de metadatos / historial. */
  panelActividadAbierto = false;
  /** Modo del panel: actividad (detalles+historial) o solo historial de proyecto. */
  panelModo: 'actividad' | 'proyecto' = 'actividad';
  panelActividadTab: 'detalles' | 'historial' = 'detalles';
  panelHistorialAlcance: 'actividad' | 'proyecto' = 'actividad';
  panelActividadItem: { proyecto: ProyectoTableroItem; indice: number } | null = null;
  panelProyectoNombre = '';
  panelProyectoFolio = '';
  /** Grupo usado al abrir historial de proyecto (para recargar tras restaurar). */
  panelHistorialGrupo: GrupoGestionProyecto | null = null;
  panelActividadHistorial: Array<{
    id: number;
    campo: string;
    etiqueta: string;
    valorAnterior: string | null;
    valorNuevo: string | null;
    modificadoPor: string | null;
    modificadoEn: string | null;
  }> = [];
  panelActividadVersiones: Array<{
    versionToken: string;
    versionKey?: string;
    controlProyectoId?: number | null;
    controlProyectoIds?: number[];
    folio?: string | null;
    nombreProyecto?: string | null;
    actividadNombre?: string | null;
    alcance?: 'actividad' | 'proyecto';
    modificadoPor: string | null;
    modificadoEn: string | null;
    snapshot?: any;
    historialIds?: number[];
    esLegacy?: boolean;
    actividadesAfectadas?: Array<{
      controlProyectoId?: number | null;
      actividadNombre?: string | null;
      versionToken?: string;
      historialIds?: number[];
      snapshot?: any;
      cambios?: Array<{
        id?: number;
        campo: string;
        etiqueta: string;
        valorAnterior: string | null;
        valorNuevo: string | null;
      }>;
    }>;
    cambios: Array<{
      id?: number;
      campo: string;
      etiqueta: string;
      valorAnterior: string | null;
      valorNuevo: string | null;
      controlProyectoId?: number | null;
      actividadNombre?: string | null;
    }>;
    esActual?: boolean;
  }> = [];
  /** Lista agrupada por mes cacheada (evita recrear en cada CD y rompe selección). */
  panelVersionesAgrupadasMes: Array<{
    mes: string;
    versiones: Array<{
      versionToken: string;
      versionKey?: string;
      controlProyectoId?: number | null;
      controlProyectoIds?: number[];
      actividadNombre?: string | null;
      alcance?: 'actividad' | 'proyecto';
      modificadoPor: string | null;
      modificadoEn: string | null;
      snapshot?: any;
      historialIds?: number[];
      esLegacy?: boolean;
      actividadesAfectadas?: any[];
      cambios: any[];
      esActual?: boolean;
      indiceGlobal: number;
    }>;
  }> = [];
  panelVersionSeleccionadaToken: string | null = null;
  /** Índice en la lista ordenada (0 = versión actual). Evita el bug de tokens nulos. */
  panelVersionSeleccionadaIndice = 0;
  panelHistorialRetencionDias = 14;
  restaurandoVersion = false;
  cargandoPanelActividad = false;
  errorPanelActividad = '';

  proyectosEliminados: ProyectoEliminadoGrupo[] = [];
  cargandoEliminados = false;
  errorEliminados = '';
  restaurandoEliminados = false;
  mensajeEliminados = '';
  eliminadosProyectoExpandido: string | null = null;

  pizarronNotas: PizarronNota[] = [];
  pizarronTextoNuevo = '';
  pizarronAutorNuevo = '';
  guardandoPizarron = false;
  readonly pizarronColores = ['#fef08a', '#fbcfe8', '#bfdbfe', '#bbf7d0', '#fed7aa', '#ddd6fe'];

  readonly CARRUSEL_DASH_INTERVALO_MS = 8000;
  readonly CARRUSEL_DASH_TICK_MS = 100;
  private carruselDashTimer: ReturnType<typeof setInterval> | null = null;
  private carruselDashElapsedMs = 0;
  carruselDashHover = false;
  carruselDashAutoActivo = true;
  carruselDashProgresoPct = 0;
  carruselDashSegundosRestantes = 8;
  actualizandoEstatusBacklog = false;
  backlogMenuAbiertoClave: string | null = null;
  gestionAgrupadaLista: GrupoGestionProyecto[] = [];
  gestionProyectoSeleccionadoClave: string | null = null;
  /** Catálogo de proyectos → detalle de actividades (drill-down). */
  gestionNivelVista: 'proyectos' | 'actividades' = 'proyectos';
  gestionActividadExpandidaIndice: number | null = null;
  /** Vista previa compacta al pasar el mouse (badges), sin abrir el formulario. */
  gestionActividadHoverIndice: number | null = null;
  /** Si true, la fila está abierta en modo edición completa. */
  gestionActividadFijada = false;
  /** Fila en animación de cierre del detalle. */
  gestionActividadCerrandoIndice: number | null = null;
  private detalleCerrarAnimTimer: ReturnType<typeof setTimeout> | null = null;
  /** Menú compacto de acciones (hover) por fila. */
  menuAccionesFilaIndice: number | null = null;
  menuAccionesFilaStyle: { top: string; right: string } | null = null;
  private menuAccionesFilaCloseTimer: ReturnType<typeof setTimeout> | null = null;
  gestionActPagina = 1;
  readonly gestionActTamanoPagina = 25;
  guardandoActividadGestion = false;
  menuAgregarActividadAbierto = false;
  cambiosProyectoAbierto = false;
  cambiosProyectoSoloLectura = false;
  cargandoCambiosProyecto = false;
  guardandoCambiosProyecto = false;
  private cambiosProyectoSnapshot = '';
  cambiosAutosizeTick = 0;
  cambiosProyectoTitulo = '';
  cambiosProyectoFolio = '';
  errorCambiosProyecto = '';
  exitoCambiosProyecto = '';
  cambiosProyectoFilas: CambioProyectoFila[] = [];
  cambiosProyectoActivo = 0;
  cambiosProyectoPagina = 0;
  readonly cambiosPorPagina = 8;
  cambiosProyectoPreview: number | null = null;
  cambiosProyectoVista: 'editor' | 'resumen' = 'editor';
  cambiosIntentoEnvio = false;
  private cambiosProyectoMeta: { empresaId: number | null; folio: string; nombreProyecto: string } | null = null;
  menuPrioridadGestionIndice: number | null = null;
  menuPrioridadGestionStyle: { top: string; left: string } | null = null;
  menuEstatusGestionIndice: number | null = null;
  menuEstatusGestionStyle: { top: string; left: string } | null = null;
  menuResponsablesGestionIndice: number | null = null;
  menuResponsablesGestionStyle: { top: string; left: string } | null = null;
  tipObsCambiosAbierto = false;
  busquedaResponsablesGestion = '';
  backlogAgrupadoLista: GrupoProyectoBacklog[] = [];
  usuariosInternos: UsuarioInternoControl[] = [];
  usuariosInternosNombres: string[] = [];
  registroEmpresaBusqueda = '';
  registroResponsableBusqueda = '';
  registroColaboradorBusqueda = '';
  registroEmpresaDropdownAbierto = false;
  registroResponsableDropdownAbierto = false;
  registroColaboradorDropdownAbierto = false;
  proyectoDashboardSeleccionadoClave: string | null = null;
  avancePromedioPortfolio = 0;
  resumenAvanceTarjetas: Array<{
    label: string;
    valor: number;
    total: number;
    detalle: string;
    color: string;
    key: string;
    mostrarTotal?: boolean;
  }> = [];
  private portfolioResumenAvanceTarjetas: Array<{
    label: string;
    valor: number;
    total: number;
    detalle: string;
    color: string;
    key: string;
    mostrarTotal?: boolean;
  }> = [];
  private portfolioEstatusDistribucion: Array<{ etiqueta: string; total: number; color: string; key: string; pct: number; alturaPct: number; icono: string }> = [];
  prioridadDistribucionChartOption: EChartsOption = {};

  selectedActividades = new Set<string>();
  backlogSeccionColapsada = { sprint: false, pendientes: false };

  mostrarRegistro = false;
  guardandoRegistro = false;
  errorRegistro = '';
  registroModo: 'crear' | 'editar' = 'crear';
  registroEditarIndice: number | null = null;
  registroEditarGrupo: GrupoGestionProyecto | null = null;
  formRegistro: FormRegistroProyecto = this.formRegistroVacio();

  proyectosGestion: ProyectoTableroItem[] = [];
  gestionCambiosPendientes = false;
  /** Hay un borrador en este navegador que todavía no se guardó en el sistema. */
  borradorGestionRecuperado = false;
  guardandoGestion = false;
  sincronizandoDrive = false;
  errorGestion = '';

  readonly estatusRegistro = ['No iniciado', 'En proceso', 'En revisión', 'Concluido'];
  readonly estatusDashboard = ['Concluido', 'En revisión', 'En proceso', 'No iniciado'];

  readonly opcionesPrioridadRegistro = [
    { value: 'Muy Prioritaria', shortLabel: 'Muy prioritaria', hint: 'Crítica', icon: 'fa-angle-double-up', tone: 'critical' },
    { value: 'Prioritaria', shortLabel: 'Prioritaria', hint: 'Alta', icon: 'fa-arrow-up', tone: 'high' },
    { value: 'Media', shortLabel: 'Media', hint: 'Estándar', icon: 'fa-equals', tone: 'medium' },
    { value: 'Baja', shortLabel: 'Baja', hint: 'Flexible', icon: 'fa-arrow-down', tone: 'low' },
    { value: 'Muy baja', shortLabel: 'Muy baja', hint: 'Mínima', icon: 'fa-angle-double-down', tone: 'lowest' }
  ];

  readonly opcionesEstatusRegistro = [
    { value: 'No iniciado', shortLabel: 'No iniciado', hint: 'Pendiente', icon: 'fa-circle', tone: 'todo' },
    { value: 'En proceso', shortLabel: 'En proceso', hint: 'Activo', icon: 'fa-play-circle', tone: 'progress' },
    { value: 'En revisión', shortLabel: 'En revisión', hint: 'Revisión', icon: 'fa-search', tone: 'review' },
    { value: 'Concluido', shortLabel: 'Concluido', hint: 'Cerrado', icon: 'fa-check-circle', tone: 'done' }
  ];

  readonly opcionesDuracionEstimada = [
    { value: 'Mensual', shortLabel: 'Mensual', hint: '1 mes', icon: 'fa-calendar', meses: 1 },
    { value: 'Trimestral', shortLabel: 'Trimestral', hint: '3 meses', icon: 'fa-calendar-alt', meses: 3 },
    { value: 'Cuatrimestral', shortLabel: 'Cuatrimestral', hint: '4 meses', icon: 'fa-calendar-week', meses: 4 },
    { value: 'Semestral', shortLabel: 'Semestral', hint: '6 meses', icon: 'fa-calendar-check', meses: 6 }
  ];

  readonly prioridadesRegistro = ['Muy Prioritaria', 'Prioritaria', 'Media', 'Baja', 'Muy baja', 'Ninguna'];

  graficoDashboardIndice = 0;
  readonly slidesGraficosDashboard: Array<{ id: 'estado' | 'prioridad'; titulo: string; icon: string; iconMod: string }> = [
    { id: 'estado', titulo: 'Distribución por estatus', icon: 'fa-chart-pie', iconMod: 'estado' },
    { id: 'prioridad', titulo: 'Despliegue de prioridad', icon: 'fa-flag', iconMod: 'prioridad' }
  ];

  periodosTimeline: PeriodoCronograma[] = [];
  timelineAnchoTotal = 0;
  posicionHoyPx = 0;
  rangoCronogramaInicio = new Date();
  rangoCronogramaFin = new Date();

  prioridadDistribucion: Array<{ etiqueta: string; total: number; color: string; pct: number; alturaPct: number }> = [];
  prioridadDistribucionVista: Array<{ etiqueta: string; total: number; color: string; pct: number }> = [];
  totalPrioridadVista = 0;
  estatusDistribucion: Array<{ etiqueta: string; total: number; color: string; key: string; pct: number; alturaPct: number; icono: string }> = [];
  totalEstatusVista = 0;

  dashboardIntroActiva = false;
  private dashboardIntroMostrado = false;

  estadoChartOption: EChartsOption = {};
  prioridadChartOption: EChartsOption = {};

  readonly coloresPrioridadSistema: Record<string, string> = {
    'Muy Prioritaria': '#dc2626',
    Prioritaria: '#ea580c',
    Media: '#d97706',
    Baja: '#2563eb',
    'Muy baja': '#7c3aed',
    Ninguna: '#64748b'
  };

  private readonly coloresEstatusSuaves: Record<string, string> = {
    concluido: '#10b981',
    'en revision': '#a855f7',
    'en revisión': '#a855f7',
    'en proceso': '#3b82f6',
    'no iniciado': '#f59e0b'
  };

  private folioQueryPendiente = '';
  private cambioRevisionPendiente: { cambioId: number; empresaId: number } | null = null;
  solicitudesCambio: Array<CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }> = [];
  cargandoSolicitudesCambio = false;
  errorSolicitudesCambio = '';
  filtroSolicitudesCambio: 'todas' | 'pendientes' | 'atendidas' = 'todas';
  filtroSolicitudesAbierto = false;
  solicitudBandejaIndice = 0;
  solicitudBandejaPreview: number | null = null;
  solicitudProyectoAbierta = '';
  historialRecientePrimero = false;
  quitarCambioDescubierto = false;
  corrigiendoCambioIndice = -1;
  private correccionClon: CambioProyectoFila | null = null;
  private cambiosAlCargar: { vista: 'editor' | 'resumen'; cambioId: number } | null = null;
  private empresaQueryPendiente = '';
  private cambioModoQuery: 'llenar' | 'resumen' = 'resumen';
  private pedidosListos = false;
  pedidosMios: PedidoCambioPendiente[] = [];
  pedidoEnEdicion: PedidoCambioPendiente | null = null;
  pedidoDialogoAbierto = false;
  pedidoEmpresaId: number | null = null;
  pedidoProyectos: ProyectoPedidoOpcion[] = [];
  pedidoProyectoIndice = -1;
  pedidoEncargados: EncargadoPedidoCambio[] = [];
  pedidoDestinoIds: number[] = [];
  pedidoNota = '';
  pedidoNotaAviso = '';
  pedidoCargando = false;
  pedidoEnviando = false;
  pedidoError = '';

  constructor(
    private backend: BackendServices,
    private auth: AuthService,
    private avisosPopup: AvisosPopupService,
    private documentPreview: DocumentPreviewService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    const folioQuery = (this.route.snapshot.queryParamMap.get('folio') || '').trim();
    const cambioFolio = (this.route.snapshot.queryParamMap.get('cambioFolio') || '').trim();
    if (cambioFolio) {
      this.prepararRevisionCambioDesdeQuery(this.route.snapshot.queryParamMap);
    } else if (folioQuery) {
      this.folioQueryPendiente = folioQuery;
      this.empresaQueryPendiente = (this.route.snapshot.queryParamMap.get('empresa') || '').trim();
      this.vistaActiva = 'gestion';
    }
    this.route.queryParamMap.pipe(takeUntil(this.destroy$)).subscribe((params) => {
      const folio = (params.get('cambioFolio') || '').trim();
      const proyecto = (params.get('cambioProyecto') || '').trim();
      if (!folio && !proyecto) return;
      const cambioId = Number(params.get('cambioId') || 0);
      const modo = params.get('cambioModo') === 'llenar' ? 'llenar' : 'resumen';
      const mismoPendiente = (folio || proyecto) === this.folioQueryPendiente
        && cambioId === (this.cambioRevisionPendiente?.cambioId || 0)
        && modo === this.cambioModoQuery;
      if (mismoPendiente) return;
      this.prepararRevisionCambioDesdeQuery(params);
      if (this.cargando) return;
      if (!this.gestionAgrupadaLista.length) this.sincronizarGestionDesdeProyectos();
      this.abrirProyectoDesdeQuery();
    });
    if (this.esConsultaEmpresa) {
      this.vistaActiva = 'gestion';
      const empresaId = Number(this.auth.getEmpresaId() || 0);
      this.empresaSeleccionadaId = Number.isInteger(empresaId) && empresaId > 0 ? empresaId : null;
      this.cargarPedidosMios();
      this.cargarDashboard();
      return;
    }
    this.cargarEmpresasControl();
    this.cargarUsuariosInternos();
    this.cargarPedidosMios();
    this.cargarDashboard();
    this.cargarPizarron();
    this.iniciarCarruselDashboard();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.backlogMenuAbiertoClave = null;
    this.menuAgregarActividadAbierto = false;
    this.tipObsCambiosAbierto = false;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
    this.cerrarMenuResponsablesGestion();
    this.filtroSolicitudesAbierto = false;
  }

  @HostListener('window:keydown', ['$event'])
  onAtajoQuitarCambio(event: KeyboardEvent): void {
    if (!this.cambiosProyectoAbierto || !this.esSuperAdministrador) return;
    if (!event.ctrlKey || !event.altKey || !event.shiftKey || event.code !== 'KeyQ') return;
    event.preventDefault();
    this.quitarCambioDescubierto = !this.quitarCambioDescubierto;
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
    this.cerrarMenuResponsablesGestion();
    this.actualizarChartEstado();
    this.actualizarChartPrioridadDistribucion();
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    if (this.menuPrioridadGestionIndice !== null) {
      this.cerrarMenuPrioridadGestion();
    }
    if (this.menuEstatusGestionIndice !== null) {
      this.cerrarMenuEstatusGestion();
    }
    if (this.menuResponsablesGestionIndice !== null) {
      this.cerrarMenuResponsablesGestion();
    }
  }

  @HostListener('document:mousedown', ['$event'])
  onDocumentMouseDown(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (this.empresaDashboardDropdownAbierto && !target?.closest('.cp-company-combo')) {
      this.cerrarDropdownEmpresaDashboard();
    }
    if (
      !this.registroEmpresaDropdownAbierto
      && !this.registroResponsableDropdownAbierto
      && !this.registroColaboradorDropdownAbierto
    ) {
      return;
    }
    if (target?.closest('.cp-registro-combobox') || target?.closest('.cp-registro-colabs')) {
      return;
    }
    this.cerrarComboboxesRegistro();
  }

  toggleTipObsCambios(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.tipObsCambiosAbierto = !this.tipObsCambiosAbierto;
  }

  cerrarTipObsCambios(): void {
    this.tipObsCambiosAbierto = false;
  }

  @HostListener('document:keydown.escape', ['$event'])
  onDocumentEscape(event: KeyboardEvent): void {
    if (this.tipObsCambiosAbierto) {
      event.preventDefault();
      event.stopPropagation();
      this.cerrarTipObsCambios();
      return;
    }
    if (this.pedidoDialogoAbierto) {
      event.preventDefault();
      event.stopPropagation();
      this.cerrarPedidoCambio();
      return;
    }
    if (this.solicitudProyectoAbierta) {
      event.preventDefault();
      event.stopPropagation();
      this.cerrarHistorialSolicitud();
      return;
    }
    if (this.cambiosProyectoAbierto) {
      event.preventDefault();
      event.stopPropagation();
      this.cerrarCambiosProyecto();
      return;
    }
    if (this.panelActividadAbierto) {
      event.preventDefault();
      event.stopPropagation();
      this.cerrarPanelActividad();
      return;
    }
    if (this.empresaDashboardDropdownAbierto) {
      event.preventDefault();
      event.stopPropagation();
      this.cerrarDropdownEmpresaDashboard();
      return;
    }
    if (
      !this.registroEmpresaDropdownAbierto
      && !this.registroResponsableDropdownAbierto
      && !this.registroColaboradorDropdownAbierto
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.cerrarComboboxesRegistro(true);
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    this.persistirBorradorGestion();
  }

  ngOnDestroy(): void {
    this.persistirBorradorGestion();
    if (this.detalleHoverTimer) {
      clearTimeout(this.detalleHoverTimer);
      this.detalleHoverTimer = null;
    }
    if (this.detalleHoverOpenTimer) {
      clearTimeout(this.detalleHoverOpenTimer);
      this.detalleHoverOpenTimer = null;
    }
    if (this.detalleCerrarAnimTimer) {
      clearTimeout(this.detalleCerrarAnimTimer);
      this.detalleCerrarAnimTimer = null;
    }
    if (this.menuAccionesFilaCloseTimer) {
      clearTimeout(this.menuAccionesFilaCloseTimer);
      this.menuAccionesFilaCloseTimer = null;
    }
    if (this.exitoAdjuntosTimer) {
      clearTimeout(this.exitoAdjuntosTimer);
      this.exitoAdjuntosTimer = null;
    }
    this.autoGuardarGestionSiPendiente();
    this.gestionComponenteDestruido = true;
    this.detenerCarruselDashboard();
    this.destroy$.next();
    this.destroy$.complete();
  }

  seleccionarVista(vista: VistaControlProyectos): void {
    if (this.esConsultaEmpresa && vista !== 'gestion') {
      return;
    }
    if (vista === 'eliminados' && !this.esSuperAdministrador) {
      return;
    }
    if (vista === 'solicitudes' && !this.puedeResolverCambiosProyecto && !this.puedePedirCambioProyecto) {
      return;
    }
    if (this.vistaActiva === 'gestion' && vista !== 'gestion') {
      this.autoGuardarGestionSiPendiente();
    }

    const yaEstabaEnGestion = this.vistaActiva === 'gestion';
    this.vistaActiva = vista;
    if (vista === 'dashboard') {
      if (!this.carruselDashTimer) this.iniciarCarruselDashboard();
    } else {
      this.detenerCarruselDashboard();
    }

    if (vista === 'gestion') {
      // Evita refrescar si ya estás en Gestión o hay ediciones en curso (rompe la tabla).
      if (!yaEstabaEnGestion && !this.gestionCambiosPendientes) {
        this.refrescarDesdeBd();
      } else if (!this.proyectosGestion.length) {
        this.sincronizarGestionDesdeProyectos();
      }
      if (!this.gestionProyectoSeleccionadoClave) {
        this.gestionNivelVista = 'proyectos';
      }
    }
    if (vista === 'cronograma') {
      setTimeout(() => this.irAHoy(), 80);
    }
    if (vista === 'eliminados') {
      this.cargarEliminados();
    }
    if (vista === 'solicitudes') {
      this.cargarSolicitudesCambio();
    }
  }

  private autoGuardarGestionSiPendiente(): void {
    if (!this.gestionCambiosPendientes || this.guardandoGestion) return;
    this.guardarGestion(true);
  }

  private gestionComponenteDestruido = false;

  private cargarEmpresasControl(): void {
    this.backend.obtenerEmpresas()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          const lista = Array.isArray(res?.empresas) ? res.empresas : Array.isArray(res) ? res : [];
          this.empresasControl = lista
            .map((e: any) => ({
              empresaId: Number(e?.empresa_id || e?.empresaId || 0),
              nombreEmpresa: String(e?.nombre_empresa || e?.nombreEmpresa || e?.nombre || '').trim(),
              logoUrl: this.backend.resolverUrlDrivePreview(e?.logo || e?.logo_url || e?.logoUrl || null)
            }))
            .filter((e: EmpresaControlProyecto) => e.empresaId > 0 && !!e.nombreEmpresa)
            .sort((a: EmpresaControlProyecto, b: EmpresaControlProyecto) => a.nombreEmpresa.localeCompare(b.nombreEmpresa, 'es'));
          this.sincronizarBusquedaEmpresaDashboard();
        },
        error: () => {
          this.empresasControl = [];
          this.sincronizarBusquedaEmpresaDashboard();
        }
      });
  }

  cambiarEscalaCronograma(escala: EscalaCronograma): void {
    this.escalaCronograma = escala;
    this.calcularRangoYPeriodos();
    setTimeout(() => this.irAHoy(), 50);
  }

  irAHoy(): void {
    const el = this.timelineScroll?.nativeElement;
    if (!el) return;
    el.scrollLeft = Math.max(0, this.posicionHoyPx - el.clientWidth / 2);
  }

  estiloBarraCronograma(item: ProyectoCronogramaItem): { left: string; width: string } {
    const totalMs = this.rangoCronogramaFin.getTime() - this.rangoCronogramaInicio.getTime();
    if (totalMs <= 0 || this.timelineAnchoTotal <= 0) {
      return { left: '0px', width: '0px' };
    }
    const inicioMs = item.fechaInicio.getTime() - this.rangoCronogramaInicio.getTime();
    const duracionMs = Math.max(item.fechaFin.getTime() - item.fechaInicio.getTime(), 86400000);
    const leftPx = (inicioMs / totalMs) * this.timelineAnchoTotal;
    const widthPx = Math.max((duracionMs / totalMs) * this.timelineAnchoTotal, 28);
    return {
      left: `${Math.max(0, leftPx)}px`,
      width: `${widthPx}px`
    };
  }

  get proyectosCronogramaVisibles(): ProyectoCronogramaItem[] {
    return this.filtrarCronograma(this.proyectosCronograma);
  }

  /** Cronograma acotado al proyecto abierto en Gestión (consulta empresa). */
  get proyectosCronogramaGestion(): ProyectoCronogramaItem[] {
    const grupo = this.grupoGestionSeleccionado;
    if (!grupo) return [];
    const ids = new Set(
      grupo.actividades.map((a) => a.proyecto.id).filter((id): id is number => Number(id) > 0)
    );
    const delProyecto = this.proyectosCronograma.filter((p, indice) => {
      if (p.id && ids.has(p.id)) return true;
      return this.claveGrupoGestion(p, indice) === grupo.clave;
    });
    return this.filtrarCronograma(delProyecto);
  }

  private filtrarCronograma(items: ProyectoCronogramaItem[]): ProyectoCronogramaItem[] {
    const q = this.normalizar(this.busquedaCronograma);
    const responsable = this.normalizar(this.filtroResponsable);
    const estatusFiltro = this.normalizar(this.filtroEstatusCronograma);

    return items.filter((p) => {
      if (estatusFiltro) {
        const estatus = this.normalizar(p.estatus || 'No iniciado');
        if (estatusFiltro === 'no iniciado' && estatus && estatus !== 'no iniciado') return false;
        if (estatusFiltro !== 'no iniciado' && estatus !== estatusFiltro) return false;
      }
      if (responsable) {
        if (!this.coincideFiltroResponsable(p, responsable)) return false;
      }
      if (!q) return true;
      return [p.folio, p.nombreProyecto, p.actividadesAccion, p.responsable, p.prioridad, p.estatus]
        .some((campo) => this.normalizar(campo).includes(q));
    });
  }

  nombreActividad(item: ProyectoTableroItem): string {
    return String(item.actividadesAccion || item.condicionRequerimiento || item.nombreProyecto || 'Actividad sin detalle').trim();
  }

  private cargarUsuariosInternos(): void {
    this.backend.obtenerUsuarios()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          const lista = Array.isArray(res?.usuarios) ? res.usuarios : [];
          this.usuariosInternos = lista
            .filter((u: any) => {
              const rol = this.normalizar(String(u?.rol || u?.rol_nombre || ''));
              return rol !== 'empresa' && rol !== 'usuario empresa';
            })
            .map((u: any) => this.mapearUsuarioInterno(u))
            .filter((u: UsuarioInternoControl | null): u is UsuarioInternoControl => !!u && u.id > 0 && !!u.nombreCompleto)
            .sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto, 'es'));
          this.usuariosInternosNombres = this.usuariosInternos.map((u) => u.nombreCompleto);
          this.enriquecerResponsableIdsProyectos();
        },
        error: () => {
          this.usuariosInternos = [];
          this.usuariosInternosNombres = [];
        }
      });
  }

  /** Completa IDs de responsable en proyectos ya cargados (datos legacy sin ID). */
  private enriquecerResponsableIdsProyectos(): void {
    if (!this.usuariosInternos.length) return;
    const enriquecer = (lista: ProyectoTableroItem[]) => {
      for (const p of lista) {
        if (!p) continue;
        const actuales = this.parseResponsableUsuarioIds(p.responsableUsuarioIds);
        if (actuales.length) continue;
        const resueltos = this.resolverUsuarioIdsPorResponsables(p.responsable || '');
        if (resueltos.length) p.responsableUsuarioIds = resueltos;
      }
    };
    enriquecer(this.proyectos);
    enriquecer(this.proyectosGestion);
  }

  private mapearUsuarioInterno(u: any): UsuarioInternoControl | null {
    const id = Number(u?.id || u?.usuario_id || 0);
    if (!Number.isInteger(id) || id <= 0) return null;
    const nombre = String(u?.nombre || '').trim();
    const apellido = String(
      u?.apellido_paterno || u?.apellido || ''
    ).trim();
    const apellidoMaterno = String(u?.apellido_materno || '').trim();
    const partes = [nombre, apellido, apellidoMaterno].filter(Boolean);
    const nombreCompleto = partes.length
      ? partes.join(' ')
      : String(u?.username || '').trim();
    if (!nombreCompleto) return null;
    return { id, nombre, apellido, nombreCompleto };
  }

  private nombreCompletoUsuario(u: any): string {
    return this.mapearUsuarioInterno(u)?.nombreCompleto || String(u?.username || '').trim();
  }

  private reconstruirGestionVista(): void {
    const q = this.normalizar(this.busquedaGestion);
    const responsableFiltro = this.normalizar(this.filtroResponsableGestion);
    const visibles = this.proyectosGestion
      .map((proyecto, indice) => ({ proyecto, indice }))
      .filter(({ proyecto }) => {
        if (responsableFiltro) {
          const principal = this.normalizar(this.responsablePrincipal(proyecto));
          if (principal !== responsableFiltro) return false;
        }
        if (!q) return true;
        return [
          proyecto.folio,
          proyecto.nombreProyecto,
          proyecto.item,
          proyecto.condicionRequerimiento,
          proyecto.actividadesAccion,
          proyecto.referenciaNormativa,
          proyecto.responsable,
          proyecto.entregables,
          proyecto.observaciones,
          proyecto.prioridad,
          proyecto.estatus
        ].some((campo) => this.normalizar(campo).includes(q));
      });

    const grupos = new Map<string, GrupoGestionProyecto>();
    for (const { proyecto, indice } of visibles) {
      const clave = this.claveGrupoGestion(proyecto, indice);
      if (!grupos.has(clave)) {
        grupos.set(clave, {
          clave,
          folio: proyecto.folio || '',
          nombreProyecto: proyecto.nombreProyecto || 'Proyecto sin nombre',
          empresaId: proyecto.empresaId ?? null,
          empresaNombre: proyecto.empresaNombre || '',
          actividades: []
        });
      }
      grupos.get(clave)!.actividades.push({ proyecto, indice });
    }
    for (const grupo of grupos.values()) {
      grupo.actividades.sort((a, b) => {
        const oa = Number(a.proyecto.orden) || 0;
        const ob = Number(b.proyecto.orden) || 0;
        if (oa !== ob) return oa - ob;
        return a.indice - b.indice;
      });
    }
    this.gestionAgrupadaLista = Array.from(grupos.values());
    this.asegurarSeleccionProyectoGestion();
  }

  seleccionarProyectoGestion(clave: string): void {
    this.gestionProyectoSeleccionadoClave = clave;
    this.gestionNivelVista = 'actividades';
    this.gestionActividadExpandidaIndice = null;
    this.gestionActividadHoverIndice = null;
    this.gestionActividadCerrandoIndice = null;
    this.gestionActividadFijada = false;
    this.menuAccionesFilaIndice = null;
    this.gestionActPagina = 1;
    this.menuAgregarActividadAbierto = false;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
    this.limpiarFiltrosActividadesGestion();
    this.adjuntosClaveCargada = null;
    this.adjuntosProyecto = [];
    this.errorAdjuntos = '';
    setTimeout(() => this.precargarConteosAdjuntosGrupo(), 0);
    if (this.esConsultaEmpresa) {
      setTimeout(() => this.irAHoy(), 80);
    }
  }

  volverAListaProyectosGestion(): void {
    if (this.esConsultaEmpresa && this.tieneUnSoloProyectoGestion) return;
    this.gestionNivelVista = 'proyectos';
    this.gestionProyectoSeleccionadoClave = null;
    this.gestionActividadExpandidaIndice = null;
    this.gestionActividadHoverIndice = null;
    this.gestionActividadCerrandoIndice = null;
    this.gestionActividadFijada = false;
    this.menuAccionesFilaIndice = null;
    this.gestionActPagina = 1;
    this.menuAgregarActividadAbierto = false;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
    this.limpiarFiltrosActividadesGestion();
  }

  get grupoGestionSeleccionado(): GrupoGestionProyecto | null {
    if (!this.gestionProyectoSeleccionadoClave) return null;
    return this.gestionAgrupadaLista.find((g) => g.clave === this.gestionProyectoSeleccionadoClave) || null;
  }

  limpiarFiltrosActividadesGestion(): void {
    this.busquedaActividadesGestion = '';
    this.ordenVencimientoActividadesGestion = '';
    this.gestionActPagina = 1;
  }

  get hayFiltrosActividadesGestion(): boolean {
    return !!(
      this.busquedaActividadesGestion
      || this.ordenVencimientoActividadesGestion
    );
  }

  actividadesGestionFiltradas(
    grupo: GrupoGestionProyecto | null
  ): Array<{ proyecto: ProyectoTableroItem; indice: number }> {
    if (!grupo?.actividades?.length) return [];

    const q = this.normalizar(this.busquedaActividadesGestion);

    let lista = grupo.actividades.filter(({ proyecto }) => {
      if (q) {
        const haystack = this.normalizar([
          proyecto.actividadesAccion,
          proyecto.condicionRequerimiento,
          proyecto.observaciones,
          proyecto.referenciaNormativa,
          proyecto.entregables
        ].join(' '));
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (this.ordenVencimientoActividadesGestion === 'proxima') {
      lista = [...lista].sort((a, b) => this.ordenFechaVencimientoAsc(a.proyecto) - this.ordenFechaVencimientoAsc(b.proyecto));
    } else if (this.ordenVencimientoActividadesGestion === 'lejana') {
      lista = [...lista].sort((a, b) => this.ordenFechaVencimientoAsc(b.proyecto) - this.ordenFechaVencimientoAsc(a.proyecto));
    }

    return lista;
  }

  actividadesGestionPaginadas(
    grupo: GrupoGestionProyecto | null
  ): Array<{ proyecto: ProyectoTableroItem; indice: number }> {
    const lista = this.actividadesGestionFiltradas(grupo);
    const totalPaginas = Math.max(1, Math.ceil(lista.length / this.gestionActTamanoPagina));
    const pagina = Math.min(totalPaginas, Math.max(1, this.gestionActPagina));
    const inicio = (pagina - 1) * this.gestionActTamanoPagina;
    return lista.slice(inicio, inicio + this.gestionActTamanoPagina);
  }

  totalPaginasActividadesGestion(grupo: GrupoGestionProyecto | null): number {
    const total = this.actividadesGestionFiltradas(grupo).length;
    return Math.max(1, Math.ceil(total / this.gestionActTamanoPagina));
  }

  cambiarPaginaActividadesGestion(delta: number, grupo: GrupoGestionProyecto | null): void {
    const max = this.totalPaginasActividadesGestion(grupo);
    this.gestionActPagina = Math.min(max, Math.max(1, this.gestionActPagina + delta));
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
  }

  onFiltroActividadesGestionChange(): void {
    this.gestionActPagina = 1;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
  }

  get puedeReordenarActividadesGestion(): boolean {
    return !this.esConsultaEmpresa && !this.hayFiltrosActividadesGestion;
  }

  onDragInicioActividadGestion(): void {
    this.draggingActividadGestion = true;
    this.gestionActividadHoverIndice = null;
    this.gestionActividadExpandidaIndice = null;
    this.gestionActividadFijada = false;
    this.gestionActividadCerrandoIndice = null;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
    this.cerrarMenuResponsablesGestion();
    this.cerrarMenuAccionesFila();
  }

  onDragFinActividadGestion(): void {
    this.draggingActividadGestion = false;
  }

  onDropActividadGestion(
    event: CdkDragDrop<Array<{ proyecto: ProyectoTableroItem; indice: number }>>,
    grupo: GrupoGestionProyecto
  ): void {
    this.draggingActividadGestion = false;
    if (!this.puedeReordenarActividadesGestion || !grupo?.actividades?.length) return;
    if (event.previousIndex === event.currentIndex) return;

    const listaCompleta = [...grupo.actividades];
    const offset = (this.gestionActPagina - 1) * this.gestionActTamanoPagina;
    const from = offset + event.previousIndex;
    const to = offset + event.currentIndex;
    if (from < 0 || to < 0 || from >= listaCompleta.length || to >= listaCompleta.length) return;

    moveItemInArray(listaCompleta, from, to);

    const indicesOriginales = listaCompleta
      .map((a) => a.indice)
      .slice()
      .sort((a, b) => a - b);
    const reordenadas = listaCompleta.map((a) => a.proyecto);

    for (let i = indicesOriginales.length - 1; i >= 0; i--) {
      this.proyectosGestion.splice(indicesOriginales[i], 1);
    }
    const insertAt = indicesOriginales[0] ?? 0;
    this.proyectosGestion.splice(insertAt, 0, ...reordenadas);

    reordenadas.forEach((proyecto, i) => {
      proyecto.orden = i + 1;
      proyecto.item = String(i + 1);
    });

    this.reconstruirGestionVista();
    this.marcarGestionCambios();
  }

  toggleExpandirActividadGestion(indice: number, proyecto?: ProyectoTableroItem): void {
    if (!this.esSuperAdministrador) return;
    if (this.detalleHoverTimer) {
      clearTimeout(this.detalleHoverTimer);
      this.detalleHoverTimer = null;
    }
    if (this.detalleHoverOpenTimer) {
      clearTimeout(this.detalleHoverOpenTimer);
      this.detalleHoverOpenTimer = null;
    }
    this.gestionActividadHoverIndice = null;
    this.menuAccionesFilaIndice = null;

    if (this.gestionActividadExpandidaIndice === indice && this.gestionActividadFijada) {
      this.iniciarCierreDetalleGestion(indice);
    } else {
      if (this.detalleCerrarAnimTimer) {
        clearTimeout(this.detalleCerrarAnimTimer);
        this.detalleCerrarAnimTimer = null;
      }
      this.gestionActividadCerrandoIndice = null;
      this.gestionActividadExpandidaIndice = indice;
      this.gestionActividadFijada = true;
      if (proyecto) {
        this.cargarAdjuntosActividad(proyecto, false);
      } else {
        this.cargarAdjuntosProyectoActual();
      }
    }
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
  }

  private iniciarCierreDetalleGestion(indice: number): void {
    this.gestionActividadFijada = false;
    this.gestionActividadCerrandoIndice = indice;
    if (this.detalleCerrarAnimTimer) {
      clearTimeout(this.detalleCerrarAnimTimer);
    }
    this.detalleCerrarAnimTimer = setTimeout(() => {
      if (this.gestionActividadCerrandoIndice === indice) {
        this.gestionActividadExpandidaIndice = null;
        this.gestionActividadCerrandoIndice = null;
      }
      this.detalleCerrarAnimTimer = null;
    }, 320);
  }

  /** Clic en la fila: abre/cierra el detalle (ignora controles internos). */
  onClickFilaActividadGestion(
    event: Event,
    indice: number,
    proyecto?: ProyectoTableroItem
  ): void {
    if (!this.esSuperAdministrador) return;
    const target = event.target as HTMLElement | null;
    // En consulta empresa: campos de solo lectura también abren el detalle.
    if (this.esConsultaEmpresa) {
      if (target?.closest('button, a, .cp-gestion-flyout, .cp-gestion-repo-mini')) {
        return;
      }
      this.toggleExpandirActividadGestion(indice, proyecto);
      return;
    }
    if (
      target?.closest(
        'button, a, input, textarea, select, label, .cp-assignee-stack, .cp-gestion-vence, .cp-gestion-act-status, .cp-gestion-act-tools, .cp-gestion-repo-icon, .cp-gestion-assignees__menu, .cp-gestion-flyout'
      )
    ) {
      return;
    }
    this.toggleExpandirActividadGestion(indice, proyecto);
  }

  actividadGestionExpandida(indice: number): boolean {
    return (
      (this.gestionActividadExpandidaIndice === indice && this.gestionActividadFijada)
      || this.gestionActividadCerrandoIndice === indice
    );
  }

  actividadGestionFijada(indice: number): boolean {
    return this.gestionActividadFijada && this.gestionActividadExpandidaIndice === indice;
  }

  actividadGestionCerrando(indice: number): boolean {
    return this.gestionActividadCerrandoIndice === indice;
  }

  /** Vista previa compacta (badges) al hover, sin formulario editable. */
  actividadGestionHoverPreview(indice: number): boolean {
    return this.gestionActividadHoverIndice === indice
      && !this.actividadGestionFijada(indice)
      && !this.actividadGestionCerrando(indice);
  }

  /** Líneas/bloques de texto con contenido (para badges de referencia/entregables). */
  conteoTextoDetalleGestion(valor: string | null | undefined): number {
    const texto = String(valor || '').trim();
    if (!texto) return 0;
    const lineas = texto.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    return Math.max(1, lineas.length);
  }

  abrirMenuAccionesFila(indice: number, event?: MouseEvent): void {
    if (this.menuAccionesFilaCloseTimer) {
      clearTimeout(this.menuAccionesFilaCloseTimer);
      this.menuAccionesFilaCloseTimer = null;
    }
    const host = (event?.currentTarget as HTMLElement | null) || null;
    if (host) {
      const rect = host.getBoundingClientRect();
      this.menuAccionesFilaStyle = {
        top: `${Math.round(rect.top + rect.height / 2)}px`,
        right: `${Math.max(12, Math.round(window.innerWidth - rect.left + 8))}px`
      };
    }
    this.menuAccionesFilaIndice = indice;
  }

  cerrarMenuAccionesFila(indice?: number): void {
    if (this.menuAccionesFilaCloseTimer) {
      clearTimeout(this.menuAccionesFilaCloseTimer);
    }
    this.menuAccionesFilaCloseTimer = setTimeout(() => {
      if (indice == null || this.menuAccionesFilaIndice === indice) {
        this.menuAccionesFilaIndice = null;
        this.menuAccionesFilaStyle = null;
      }
      this.menuAccionesFilaCloseTimer = null;
    }, 140);
  }

  menuAccionesFilaAbierto(indice: number): boolean {
    return this.menuAccionesFilaIndice === indice;
  }

  abrirDetalleGestionHover(indice: number, proyecto?: ProyectoTableroItem): void {
    if (!this.esSuperAdministrador) return;
    if (this.detalleHoverTimer) {
      clearTimeout(this.detalleHoverTimer);
      this.detalleHoverTimer = null;
    }
    if (this.actividadGestionFijada(indice)) {
      return;
    }
    if (this.detalleHoverOpenTimer) {
      clearTimeout(this.detalleHoverOpenTimer);
    }
    this.detalleHoverOpenTimer = setTimeout(() => {
      this.gestionActividadHoverIndice = indice;
      if (proyecto) {
        this.cargarAdjuntosActividad(proyecto, false);
      }
      this.detalleHoverOpenTimer = null;
    }, 100);
  }

  cerrarDetalleGestionHover(indice: number): void {
    if (this.detalleHoverOpenTimer) {
      clearTimeout(this.detalleHoverOpenTimer);
      this.detalleHoverOpenTimer = null;
    }
    if (this.actividadGestionFijada(indice)) {
      return;
    }
    if (this.detalleHoverTimer) {
      clearTimeout(this.detalleHoverTimer);
    }
    this.detalleHoverTimer = setTimeout(() => {
      if (!this.actividadGestionFijada(indice) && this.gestionActividadHoverIndice === indice) {
        this.gestionActividadHoverIndice = null;
      }
      this.detalleHoverTimer = null;
    }, 160);
  }

  abrirPanelActividad(event: Event, item: { proyecto: ProyectoTableroItem; indice: number }): void {
    event.stopPropagation();
    this.panelModo = 'actividad';
    this.panelHistorialAlcance = 'actividad';
    this.panelActividadItem = item;
    this.panelActividadTab = 'detalles';
    this.panelProyectoNombre = String(item?.proyecto?.nombreProyecto || '').trim();
    this.panelProyectoFolio = String(item?.proyecto?.folio || '').trim();
    this.panelActividadAbierto = true;
    this.errorPanelActividad = '';
    this.panelActividadHistorial = [];
    this.panelActividadVersiones = [];
    this.panelVersionesAgrupadasMes = [];
    this.panelVersionSeleccionadaToken = null;
    this.panelVersionSeleccionadaIndice = 0;
    this.cargarDetallePanelActividad(item);
  }

  abrirHistorialProyectoGestion(grupo: GrupoGestionProyecto, event?: Event): void {
    event?.stopPropagation();
    const primera = grupo?.actividades?.[0];
    if (!primera) return;
    this.panelModo = 'proyecto';
    this.panelHistorialAlcance = 'proyecto';
    this.panelActividadItem = { proyecto: primera.proyecto, indice: primera.indice };
    this.panelActividadTab = 'historial';
    this.panelProyectoNombre = String(grupo.nombreProyecto || primera.proyecto?.nombreProyecto || '').trim();
    this.panelProyectoFolio = String(grupo.folio || primera.proyecto?.folio || '').trim();
    this.panelHistorialGrupo = grupo;
    this.panelActividadAbierto = true;
    this.errorPanelActividad = '';
    this.panelActividadHistorial = [];
    this.panelActividadVersiones = [];
    this.panelVersionesAgrupadasMes = [];
    this.panelVersionSeleccionadaToken = null;
    this.panelVersionSeleccionadaIndice = 0;
    this.cargarHistorialProyectoPanel(grupo);
  }

  abrirCambiosProyecto(
    grupo: GrupoGestionProyecto,
    event?: Event,
    opciones?: { vista?: 'editor' | 'resumen'; cambioId?: number }
  ): void {
    event?.stopPropagation();
    const pedido = this.pedidoPendienteDe(grupo);
    if (!grupo || (!pedido && !this.puedeUsarCambiosProyecto)) return;
    this.pedidoEnEdicion = pedido;
    this.pedidoNotaAviso = pedido?.nota || '';
    this.cambiosProyectoMeta = {
      empresaId: grupo.empresaId ?? null,
      folio: String(grupo.folio || '').trim(),
      nombreProyecto: String(grupo.nombreProyecto || '').trim()
    };
    this.cambiosProyectoTitulo = this.cambiosProyectoMeta.nombreProyecto || 'Proyecto';
    this.cambiosProyectoFolio = this.cambiosProyectoMeta.folio;
    this.cambiosProyectoSoloLectura = !pedido;
    this.cambiosProyectoAbierto = true;
    this.cambiosProyectoSnapshot = '';
    this.errorCambiosProyecto = '';
    this.exitoCambiosProyecto = '';
    this.cambiosProyectoFilas = [];
    this.cambiosProyectoActivo = 0;
    this.cambiosProyectoPagina = 0;
    this.cambiosProyectoPreview = null;
    this.cambiosProyectoVista = pedido ? 'editor' : 'resumen';
    this.quitarCambioDescubierto = false;
    this.corrigiendoCambioIndice = -1;
    this.correccionClon = null;
    this.cambiosAlCargar = {
      vista: pedido ? 'editor' : 'resumen',
      cambioId: pedido ? 0 : Number(opciones?.cambioId || 0)
    };
    this.cargarCambiosProyecto();
  }

  cerrarCambiosProyecto(): void {
    if (this.guardandoCambiosProyecto) return;
    if (this.cambiosProyectoPendientes && !this.cambiosProyectoSoloLectura) {
      Swal.fire({
        title: '¿Descartar los cambios?',
        text: 'Hay filas del control de cambios sin guardar.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonText: 'Descartar',
        cancelButtonText: 'Seguir editando',
        confirmButtonColor: '#b45309'
      }).then((resultado) => {
        if (resultado.isConfirmed) {
          this.cambiosProyectoAbierto = false;
          this.quitarCambioDescubierto = false;
          this.corrigiendoCambioIndice = -1;
          this.correccionClon = null;
          this.cambiosProyectoSnapshot = this.serializarCambiosProyecto(this.cambiosProyectoFilas);
        }
      });
      return;
    }
    this.cambiosProyectoAbierto = false;
    this.quitarCambioDescubierto = false;
    this.corrigiendoCambioIndice = -1;
    this.correccionClon = null;
    this.pedidoEnEdicion = null;
    this.pedidoNotaAviso = '';
  }

  cargarCambiosProyecto(): void {
    const meta = this.cambiosProyectoMeta;
    if (!meta) return;
    this.cargandoCambiosProyecto = true;
    this.errorCambiosProyecto = '';
    this.backend.listarCambiosControlProyecto(meta)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.cargandoCambiosProyecto = false;
          const lista = Array.isArray(res?.cambios) ? res.cambios : [];
          this.aplicarFilasCambiosProyecto(
            lista.length
              ? lista.map((fila: any) => this.mapearCambioProyecto(fila))
              : (this.cambiosProyectoSoloLectura ? [] : [this.filaCambioVacia()])
          );
          this.ubicarCambioCargado();
          this.enfocarBorradorPedido();
        },
        error: (err) => {
          this.cargandoCambiosProyecto = false;
          this.aplicarFilasCambiosProyecto(this.cambiosProyectoSoloLectura ? [] : [this.filaCambioVacia()]);
          this.errorCambiosProyecto = err?.error?.message || 'No se pudo cargar el control de cambios.';
        }
      });
  }

  agregarFilaCambioProyecto(): void {
    if (this.cambiosProyectoSoloLectura || this.hayBorradorCambio()) return;
    this.cancelarCorreccionCambio();
    this.cambiosProyectoFilas = [...this.cambiosProyectoFilas, this.filaCambioVacia()];
    this.cambiosProyectoActivo = this.cambiosProyectoFilas.length - 1;
    this.ubicarPaginaCambios(this.cambiosProyectoActivo);
    this.cambiosProyectoVista = 'editor';
    this.cambiosProyectoPreview = null;
    this.cambiosAutosizeTick += 1;
    this.exitoCambiosProyecto = '';
  }

  quitarFilaCambioProyecto(indice: number): void {
    if (this.cambiosProyectoSoloLectura) return;
    const siguiente = this.cambiosProyectoFilas.filter((_, i) => i !== indice);
    this.cambiosProyectoFilas = siguiente.length ? siguiente : [this.filaCambioVacia()];
    if (this.cambiosProyectoActivo > indice) {
      this.cambiosProyectoActivo -= 1;
    }
    if (this.cambiosProyectoActivo >= this.cambiosProyectoFilas.length) {
      this.cambiosProyectoActivo = this.cambiosProyectoFilas.length - 1;
    }
    this.ubicarPaginaCambios(this.cambiosProyectoActivo);
    this.cambiosProyectoVista = 'editor';
    this.cambiosProyectoPreview = null;
    this.cambiosAutosizeTick += 1;
    this.exitoCambiosProyecto = '';
  }

  indicesPaginaCambios(): number[] {
    const inicio = this.cambiosProyectoPagina * this.cambiosPorPagina;
    const fin = Math.min(this.cambiosProyectoFilas.length, inicio + this.cambiosPorPagina);
    const indices: number[] = [];
    for (let i = inicio; i < fin; i += 1) indices.push(i);
    return indices;
  }

  totalPaginasCambios(): number {
    return Math.max(1, Math.ceil(this.cambiosProyectoFilas.length / this.cambiosPorPagina));
  }

  moverPaginaCambios(delta: number): void {
    const siguiente = this.cambiosProyectoPagina + delta;
    if (siguiente < 0 || siguiente >= this.totalPaginasCambios()) return;
    this.cambiosProyectoPagina = siguiente;
    this.cambiosProyectoPreview = null;
  }

  seleccionarCambioProyecto(indice: number): void {
    if (indice < 0 || indice >= this.cambiosProyectoFilas.length) return;
    if (this.corrigiendoCambioIndice >= 0 && indice !== this.corrigiendoCambioIndice) {
      this.cancelarCorreccionCambio();
    }
    this.cambiosProyectoActivo = indice;
    this.ubicarPaginaCambios(indice);
    this.cambiosProyectoVista = 'editor';
    this.cambiosProyectoPreview = null;
    this.cambiosIntentoEnvio = false;
    this.cambiosAutosizeTick += 1;
  }

  mostrarVistaCambioProyecto(indice: number): void {
    if (indice < 0 || indice >= this.cambiosProyectoFilas.length) return;
    this.cambiosProyectoPreview = indice;
  }

  ocultarVistaCambioProyecto(event?: Event): void {
    const relacionado = (event as FocusEvent | MouseEvent | undefined)?.relatedTarget as Node | null;
    const origen = event?.currentTarget as Node | null;
    if (relacionado && origen?.contains(relacionado)) return;
    this.cambiosProyectoPreview = null;
  }

  cambioActivoProyecto(): CambioProyectoFila | null {
    return this.cambiosProyectoFilas[this.cambiosProyectoActivo] || null;
  }

  cambioPreviewProyecto(): CambioProyectoFila | null {
    if (this.cambiosProyectoPreview == null) return null;
    return this.cambiosProyectoFilas[this.cambiosProyectoPreview] || null;
  }

  abrirResumenCambiosProyecto(): void {
    if (this.cambiosProyectoVista === 'resumen') {
      this.volverEditorCambiosProyecto();
      return;
    }
    this.ubicarResumenVisible(this.cambiosProyectoActivo);
    this.cambiosProyectoVista = 'resumen';
    this.cambiosProyectoPreview = null;
  }

  numeroCambioResaltado(indice: number): boolean {
    if (indice !== this.cambiosProyectoActivo) return false;
    if (this.cambiosProyectoVista === 'editor') return true;
    return this.cambiosProyectoFilas[indice]?.estatus !== 'borrador';
  }

  elegirNumeroCambioProyecto(indice: number): void {
    const fila = this.cambiosProyectoFilas[indice];
    if (!fila) return;
    if (this.cambiosProyectoVista === 'resumen') {
      if (fila.estatus === 'borrador') return;
      this.cambiosProyectoActivo = indice;
      this.ubicarPaginaCambios(indice);
      this.cambiosProyectoPreview = null;
      return;
    }
    this.seleccionarCambioProyecto(indice);
  }

  cambioResumenVisible(): CambioProyectoFila | null {
    const fila = this.cambiosProyectoFilas[this.cambiosProyectoActivo];
    if (!fila || fila.estatus === 'borrador') return null;
    return fila;
  }

  puedeNavegarResumenCambios(): boolean {
    return this.indicesCambiosEnResumen().length > 1;
  }

  moverResumenCambio(delta: number): void {
    const indices = this.indicesCambiosEnResumen();
    if (indices.length < 2) return;
    const posicion = indices.indexOf(this.cambiosProyectoActivo);
    const base = posicion >= 0 ? posicion : 0;
    const siguiente = indices[(base + delta + indices.length) % indices.length];
    this.cambiosProyectoActivo = siguiente;
    this.ubicarPaginaCambios(siguiente);
    this.cambiosProyectoPreview = null;
  }

  volverEditorCambiosProyecto(): void {
    this.cambiosProyectoVista = 'editor';
    this.cambiosProyectoPreview = null;
    this.cambiosAutosizeTick += 1;
  }

  etiquetasTipoCambio(fila: CambioProyectoFila): Array<{ clave: string; texto: string }> {
    const tipos: Array<{ clave: string; texto: string }> = [];
    if (fila.tipoRequisitos) {
      tipos.push({ clave: 'req', texto: 'En los requisitos para los productos y servicios' });
    }
    if (fila.tipoDiseno) {
      tipos.push({ clave: 'dis', texto: 'En el diseño y desarrollo' });
    }
    if (fila.tipoProduccion) {
      tipos.push({ clave: 'prod', texto: 'En la producción o provisión del servicio' });
    }
    return tipos;
  }

  agregarAccionCambio(fila: CambioProyectoFila): void {
    if (this.cambiosProyectoSoloLectura) return;
    fila.accionesFilas = [...fila.accionesFilas, this.accionCambioVacia()];
    this.exitoCambiosProyecto = '';
  }

  quitarAccionCambio(fila: CambioProyectoFila, indice: number): void {
    if (this.cambiosProyectoSoloLectura) return;
    const siguiente = fila.accionesFilas.filter((_, i) => i !== indice);
    fila.accionesFilas = siguiente.length ? siguiente : [this.accionCambioVacia()];
    this.exitoCambiosProyecto = '';
  }

  sincronizarResponsableAccion(accion: AccionCambioFila): void {
    const nombre = String(accion.responsable || '').trim().toLowerCase();
    const usuario = this.usuariosInternos.find((u) => u.nombreCompleto.trim().toLowerCase() === nombre);
    accion.responsableUsuarioId = usuario ? usuario.id : null;
    this.exitoCambiosProyecto = '';
  }

  accionesResumenCambio(fila: CambioProyectoFila): AccionCambioFila[] {
    return (fila?.accionesFilas || []).filter((accion) => this.accionCambioTieneDatos(accion));
  }

  lineasMotivoCambio(fila: CambioProyectoFila): string[] {
    const lineas = String(fila?.motivo || '')
      .split(/\r?\n/)
      .map((linea) => linea.trim())
      .filter(Boolean);
    return lineas.length ? lineas : ['—'];
  }

  fechaSolicitudCambio(fila: CambioProyectoFila): string {
    if (fila?.solicitadoEn) return this.formatearFechaHoraAuditoria(fila.solicitadoEn);
    if ((fila?.estatus || 'borrador') === 'borrador') return '—';
    return fila?.creadoEn ? this.formatearFechaProyecto(fila.creadoEn) : '—';
  }

  solicitoCambio(fila: CambioProyectoFila): string {
    const guardado = String(fila?.creadoPor || '').trim();
    if (guardado) return guardado;
    if (!fila?.id) return this.nombrePerfilGestion || '—';
    return '—';
  }

  fechaCorreccionCambio(fila: CambioProyectoFila): string {
    return fila?.editadoEn ? this.formatearFechaHoraAuditoria(fila.editadoEn) : '';
  }

  fechaResolucionCambio(fila: CambioProyectoFila): string {
    return fila?.resueltoEn ? this.formatearFechaHoraAuditoria(fila.resueltoEn) : '';
  }

  etiquetaEstatusCambio(fila: CambioProyectoFila | null | undefined): string {
    if (fila?.estatus === 'en_espera') return 'En espera';
    if (fila?.estatus === 'aprobado') return 'Cambio aprobado';
    if (fila?.estatus === 'no_aprobado') return 'Cambio no aprobado';
    return '';
  }

  iconoEstatusCambio(fila: CambioProyectoFila | null | undefined): string {
    if (fila?.estatus === 'en_espera') return 'fa-clock';
    if (fila?.estatus === 'aprobado') return 'fa-check';
    if (fila?.estatus === 'no_aprobado') return 'fa-times';
    return 'fa-circle';
  }

  claseNumeroCambio(fila: CambioProyectoFila | null | undefined): string {
    if (fila?.estatus === 'en_espera') return 'cp-cambios-num--espera';
    if (fila?.estatus === 'aprobado') return 'cp-cambios-num--aprobado';
    if (fila?.estatus === 'no_aprobado') return 'cp-cambios-num--rechazado';
    return '';
  }

  cambioSePuedeEditar(fila: CambioProyectoFila | null | undefined): boolean {
    if (!fila || this.cambiosProyectoSoloLectura) return false;
    if ((fila.estatus || 'borrador') === 'borrador') return !fila.id || this.esAutorCambio(fila);
    const indice = this.cambiosProyectoFilas.indexOf(fila);
    return fila.estatus === 'en_espera'
      && indice === this.corrigiendoCambioIndice
      && this.esAutorCambio(fila);
  }

  esAutorCambio(fila: CambioProyectoFila | null | undefined): boolean {
    if (!fila) return false;
    const miId = Number(this.auth.getUsuarioId() || 0);
    if (fila.solicitadoUsuarioId && miId && fila.solicitadoUsuarioId === miId) return true;
    const autor = this.normalizar(fila.creadoPor);
    if (!autor) return !fila.id;
    const completo = this.normalizar(this.nombrePerfilGestion);
    const usuario = this.auth.usuarioActualValue;
    const corto = this.normalizar([usuario?.nombre, usuario?.apellido].filter(Boolean).join(' '));
    const username = this.normalizar(this.auth.getUsername());
    return autor === completo || (!!corto && autor === corto) || (!!username && autor === username);
  }

  hayBorradorCambio(): boolean {
    return this.cambiosProyectoFilas.some((fila) => (fila.estatus || 'borrador') === 'borrador');
  }

  puedeCorregirCambioActivo(): boolean {
    return false;
  }

  get cambiosSolicitadosCount(): number {
    return this.cambiosProyectoFilas.filter((fila) => fila.estatus !== 'borrador').length;
  }

  get historialCambiosProyecto(): CambioProyectoFila[] {
    return this.cambiosProyectoFilas.filter((fila) => !!fila.id);
  }

  puedeSolicitarCambioActivo(): boolean {
    const fila = this.cambioActivoProyecto();
    if (!fila || this.cambiosProyectoSoloLectura || this.cambiosProyectoVista !== 'editor') return false;
    if ((fila.estatus || 'borrador') === 'borrador') return true;
    return this.corrigiendoCambioIndice === this.cambiosProyectoActivo;
  }

  get puedeResolverCambiosProyecto(): boolean {
    const username = String(this.auth.getUsername() || '').toLowerCase().trim();
    return this.esSuperAdministrador
      || username === 'marisol12'
      || username === 'leonel58'
      || username === 'root';
  }

  corregirCambioActivo(): void {
    const fila = this.cambioActivoProyecto();
    if (!fila || fila.estatus !== 'en_espera' || !this.esAutorCambio(fila)) return;
    this.correccionClon = JSON.parse(JSON.stringify(fila));
    this.corrigiendoCambioIndice = this.cambiosProyectoActivo;
    this.cambiosProyectoVista = 'editor';
    this.cambiosProyectoPreview = null;
    this.cambiosAutosizeTick += 1;
    this.exitoCambiosProyecto = '';
    this.errorCambiosProyecto = '';
  }

  cancelarCorreccionCambio(): void {
    if (this.corrigiendoCambioIndice >= 0 && this.correccionClon) {
      const filas = [...this.cambiosProyectoFilas];
      filas[this.corrigiendoCambioIndice] = this.correccionClon;
      this.cambiosProyectoFilas = filas;
      this.cambiosProyectoSnapshot = this.serializarCambiosProyecto(filas);
    }
    this.corrigiendoCambioIndice = -1;
    this.correccionClon = null;
  }

  resolverCambioProyecto(fila: CambioProyectoFila, decision: 'aprobado' | 'no_aprobado'): void {
    const deBandeja = this.solicitudDeBandeja(fila);
    const meta = deBandeja
      ? { empresaId: deBandeja.empresaId, folio: deBandeja.folio, nombreProyecto: deBandeja.nombreProyecto }
      : this.cambiosProyectoMeta;
    if (!meta || !fila?.id || !this.puedeResolverCambiosProyecto || fila.estatus !== 'en_espera') return;
    const aprobar = decision === 'aprobado';
    Swal.fire({
      title: aprobar
        ? '¿Estás seguro de que quieres aprobar este cambio?'
        : '¿Estás seguro de que quieres no aprobar este cambio?',
      text: 'La respuesta queda registrada y ya no podrá modificarse.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: aprobar ? 'Aprobar' : 'No aprobar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: aprobar ? '#15803d' : '#b91c1c'
    }).then((resultado) => {
      if (!resultado.isConfirmed) return;
      this.guardandoCambiosProyecto = true;
      this.errorCambiosProyecto = '';
      this.exitoCambiosProyecto = '';
      this.backend.resolverCambioControlProyecto({
        ...meta,
        cambioId: Number(fila.id),
        decision
      }).pipe(takeUntil(this.destroy$)).subscribe({
        next: (res: any) => {
          this.guardandoCambiosProyecto = false;
          if (!res?.success) {
            this.errorCambiosProyecto = res?.message || 'No se pudo resolver la solicitud.';
            this.errorSolicitudesCambio = this.errorCambiosProyecto;
            return;
          }
          if (deBandeja) {
            this.cargarSolicitudesCambio();
            return;
          }
          const lista = Array.isArray(res?.cambios) ? res.cambios : [];
          this.aplicarFilasCambiosProyecto(lista.map((item: any) => this.mapearCambioProyecto(item)));
          this.cambiosProyectoVista = 'resumen';
          this.exitoCambiosProyecto = aprobar ? 'Cambio aprobado.' : 'Cambio no aprobado.';
        },
        error: (err) => {
          this.guardandoCambiosProyecto = false;
          this.errorCambiosProyecto = err?.error?.message || 'No se pudo resolver la solicitud.';
        }
      });
    });
  }

  resumenTiposCambio(fila: CambioProyectoFila): string {
    const tipos = [
      fila.tipoRequisitos ? 'Requisitos' : '',
      fila.tipoDiseno ? 'Diseño' : '',
      fila.tipoProduccion ? 'Producción' : ''
    ].filter(Boolean);
    return tipos.length ? tipos.join(' · ') : 'Sin tipo';
  }

  guardarCambiosProyecto(): void {
    const meta = this.cambiosProyectoMeta;
    const activo = this.cambioActivoProyecto();
    if (!meta || !activo || !this.pedidoEnEdicion || this.cambiosProyectoSoloLectura || this.guardandoCambiosProyecto) return;
    if (!this.puedeSolicitarCambioActivo()) return;
    if (!this.solicitudCambioCompleta(activo)) {
      this.cambiosIntentoEnvio = true;
      this.errorCambiosProyecto = 'Completa los campos marcados antes de enviar la solicitud.';
      this.exitoCambiosProyecto = '';
      setTimeout(() => document.querySelector('.cp-cambios-invalido')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      return;
    }
    this.cambiosIntentoEnvio = false;
    this.guardandoCambiosProyecto = true;
    this.errorCambiosProyecto = '';
    this.exitoCambiosProyecto = '';
    this.backend.llenarPedidoCambioControlProyecto({
      ...meta,
      cambios: [{
        tipoRequisitos: activo.tipoRequisitos,
        tipoDiseno: activo.tipoDiseno,
        tipoProduccion: activo.tipoProduccion,
        descripcion: activo.descripcion,
        motivo: activo.motivo,
        accionesFilas: activo.accionesFilas
      }]
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {
        this.guardandoCambiosProyecto = false;
        if (!res?.success) {
          this.errorCambiosProyecto = res?.message || 'No se pudo solicitar el cambio.';
          return;
        }
        const lista = Array.isArray(res?.cambios) ? res.cambios : [];
        const pedidoId = this.pedidoEnEdicion?.id;
        this.corrigiendoCambioIndice = -1;
        this.correccionClon = null;
        this.pedidosMios = this.pedidosMios.filter((pedido) => pedido.id !== pedidoId);
        this.pedidoEnEdicion = null;
        this.cambiosProyectoSoloLectura = true;
        this.aplicarFilasCambiosProyecto(
          lista.length ? lista.map((fila: any) => this.mapearCambioProyecto(fila)) : []
        );
        const ultimo = this.cambiosProyectoFilas.length - 1;
        if (ultimo >= 0) {
          this.cambiosProyectoActivo = ultimo;
          this.ubicarPaginaCambios(ultimo);
        }
        this.cambiosProyectoVista = 'resumen';
        this.avisosPopup.refrescar();
        this.exitoCambiosProyecto = 'Cambio registrado. Quedó aceptado.';
      },
      error: (err) => {
        this.guardandoCambiosProyecto = false;
        this.errorCambiosProyecto = err?.error?.message || 'No se pudo guardar el control de cambios.';
      }
    });
  }

  get solicitudesPendientes(): Array<CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }> {
    return this.solicitudesCambio.filter((fila) => fila.estatus === 'en_espera');
  }

  get solicitudesAtendidas(): Array<CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }> {
    return this.solicitudesCambio.filter((fila) => fila.estatus === 'aprobado' || fila.estatus === 'no_aprobado');
  }

  get solicitudesFiltradas(): Array<CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }> {
    if (this.filtroSolicitudesCambio === 'pendientes') return this.solicitudesPendientes;
    if (this.filtroSolicitudesCambio === 'atendidas') return this.solicitudesAtendidas;
    return this.solicitudesCambio;
  }

  get solicitudesPorProyecto(): Array<{
    clave: string;
    folio: string;
    nombreProyecto: string;
    cambios: Array<CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }>;
  }> {
    const grupos = new Map<string, {
      clave: string;
      folio: string;
      nombreProyecto: string;
      cambios: Array<CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }>;
    }>();
    this.solicitudesFiltradas.forEach((fila) => {
      const clave = `${fila.empresaId || 'sin-empresa'}|${this.normalizar(fila.folio || fila.nombreProyecto)}`;
      const grupo = grupos.get(clave) || {
        clave,
        folio: fila.folio,
        nombreProyecto: fila.nombreProyecto || 'Proyecto',
        cambios: []
      };
      grupo.cambios.push(fila);
      grupos.set(clave, grupo);
    });
    return [...grupos.values()];
  }

  elegirOrdenHistorial(reciente: boolean): void {
    this.historialRecientePrimero = reciente;
  }

  ordenarHistorial<T extends CambioProyectoFila>(filas: T[]): Array<{ fila: T; numero: number }> {
    const numerados = filas
      .map((fila) => ({ fila, marca: this.marcaTiempoCambio(fila) }))
      .sort((a, b) => a.marca - b.marca || (Number(a.fila.id) || 0) - (Number(b.fila.id) || 0))
      .map((item, indice) => ({ fila: item.fila, numero: indice + 1 }));
    return this.historialRecientePrimero ? numerados.reverse() : numerados;
  }

  trackHistorialItem(indice: number, item: { fila: { id?: number | null } }): number {
    return item?.fila?.id || indice;
  }

  private marcaTiempoCambio(fila: { id?: number | null; solicitadoEn?: string; creadoEn?: string }): number {
    const texto = String(fila?.solicitadoEn || fila?.creadoEn || '').trim().replace(' ', 'T');
    const tiempo = Date.parse(texto);
    if (Number.isFinite(tiempo)) return tiempo;
    return Number(fila?.id) || 0;
  }

  abrirHistorialSolicitud(clave: string): void {
    this.solicitudProyectoAbierta = clave;
    this.filtroSolicitudesAbierto = false;
  }

  cerrarHistorialSolicitud(): void {
    this.solicitudProyectoAbierta = '';
  }

  get solicitudHistorialAbierto(): {
    clave: string;
    folio: string;
    nombreProyecto: string;
    cambios: Array<CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }>;
  } | null {
    if (!this.solicitudProyectoAbierta) return null;
    return this.solicitudesPorProyecto.find((grupo) => grupo.clave === this.solicitudProyectoAbierta) || null;
  }

  trackSolicitudProyecto(_indice: number, grupo: { clave: string }): string {
    return grupo.clave;
  }

  trackCambioSolicitud(indice: number, fila: { id?: number | null }): number {
    return fila?.id || indice;
  }

  get solicitudBandejaActiva(): (CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }) | null {
    const lista = this.solicitudesFiltradas;
    if (!lista.length) return null;
    const indice = ((this.solicitudBandejaIndice % lista.length) + lista.length) % lista.length;
    return lista[indice];
  }

  etiquetaFiltroSolicitudes(): string {
    if (this.filtroSolicitudesCambio === 'pendientes') return 'Pendientes';
    if (this.filtroSolicitudesCambio === 'atendidas') return 'Atendidas';
    return 'Todas';
  }

  seleccionarFiltroSolicitudes(filtro: 'todas' | 'pendientes' | 'atendidas'): void {
    this.filtroSolicitudesCambio = filtro;
    this.solicitudBandejaIndice = 0;
    this.solicitudBandejaPreview = null;
    this.solicitudProyectoAbierta = '';
    this.filtroSolicitudesAbierto = false;
  }

  mostrarVistaSolicitudBandeja(indice: number): void {
    if (indice < 0 || indice >= this.solicitudesFiltradas.length) return;
    this.solicitudBandejaPreview = indice;
  }

  ocultarVistaSolicitudBandeja(event?: Event): void {
    const relacionado = (event as FocusEvent | MouseEvent | undefined)?.relatedTarget as Node | null;
    const origen = event?.currentTarget as Node | null;
    if (relacionado && origen?.contains(relacionado)) return;
    this.solicitudBandejaPreview = null;
  }

  solicitudBandejaPreviewFila(): (CambioProyectoFila & { empresaId: number | null; folio: string; nombreProyecto: string }) | null {
    if (this.solicitudBandejaPreview == null) return null;
    return this.solicitudesFiltradas[this.solicitudBandejaPreview] || null;
  }

  seleccionarSolicitudBandeja(indice: number): void {
    if (indice < 0 || indice >= this.solicitudesFiltradas.length) return;
    this.solicitudBandejaIndice = indice;
  }

  moverSolicitudBandeja(delta: number): void {
    const total = this.solicitudesFiltradas.length;
    if (!total) return;
    this.solicitudBandejaIndice = (this.solicitudBandejaIndice + delta + total) % total;
  }

  cargarSolicitudesCambio(): void {
    if (!this.puedeResolverCambiosProyecto) return;
    this.cargandoSolicitudesCambio = true;
    this.errorSolicitudesCambio = '';
    this.backend.listarBandejaCambiosControlProyecto()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.cargandoSolicitudesCambio = false;
          const lista = Array.isArray(res?.solicitudes) ? res.solicitudes : [];
          this.solicitudesCambio = lista.map((fila: any) => ({
            ...this.mapearCambioProyecto(fila),
            empresaId: fila?.empresaId == null ? null : Number(fila.empresaId),
            folio: String(fila?.folio || ''),
            nombreProyecto: String(fila?.nombreProyecto || '')
          }));
          if (this.solicitudBandejaIndice >= this.solicitudesFiltradas.length) {
            this.solicitudBandejaIndice = 0;
          }
        },
        error: (err) => {
          this.cargandoSolicitudesCambio = false;
          this.errorSolicitudesCambio = err?.error?.message || 'No se pudieron cargar las solicitudes.';
        }
      });
  }

  guardarRegistroCambiosRoot(): void {
    const meta = this.cambiosProyectoMeta;
    if (!meta || !this.esSuperAdministrador || !this.quitarCambioDescubierto || this.guardandoCambiosProyecto) return;
    const filas = this.cambiosProyectoFilas.filter((fila) => fila.id || this.filaCambioTieneDatos(fila));
    this.guardandoCambiosProyecto = true;
    this.errorCambiosProyecto = '';
    this.exitoCambiosProyecto = '';
    this.backend.guardarCambiosControlProyecto({
      ...meta,
      cambios: filas.map((fila) => ({
        id: fila.id,
        tipoRequisitos: fila.tipoRequisitos,
        tipoDiseno: fila.tipoDiseno,
        tipoProduccion: fila.tipoProduccion,
        descripcion: fila.descripcion,
        motivo: fila.motivo,
        accionesFilas: fila.accionesFilas
      }))
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {
        this.guardandoCambiosProyecto = false;
        if (!res?.success) {
          this.errorCambiosProyecto = res?.message || 'No se pudo guardar el registro.';
          return;
        }
        const lista = Array.isArray(res?.cambios) ? res.cambios : [];
        this.aplicarFilasCambiosProyecto(lista.map((fila: any) => this.mapearCambioProyecto(fila)));
        this.exitoCambiosProyecto = 'Registro actualizado.';
      },
      error: (err) => {
        this.guardandoCambiosProyecto = false;
        this.errorCambiosProyecto = err?.error?.message || 'No se pudo guardar el registro.';
      }
    });
  }

  private solicitudDeBandeja(fila: CambioProyectoFila): { empresaId: number | null; folio: string; nombreProyecto: string } | null {
    const extra = fila as CambioProyectoFila & { folio?: string; nombreProyecto?: string; empresaId?: number | null };
    if (!extra.folio && !extra.nombreProyecto) return null;
    return {
      empresaId: extra.empresaId ?? null,
      folio: String(extra.folio || ''),
      nombreProyecto: String(extra.nombreProyecto || '')
    };
  }

  trackByCambioProyecto(indice: number, fila: CambioProyectoFila): number | string {
    return fila.id || `nuevo-${indice}`;
  }

  private mapearCambioProyecto(raw: any): CambioProyectoFila {
    const lista = Array.isArray(raw?.accionesFilas) ? raw.accionesFilas : [];
    const accionesFilas = lista
      .map((item: any) => this.mapearAccionCambio(item))
      .filter((item: AccionCambioFila) => this.accionCambioTieneDatos(item));
    return {
      id: Number(raw?.id) > 0 ? Number(raw.id) : null,
      tipoRequisitos: !!raw?.tipoRequisitos,
      tipoDiseno: !!raw?.tipoDiseno,
      tipoProduccion: !!raw?.tipoProduccion,
      descripcion: String(raw?.descripcion || ''),
      motivo: String(raw?.motivo || ''),
      creadoEn: String(raw?.creadoEn || '').slice(0, 10),
      creadoPor: String(raw?.creadoPor || ''),
      solicitadoUsuarioId: Number(raw?.solicitadoUsuarioId) > 0 ? Number(raw.solicitadoUsuarioId) : null,
      estatus: this.estatusCambioProyecto(raw?.estatus),
      solicitadoEn: String(raw?.solicitadoEn || ''),
      editadoEn: String(raw?.editadoEn || ''),
      resueltoPor: String(raw?.resueltoPor || ''),
      resueltoEn: String(raw?.resueltoEn || ''),
      accionesFilas: accionesFilas.length ? accionesFilas : [this.accionCambioVacia()]
    };
  }

  private mapearAccionCambio(raw: any): AccionCambioFila {
    const responsableId = Number(raw?.responsableUsuarioId || 0);
    return {
      descripcion: String(raw?.descripcion || ''),
      responsable: String(raw?.responsable || ''),
      responsableUsuarioId: Number.isInteger(responsableId) && responsableId > 0 ? responsableId : null,
      fechaCompromiso: String(raw?.fechaCompromiso || '').slice(0, 10)
    };
  }

  private aplicarFilasCambiosProyecto(filas: CambioProyectoFila[]): void {
    const lista = [...filas];
    const hayBorradorLocal = lista.some((fila) => !fila.id && (fila.estatus || 'borrador') === 'borrador' && !this.filaCambioTieneDatos(fila));
    if (!this.cambiosProyectoSoloLectura && !hayBorradorLocal) {
      lista.push(this.filaCambioVacia());
    }
    this.cambiosProyectoFilas = lista;
    if (this.cambiosProyectoActivo >= lista.length) {
      this.cambiosProyectoActivo = Math.max(0, lista.length - 1);
    }
    this.ubicarPaginaCambios(this.cambiosProyectoActivo);
    this.cambiosProyectoPreview = null;
    this.cambiosProyectoSnapshot = this.serializarCambiosProyecto(lista);
    this.cambiosAutosizeTick += 1;
  }

  get cambiosProyectoPendientes(): boolean {
    return this.serializarCambiosProyecto(this.cambiosProyectoFilas) !== this.cambiosProyectoSnapshot;
  }

  private serializarCambiosProyecto(filas: CambioProyectoFila[]): string {
    return JSON.stringify(filas.map((fila) => ({
      id: fila.id,
      tipoRequisitos: !!fila.tipoRequisitos,
      tipoDiseno: !!fila.tipoDiseno,
      tipoProduccion: !!fila.tipoProduccion,
      descripcion: fila.descripcion || '',
      motivo: fila.motivo || '',
      accionesFilas: (fila.accionesFilas || []).map((accion) => ({
        descripcion: accion.descripcion || '',
        responsable: accion.responsable || '',
        responsableUsuarioId: accion.responsableUsuarioId || null,
        fechaCompromiso: accion.fechaCompromiso || ''
      }))
    })));
  }

  private ubicarPaginaCambios(indice: number): void {
    const pagina = Math.floor(Math.max(0, indice) / this.cambiosPorPagina);
    this.cambiosProyectoPagina = Math.min(pagina, this.totalPaginasCambios() - 1);
  }

  private estatusCambioProyecto(valor: unknown): EstatusCambioProyecto {
    const estatus = String(valor || '');
    if (estatus === 'en_espera' || estatus === 'aprobado' || estatus === 'no_aprobado') return estatus;
    return 'borrador';
  }

  private ubicarCambioCargado(): void {
    const destino = this.cambiosAlCargar;
    this.cambiosAlCargar = null;
    if (!destino) return;
    if (destino.cambioId) {
      const indice = this.cambiosProyectoFilas.findIndex((fila) => fila.id === destino.cambioId);
      if (indice >= 0) {
        this.cambiosProyectoActivo = indice;
        this.ubicarPaginaCambios(indice);
      }
    }
    if (destino.vista === 'resumen') this.ubicarResumenVisible(this.cambiosProyectoActivo);
    this.cambiosProyectoVista = destino.vista;
  }

  private indicesCambiosEnResumen(): number[] {
    const indices: number[] = [];
    this.cambiosProyectoFilas.forEach((fila, indice) => {
      if (fila.estatus !== 'borrador') indices.push(indice);
    });
    return indices;
  }

  private ubicarResumenVisible(preferido: number): void {
    const indices = this.indicesCambiosEnResumen();
    if (!indices.length) return;
    const indice = indices.includes(preferido) ? preferido : indices[0];
    this.cambiosProyectoActivo = indice;
    this.ubicarPaginaCambios(indice);
  }

  private filaCambioVacia(): CambioProyectoFila {
    return {
      id: null,
      tipoRequisitos: false,
      tipoDiseno: false,
      tipoProduccion: false,
      descripcion: '',
      motivo: '',
      creadoEn: '',
      creadoPor: this.nombrePerfilGestion,
      solicitadoUsuarioId: null,
      estatus: 'borrador',
      solicitadoEn: '',
      editadoEn: '',
      resueltoPor: '',
      resueltoEn: '',
      accionesFilas: [this.accionCambioVacia()]
    };
  }

  private accionCambioVacia(): AccionCambioFila {
    return {
      descripcion: '',
      responsable: '',
      responsableUsuarioId: null,
      fechaCompromiso: ''
    };
  }

  campoCambioInvalido(clave: string): boolean {
    if (!this.cambiosIntentoEnvio) return false;
    const fila = this.cambioActivoProyecto();
    if (!fila || !this.puedeSolicitarCambioActivo()) return false;
    return this.clavesCambioIncompletas(fila).includes(clave);
  }

  private solicitudCambioCompleta(fila: CambioProyectoFila): boolean {
    return this.clavesCambioIncompletas(fila).length === 0;
  }

  private clavesCambioIncompletas(fila: CambioProyectoFila): string[] {
    const faltantes: string[] = [];
    if (!fila.tipoRequisitos && !fila.tipoDiseno && !fila.tipoProduccion) faltantes.push('tipo');
    if (!String(fila.descripcion || '').trim()) faltantes.push('descripcion');
    if (!String(fila.motivo || '').trim()) faltantes.push('motivo');
    (fila.accionesFilas || []).forEach((accion, indice) => {
      if (!String(accion.descripcion || '').trim()) faltantes.push(`accion-${indice}`);
      if (!String(accion.responsable || '').trim()) faltantes.push(`responsable-${indice}`);
      if (!String(accion.fechaCompromiso || '').trim()) faltantes.push(`fecha-${indice}`);
    });
    return faltantes;
  }

  private accionCambioTieneDatos(accion: AccionCambioFila): boolean {
    return !!(
      String(accion?.descripcion || '').trim()
      || String(accion?.responsable || '').trim()
      || accion?.responsableUsuarioId
      || String(accion?.fechaCompromiso || '').trim()
    );
  }

  private filaCambioTieneDatos(fila: CambioProyectoFila): boolean {
    return !!(
      fila.tipoRequisitos
      || fila.tipoDiseno
      || fila.tipoProduccion
      || String(fila.descripcion || '').trim()
      || String(fila.motivo || '').trim()
      || (fila.accionesFilas || []).some((accion) => this.accionCambioTieneDatos(accion))
    );
  }

  /** Abre el historial de una actividad concreta (menú de 3 puntos). */
  abrirHistorialActividadGestion(
    event: Event,
    item: { proyecto: ProyectoTableroItem; indice: number }
  ): void {
    event.stopPropagation();
    this.cerrarMenuAccionesFila();
    if (!item?.proyecto?.id) {
      this.errorGestion = 'Guarda la actividad antes de consultar su historial de versiones.';
      return;
    }
    this.panelModo = 'actividad';
    this.panelHistorialAlcance = 'actividad';
    this.panelActividadItem = item;
    this.panelActividadTab = 'historial';
    this.panelProyectoNombre = String(item.proyecto?.nombreProyecto || '').trim();
    this.panelProyectoFolio = String(item.proyecto?.folio || '').trim();
    this.panelHistorialGrupo = null;
    this.panelActividadAbierto = true;
    this.errorPanelActividad = '';
    this.panelActividadHistorial = [];
    this.panelActividadVersiones = [];
    this.panelVersionesAgrupadasMes = [];
    this.panelVersionSeleccionadaToken = null;
    this.panelVersionSeleccionadaIndice = 0;
    this.cargarDetallePanelActividad(item);
  }

  cargarDetallePanelActividad(item: { proyecto: ProyectoTableroItem; indice: number }): void {
    const id = Number(item?.proyecto?.id || 0);
    if (!Number.isInteger(id) || id <= 0) {
      this.cargandoPanelActividad = false;
      return;
    }
    this.cargandoPanelActividad = true;
    this.backend.detalleActividadControlProyectos(id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.cargandoPanelActividad = false;
          if (!res?.success) {
            this.errorPanelActividad = res?.message || 'No se pudo cargar el detalle.';
            return;
          }
          if (res.actividad) {
            const actualizado = this.normalizarProyecto(res.actividad);
            item.proyecto = { ...item.proyecto, ...actualizado };
            this.panelActividadItem = { ...item, proyecto: item.proyecto };
            const fila = this.proyectosGestion[item.indice];
            if (fila) {
              Object.assign(fila, actualizado);
            }
          }
          this.panelActividadHistorial = Array.isArray(res.historial) ? res.historial : [];
          // Historial de actividad: solo esta actividad; más reciente arriba = versión actual.
          this.aplicarVersionesHistorialPanel(Array.isArray(res.versiones) ? res.versiones : []);
          this.panelHistorialRetencionDias = Number(res.retencionDias) || 14;
        },
        error: (err) => {
          this.cargandoPanelActividad = false;
          this.errorPanelActividad = err?.error?.message || 'No se pudo cargar el detalle.';
        }
      });
  }

  cargarHistorialProyectoPanel(grupo: GrupoGestionProyecto): void {
    this.cargandoPanelActividad = true;
    this.backend.historialControlProyectos({
      empresaId: grupo.empresaId || this.empresaSeleccionadaId,
      folio: grupo.folio || '',
      nombreProyecto: grupo.nombreProyecto || ''
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.cargandoPanelActividad = false;
          if (!res?.success) {
            this.errorPanelActividad = res?.message || 'No se pudo cargar el historial del proyecto.';
            return;
          }
          this.panelActividadHistorial = Array.isArray(res.historial) ? res.historial : [];
          // Vista de proyecto: lotes multi-actividad (mismo guardado).
          this.aplicarVersionesHistorialPanel(Array.isArray(res.versiones) ? res.versiones : []);
          this.panelHistorialRetencionDias = Number(res.retencionDias) || 14;
        },
        error: (err) => {
          this.cargandoPanelActividad = false;
          this.errorPanelActividad = err?.error?.message || 'No se pudo cargar el historial del proyecto.';
        }
      });
  }

  /** Ordena, indexa y cachea el listado de versiones para que la selección sea estable. */
  private aplicarVersionesHistorialPanel(versionesRaw: typeof this.panelActividadVersiones | any[]): void {
    this.panelActividadVersiones = this.ordenarVersionesHistorial(versionesRaw || []);
    this.panelVersionesAgrupadasMes = this.construirVersionesAgrupadasPorMes(this.panelActividadVersiones);
    this.panelVersionSeleccionadaIndice = 0;
    this.panelVersionSeleccionadaToken =
      this.panelActividadVersiones[0]?.versionKey
      || this.panelActividadVersiones[0]?.versionToken
      || null;
  }

  cerrarPanelActividad(): void {
    this.panelActividadAbierto = false;
    this.panelActividadItem = null;
    this.panelModo = 'actividad';
    this.panelHistorialAlcance = 'actividad';
    this.panelProyectoNombre = '';
    this.panelProyectoFolio = '';
    this.panelHistorialGrupo = null;
    this.panelActividadHistorial = [];
    this.panelActividadVersiones = [];
    this.panelVersionesAgrupadasMes = [];
    this.panelVersionSeleccionadaToken = null;
    this.panelVersionSeleccionadaIndice = 0;
    this.errorPanelActividad = '';
    this.cargandoPanelActividad = false;
    this.restaurandoVersion = false;
  }

  seleccionarTabPanelActividad(tab: 'detalles' | 'historial'): void {
    if (this.panelModo === 'proyecto' && tab === 'detalles') return;
    this.panelActividadTab = tab;
    if (tab === 'historial' && this.panelActividadItem && !this.panelActividadVersiones.length && !this.cargandoPanelActividad) {
      if (this.panelHistorialAlcance === 'proyecto' && (this.panelHistorialGrupo || this.grupoGestionSeleccionado)) {
        this.cargarHistorialProyectoPanel(this.panelHistorialGrupo || this.grupoGestionSeleccionado!);
      } else {
        this.cargarDetallePanelActividad(this.panelActividadItem);
      }
    }
  }

  seleccionarVersionHistorial(tokenOrKey: string | null, indice?: number | string, event?: Event): void {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const idxNum = typeof indice === 'string' ? Number(indice) : indice;
    if (typeof idxNum === 'number' && Number.isFinite(idxNum) && idxNum >= 0) {
      const i = Math.floor(idxNum);
      if (i >= this.panelActividadVersiones.length) return;
      this.panelVersionSeleccionadaIndice = i;
      const v = this.panelActividadVersiones[i];
      this.panelVersionSeleccionadaToken = v?.versionKey || v?.versionToken || tokenOrKey || null;
      return;
    }
    const key = String(tokenOrKey || '').trim();
    if (!key) return;
    const idx = this.panelActividadVersiones.findIndex(
      (v) => v.versionKey === key || v.versionToken === key
    );
    if (idx < 0) return;
    this.panelVersionSeleccionadaIndice = idx;
    this.panelVersionSeleccionadaToken = key;
  }

  trackByVersionHistorial(_index: number, v: { versionKey?: string; versionToken?: string; indiceGlobal?: number }): string {
    return `${v.indiceGlobal ?? _index}-${v.versionKey || v.versionToken || ''}`;
  }

  get versionHistorialSeleccionada(): typeof this.panelActividadVersiones[number] | null {
    const lista = this.panelActividadVersiones;
    if (!lista.length) return null;
    const i = Number(this.panelVersionSeleccionadaIndice);
    if (Number.isInteger(i) && i >= 0 && i < lista.length) {
      return lista[i];
    }
    if (this.panelVersionSeleccionadaToken) {
      const found = lista.find(
        (v) => v.versionKey === this.panelVersionSeleccionadaToken
          || v.versionToken === this.panelVersionSeleccionadaToken
      );
      if (found) return found;
    }
    return lista[0];
  }

  /** Ordena versiones por fecha real (más reciente primero). Evita el bug de Date.toString(). */
  private ordenarVersionesHistorial(
    versiones: typeof this.panelActividadVersiones
  ): typeof this.panelActividadVersiones {
    const ts = (valor: string | null | undefined): number => {
      if (!valor) return 0;
      const crudo = String(valor).trim();
      const mysql = crudo.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
      if (mysql) {
        return Date.UTC(
          Number(mysql[1]),
          Number(mysql[2]) - 1,
          Number(mysql[3]),
          Number(mysql[4]),
          Number(mysql[5]),
          Number(mysql[6] || 0)
        );
      }
      const t = new Date(crudo).getTime();
      return Number.isNaN(t) ? 0 : t;
    };
    return [...(versiones || [])].sort((a, b) => {
      const diff = ts(b.modificadoEn) - ts(a.modificadoEn);
      if (diff !== 0) return diff;
      const maxId = (v: typeof a) => Math.max(0, ...(v.historialIds || [0]));
      return maxId(b) - maxId(a);
    }).map((v, i) => {
      const key = String(v.versionKey || v.versionToken || `v-${i}-${ts(v.modificadoEn)}`).trim() || `v-${i}`;
      return {
        ...v,
        versionKey: key,
        versionToken: String(v.versionToken || key),
        esActual: i === 0,
        alcance: v.alcance || (this.panelModo === 'proyecto' ? 'proyecto' : 'actividad'),
        actividadesAfectadas: Array.isArray(v.actividadesAfectadas) ? v.actividadesAfectadas : undefined,
        controlProyectoIds: Array.isArray(v.controlProyectoIds) ? v.controlProyectoIds : undefined
      };
    });
  }

  private construirVersionesAgrupadasPorMes(
    ordenadas: typeof this.panelActividadVersiones
  ): typeof this.panelVersionesAgrupadasMes {
    const grupos = new Map<string, typeof this.panelVersionesAgrupadasMes[number]['versiones']>();
    const ordenMeses: string[] = [];
    (ordenadas || []).forEach((v, indiceGlobal) => {
      const mes = this.etiquetaMesHistorial(v.modificadoEn);
      if (!grupos.has(mes)) {
        grupos.set(mes, []);
        ordenMeses.push(mes);
      }
      grupos.get(mes)!.push({ ...v, indiceGlobal });
    });
    return ordenMeses.map((mes) => ({ mes, versiones: grupos.get(mes)! }));
  }

  /** @deprecated Usar panelVersionesAgrupadasMes (cache). Se mantiene por compatibilidad. */
  versionesHistorialAgrupadasPorMes(): typeof this.panelVersionesAgrupadasMes {
    return this.panelVersionesAgrupadasMes.length
      ? this.panelVersionesAgrupadasMes
      : this.construirVersionesAgrupadasPorMes(this.panelActividadVersiones);
  }

  private etiquetaMesHistorial(valor: string | null | undefined): string {
    if (!valor) return 'Sin fecha';
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) return 'Sin fecha';
    try {
      const etiqueta = new Intl.DateTimeFormat('es-MX', {
        timeZone: 'America/Mexico_City',
        month: 'long',
        year: 'numeric'
      }).format(d);
      return etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1);
    } catch {
      return 'Sin fecha';
    }
  }

  indiceVersionHistorial(version: typeof this.panelActividadVersiones[number] | null): number {
    if (!version) return -1;
    const i = Number(this.panelVersionSeleccionadaIndice);
    if (Number.isInteger(i) && i >= 0 && i < this.panelActividadVersiones.length) {
      const sel = this.panelActividadVersiones[i];
      if (sel === version) return i;
      const keySel = sel?.versionKey || sel?.versionToken;
      const keyVer = version.versionKey || version.versionToken;
      if (keySel && keyVer && keySel === keyVer) return i;
    }
    const key = version.versionKey || version.versionToken;
    return this.panelActividadVersiones.findIndex(
      (v) => (v.versionKey || v.versionToken) === key
    );
  }

  etiquetaVersionHistorial(version: typeof this.panelActividadVersiones[number] | null, indiceLista = 0): string {
    if (!version) return 'Versión';
    const idx = Number.isInteger(indiceLista) && indiceLista >= 0
      ? indiceLista
      : this.indiceVersionHistorial(version);
    if (idx === 0) return 'Versión actual';
    if (idx === 1) return '1 versión atrás';
    return `${idx} versiones atrás`;
  }

  puedeRestaurarVersionHistorial(version: typeof this.panelActividadVersiones[number] | null): boolean {
    if (!version) return false;
    const idx = this.indiceVersionHistorial(version);
    // La versión actual es el estado vigente: solo se recuperan anteriores.
    if (idx === 0) return false;
    const tieneCambios = Array.isArray(version.cambios) && version.cambios.length > 0;
    const tieneIds = Array.isArray(version.historialIds) && version.historialIds.length > 0;
    const tieneActs = Array.isArray(version.actividadesAfectadas) && version.actividadesAfectadas.length > 0;
    if (!version.snapshot && !tieneCambios && !tieneIds && !tieneActs) return false;
    if (this.esConsultaEmpresa || this.restaurandoVersion) return false;

    if (this.panelModo === 'proyecto' || version.alcance === 'proyecto') {
      if (this.tienePermisoUniversalGestion) return true;
      const ids = (version.controlProyectoIds && version.controlProyectoIds.length
        ? version.controlProyectoIds
        : (version.actividadesAfectadas || []).map((a) => Number(a.controlProyectoId || 0))
      ).filter((n) => n > 0);
      if (!ids.length) return false;
      return ids.some((id) => {
        const act = this.proyectosGestion.find((p) => Number(p.id) === id);
        return act ? this.puedeEditarActividadGestion(act) : false;
      });
    }

    if (!version.controlProyectoId) return false;
    const id = Number(version.controlProyectoId);
    const act = this.proyectosGestion.find((p) => Number(p.id) === id)
      || this.panelActividadItem?.proyecto;
    if (!act) return this.tienePermisoUniversalGestion;
    return this.puedeEditarActividadGestion(act);
  }

  /** ¿La fila debe mostrar el menú de acciones (historial / evidencias / desactivar)? */
  mostrarMenuAccionesFila(proyecto: ProyectoTableroItem | null | undefined): boolean {
    if (this.esConsultaEmpresa) return false;
    if (!proyecto) return false;
    if (proyecto.id) return true;
    return this.puedeEliminarActividadGestion(proyecto) || this.esSuperAdministrador;
  }

  restaurarVersionHistorial(version: typeof this.panelActividadVersiones[number] | null): void {
    if (!version || !this.puedeRestaurarVersionHistorial(version)) return;
    const idx = this.indiceVersionHistorial(version);
    const etiqueta = this.etiquetaVersionHistorial(version, idx);
    const esProyecto = this.panelModo === 'proyecto' || version.alcance === 'proyecto';
    const nActs = Math.max(
      1,
      Number(version.controlProyectoIds?.length || 0),
      Number(version.actividadesAfectadas?.length || 0)
    );
    const ok = window.confirm(
      esProyecto
        ? `¿Recuperar ${etiqueta.toLowerCase()} del proyecto?\n\n`
          + `Fecha: ${this.formatearFechaHoraMexico(version.modificadoEn)}\n`
          + `Se aplicará el estado de esa versión en ${nActs} actividad${nActs === 1 ? '' : 'es'}`
          + (nActs > 1 ? ' (todas las afectadas del lote)' : '')
          + ' y quedará como la versión actual.\n'
          + 'El estado de ahora también se guardará en el historial por si necesitas volver.'
        : `¿Recuperar ${etiqueta.toLowerCase()}?\n\n`
          + `Fecha: ${this.formatearFechaHoraMexico(version.modificadoEn)}\n`
          + 'Se aplicará el estado de esa versión a la actividad '
          + 'y quedará como la versión actual. '
          + 'El estado de ahora también se guardará en el historial por si necesitas volver.'
    );
    if (!ok) return;
    this.restaurandoVersion = true;
    this.errorPanelActividad = '';

    const alTerminar = (res: any) => {
      this.restaurandoVersion = false;
      if (!res?.success) {
        this.errorPanelActividad = res?.message || 'No se pudo restaurar la versión.';
        return;
      }
      // Evitar que el borrador local pise los datos recién restaurados desde BD.
      this.limpiarBorradorGestion();
      this.gestionCambiosPendientes = false;
      this.borradorGestionRecuperado = false;

      if (Array.isArray(res?.errores) && res.errores.length) {
        this.errorPanelActividad = res.message
          || `Se restauraron ${res.actividadesConCambios || res.restauradasOk || 0} actividades, `
            + `pero ${res.errores.length} fallaron.`;
      }
      this.aplicarDashboard(res);
      this.sincronizarGestionDesdeProyectos();
      if (this.panelHistorialAlcance === 'proyecto' && (this.panelHistorialGrupo || this.grupoGestionSeleccionado)) {
        this.cargarHistorialProyectoPanel(this.panelHistorialGrupo || this.grupoGestionSeleccionado!);
      } else if (this.panelActividadItem) {
        const id = Number(this.panelActividadItem.proyecto.id || version.controlProyectoId);
        const filaIdx = this.proyectosGestion.findIndex((p) => Number(p.id) === id);
        if (filaIdx >= 0) {
          this.panelActividadItem = { proyecto: this.proyectosGestion[filaIdx], indice: filaIdx };
        }
        this.cargarDetallePanelActividad(this.panelActividadItem);
      }
    };

    if (esProyecto) {
      const actividadesLote = (version.actividadesAfectadas || []).map((a) => ({
        controlProyectoId: a.controlProyectoId || undefined,
        versionToken: a.versionToken || undefined,
        historialIds: a.historialIds || [],
        cambios: a.cambios || []
      }));
      this.backend.restaurarVersionProyectoControlProyectos({
        versionToken: version.versionToken,
        versionKey: version.versionKey,
        historialIds: version.historialIds || [],
        actividades: actividadesLote,
        empresaId: this.empresaSeleccionadaId,
        folio: this.panelProyectoFolio || version.folio || undefined,
        nombreProyecto: this.panelProyectoNombre || version.nombreProyecto || undefined
      } as any)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: alTerminar,
          error: (err) => {
            this.restaurandoVersion = false;
            this.errorPanelActividad = err?.error?.message || 'No se pudo restaurar la versión del proyecto.';
          }
        });
      return;
    }

    this.backend.restaurarVersionControlProyectos(
      version.controlProyectoId!,
      version.versionToken,
      this.empresaSeleccionadaId,
      version.historialIds || []
    )
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: alTerminar,
        error: (err) => {
          this.restaurandoVersion = false;
          this.errorPanelActividad = err?.error?.message || 'No se pudo restaurar la versión.';
        }
      });
  }

  formatearFechaHoraMexico(valor: string | null | undefined): string {
    if (!valor) return '—';
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) {
      const crudo = String(valor).trim();
      return crudo || '—';
    }
    try {
      return new Intl.DateTimeFormat('es-MX', {
        timeZone: 'America/Mexico_City',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).format(fecha);
    } catch {
      return String(valor);
    }
  }

  formatearFechaCortaHistorial(valor: string | null | undefined): string {
    if (!valor) return '—';
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return String(valor);
    try {
      return new Intl.DateTimeFormat('es-MX', {
        timeZone: 'America/Mexico_City',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(fecha);
    } catch {
      return String(valor);
    }
  }

  textoValorHistorial(valor: string | null | undefined): string {
    const t = String(valor ?? '').trim();
    return t || '(vacío)';
  }

  resumenCambiosVersion(version: typeof this.panelActividadVersiones[number] | null): string {
    if (!version) return 'Sin cambios registrados';
    const nActs = Array.isArray(version.actividadesAfectadas)
      ? version.actividadesAfectadas.length
      : (version.controlProyectoIds?.length || 0);
    if ((version.alcance === 'proyecto' || this.panelModo === 'proyecto') && nActs > 1) {
      return `${nActs} actividades afectadas`;
    }
    if (!version.cambios?.length) {
      if (nActs === 1 && version.actividadesAfectadas?.[0]?.actividadNombre) {
        return String(version.actividadesAfectadas[0].actividadNombre);
      }
      return 'Sin cambios registrados';
    }
    const etiquetas = version.cambios.map((c) => c.etiqueta || c.campo).filter(Boolean);
    if (etiquetas.length <= 3) return etiquetas.join(', ');
    return `${etiquetas.slice(0, 3).join(', ')} +${etiquetas.length - 3}`;
  }

  cambiosVersionAgrupadosPorActividad(
    version: typeof this.panelActividadVersiones[number] | null
  ): Array<{
    actividadNombre: string;
    controlProyectoId?: number | null;
    cambios: typeof this.panelActividadVersiones[number]['cambios'];
  }> {
    if (!version) return [];

    // Preferir el desglose por actividad del backend (una tarjeta por actividad).
    if (Array.isArray(version.actividadesAfectadas) && version.actividadesAfectadas.length) {
      return version.actividadesAfectadas
        .map((a) => {
          const actId = Number(a.controlProyectoId || 0) || null;
          const cambios = Array.isArray(a.cambios) && a.cambios.length
            ? (a.cambios as any)
            : (version.cambios || []).filter((c) => Number(c.controlProyectoId || 0) === Number(actId || 0));
          return {
            controlProyectoId: actId,
            actividadNombre: String(a.actividadNombre || (actId ? `Actividad #${actId}` : 'Actividad')).trim()
              || (actId ? `Actividad #${actId}` : 'Actividad'),
            cambios
          };
        })
        .filter((g) => g.cambios.length > 0)
        .sort((a, b) => {
          const na = a.actividadNombre.localeCompare(b.actividadNombre, 'es', { sensitivity: 'base', numeric: true });
          if (na !== 0) return na;
          return Number(a.controlProyectoId || 0) - Number(b.controlProyectoId || 0);
        });
    }

    if (!version.cambios?.length) return [];

    // Fallback: agrupar por id de actividad (no por nombre, para no mezclar homónimos).
    const mapa = new Map<string, {
      actividadNombre: string;
      controlProyectoId?: number | null;
      cambios: typeof this.panelActividadVersiones[number]['cambios'];
    }>();
    for (const c of version.cambios) {
      const actId = Number(c.controlProyectoId || 0) || 0;
      const key = actId > 0 ? `id-${actId}` : `nom-${String(c.actividadNombre || version.actividadNombre || 'Actividad').trim()}`;
      if (!mapa.has(key)) {
        mapa.set(key, {
          controlProyectoId: actId || null,
          actividadNombre: String(
            c.actividadNombre || version.actividadNombre || (actId ? `Actividad #${actId}` : 'Actividad')
          ).trim() || 'Actividad',
          cambios: []
        });
      }
      mapa.get(key)!.cambios.push(c);
    }
    return Array.from(mapa.values()).sort((a, b) => {
      const na = a.actividadNombre.localeCompare(b.actividadNombre, 'es', { sensitivity: 'base', numeric: true });
      if (na !== 0) return na;
      return Number(a.controlProyectoId || 0) - Number(b.controlProyectoId || 0);
    });
  }

  autoAjustarTextareaObs(event: Event): void {
    const el = event?.target as HTMLTextAreaElement | null;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, 44)}px`;
  }

  private metaAdjuntosGrupo(grupo: GrupoGestionProyecto | null = this.grupoGestionSeleccionado): {
    folio?: string;
    nombreProyecto?: string;
    empresaNombre?: string;
    empresaId?: number | null;
    actividadId?: number | null;
    actividadNombre?: string | null;
  } | null {
    if (!grupo) return null;
    const base = grupo.actividades?.[0]?.proyecto;
    return {
      folio: grupo.folio || base?.folio || '',
      nombreProyecto: grupo.nombreProyecto || base?.nombreProyecto || '',
      empresaNombre: grupo.empresaNombre || base?.empresaNombre || '',
      empresaId: base?.empresaId ?? this.empresaSeleccionadaId
    };
  }

  private metaAdjuntosActividad(
    grupo: GrupoGestionProyecto | null,
    proyecto: ProyectoTableroItem | null | undefined
  ): {
    folio?: string;
    nombreProyecto?: string;
    empresaNombre?: string;
    empresaId?: number | null;
    actividadId?: number | null;
    actividadNombre?: string | null;
  } | null {
    const base = this.metaAdjuntosGrupo(grupo);
    if (!base || !proyecto) return base;
    const actividadId = Number(proyecto.id || 0);
    const actividadNombre = String(
      proyecto.actividadesAccion || proyecto.condicionRequerimiento || 'Actividad'
    ).trim();
    return {
      ...base,
      actividadId: Number.isInteger(actividadId) && actividadId > 0 ? actividadId : null,
      actividadNombre: actividadNombre || 'Actividad'
    };
  }

  private claveAdjuntosMeta(meta: {
    folio?: string;
    nombreProyecto?: string;
    empresaNombre?: string;
    empresaId?: number | null;
    actividadId?: number | null;
    actividadNombre?: string | null;
  }): string {
    return [
      meta.empresaId || 'sin-empresa',
      this.normalizar(meta.folio || ''),
      this.normalizar(meta.nombreProyecto || ''),
      meta.actividadId || this.normalizar(meta.actividadNombre || '') || 'sin-actividad'
    ].join('|');
  }

  private claveActividadAdjuntos(proyecto: ProyectoTableroItem | null | undefined): string {
    if (!proyecto) return '';
    const id = Number(proyecto.id || 0);
    if (Number.isInteger(id) && id > 0) return `id:${id}`;
    return `tmp:${this.normalizar(proyecto.actividadesAccion || proyecto.condicionRequerimiento || '')}`;
  }

  conteoAdjuntosActividad(proyecto: ProyectoTableroItem | null | undefined): number {
    const clave = this.claveActividadAdjuntos(proyecto);
    if (!clave) return 0;
    return Number(this.conteosAdjuntosActividad[clave] || 0);
  }

  cargandoAdjuntosActividad(proyecto: ProyectoTableroItem | null | undefined): boolean {
    const clave = this.claveActividadAdjuntos(proyecto);
    return !!(clave && this.cargandoConteoAdjuntos[clave]);
  }

  errorAdjuntosActividad(proyecto: ProyectoTableroItem | null | undefined): string {
    const clave = this.claveActividadAdjuntos(proyecto);
    return clave ? (this.erroresConteoAdjuntos[clave] || '') : '';
  }

  puedeAbrirRepositorioActividad(proyecto: ProyectoTableroItem | null | undefined): boolean {
    const id = Number(proyecto?.id || 0);
    return Number.isInteger(id) && id > 0;
  }

  tituloRepositorioActividad(proyecto: ProyectoTableroItem | null | undefined): string {
    if (!this.puedeAbrirRepositorioActividad(proyecto)) {
      return 'Guarda la actividad para abrir su repositorio de evidencias';
    }
    const n = this.conteoAdjuntosActividad(proyecto);
    return n === 1 ? '1 evidencia de esta actividad' : `${n} evidencias de esta actividad`;
  }

  cargarAdjuntosActividad(proyecto: ProyectoTableroItem, forzar = false): void {
    const grupo = this.grupoGestionSeleccionado;
    const meta = this.metaAdjuntosActividad(grupo, proyecto);
    if (!meta?.nombreProyecto && !meta?.folio) return;
    if (!meta.actividadId) return;
    const claveAct = this.claveActividadAdjuntos(proyecto);
    const clave = this.claveAdjuntosMeta(meta);
    if (!forzar && this.adjuntosClaveCargada === clave && !this.errorAdjuntos) {
      this.conteosAdjuntosActividad = {
        ...this.conteosAdjuntosActividad,
        [claveAct]: this.adjuntosProyecto.length
      };
      return;
    }
    if (!forzar && claveAct in this.conteosAdjuntosActividad && !this.cargandoConteoAdjuntos[claveAct]) {
      // Ya hay conteo; si el detalle está abierto, igual refresca listado solo si falta cache de archivos
      if (this.adjuntosClaveCargada === clave) return;
    }
    this.cargandoAdjuntos = true;
    this.cargandoConteoAdjuntos = { ...this.cargandoConteoAdjuntos, [claveAct]: true };
    this.errorAdjuntos = '';
    this.erroresConteoAdjuntos = { ...this.erroresConteoAdjuntos, [claveAct]: '' };
    this.backend.listarAdjuntosControlProyectos(meta)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.cargandoAdjuntos = false;
          this.cargandoConteoAdjuntos = { ...this.cargandoConteoAdjuntos, [claveAct]: false };
          if (!res?.success) {
            const msg = res?.message || 'No se pudieron cargar los adjuntos.';
            this.errorAdjuntos = msg;
            this.erroresConteoAdjuntos = { ...this.erroresConteoAdjuntos, [claveAct]: msg };
            this.adjuntosProyecto = [];
            return;
          }
          this.adjuntosClaveCargada = clave;
          this.adjuntosCarpetaId = res.carpetaId || null;
          this.adjuntosProyecto = Array.isArray(res.archivos) ? res.archivos : [];
          this.conteosAdjuntosActividad = {
            ...this.conteosAdjuntosActividad,
            [claveAct]: this.adjuntosProyecto.length
          };
        },
        error: (err) => {
          this.cargandoAdjuntos = false;
          this.cargandoConteoAdjuntos = { ...this.cargandoConteoAdjuntos, [claveAct]: false };
          const msg = err?.error?.message || 'No se pudieron cargar los adjuntos.';
          this.errorAdjuntos = msg;
          this.erroresConteoAdjuntos = { ...this.erroresConteoAdjuntos, [claveAct]: msg };
          this.adjuntosProyecto = [];
        }
      });
  }

  /** Precarga conteos de evidencias por actividad (badges) al abrir un proyecto. */
  private precargarConteosAdjuntosGrupo(): void {
    const grupo = this.grupoGestionSeleccionado;
    if (!grupo?.actividades?.length) return;
    const visibles = this.actividadesGestionPaginadas(grupo).slice(0, 12);
    for (const item of visibles) {
      const proyecto = item.proyecto;
      if (!this.puedeAbrirRepositorioActividad(proyecto)) continue;
      const claveAct = this.claveActividadAdjuntos(proyecto);
      if (claveAct in this.conteosAdjuntosActividad || this.cargandoConteoAdjuntos[claveAct]) continue;
      const meta = this.metaAdjuntosActividad(grupo, proyecto);
      if (!meta?.actividadId) continue;
      this.cargandoConteoAdjuntos = { ...this.cargandoConteoAdjuntos, [claveAct]: true };
      this.backend.listarAdjuntosControlProyectos(meta)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (res) => {
            this.cargandoConteoAdjuntos = { ...this.cargandoConteoAdjuntos, [claveAct]: false };
            const total = Array.isArray(res?.archivos) ? res.archivos.length : Number(res?.total || 0);
            this.conteosAdjuntosActividad = {
              ...this.conteosAdjuntosActividad,
              [claveAct]: total
            };
          },
          error: () => {
            this.cargandoConteoAdjuntos = { ...this.cargandoConteoAdjuntos, [claveAct]: false };
          }
        });
    }
  }

  cargarAdjuntosProyectoActual(forzar = false): void {
    const indice = this.gestionActividadExpandidaIndice;
    if (indice != null && this.proyectosGestion[indice]) {
      this.cargarAdjuntosActividad(this.proyectosGestion[indice], forzar);
      return;
    }
    const meta = this.metaAdjuntosGrupo();
    if (!meta?.nombreProyecto && !meta?.folio) return;
    const clave = this.claveAdjuntosMeta(meta);
    if (!forzar && this.adjuntosClaveCargada === clave && !this.errorAdjuntos) return;
    this.cargandoAdjuntos = true;
    this.errorAdjuntos = '';
    this.backend.listarAdjuntosControlProyectos(meta)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.cargandoAdjuntos = false;
          if (!res?.success) {
            this.errorAdjuntos = res?.message || 'No se pudieron cargar los adjuntos.';
            this.adjuntosProyecto = [];
            return;
          }
          this.adjuntosClaveCargada = clave;
          this.adjuntosCarpetaId = res.carpetaId || null;
          this.adjuntosProyecto = Array.isArray(res.archivos) ? res.archivos : [];
        },
        error: (err) => {
          this.cargandoAdjuntos = false;
          this.errorAdjuntos = err?.error?.message || 'No se pudieron cargar los adjuntos.';
          this.adjuntosProyecto = [];
        }
      });
  }

  onSeleccionarArchivoAdjunto(event: Event, indiceFila?: number): void {
    const input = event.target as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;
    if (this.esConsultaEmpresa) {
      this.avisarAdjunto('error', 'Sin permiso', 'No puedes adjuntar archivos en modo consulta.');
      return;
    }
    if (this.subiendoAdjunto) {
      this.avisarAdjunto('info', 'Espera', 'Ya hay una subida en curso.');
      return;
    }
    if (Number.isInteger(indiceFila) && (indiceFila as number) >= 0) {
      this.gestionActividadExpandidaIndice = indiceFila as number;
      this.gestionActividadFijada = true;
    }
    const proyectoActivo = this.gestionActividadExpandidaIndice != null
      ? this.proyectosGestion[this.gestionActividadExpandidaIndice]
      : null;
    const meta = this.metaAdjuntosActividad(this.grupoGestionSeleccionado, proyectoActivo)
      || this.metaAdjuntosGrupo();
    if (!meta?.nombreProyecto && !meta?.folio) {
      this.errorAdjuntos = 'No se identificó el proyecto para adjuntar.';
      this.avisarAdjunto('error', 'No se pudo adjuntar', this.errorAdjuntos);
      return;
    }
    this.subiendoAdjunto = true;
    this.errorAdjuntos = '';
    this.exitoAdjuntos = '';
    this.nombreAdjuntoEnCurso = file.name;
    Swal.fire({
      title: 'Subiendo archivo…',
      text: file.name,
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: () => Swal.showLoading()
    });
    this.backend.subirAdjuntoControlProyectos(meta, file)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.subiendoAdjunto = false;
          this.nombreAdjuntoEnCurso = '';
          Swal.close();
          if (!res?.success) {
            this.errorAdjuntos = res?.message || 'No se pudo subir el archivo.';
            this.avisarAdjunto('error', 'Error al subir', this.errorAdjuntos);
            return;
          }
          if (res.archivo?.id) {
            this.adjuntosProyecto = [res.archivo, ...this.adjuntosProyecto.filter((a) => a.id !== res.archivo.id)];
            this.adjuntosCarpetaId = res.carpetaId || this.adjuntosCarpetaId;
            this.adjuntosClaveCargada = this.claveAdjuntosMeta(meta);
            if (proyectoActivo) {
              const claveAct = this.claveActividadAdjuntos(proyectoActivo);
              this.conteosAdjuntosActividad = {
                ...this.conteosAdjuntosActividad,
                [claveAct]: this.adjuntosProyecto.length
              };
            }
          } else {
            this.cargarAdjuntosProyectoActual(true);
          }
          const ok = res.message || `Se adjuntó “${res.archivo?.nombre || file.name}”.`;
          this.marcarExitoAdjuntos(ok);
          this.avisarAdjunto('success', 'Archivo adjunto', ok);
        },
        error: (err) => {
          this.subiendoAdjunto = false;
          this.nombreAdjuntoEnCurso = '';
          Swal.close();
          this.errorAdjuntos = err?.error?.message
            || (err?.status === 0 ? 'Sin respuesta del servidor. Revisa que el backend esté activo.' : null)
            || 'No se pudo subir el archivo.';
          this.avisarAdjunto('error', 'Error al subir', this.errorAdjuntos);
        }
      });
  }

  private marcarExitoAdjuntos(mensaje: string): void {
    this.exitoAdjuntos = mensaje;
    if (this.exitoAdjuntosTimer) {
      clearTimeout(this.exitoAdjuntosTimer);
    }
    this.exitoAdjuntosTimer = setTimeout(() => {
      this.exitoAdjuntos = '';
      this.exitoAdjuntosTimer = null;
    }, 5000);
  }

  private avisarAdjunto(
    icon: 'success' | 'error' | 'info' | 'warning',
    title: string,
    text?: string
  ): void {
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon,
      title,
      text: text || undefined,
      showConfirmButton: false,
      timer: icon === 'error' ? 4800 : 2800,
      timerProgressBar: true
    });
  }

  abrirRepositorioProyecto(grupo: GrupoGestionProyecto | null = this.grupoGestionSeleccionado): void {
    const meta = this.metaAdjuntosGrupo(grupo);
    if (!meta?.nombreProyecto && !meta?.folio) {
      this.avisarAdjunto('error', 'Sin proyecto', 'No se pudo identificar el proyecto.');
      return;
    }
    this.router.navigate(['/control-proyectos/repositorio'], {
      queryParams: {
        empresaId: meta.empresaId || undefined,
        empresaNombre: meta.empresaNombre || undefined,
        folio: meta.folio || undefined,
        nombreProyecto: meta.nombreProyecto || undefined
      }
    });
  }

  abrirRepositorioActividad(
    event: Event,
    grupo: GrupoGestionProyecto | null,
    proyecto: ProyectoTableroItem
  ): void {
    event.stopPropagation();
    if (!this.puedeAbrirRepositorioActividad(proyecto)) {
      this.avisarAdjunto(
        'info',
        'Actividad sin guardar',
        'Guarda la actividad primero para abrir su repositorio de evidencias.'
      );
      return;
    }
    const meta = this.metaAdjuntosActividad(grupo || this.grupoGestionSeleccionado, proyecto);
    if (!meta?.nombreProyecto && !meta?.folio) {
      this.avisarAdjunto('error', 'Sin proyecto', 'No se pudo identificar el proyecto.');
      return;
    }
    this.router.navigate(['/control-proyectos/repositorio'], {
      queryParams: {
        empresaId: meta.empresaId || undefined,
        empresaNombre: meta.empresaNombre || undefined,
        folio: meta.folio || undefined,
        nombreProyecto: meta.nombreProyecto || undefined,
        actividadId: meta.actividadId || undefined,
        actividadNombre: meta.actividadNombre || undefined
      }
    });
  }

  eliminarArchivoAdjunto(archivo: { id: string; nombre?: string }): void {
    if (this.esConsultaEmpresa || !archivo?.id) return;
    const proyectoActivo = this.gestionActividadExpandidaIndice != null
      ? this.proyectosGestion[this.gestionActividadExpandidaIndice]
      : null;
    const meta = this.metaAdjuntosActividad(this.grupoGestionSeleccionado, proyectoActivo)
      || this.metaAdjuntosGrupo();
    if (!meta) {
      this.avisarAdjunto('error', 'No se pudo eliminar', 'Falta información del proyecto.');
      return;
    }
    this.errorAdjuntos = '';
    this.backend.eliminarAdjuntoControlProyectos({ ...meta, fileId: archivo.id })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          if (!res?.success) {
            this.errorAdjuntos = res?.message || 'No se pudo eliminar el archivo.';
            this.avisarAdjunto('error', 'Error al eliminar', this.errorAdjuntos);
            return;
          }
          this.adjuntosProyecto = this.adjuntosProyecto.filter((a) => a.id !== archivo.id);
          if (proyectoActivo) {
            const claveAct = this.claveActividadAdjuntos(proyectoActivo);
            this.conteosAdjuntosActividad = {
              ...this.conteosAdjuntosActividad,
              [claveAct]: this.adjuntosProyecto.length
            };
          }
          this.marcarExitoAdjuntos(`Se eliminó “${archivo.nombre || 'el archivo'}”.`);
          this.avisarAdjunto('success', 'Archivo eliminado', archivo.nombre || undefined);
        },
        error: (err) => {
          this.errorAdjuntos = err?.error?.message || 'No se pudo eliminar el archivo.';
          this.avisarAdjunto('error', 'Error al eliminar', this.errorAdjuntos);
        }
      });
  }

  abrirVistaPreviaAdjunto(archivo: { id: string; nombre?: string; mimeType?: string }): void {
    if (!archivo?.id) return;
    const nombre = String(archivo.nombre || 'Archivo adjunto');
    const mime = String(archivo.mimeType || '').toLowerCase();
    let tipoHint: 'pdf' | 'imagen' | 'office' | 'otro' = 'otro';
    if (mime.includes('pdf') || /\.pdf$/i.test(nombre)) tipoHint = 'pdf';
    else if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(nombre)) tipoHint = 'imagen';
    else if (
      mime.includes('sheet') || mime.includes('excel') || mime.includes('word')
      || mime.includes('presentation') || mime.includes('msword')
      || /\.(xlsx?|docx?|pptx?)$/i.test(nombre)
    ) {
      tipoHint = 'office';
    }
    this.documentPreview.abrir({
      nombre,
      archivo_nombre: nombre,
      archivo_url: archivo.id,
      etiqueta: 'Archivo adjunto · Control de proyectos',
      tipoHint
    });
  }

  iconoMimeAdjunto(archivo: { nombre?: string; mimeType?: string }): string {
    const nombre = String(archivo?.nombre || '');
    const mime = String(archivo?.mimeType || '').toLowerCase();
    if (mime.includes('pdf') || /\.pdf$/i.test(nombre)) return 'fa-file-pdf';
    if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(nombre)) return 'fa-file-image';
    if (mime.includes('sheet') || mime.includes('excel') || /\.xlsx?$/i.test(nombre)) return 'fa-file-excel';
    if (mime.includes('word') || /\.docx?$/i.test(nombre)) return 'fa-file-word';
    if (mime.includes('presentation') || /\.pptx?$/i.test(nombre)) return 'fa-file-powerpoint';
    return 'fa-file';
  }

  statsGrupoGestion(grupo: GrupoGestionProyecto): {
    total: number;
    concluidas: number;
    vencidas: number;
    avance: number;
  } {
    const actividades = grupo?.actividades || [];
    const total = actividades.length;
    let concluidas = 0;
    let vencidas = 0;
    let sumaAvance = 0;
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    for (const { proyecto } of actividades) {
      const avance = this.avancePorEstatusActividad(proyecto.estatus);
      sumaAvance += avance;
      const est = this.normalizar(proyecto.estatus || '');
      if (est === 'concluido') {
        concluidas += 1;
        continue;
      }
      const fecha = this.parsearFechaIso(proyecto.fechaCompromiso);
      if (fecha) {
        const f = new Date(fecha);
        f.setHours(0, 0, 0, 0);
        if (f.getTime() < hoy.getTime()) vencidas += 1;
      }
    }

    return {
      total,
      concluidas,
      vencidas,
      avance: total ? Math.round(sumaAvance / total) : 0
    };
  }

  private ordenFechaVencimientoAsc(proyecto: ProyectoTableroItem): number {
    const fecha = this.parsearFechaIso(proyecto.fechaCompromiso);
    if (!fecha) return Number.MAX_SAFE_INTEGER;
    return fecha.getTime();
  }

  numeroActividadGestion(
    grupo: GrupoGestionProyecto | null,
    item: { proyecto: ProyectoTableroItem; indice: number }
  ): number {
    if (!grupo?.actividades?.length) return 1;
    const pos = grupo.actividades.findIndex((a) => a.indice === item.indice);
    return pos >= 0 ? pos + 1 : 1;
  }

  resumenGrupoGestion(grupo: GrupoGestionProyecto): {
    responsable: string;
    fechaCompromiso: string;
    prioridad: string;
    estatus: string;
    avance: number;
  } {
    const base = grupo?.actividades?.[0]?.proyecto;
    const stats = this.statsGrupoGestion(grupo);
    return {
      responsable: this.responsablePrincipal(base) || 'Sin responsable',
      fechaCompromiso: this.fechaCompromisoProyectoGestion(grupo),
      prioridad: base?.prioridad || '',
      estatus: this.estatusAgregadoActividades(grupo),
      avance: stats.avance
    };
  }

  /** Vencimiento del proyecto: la fecha más lejana entre actividades, no la de la primera fila. */
  fechaCompromisoProyectoGestion(grupo: GrupoGestionProyecto | null | undefined): string {
    let mejor = '';
    for (const { proyecto } of grupo?.actividades || []) {
      const iso = this.fechaInputGestion(proyecto?.fechaCompromiso);
      if (!iso) continue;
      if (!mejor || iso > mejor) mejor = iso;
    }
    return mejor;
  }

  /** El porcentaje de una actividad sale solo de su estatus. */
  private avancePorEstatusActividad(estatus: string | null | undefined): number {
    const n = this.normalizar(estatus || '');
    if (n === 'concluido') return 100;
    if (n === 'en revision' || n === 'en revisión') return 75;
    if (n === 'en proceso') return 50;
    return 0;
  }

  /** Estatus del proyecto según todas sus actividades, no solo la primera. */
  private estatusAgregadoActividades(grupo: GrupoGestionProyecto): string {
    const estados = (grupo?.actividades || []).map(({ proyecto }) => this.normalizar(proyecto.estatus || ''));
    if (!estados.length) return 'No iniciado';
    if (estados.every((e) => e === 'concluido')) return 'Concluido';
    if (estados.some((e) => e === 'en revision' || e === 'en revisión')) return 'En revisión';
    if (estados.some((e) => e === 'en proceso' || e === 'concluido')) return 'En proceso';
    return 'No iniciado';
  }

  /** Fecha de inicio del proyecto (la más temprana entre actividades / createdAt / folio). */
  fechaInicioProyectoGestion(grupo: GrupoGestionProyecto | null | undefined): string {
    const actividades = grupo?.actividades || [];
    let mejor: Date | null = null;
    for (const { proyecto } of actividades) {
      const candidata = this.parsearFechaIso(proyecto.fechaInicio)
        || this.parsearFechaFolio(proyecto.folio)
        || this.parsearFechaIso(proyecto.createdAt);
      if (!candidata) continue;
      if (!mejor || candidata.getTime() < mejor.getTime()) {
        mejor = candidata;
      }
    }
    if (!mejor) return '';
    const y = mejor.getFullYear();
    const m = String(mejor.getMonth() + 1).padStart(2, '0');
    const d = String(mejor.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  etiquetaFechaInicioProyectoGestion(grupo: GrupoGestionProyecto | null | undefined): string {
    const iso = this.fechaInicioProyectoGestion(grupo);
    return iso ? this.formatearFechaProyecto(iso) : '—';
  }

  /** Tiempo transcurrido desde el inicio del proyecto hasta hoy. */
  tiempoGestionadoProyecto(grupo: GrupoGestionProyecto | null | undefined): string {
    const iso = this.fechaInicioProyectoGestion(grupo);
    const inicio = this.parsearFechaIso(iso);
    if (!inicio) return 'Sin inicio';
    const hoy = this.inicioDia(new Date());
    const dias = Math.max(0, Math.round((hoy.getTime() - inicio.getTime()) / 86400000));
    if (dias === 0) return 'Hoy';
    if (dias === 1) return '1 día';
    if (dias < 30) return `${dias} días`;
    const meses = Math.floor(dias / 30);
    const resto = dias % 30;
    if (meses < 12) {
      if (resto === 0) return `${meses} mes${meses === 1 ? '' : 'es'}`;
      return `${meses} mes${meses === 1 ? '' : 'es'} y ${resto} día${resto === 1 ? '' : 's'}`;
    }
    const anios = Math.floor(dias / 365);
    const mesesRestantes = Math.floor((dias % 365) / 30);
    if (mesesRestantes === 0) return `${anios} año${anios === 1 ? '' : 's'}`;
    return `${anios} año${anios === 1 ? '' : 's'} y ${mesesRestantes} mes${mesesRestantes === 1 ? '' : 'es'}`;
  }

  iconoPrioridadGestion(prioridad: string): string {
    return this.prioridadIcono(prioridad);
  }

  iconoEstatusGestion(estatus: string): string {
    const n = this.normalizar(estatus);
    if (n === 'concluido') return 'fa-check-circle';
    if (n === 'en revision' || n === 'en revisión') return 'fa-search';
    if (n === 'en proceso') return 'fa-play-circle';
    return 'fa-circle';
  }

  etiquetaEstatusActividadGestion(estatus: string): string {
    const found = this.opcionesEstatusActividadGestion.find(
      (es) => this.normalizar(es.value) === this.normalizar(estatus)
    );
    return found?.label || estatus || 'No iniciado';
  }

  toneEstatusActividadGestion(estatus: string): string {
    const found = this.opcionesEstatusActividadGestion.find(
      (es) => this.normalizar(es.value) === this.normalizar(estatus)
    );
    return found?.tone || 'todo';
  }

  /**
   * Indicador de proximidad a vencimiento:
   * crítico ≤5, urgente ≤15, próximo ≤30, en plazo >30.
   */
  indicadorVencimientoActividad(proyecto: ProyectoTableroItem): {
    key: 'critico' | 'urgente' | 'proximo' | 'plazo' | 'sin-fecha';
    label: string;
    icono: string;
    dias: number | null;
    titulo: string;
  } {
    const fecha = this.parsearFechaIso(proyecto?.fechaCompromiso);
    if (!fecha) {
      return {
        key: 'sin-fecha',
        label: 'Sin fecha',
        icono: 'fa-calendar-times',
        dias: null,
        titulo: 'Sin fecha de compromiso'
      };
    }
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const f = new Date(fecha);
    f.setHours(0, 0, 0, 0);
    const dias = Math.round((f.getTime() - hoy.getTime()) / 86400000);
    const est = this.normalizar(proyecto?.estatus || '');
    if (est === 'concluido') {
      return {
        key: 'plazo',
        label: 'Cerrada',
        icono: 'fa-check-circle',
        dias,
        titulo: dias < 0
          ? `Cerrada · venció hace ${Math.abs(dias)} día(s)`
          : `Cerrada · ${dias} día(s) respecto a la fecha`
      };
    }
    if (dias < 0) {
      return {
        key: 'critico',
        label: 'Vencida',
        icono: 'fa-exclamation-circle',
        dias,
        titulo: `Vencida · hace ${Math.abs(dias)} día(s)`
      };
    }
    if (dias <= 5) {
      return {
        key: 'critico',
        label: 'Crítico',
        icono: 'fa-exclamation-circle',
        dias,
        titulo: `Crítico · ${dias} día(s) restantes`
      };
    }
    if (dias <= 15) {
      return {
        key: 'urgente',
        label: 'Urgente',
        icono: 'fa-exclamation-triangle',
        dias,
        titulo: `Urgente · ${dias} día(s) restantes`
      };
    }
    if (dias <= 30) {
      return {
        key: 'proximo',
        label: 'Próximo',
        icono: 'fa-clock',
        dias,
        titulo: `Próximo · ${dias} día(s) restantes`
      };
    }
    return {
      key: 'plazo',
      label: 'En plazo',
      icono: 'fa-check-circle',
      dias,
      titulo: `En plazo · ${dias} día(s) restantes`
    };
  }

  private claveGrupoGestion(
    proyecto: Pick<ProyectoTableroItem, 'empresaId' | 'folio' | 'nombreProyecto'>,
    indice = 0
  ): string {
    return `${proyecto.empresaId || 'sin-empresa'}|${this.normalizar(proyecto.folio || proyecto.nombreProyecto || `idx-${indice}`)}`;
  }

  private prepararRevisionCambioDesdeQuery(params: { get(name: string): string | null }): void {
    const folio = (params.get('cambioFolio') || '').trim();
    const proyecto = (params.get('cambioProyecto') || '').trim();
    if (!folio && !proyecto) return;
    const cambioId = Number(params.get('cambioId') || 0);
    const empresaId = Number(params.get('cambioEmpresaId') || 0);
    this.folioQueryPendiente = folio || proyecto;
    this.cambioModoQuery = params.get('cambioModo') === 'llenar' ? 'llenar' : 'resumen';
    this.cambioRevisionPendiente = {
      cambioId: Number.isInteger(cambioId) && cambioId > 0 ? cambioId : 0,
      empresaId: Number.isInteger(empresaId) && empresaId > 0 ? empresaId : 0
    };
    this.vistaActiva = 'gestion';
    if (this.cambioRevisionPendiente.empresaId
      && this.cambioRevisionPendiente.empresaId !== Number(this.empresaSeleccionadaId || 0)) {
      this.empresaSeleccionadaId = this.cambioRevisionPendiente.empresaId;
      this.cargarDashboard();
    }
  }

  private abrirProyectoDesdeQuery(): void {
    const folio = this.normalizar(this.folioQueryPendiente);
    if (!folio || !this.gestionAgrupadaLista.length) return;
    if (this.cambioModoQuery === 'llenar' && !this.pedidosListos) return;
    const empresa = this.normalizar(this.empresaQueryPendiente);
    const revision = this.cambioRevisionPendiente;
    const porFolio = this.gestionAgrupadaLista.filter((g) => this.normalizar(g.folio) === folio);
    const grupo = (revision?.empresaId
      ? porFolio.find((g) => Number(g.empresaId) === revision.empresaId)
      : undefined)
      || (empresa
        ? porFolio.find((g) => this.normalizar(g.empresaNombre) === empresa)
        : undefined)
      || porFolio[0]
      || this.gestionAgrupadaLista.find((g) => this.normalizar(g.nombreProyecto) === folio);
    this.folioQueryPendiente = '';
    this.empresaQueryPendiente = '';
    this.cambioRevisionPendiente = null;
    if (!grupo) return;
    this.seleccionarProyectoGestion(grupo.clave);
    const llenar = this.cambioModoQuery === 'llenar';
    this.abrirCambiosProyecto(grupo, undefined, {
      vista: llenar ? 'editor' : 'resumen',
      cambioId: llenar ? 0 : revision?.cambioId
    });
    this.cambioModoQuery = 'resumen';
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        vista: null,
        folio: null,
        empresa: null,
        cambioFolio: null,
        cambioEmpresaId: null,
        cambioProyecto: null,
        cambioModo: null,
        cambioId: null
      },
      queryParamsHandling: 'merge',
      replaceUrl: true
    });
  }

  private asegurarSeleccionProyectoGestion(): void {
    if (!this.gestionAgrupadaLista.length) {
      this.gestionProyectoSeleccionadoClave = null;
      this.gestionNivelVista = 'proyectos';
      return;
    }
    const existe = this.gestionAgrupadaLista.some((g) => g.clave === this.gestionProyectoSeleccionadoClave);
    if (!existe) {
      this.gestionProyectoSeleccionadoClave = null;
      this.gestionNivelVista = 'proyectos';
    }
    if (this.esConsultaEmpresa && this.tieneUnSoloProyectoGestion && !this.busquedaGestion) {
      const unico = this.gestionAgrupadaLista[0];
      if (unico && this.gestionProyectoSeleccionadoClave !== unico.clave) {
        this.seleccionarProyectoGestion(unico.clave);
      } else if (unico) {
        this.gestionNivelVista = 'actividades';
      }
    }
  }

  private reconstruirBacklogAgrupado(): void {
    const grupos = new Map<string, GrupoProyectoBacklog>();
    for (const actividad of this.proyectosBacklogFiltrados) {
      const clave = `${actividad.empresaId || 'sin-empresa'}|${this.normalizar(actividad.folio || actividad.nombreProyecto || 'sin-proyecto')}`;
      if (!grupos.has(clave)) {
        grupos.set(clave, {
          clave,
          folio: actividad.folio || '',
          nombreProyecto: actividad.nombreProyecto || 'Proyecto sin nombre',
          prioridad: actividad.prioridad || '',
          actividades: []
        });
      }
      grupos.get(clave)!.actividades.push(actividad);
    }

    for (const grupo of grupos.values()) {
      grupo.actividades.sort((a, b) => this.ordenFechaCompromiso(a) - this.ordenFechaCompromiso(b));
    }

    this.backlogAgrupadoLista = Array.from(grupos.values());
  }

  onBusquedaGestionChange(): void {
    this.reconstruirGestionVista();
  }

  /** Responsables principales de los proyectos cargados en Gestión (para el filtro lateral). */
  get responsablesGestionFiltroDisponibles(): string[] {
    const map = new Map<string, string>();
    for (const p of this.proyectosGestion) {
      const principal = this.responsablePrincipal(p);
      const key = this.normalizar(principal);
      if (!key || key === 'sin asignar') continue;
      if (!map.has(key)) map.set(key, principal);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'es'));
  }

  seleccionarFiltroResponsableGestion(responsable: string): void {
    this.filtroResponsableGestion = this.filtroResponsableGestion === responsable ? '' : responsable;
    this.reconstruirGestionVista();
  }

  limpiarFiltroResponsableGestion(): void {
    if (!this.filtroResponsableGestion) return;
    this.filtroResponsableGestion = '';
    this.reconstruirGestionVista();
  }

  onBusquedaBacklogChange(): void {
    this.reconstruirBacklogAgrupado();
  }

  trackByGrupoGestion(_index: number, grupo: GrupoGestionProyecto): string {
    return grupo.clave;
  }

  trackByGestionActividad(_index: number, item: { proyecto: ProyectoTableroItem; indice: number }): string {
    return `${item.indice}-${item.proyecto.id || item.proyecto.folio || _index}`;
  }

  trackByGrupoBacklog(_index: number, grupo: GrupoProyectoBacklog): string {
    return grupo.clave;
  }

  claveActividadBacklog(actividad: ProyectoTableroItem): string {
    return `${actividad.id || actividad.folio || 'p'}-${actividad.item || ''}-${this.normalizar(actividad.actividadesAccion || actividad.condicionRequerimiento || '')}`;
  }

  toggleBacklogMenu(event: Event, actividad: ProyectoTableroItem): void {
    event.stopPropagation();
    const clave = this.claveActividadBacklog(actividad);
    this.backlogMenuAbiertoClave = this.backlogMenuAbiertoClave === clave ? null : clave;
  }

  backlogMenuVisible(actividad: ProyectoTableroItem): boolean {
    return this.backlogMenuAbiertoClave === this.claveActividadBacklog(actividad);
  }

  puedeEditarEstatusBacklog(actividad: ProyectoTableroItem): boolean {
    return this.puedeEditarActividadGestion(actividad);
  }

  /** Administradores y root tienen permiso universal (todas las empresas / eliminados). */
  get tienePermisoUniversalGestion(): boolean {
    return this.auth.esAdministradorOSuperior();
  }

  /** ID del trabajador/usuario logueado (método infalible de ownership). */
  private idPerfilGestion(): number | null {
    const id = Number(this.auth.getUsuarioId() || 0);
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  /** Nombre normalizado del perfil actual (vacío si no es usable). */
  private nombrePerfilNormalizado(): string {
    const yo = this.normalizar(this.nombrePerfilGestion);
    if (!yo || yo === 'usuario') return '';
    return yo;
  }

  private perfilNombreApellido(): { nombre: string; apellido: string; completo: string } {
    const u = this.auth.usuarioActualValue;
    const nombre = this.normalizar(String(u?.nombre || ''));
    const apellido = this.normalizar(String(u?.apellido_paterno || u?.apellido || ''));
    const completo = this.nombrePerfilNormalizado();
    return { nombre, apellido, completo };
  }

  /**
   * ¿El usuario actual figura como responsable/autor de esta actividad?
   * Prioridad: 1) ID trabajador, 2) nombre + apellido, 3) nombre completo exacto.
   */
  private usuarioEsResponsableDe(
    proyecto: { responsable?: string; responsableUsuarioIds?: number[] } | null | undefined
  ): boolean {
    if (!proyecto) return false;

    const miId = this.idPerfilGestion();
    const ids = this.parseResponsableUsuarioIds(proyecto.responsableUsuarioIds);
    if (miId && ids.includes(miId)) return true;

    const lista = this.parseResponsables(proyecto.responsable);
    if (!lista.length) return false;

    const perfil = this.perfilNombreApellido();
    if (!perfil.completo) return false;

    for (const responsable of lista) {
      if (this.coincideResponsableConPerfil(responsable, perfil, miId)) return true;
    }
    return false;
  }

  /** Dueño/autor del proyecto (responsable de cabecera o de alguna actividad). */
  esDuenoProyectoGestion(grupo: GrupoGestionProyecto | null | undefined): boolean {
    if (this.tienePermisoUniversalGestion) return true;
    if (this.auth.esUsuarioEmpresa()) return false;
    if (!grupo?.actividades?.length) return false;
    return grupo.actividades.some(({ proyecto }) => this.usuarioEsResponsableDe(proyecto));
  }

  /**
   * Cualquier perfil interno puede editar actividades. Empresa queda en consulta.
   */
  puedeEditarActividadGestion(
    _actividad?: ProyectoTableroItem | null,
    _grupo?: GrupoGestionProyecto | null
  ): boolean {
    return !this.auth.esUsuarioEmpresa();
  }

  /** Cualquier perfil interno puede editar el proyecto y agregar actividades. */
  puedeEditarProyectoGestion(_grupo?: GrupoGestionProyecto | null): boolean {
    return !this.auth.esUsuarioEmpresa();
  }

  /**
   * Cualquier perfil interno puede desactivar actividades.
   * La última actividad del proyecto solo la quita un administrador: eso eliminaría el proyecto.
   */
  puedeEliminarActividadGestion(actividad: ProyectoTableroItem | null | undefined): boolean {
    if (this.auth.esUsuarioEmpresa()) return false;
    if (!actividad) return false;
    if (!actividad.id) return true;
    if (this.puedeDesactivarProyectoGestion) return true;
    return this.actividadesPersistidasDelProyecto(actividad) > 1;
  }

  /** Actividades ya guardadas que pertenecen al mismo proyecto. */
  private actividadesPersistidasDelProyecto(actividad: ProyectoTableroItem): number {
    const clave = this.claveGrupoGestion(actividad);
    return this.proyectosGestion.filter((proyecto, indice) =>
      !!proyecto.id && this.claveGrupoGestion(proyecto, indice) === clave
    ).length;
  }

  /** Solo Super Administrador (root) puede ver/restaurar eliminados. */
  get esSuperAdministrador(): boolean {
    return this.auth.esRoot();
  }

  /** Solo administrador o root pueden desactivar el proyecto completo. */
  get puedeDesactivarProyectoGestion(): boolean {
    return this.auth.esAdministradorOSuperior();
  }

  /** Perfil empresa: solo consulta Gestión (actividades + cronograma), sin editar. */
  get esConsultaEmpresa(): boolean {
    return this.auth.esUsuarioEmpresa();
  }

  /** Control de cambios del proyecto: administradores, instructores y root. */
  get puedeUsarCambiosProyecto(): boolean {
    return this.auth.tieneAlgunRol(['root', 'administrador', 'instructor']);
  }

  get puedePedirCambioProyecto(): boolean {
    const username = String(this.auth.getUsername() || '').toLowerCase().trim();
    return this.esSuperAdministrador || username === 'marisol12' || username === 'root';
  }

  puedeAbrirCambiosGrupo(grupo: GrupoGestionProyecto | null | undefined): boolean {
    if (!grupo) return false;
    return !!this.pedidoPendienteDe(grupo) || this.puedeUsarCambiosProyecto;
  }

  pedidoPendienteDe(grupo: { empresaId?: number | null; folio?: string; nombreProyecto?: string } | null | undefined): PedidoCambioPendiente | null {
    if (!grupo) return null;
    const clave = this.claveGrupoGestion(grupo as ProyectoTableroItem);
    return this.pedidosMios.find((pedido) => this.claveGrupoGestion({
      empresaId: pedido.empresaId,
      folio: pedido.folio,
      nombreProyecto: pedido.nombreProyecto
    } as ProyectoTableroItem) === clave) || null;
  }

  private enfocarPedidoEnModalAbierto(): void {
    if (!this.cambiosProyectoAbierto || !this.cambiosProyectoMeta || this.pedidoEnEdicion) return;
    const pedido = this.pedidoPendienteDe(this.cambiosProyectoMeta);
    if (!pedido) return;
    this.pedidoEnEdicion = pedido;
    this.pedidoNotaAviso = pedido.nota || '';
    this.cambiosProyectoSoloLectura = false;
    this.cambiosProyectoVista = 'editor';
    if (!this.cambiosProyectoFilas.some((fila) => !fila.id)) {
      this.cambiosProyectoFilas = [...this.cambiosProyectoFilas, this.filaCambioVacia()];
    }
    this.enfocarBorradorPedido();
  }

  private enfocarBorradorPedido(): void {
    if (!this.pedidoEnEdicion) return;
    const vacio = this.cambiosProyectoFilas.findIndex((fila) => !fila.id);
    if (vacio >= 0) {
      this.cambiosProyectoActivo = vacio;
      this.ubicarPaginaCambios(vacio);
    }
    this.cambiosProyectoVista = 'editor';
  }

  private cargarPedidosMios(alTerminar?: () => void): void {
    this.backend.listarPedidosCambioMios()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          const lista = Array.isArray(res?.pedidos) ? res.pedidos : [];
          this.pedidosMios = lista.map((pedido: any) => ({
            id: Number(pedido?.id) || 0,
            empresaId: pedido?.empresaId == null ? null : Number(pedido.empresaId),
            folio: String(pedido?.folio || ''),
            nombreProyecto: String(pedido?.nombreProyecto || ''),
            nota: String(pedido?.nota || ''),
            solicitadoPor: String(pedido?.solicitadoPor || '')
          })).filter((pedido: PedidoCambioPendiente) => pedido.id > 0);
          this.pedidosListos = true;
          this.enfocarPedidoEnModalAbierto();
          if (this.folioQueryPendiente && this.gestionAgrupadaLista.length) {
            this.abrirProyectoDesdeQuery();
          }
          alTerminar?.();
        },
        error: () => {
          this.pedidosListos = true;
          if (this.folioQueryPendiente && this.gestionAgrupadaLista.length) {
            this.abrirProyectoDesdeQuery();
          }
          alTerminar?.();
        }
      });
  }

  abrirPedidoCambio(): void {
    if (!this.puedePedirCambioProyecto) return;
    this.pedidoDialogoAbierto = true;
    this.pedidoError = '';
    this.pedidoNota = '';
    this.pedidoProyectos = [];
    this.pedidoProyectoIndice = -1;
    this.pedidoEncargados = [];
    this.pedidoDestinoIds = [];
    this.pedidoEmpresaId = this.empresaSeleccionadaId;
    if (this.pedidoEmpresaId) this.cargarProyectosPedido();
  }

  cerrarPedidoCambio(): void {
    if (this.pedidoEnviando) return;
    this.pedidoDialogoAbierto = false;
  }

  cambiarEmpresaPedido(valor: string): void {
    const id = Number(valor);
    this.pedidoEmpresaId = Number.isInteger(id) && id > 0 ? id : null;
    this.pedidoProyectos = [];
    this.pedidoProyectoIndice = -1;
    this.pedidoEncargados = [];
    this.pedidoDestinoIds = [];
    this.pedidoError = '';
    if (this.pedidoEmpresaId) this.cargarProyectosPedido();
  }

  private cargarProyectosPedido(): void {
    if (!this.pedidoEmpresaId) return;
    this.pedidoCargando = true;
    this.pedidoError = '';
    this.backend.listarProyectosPedidoCambio(this.pedidoEmpresaId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.pedidoCargando = false;
          const lista = Array.isArray(res?.proyectos) ? res.proyectos : [];
          this.pedidoProyectos = lista.map((proyecto: any) => ({
            empresaId: proyecto?.empresaId == null ? null : Number(proyecto.empresaId),
            folio: String(proyecto?.folio || ''),
            nombreProyecto: String(proyecto?.nombreProyecto || '')
          }));
        },
        error: (err) => {
          this.pedidoCargando = false;
          this.pedidoError = err?.error?.message || 'No se pudieron cargar los proyectos.';
        }
      });
  }

  cambiarProyectoPedido(valor: string): void {
    const indice = Number(valor);
    this.pedidoProyectoIndice = Number.isInteger(indice) && indice >= 0 ? indice : -1;
    this.pedidoEncargados = [];
    this.pedidoDestinoIds = [];
    this.pedidoError = '';
    const proyecto = this.pedidoProyectos[this.pedidoProyectoIndice];
    if (!proyecto) return;
    this.pedidoCargando = true;
    this.backend.listarEncargadosPedidoCambio(proyecto)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.pedidoCargando = false;
          const lista = Array.isArray(res?.encargados) ? res.encargados : [];
          this.pedidoEncargados = lista.map((item: any) => ({
            usuarioId: Number(item?.usuarioId) || 0,
            username: String(item?.username || ''),
            nombre: String(item?.nombre || '')
          })).filter((item: EncargadoPedidoCambio) => item.usuarioId > 0);
          this.pedidoDestinoIds = this.pedidoEncargados.length === 1
            ? [this.pedidoEncargados[0].usuarioId]
            : [];
          if (res?.pedidoPendiente) {
            this.pedidoError = 'Este proyecto ya tiene un pedido pendiente.';
          }
        },
        error: (err) => {
          this.pedidoCargando = false;
          this.pedidoError = err?.error?.message || 'No se pudieron cargar los encargados.';
        }
      });
  }

  toggleDestinoPedido(usuarioId: number): void {
    if (this.pedidoDestinoIds.includes(usuarioId)) {
      this.pedidoDestinoIds = this.pedidoDestinoIds.filter((id) => id !== usuarioId);
      return;
    }
    this.pedidoDestinoIds = [...this.pedidoDestinoIds, usuarioId];
  }

  get puedeEnviarPedido(): boolean {
    return !!this.pedidoEmpresaId
      && this.pedidoProyectoIndice >= 0
      && this.pedidoEncargados.length > 0
      && this.pedidoDestinoIds.length > 0
      && !this.pedidoError
      && !this.pedidoCargando
      && !this.pedidoEnviando;
  }

  enviarPedidoCambio(): void {
    const proyecto = this.pedidoProyectos[this.pedidoProyectoIndice];
    if (!proyecto || !this.puedeEnviarPedido) return;
    this.pedidoEnviando = true;
    this.pedidoError = '';
    this.backend.crearPedidoCambioControlProyecto({
      empresaId: proyecto.empresaId,
      folio: proyecto.folio,
      nombreProyecto: proyecto.nombreProyecto,
      nota: this.pedidoNota.trim(),
      destinatarioIds: this.pedidoDestinoIds
    }).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {
        this.pedidoEnviando = false;
        if (!res?.success) {
          this.pedidoError = res?.message || 'No se pudo enviar el pedido.';
          return;
        }
        this.pedidoDialogoAbierto = false;
        this.avisosPopup.refrescar();
        Swal.fire({
          icon: 'success',
          title: 'Pedido enviado',
          text: 'El encargado ya puede registrar el formato.',
          confirmButtonColor: '#2563eb'
        });
      },
      error: (err) => {
        this.pedidoEnviando = false;
        this.pedidoError = err?.error?.message || 'No se pudo enviar el pedido.';
      }
    });
  }

  get totalGruposGestionSinFiltro(): number {
    const keys = new Set<string>();
    this.proyectosGestion.forEach((proyecto, indice) => {
      keys.add(this.claveGrupoGestion(proyecto, indice));
    });
    return keys.size;
  }

  get tieneUnSoloProyectoGestion(): boolean {
    return this.totalGruposGestionSinFiltro === 1;
  }

  get menuOpcionesVisibles(): MenuOpcion[] {
    if (this.esConsultaEmpresa) {
      return this.menuOpciones.filter((op) => op.id === 'gestion');
    }
    return this.menuOpciones.filter((op) => {
      if (op.soloRoot && !this.esSuperAdministrador) return false;
      if (op.soloAprobador && !this.puedeResolverCambiosProyecto) return false;
      return true;
    });
  }

  get nombrePerfilGestion(): string {
    return String(this.auth.getNombreCompleto() || '').trim();
  }

  get proyectosEliminadosFiltrados(): ProyectoEliminadoGrupo[] {
    const q = this.normalizar(this.busquedaEliminados);
    if (!q) return this.proyectosEliminados;
    return this.proyectosEliminados.filter((p) => {
      const haystack = this.normalizar([
        p.folio,
        p.nombreProyecto,
        p.empresaNombre,
        p.eliminadoPor,
        ...(p.actividades || []).map((a) =>
          [a.item, a.condicionRequerimiento, a.actividadesAccion, a.responsable].join(' ')
        )
      ].join(' '));
      return haystack.includes(q);
    });
  }

  get totalActividadesEliminadas(): number {
    return this.proyectosEliminados.reduce((acc, p) => acc + (p.totalActividades || 0), 0);
  }

  cargarEliminados(): void {
    if (!this.esSuperAdministrador) {
      this.proyectosEliminados = [];
      this.errorEliminados = 'Solo el Super Administrador puede consultar eliminados.';
      return;
    }

    this.cargandoEliminados = true;
    this.errorEliminados = '';
    this.mensajeEliminados = '';
    this.backend.listarControlProyectosEliminados(this.empresaSeleccionadaId || undefined)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.cargandoEliminados = false;
          if (!res?.success) {
            this.errorEliminados = res?.message || 'No se pudieron cargar los eliminados.';
            this.proyectosEliminados = [];
            return;
          }
          this.aplicarEliminados(res);
        },
        error: (err) => {
          this.cargandoEliminados = false;
          this.proyectosEliminados = [];
          this.errorEliminados = err?.error?.message || 'No se pudieron cargar los eliminados.';
        }
      });
  }

  private aplicarEliminados(res: any): void {
    const lista = Array.isArray(res?.proyectos) ? res.proyectos : [];
    this.proyectosEliminados = lista.map((p: any) => ({
      clave: String(p.clave || `${p.empresaId || 'sin'}|${p.folio || p.nombreProyecto || ''}`),
      empresaId: p.empresaId ? Number(p.empresaId) : null,
      empresaNombre: String(p.empresaNombre || '').trim(),
      folio: String(p.folio || '').trim(),
      nombreProyecto: String(p.nombreProyecto || '').trim() || 'Proyecto sin nombre',
      totalActividades: Number(p.totalActividades || (p.actividades || []).length || 0),
      eliminadoPor: p.eliminadoPor || null,
      eliminadoEn: p.eliminadoEn || null,
      actividades: (Array.isArray(p.actividades) ? p.actividades : []).map((a: any) => this.normalizarProyecto(a))
    }));
  }

  toggleProyectoEliminado(clave: string): void {
    this.eliminadosProyectoExpandido = this.eliminadosProyectoExpandido === clave ? null : clave;
  }

  restaurarProyectoEliminado(grupo: ProyectoEliminadoGrupo): void {
    if (!this.esSuperAdministrador || this.restaurandoEliminados) return;
    const ok = window.confirm(
      `¿Restaurar el proyecto "${grupo.nombreProyecto}" con ${grupo.totalActividades} actividad(es)?`
    );
    if (!ok) return;

    this.restaurandoEliminados = true;
    this.errorEliminados = '';
    this.mensajeEliminados = '';
    this.backend.restaurarControlProyectosEliminados({
      proyecto: {
        empresaId: grupo.empresaId ?? null,
        folio: grupo.folio,
        nombreProyecto: grupo.nombreProyecto
      },
      empresaId: this.empresaSeleccionadaId
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.restaurandoEliminados = false;
          if (!res?.success) {
            this.errorEliminados = res?.message || 'No se pudo restaurar el proyecto.';
            return;
          }
          this.mensajeEliminados = res.message || 'Proyecto restaurado.';
          if (res.eliminados) {
            this.aplicarEliminados(res.eliminados);
          } else {
            this.cargarEliminados();
          }
          this.aplicarDashboard(res);
        },
        error: (err) => {
          this.restaurandoEliminados = false;
          this.errorEliminados = err?.error?.message || 'No se pudo restaurar el proyecto.';
        }
      });
  }

  restaurarActividadEliminada(actividad: ProyectoTableroItem): void {
    if (!this.esSuperAdministrador || this.restaurandoEliminados || !actividad?.id) return;
    const etiqueta = actividad.actividadesAccion || actividad.condicionRequerimiento || actividad.item || `#${actividad.id}`;
    const ok = window.confirm(`¿Restaurar la actividad "${etiqueta}"?`);
    if (!ok) return;

    this.restaurandoEliminados = true;
    this.errorEliminados = '';
    this.mensajeEliminados = '';
    this.backend.restaurarControlProyectosEliminados({
      ids: [Number(actividad.id)],
      empresaId: this.empresaSeleccionadaId
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.restaurandoEliminados = false;
          if (!res?.success) {
            this.errorEliminados = res?.message || 'No se pudo restaurar la actividad.';
            return;
          }
          this.mensajeEliminados = res.message || 'Actividad restaurada.';
          if (res.eliminados) {
            this.aplicarEliminados(res.eliminados);
          } else {
            this.cargarEliminados();
          }
          this.aplicarDashboard(res);
        },
        error: (err) => {
          this.restaurandoEliminados = false;
          this.errorEliminados = err?.error?.message || 'No se pudo restaurar la actividad.';
        }
      });
  }

  get responsablesFiltroDisponibles(): string[] {
    return this.responsablesTablero.filter((r) => {
      const n = this.normalizar(r);
      return n && n !== 'sin asignar';
    });
  }

  get proyectosActivosLista(): any[] {
    return this.proyectosResumen
      .filter((p) => this.normalizar(p?.estatus || '') !== 'concluido')
      .sort((a, b) => this.ordenPrioridad(a?.prioridad) - this.ordenPrioridad(b?.prioridad));
  }

  get proyectosActivosTotalPaginas(): number {
    return Math.max(1, Math.ceil(this.proyectosActivosLista.length / this.proyectosActivosTamanoPagina));
  }

  get proyectosActivosPaginaActual(): number {
    return Math.min(Math.max(1, this.proyectosActivosPagina), this.proyectosActivosTotalPaginas);
  }

  get proyectosActivosPaginados(): any[] {
    const pagina = this.proyectosActivosPaginaActual;
    const inicio = (pagina - 1) * this.proyectosActivosTamanoPagina;
    return this.proyectosActivosLista.slice(inicio, inicio + this.proyectosActivosTamanoPagina);
  }

  paginaProyectosActivosAnterior(): void {
    const actual = this.proyectosActivosPaginaActual;
    if (actual <= 1) return;
    this.proyectosActivosPagina = actual - 1;
  }

  paginaProyectosActivosSiguiente(): void {
    const actual = this.proyectosActivosPaginaActual;
    if (actual >= this.proyectosActivosTotalPaginas) return;
    this.proyectosActivosPagina = actual + 1;
  }

  totalActividadesProyectoActivo(proyecto: any): number {
    if (Array.isArray(proyecto?.actividades) && proyecto.actividades.length) {
      return proyecto.actividades.length;
    }
    const lineas = this.desglosarActividadesTexto(proyecto?.actividadesAccion);
    return Math.max(lineas.length, 1);
  }

  claveProyectoDashboard(proyecto: any): string {
    return `${proyecto?.empresaId || 'sin-empresa'}|${this.normalizar(proyecto?.folio || proyecto?.nombreProyecto || 'sin-proyecto')}`;
  }

  get proyectoDashboardSeleccionado(): any | null {
    if (!this.proyectoDashboardSeleccionadoClave) return null;
    return this.proyectosResumen.find(
      (p) => this.claveProyectoDashboard(p) === this.proyectoDashboardSeleccionadoClave
    ) || null;
  }

  get hayProyectoDashboardSeleccionado(): boolean {
    return !!this.proyectoDashboardSeleccionado;
  }

  get nombreProyectoDashboardSeleccionado(): string {
    const p = this.proyectoDashboardSeleccionado;
    if (!p) return '';
    return p.nombreProyecto || p.folio || 'Proyecto seleccionado';
  }

  get subtituloEstatusDashboard(): string {
    if (this.hayProyectoDashboardSeleccionado) {
      return `Actividades de «${this.nombreProyectoDashboardSeleccionado}»`;
    }
    return 'Vista consolidada del portafolio';
  }

  get subtituloPrioridadDashboard(): string {
    if (this.hayProyectoDashboardSeleccionado) {
      return `Prioridad de actividades del proyecto`;
    }
    return 'Prioridades asignadas por proyecto';
  }

  get etiquetaCentroEstatusChart(): string {
    return this.hayProyectoDashboardSeleccionado ? 'Actividades' : 'Proyectos';
  }

  get etiquetaCentroPrioridadChart(): string {
    return this.hayProyectoDashboardSeleccionado ? 'Actividades' : 'Proyectos';
  }

  get totalCentroEstatusChart(): number {
    return this.totalEstatusVista;
  }

  seleccionarProyectoDashboard(proyecto: any): void {
    const clave = this.claveProyectoDashboard(proyecto);
    this.proyectoDashboardSeleccionadoClave =
      this.proyectoDashboardSeleccionadoClave === clave ? null : clave;
    this.actualizarVistaChartsDashboard();
  }

  limpiarProyectoDashboardSeleccionado(): void {
    if (!this.proyectoDashboardSeleccionadoClave) return;
    this.proyectoDashboardSeleccionadoClave = null;
    this.actualizarVistaChartsDashboard();
  }

  esProyectoDashboardSeleccionado(proyecto: any): boolean {
    return !!this.proyectoDashboardSeleccionadoClave
      && this.claveProyectoDashboard(proyecto) === this.proyectoDashboardSeleccionadoClave;
  }

  private actividadesDelProyectoDashboard(proyecto: any): ProyectoTableroItem[] {
    if (!proyecto) return [];
    if (Array.isArray(proyecto.actividades) && proyecto.actividades.length) {
      return proyecto.actividades.map((a: any) => this.normalizarProyecto(a));
    }
    const clave = this.claveProyectoDashboard(proyecto);
    return this.proyectos.filter((a) => this.claveProyectoDashboard(a) === clave);
  }

  tonoProyectoActivo(index: number): number {
    return Math.abs(Number(index) || 0) % 6;
  }

  acentoProyectoActivo(index: number): string {
    const acentos = ['#0d9488', '#2563eb', '#7c3aed', '#db2777', '#d97706', '#059669'];
    return acentos[this.tonoProyectoActivo(index)];
  }

  tituloIndicadorEstatus(item: { label: string }): string {
    return item.label;
  }

  subtituloIndicadorEstatus(item: { valor: number; total: number; detalle: string; mostrarTotal?: boolean }): string {
    if (item.mostrarTotal) return `${item.valor} / ${item.total} ${item.detalle}`;
    return `${item.valor} ${item.detalle}`;
  }

  subtituloIndicadorPrioridad(item: { total: number; pct: number }): string {
    const unidad = this.hayProyectoDashboardSeleccionado
      ? (item.total === 1 ? 'actividad' : 'actividades')
      : (item.total === 1 ? 'proyecto' : 'proyectos');
    return `${item.total} ${unidad} · ${item.pct}%`;
  }

  claseIndicadorEstatus(key: string): string {
    const k = this.normalizar(key);
    if (k === 'concluido') return 'cp-eficacia-rule-card--concluido';
    if (k === 'en proceso') return 'cp-eficacia-rule-card--proceso';
    if (k === 'en revision' || k === 'en revisión') return 'cp-eficacia-rule-card--revision';
    return 'cp-eficacia-rule-card--pendiente';
  }

  claseIndicadorPrioridad(etiqueta: string): string {
    const n = this.normalizarPrioridad(etiqueta);
    if (n === 'muy prioritaria') return 'cp-eficacia-rule-card--muy-prioritaria';
    if (n === 'prioritaria') return 'cp-eficacia-rule-card--prioritaria';
    if (n === 'media') return 'cp-eficacia-rule-card--media';
    if (n === 'baja') return 'cp-eficacia-rule-card--baja';
    if (n === 'muy baja') return 'cp-eficacia-rule-card--muy-baja';
    return 'cp-eficacia-rule-card--ninguna';
  }

  get prioridadDominanteChart(): { etiqueta: string; pct: number } | null {
    const conDatos = this.prioridadDistribucionVista.filter((item) => item.total > 0);
    if (!conDatos.length) return null;
    const top = conDatos.reduce((prev, item) => (item.total > prev.total ? item : prev), conDatos[0]);
    return { etiqueta: top.etiqueta, pct: top.pct };
  }

  resumenAvanceProyecto(proyecto: any): string {
    const n = this.normalizar(proyecto?.estatus || '');
    if (n === 'concluido') return `${proyecto?.avance || 0}% completado`;
    if (n === 'en revision' || n === 'en revisión') return 'En revisión';
    if (n === 'en proceso') return `${proyecto?.avance || 0}% en curso`;
    return 'Pendiente por iniciar';
  }

  colorAvancePorEstatusProyecto(estatus: string, avance?: number): string {
    const e = (estatus || '').toLowerCase();
    if (e.includes('conclu')) return '#15803d';
    if (e.includes('proceso')) return '#0f766e';
    const pct = Number(avance) || 0;
    if (pct >= 100) return '#15803d';
    if (pct > 0) return '#0f766e';
    return '#94a3b8';
  }

  gradienteAvanceProyectoResumen(estatus: string, avance?: number): string {
    const c = this.colorAvancePorEstatusProyecto(estatus, avance);
    if (c === '#15803d') return 'linear-gradient(90deg, #15803d 0%, #22c55e 55%, #86efac 100%)';
    if (c === '#0f766e') return 'linear-gradient(90deg, #0f766e 0%, #15a596 50%, #5eead4 100%)';
    return 'linear-gradient(90deg, #94a3b8 0%, #cbd5e1 100%)';
  }

  claseEstatusProyectoResumen(estatus: string, avance?: number): string {
    const e = (estatus || '').toLowerCase();
    if (e.includes('conclu') || (Number(avance) || 0) >= 100) return 'cp-proyecto-badge--concluido';
    if (e.includes('proceso') || (Number(avance) || 0) > 0) return 'cp-proyecto-badge--proceso';
    return 'cp-proyecto-badge--pendiente';
  }

  labelEstatusProyectoResumen(estatus: string, avance?: number): string {
    if (estatus?.trim()) return estatus;
    const pct = Number(avance) || 0;
    if (pct >= 100) return 'Concluido';
    if (pct > 0) return 'En proceso';
    return 'No iniciado';
  }

  clasePrioridadProyectoResumen(prioridad: string): string {
    const p = (prioridad || '').toLowerCase();
    if (p.includes('muy prioritaria') || p.includes('prioritaria') || p.includes('urgent') || p.includes('crít')) return 'cp-proyecto-prio--alta';
    if (p.includes('media') || p.includes('medio') || p.includes('normal')) return 'cp-proyecto-prio--media';
    if (p.includes('baja') || p.includes('low')) return 'cp-proyecto-prio--baja';
    return 'cp-proyecto-prio--nd';
  }

  estatusBacklogActivo(proyecto: ProyectoTableroItem): 'todo' | 'progress' | 'review' | 'done' {
    const n = this.normalizar(proyecto.estatus);
    if (n === 'concluido') return 'done';
    if (n === 'en revision' || n === 'en revisión') return 'review';
    if (n === 'en proceso') return 'progress';
    return 'todo';
  }

  cambiarEstatusBacklog(proyecto: ProyectoTableroItem, tipo: 'todo' | 'progress' | 'review' | 'done'): void {
    if (this.actualizandoEstatusBacklog || !this.puedeEditarEstatusBacklog(proyecto)) return;
    this.backlogMenuAbiertoClave = null;

    const mapa: Record<typeof tipo, { estatus: string; avance: number }> = {
      todo: { estatus: 'No iniciado', avance: 0 },
      progress: { estatus: 'En proceso', avance: 50 },
      review: { estatus: 'En revisión', avance: 75 },
      done: { estatus: 'Concluido', avance: 100 }
    };

    const destino = mapa[tipo];
    const indice = this.proyectos.findIndex((p) =>
      (p.id && proyecto.id && p.id === proyecto.id)
      || (p.folio === proyecto.folio && p.nombreProyecto === proyecto.nombreProyecto && p.item === proyecto.item && p.actividadesAccion === proyecto.actividadesAccion)
    );
    if (indice < 0) return;

    this.proyectos[indice] = {
      ...this.proyectos[indice],
      estatus: destino.estatus,
      avance: destino.avance
    };

    this.actualizandoEstatusBacklog = true;
    const payload = this.proyectos.map((p) => ({
      id: p.id || undefined,
      empresaId: p.empresaId || this.empresaSeleccionadaId,
      empresaNombre: String(p.empresaNombre || '').trim(),
      folio: String(p.folio || '').trim(),
      nombreProyecto: String(p.nombreProyecto || '').trim(),
      item: String(p.item || '').trim(),
      condicionRequerimiento: String(p.condicionRequerimiento || '').trim(),
      actividadesAccion: String(p.actividadesAccion || '').trim(),
      referenciaNormativa: String(p.referenciaNormativa || '').trim(),
      responsable: String(p.responsable || '').trim(),
      responsableUsuarioIds: this.parseResponsableUsuarioIds(p.responsableUsuarioIds),
      fechaInicio: p.fechaInicio || undefined,
      fechaCompromiso: p.fechaCompromiso || undefined,
      duracionEstimada: p.duracionEstimada || undefined,
      entregables: String(p.entregables || '').trim(),
      observaciones: String(p.observaciones || '').trim(),
      prioridad: p.prioridad || undefined,
      estatus: p.estatus || undefined,
      avance: p.avance
    }));

    this.backend.guardarControlProyectos(payload, this.empresaSeleccionadaId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.actualizandoEstatusBacklog = false;
          if (res?.success) {
            this.aplicarDashboard(res);
            this.reconstruirBacklogAgrupado();
          }
        },
        error: () => {
          this.actualizandoEstatusBacklog = false;
        }
      });
  }

  private clavePizarronStorage(): string {
    return `cp-pizarron-${this.empresaSeleccionadaId || 'global'}`;
  }

  cargarPizarron(): void {
    try {
      const raw = localStorage.getItem(this.clavePizarronStorage());
      const parsed = raw ? JSON.parse(raw) : [];
      this.pizarronNotas = Array.isArray(parsed)
        ? parsed.filter((n) => n && String(n.texto || '').trim())
        : [];
    } catch {
      this.pizarronNotas = [];
    }
  }

  private persistirPizarron(): void {
    localStorage.setItem(this.clavePizarronStorage(), JSON.stringify(this.pizarronNotas));
  }

  agregarNotaPizarron(): void {
    const texto = String(this.pizarronTextoNuevo || '').trim();
    if (!texto) return;

    const autor = String(this.pizarronAutorNuevo || 'Anónimo').trim() || 'Anónimo';
    const nota: PizarronNota = {
      id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      texto,
      autor,
      color: this.pizarronColores[Math.floor(Math.random() * this.pizarronColores.length)],
      createdAt: new Date().toISOString()
    };

    this.pizarronNotas = [nota, ...this.pizarronNotas].slice(0, 24);
    this.pizarronTextoNuevo = '';
    this.persistirPizarron();
  }

  eliminarNotaPizarron(id: string): void {
    this.pizarronNotas = this.pizarronNotas.filter((n) => n.id !== id);
    this.persistirPizarron();
  }

  iniciarCarruselDashboard(): void {
    this.detenerCarruselDashboard();
    this.reiniciarCarruselDashboardTimer();
    this.carruselDashTimer = setInterval(() => this.tickCarruselDashboard(), this.CARRUSEL_DASH_TICK_MS);
  }

  detenerCarruselDashboard(): void {
    if (this.carruselDashTimer) {
      clearInterval(this.carruselDashTimer);
      this.carruselDashTimer = null;
    }
  }

  private tickCarruselDashboard(): void {
    if (this.carruselDashHover || !this.carruselDashAutoActivo) return;

    this.carruselDashElapsedMs += this.CARRUSEL_DASH_TICK_MS;
    if (this.carruselDashElapsedMs >= this.CARRUSEL_DASH_INTERVALO_MS) {
      this.siguienteGraficoDashboard();
      return;
    }
    this.actualizarCarruselDashboardUi();
  }

  private actualizarCarruselDashboardUi(): void {
    this.carruselDashProgresoPct = Math.min(100, (this.carruselDashElapsedMs / this.CARRUSEL_DASH_INTERVALO_MS) * 100);
    this.carruselDashSegundosRestantes = Math.max(
      0,
      Math.ceil((this.CARRUSEL_DASH_INTERVALO_MS - this.carruselDashElapsedMs) / 1000)
    );
  }

  private reiniciarCarruselDashboardTimer(): void {
    this.carruselDashElapsedMs = 0;
    this.actualizarCarruselDashboardUi();
  }

  onCarruselDashboardMouseEnter(): void {
    this.carruselDashHover = true;
  }

  onCarruselDashboardMouseLeave(): void {
    this.carruselDashHover = false;
  }

  toggleCarruselDashboardAuto(): void {
    this.carruselDashAutoActivo = !this.carruselDashAutoActivo;
    if (this.carruselDashAutoActivo) {
      this.reiniciarCarruselDashboardTimer();
    }
  }

  proyectosPorColumna(columnaId: ColumnaTableroId): ProyectoTableroItem[] {
    const columna = this.columnasTablero.find((c) => c.id === columnaId);
    if (!columna) return [];

    return this.proyectosFiltrados.filter((p) => {
      const estatus = String(p.estatus || '').trim();
      if (columnaId === 'por-hacer') {
        const n = this.normalizar(estatus);
        return !n || n === 'no iniciado';
      }
      return columna.estatuses.some((e) => this.normalizar(e) === this.normalizar(estatus));
    });
  }

  cambiarEmpresaDashboard(valor: string | number | null): void {
    const id = Number(valor || 0);
    this.empresaSeleccionadaId = Number.isInteger(id) && id > 0 ? id : null;
    this.filtroResponsable = '';
    this.filtroResponsableGestion = '';
    this.busquedaProyectoDashboard = '';
    this.actividadesDashboardPagina = 1;
    this.proyectosActivosPagina = 1;
    this.proyectoDashboardSeleccionadoClave = null;
    this.cargarPizarron();
    this.cargarDashboard();
    if (this.vistaActiva === 'eliminados') {
      this.cargarEliminados();
    }
  }

  get empresasDashboardFiltradas(): EmpresaControlProyecto[] {
    const q = this.normalizar(this.empresaDashboardBusqueda);
    if (!q) return this.empresasControl;
    return this.empresasControl.filter((e) => this.normalizar(e.nombreEmpresa).includes(q));
  }

  get logoEmpresaSeleccionadaUrl(): string | null {
    if (!this.empresaSeleccionadaId) return null;
    return this.empresasControl.find((e) => e.empresaId === this.empresaSeleccionadaId)?.logoUrl || null;
  }

  abrirDropdownEmpresaDashboard(): void {
    if (!this.empresaDashboardDropdownAbierto) {
      this.empresaDashboardBusqueda = '';
    }
    this.empresaDashboardDropdownAbierto = true;
  }

  cerrarDropdownEmpresaDashboard(): void {
    this.empresaDashboardDropdownAbierto = false;
    this.empresaDashboardBusqueda = '';
  }

  onBusquedaEmpresaDashboard(): void {
    this.empresaDashboardDropdownAbierto = true;
  }

  seleccionarEmpresaDashboard(empresa: EmpresaControlProyecto | null): void {
    this.empresaDashboardDropdownAbierto = false;
    this.empresaDashboardBusqueda = '';
    if (!empresa) {
      this.cambiarEmpresaDashboard(null);
      return;
    }
    this.cambiarEmpresaDashboard(empresa.empresaId);
  }

  onLogoEmpresaComboError(empresa: EmpresaControlProyecto): void {
    if (!empresa) return;
    empresa.logoUrl = null;
  }

  onLogoEmpresaSeleccionadaError(): void {
    const emp = this.empresasControl.find((e) => e.empresaId === this.empresaSeleccionadaId);
    if (emp) emp.logoUrl = null;
  }

  limpiarEmpresaDashboard(event?: Event): void {
    event?.stopPropagation();
    this.empresaDashboardBusqueda = '';
    this.empresaDashboardDropdownAbierto = true;
    if (this.empresaSeleccionadaId) {
      this.cambiarEmpresaDashboard(null);
    }
  }

  sincronizarBusquedaEmpresaDashboard(): void {
    this.empresaDashboardBusqueda = '';
  }

  get empresasRegistroFiltradas(): EmpresaControlProyecto[] {
    const q = this.normalizar(this.registroEmpresaBusqueda);
    if (!q || this.formRegistro.empresaNombre === this.registroEmpresaBusqueda) {
      return this.empresasControl;
    }
    return this.empresasControl.filter((e) => this.normalizar(e.nombreEmpresa).includes(q));
  }

  get responsablesRegistroFiltrados(): string[] {
    const q = this.normalizar(this.registroResponsableBusqueda);
    const excluidos = new Set(
      (this.formRegistro.colaboradores || []).map((n) => this.normalizar(n))
    );
    const base = this.usuariosInternosNombres.filter((n) => !excluidos.has(this.normalizar(n)));
    if (!q || this.formRegistro.responsable === this.registroResponsableBusqueda) {
      return base;
    }
    return base.filter((n) => this.normalizar(n).includes(q));
  }

  get colaboradoresRegistroFiltrados(): string[] {
    const q = this.normalizar(this.registroColaboradorBusqueda);
    const principal = this.normalizar(this.formRegistro.responsable);
    const ya = new Set((this.formRegistro.colaboradores || []).map((n) => this.normalizar(n)));
    return this.usuariosInternosNombres.filter((n) => {
      const key = this.normalizar(n);
      if (!key || key === principal || ya.has(key)) return false;
      if (!q) return true;
      return key.includes(q);
    });
  }

  abrirDropdownEmpresaRegistro(): void {
    this.registroResponsableDropdownAbierto = false;
    this.registroColaboradorDropdownAbierto = false;
    this.registroEmpresaDropdownAbierto = true;
  }

  abrirDropdownResponsableRegistro(): void {
    this.registroEmpresaDropdownAbierto = false;
    this.registroColaboradorDropdownAbierto = false;
    this.registroResponsableDropdownAbierto = true;
  }

  abrirDropdownColaboradorRegistro(): void {
    this.registroEmpresaDropdownAbierto = false;
    this.registroResponsableDropdownAbierto = false;
    this.registroColaboradorDropdownAbierto = true;
  }

  cerrarComboboxesRegistro(blurActivo = false): void {
    this.registroEmpresaDropdownAbierto = false;
    this.registroResponsableDropdownAbierto = false;
    this.registroColaboradorDropdownAbierto = false;
    if (!blurActivo) return;
    const activo = document.activeElement as HTMLElement | null;
    if (activo?.closest?.('.cp-registro-combobox') || activo?.closest?.('.cp-registro-colabs')) {
      activo.blur();
    }
  }

  onBusquedaEmpresaRegistro(): void {
    this.registroEmpresaDropdownAbierto = true;
    this.registroResponsableDropdownAbierto = false;
    this.registroColaboradorDropdownAbierto = false;
    if (this.formRegistro.empresaNombre && this.registroEmpresaBusqueda !== this.formRegistro.empresaNombre) {
      this.formRegistro.empresaId = null;
      this.formRegistro.empresaNombre = '';
    }
  }

  onBusquedaResponsableRegistro(): void {
    this.registroResponsableDropdownAbierto = true;
    this.registroEmpresaDropdownAbierto = false;
    this.registroColaboradorDropdownAbierto = false;
    if (this.formRegistro.responsable && this.registroResponsableBusqueda !== this.formRegistro.responsable) {
      this.formRegistro.responsable = '';
      this.formRegistro.responsableUsuarioId = null;
    }
  }

  onBusquedaColaboradorRegistro(): void {
    this.registroColaboradorDropdownAbierto = true;
    this.registroEmpresaDropdownAbierto = false;
    this.registroResponsableDropdownAbierto = false;
  }

  seleccionarEmpresaRegistro(empresa: EmpresaControlProyecto | null): void {
    if (!empresa) {
      this.formRegistro.empresaId = null;
      this.formRegistro.empresaNombre = '';
      this.registroEmpresaBusqueda = '';
    } else {
      this.formRegistro.empresaId = empresa.empresaId;
      this.formRegistro.empresaNombre = empresa.nombreEmpresa;
      this.registroEmpresaBusqueda = empresa.nombreEmpresa;
    }
    this.cerrarComboboxesRegistro();
  }

  limpiarEmpresaRegistro(event: Event): void {
    event.stopPropagation();
    this.seleccionarEmpresaRegistro(null);
    this.registroEmpresaDropdownAbierto = true;
  }

  seleccionarResponsableRegistro(nombre: string): void {
    this.formRegistro.responsable = nombre;
    this.formRegistro.responsableUsuarioId = this.resolverUsuarioIdPorNombre(nombre);
    this.registroResponsableBusqueda = nombre;
    // Si estaba como colaborador, quitarlo de esa lista.
    this.quitarColaboradorRegistroPorNombre(nombre);
    this.cerrarComboboxesRegistro();
  }

  limpiarResponsableRegistro(event: Event): void {
    event.stopPropagation();
    this.formRegistro.responsable = '';
    this.formRegistro.responsableUsuarioId = null;
    this.registroResponsableBusqueda = '';
    this.registroResponsableDropdownAbierto = true;
  }

  agregarColaboradorRegistro(nombre: string): void {
    const limpio = String(nombre || '').trim();
    if (!limpio) return;
    if (this.normalizar(limpio) === this.normalizar(this.formRegistro.responsable)) return;
    const ya = (this.formRegistro.colaboradores || []).some(
      (c) => this.normalizar(c) === this.normalizar(limpio)
    );
    if (ya) {
      this.registroColaboradorBusqueda = '';
      this.cerrarComboboxesRegistro();
      return;
    }
    this.formRegistro.colaboradores = [...(this.formRegistro.colaboradores || []), limpio];
    const id = this.resolverUsuarioIdPorNombre(limpio);
    if (id && !(this.formRegistro.colaboradoresUsuarioIds || []).includes(id)) {
      this.formRegistro.colaboradoresUsuarioIds = [...(this.formRegistro.colaboradoresUsuarioIds || []), id];
    }
    this.registroColaboradorBusqueda = '';
    this.cerrarComboboxesRegistro();
  }

  quitarColaboradorRegistro(nombre: string, event?: Event): void {
    event?.stopPropagation();
    this.quitarColaboradorRegistroPorNombre(nombre);
  }

  private quitarColaboradorRegistroPorNombre(nombre: string): void {
    const target = this.normalizar(nombre);
    if (!target) return;
    const idsAntes = [...(this.formRegistro.colaboradoresUsuarioIds || [])];
    const nombresAntes = [...(this.formRegistro.colaboradores || [])];
    const idx = nombresAntes.findIndex((c) => this.normalizar(c) === target);
    if (idx < 0) return;
    nombresAntes.splice(idx, 1);
    const idQuitado = this.resolverUsuarioIdPorNombre(nombre);
    this.formRegistro.colaboradores = nombresAntes;
    this.formRegistro.colaboradoresUsuarioIds = idQuitado
      ? idsAntes.filter((id) => id !== idQuitado)
      : idsAntes.filter((_, i) => i !== idx);
  }

  seleccionarPrioridadRegistro(valor: string): void {
    this.formRegistro.prioridad = valor;
  }

  seleccionarEstatusRegistro(valor: string): void {
    this.formRegistro.estatus = valor;
    this.formRegistro.avance = this.avancePorEstatusActividad(valor);
  }

  seleccionarDuracionEstimadaRegistro(valor: string): void {
    const actual = this.formRegistro.duracionEstimada;
    this.formRegistro.duracionEstimada = actual === valor ? '' : valor;
    this.aplicarDuracionEstimadaAFechaCompromiso();
  }

  onFechaInicioRegistroChange(): void {
    this.aplicarDuracionEstimadaAFechaCompromiso();
  }

  /** Si hay inicio + duración, propone la fecha compromiso (sin forzar si el usuario ya la movió a mano tras cambiar). */
  private aplicarDuracionEstimadaAFechaCompromiso(): void {
    const inicio = String(this.formRegistro.fechaInicio || '').trim();
    const meses = this.mesesDuracionEstimada(this.formRegistro.duracionEstimada);
    if (!inicio || !meses) return;
    const calculada = this.sumarMesesIso(inicio, meses);
    if (calculada) this.formRegistro.fechaCompromiso = calculada;
  }

  mesesDuracionEstimada(valor: string | null | undefined): number {
    const item = this.opcionesDuracionEstimada.find((d) => d.value === valor);
    return item?.meses || 0;
  }

  private sumarMesesIso(fechaIso: string, meses: number): string {
    const base = this.parsearFechaIso(fechaIso);
    if (!base || !meses) return '';
    const d = new Date(base.getFullYear(), base.getMonth() + meses, base.getDate());
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  etiquetaPrioridadRegistro(valor: string): string {
    const item = this.opcionesPrioridadRegistro.find((p) => p.value === valor);
    if (!item) return valor ? `Prioridad: ${valor}` : 'Sin prioridad seleccionada';
    return `${item.shortLabel} — ${item.hint}`;
  }

  etiquetaEstatusRegistro(valor: string): string {
    const item = this.opcionesEstatusRegistro.find((e) => e.value === valor);
    if (!item) return valor ? `Estatus: ${valor}` : 'Sin estatus seleccionado';
    return `${item.shortLabel} — ${item.hint}`;
  }

  etiquetaDuracionEstimada(valor: string): string {
    const item = this.opcionesDuracionEstimada.find((d) => d.value === valor);
    if (!item) return valor ? `Duración: ${valor}` : 'Sin duración estimada';
    return `${item.shortLabel} — ${item.hint}`;
  }

  private sincronizarBusquedasRegistro(): void {
    this.registroEmpresaBusqueda = this.formRegistro.empresaNombre || '';
    this.registroResponsableBusqueda = this.formRegistro.responsable || '';
    this.registroColaboradorBusqueda = '';
    this.cerrarComboboxesRegistro();
  }

  /** Compone el campo `responsable` (principal | colaboradores) y sus IDs alineados. */
  private componerResponsablesDesdeForm(form: FormRegistroProyecto): {
    responsable: string;
    responsableUsuarioIds: number[];
  } {
    const principal = String(form.responsable || '').trim();
    const colaboradores = (form.colaboradores || [])
      .map((n) => String(n || '').trim())
      .filter((n) => n && this.normalizar(n) !== this.normalizar(principal));
    const nombres = principal ? [principal, ...colaboradores] : colaboradores;
    const responsable = this.serializeResponsables(nombres) || 'Sin asignar';

    const ids: number[] = [];
    const seen = new Set<number>();
    const pushId = (id: number | null | undefined) => {
      if (!id || seen.has(id)) return;
      seen.add(id);
      ids.push(id);
    };
    pushId(form.responsableUsuarioId || this.resolverUsuarioIdPorNombre(principal));
    for (let i = 0; i < colaboradores.length; i++) {
      const desdeForm = form.colaboradoresUsuarioIds?.[i];
      pushId(desdeForm || this.resolverUsuarioIdPorNombre(colaboradores[i]));
    }
    if (!ids.length) {
      return {
        responsable,
        responsableUsuarioIds: this.resolverUsuarioIdsPorResponsables(responsable)
      };
    }
    return { responsable, responsableUsuarioIds: ids };
  }

  get empresaSeleccionadaNombre(): string {
    if (!this.empresaSeleccionadaId) return 'Todas las empresas';
    return this.empresasControl.find((e) => e.empresaId === this.empresaSeleccionadaId)?.nombreEmpresa || 'Empresa seleccionada';
  }

  contarColumna(columnaId: ColumnaTableroId): number {
    return this.proyectosPorColumna(columnaId).length;
  }

  get proyectosFiltrados(): ProyectoTableroItem[] {
    const q = this.normalizar(this.busquedaTablero);
    const responsable = this.normalizar(this.filtroResponsable);

    return this.proyectos.filter((p) => {
      if (responsable) {
        if (!this.coincideFiltroResponsable(p, responsable)) return false;
      }
      if (!q) return true;
      return [p.folio, p.nombreProyecto, p.responsable, p.prioridad, p.estatus]
        .some((campo) => this.normalizar(campo).includes(q));
    });
  }

  get proyectosActividadesVisibles(): ProyectoTableroItem[] {
    const q = this.normalizar(this.busquedaActividades);
    const responsable = this.normalizar(this.filtroResponsable);
    const estatusFiltro = this.normalizar(this.filtroEstatusActividades);

    return this.proyectos
      .filter((p) => {
        if (estatusFiltro) {
          const estatus = this.normalizar(p.estatus || 'No iniciado');
          if (estatusFiltro === 'no iniciado' && estatus && estatus !== 'no iniciado') return false;
          if (estatusFiltro !== 'no iniciado' && estatus !== estatusFiltro) return false;
        }
        if (responsable) {
          if (!this.coincideFiltroResponsable(p, responsable)) return false;
        }
        if (!q) return true;
        return [p.folio, p.nombreProyecto, p.responsable, p.prioridad, p.estatus]
          .some((campo) => this.normalizar(campo).includes(q));
      })
      .sort((a, b) => {
        const tb = this.timestampActividad(b.updatedAt || b.createdAt);
        const ta = this.timestampActividad(a.updatedAt || a.createdAt);
        return tb - ta;
      });
  }

  get actividadesTablaVisibles(): ActividadTablaFila[] {
    const filas: ActividadTablaFila[] = [];
    const visibles = this.proyectosActividadesVisibles;
    const grupos = new Map<string, ProyectoTableroItem[]>();

    for (const actividad of visibles) {
      const clave = `${actividad.empresaId || 'sin-empresa'}|${this.normalizar(actividad.folio || actividad.nombreProyecto || 'sin-proyecto')}`;
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave)!.push(actividad);
    }

    for (const grupo of grupos.values()) {
      grupo.forEach((actividad, index) => {
        filas.push({
          actividad,
          mostrarProyecto: index === 0,
          rowspan: grupo.length,
          indiceOriginal: visibles.indexOf(actividad)
        });
      });
    }

    return filas;
  }

  get todasActividadesSeleccionadas(): boolean {
    const proyectos = this.proyectosUnicosActividadesVisibles;
    if (!proyectos.length) return false;
    return proyectos.every((p) => this.selectedActividades.has(this.claveProyectoActividad(p)));
  }

  get proyectosUnicosActividadesVisibles(): ProyectoTableroItem[] {
    const vistos = new Set<string>();
    const unicos: ProyectoTableroItem[] = [];
    for (const p of this.proyectosActividadesVisibles) {
      const clave = this.claveProyectoActividad(p);
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      unicos.push(p);
    }
    return unicos;
  }

  claveProyectoActividad(p: ProyectoTableroItem): string {
    return `${p.empresaId || 'sin-empresa'}|${this.normalizar(p.folio || p.nombreProyecto || 'sin-proyecto')}`;
  }

  /** @deprecated usar claveProyectoActividad — se mantiene por compatibilidad interna */
  claveActividad(p: ProyectoTableroItem, _index?: number): string {
    return this.claveProyectoActividad(p);
  }

  actividadSeleccionada(p: ProyectoTableroItem, _index?: number): boolean {
    return this.selectedActividades.has(this.claveProyectoActividad(p));
  }

  toggleSeleccionActividad(p: ProyectoTableroItem, _index?: number): void {
    const clave = this.claveProyectoActividad(p);
    if (this.selectedActividades.has(clave)) {
      this.selectedActividades.delete(clave);
    } else {
      this.selectedActividades.add(clave);
    }
  }

  toggleSeleccionTodasActividades(): void {
    const proyectos = this.proyectosUnicosActividadesVisibles;
    if (this.todasActividadesSeleccionadas) {
      proyectos.forEach((p) => this.selectedActividades.delete(this.claveProyectoActividad(p)));
      return;
    }
    proyectos.forEach((p) => this.selectedActividades.add(this.claveProyectoActividad(p)));
  }

  actividadFinalizada(estatus: string): boolean {
    return this.normalizar(estatus) === 'concluido';
  }

  estatusEtiqueta(estatus: string): string {
    const n = this.normalizar(estatus);
    if (n === 'concluido') return 'Listo';
    if (n === 'en revision' || n === 'en revisión') return 'En revisión';
    if (n === 'en proceso') return 'En curso';
    return 'No Iniciado';
  }

  estatusBadgeClass(estatus: string): string {
    const n = this.normalizar(estatus);
    if (n === 'concluido') return 'cp-status--done';
    if (n === 'en revision' || n === 'en revisión') return 'cp-status--review';
    if (n === 'en proceso') return 'cp-status--progress';
    return 'cp-status--todo';
  }

  resolucionActividad(estatus: string, avance: number): string {
    if (this.normalizar(estatus) === 'concluido') return 'Listo';
    if (this.normalizar(estatus) === 'en revision' || this.normalizar(estatus) === 'en revisión') return 'En revisión';
    if (avance > 0) return 'En progreso';
    return 'Sin resolver';
  }

  prioridadIcono(prioridad: string): string {
    const n = this.normalizarPrioridad(prioridad);
    if (n === 'muy prioritaria') return 'fa-angle-double-up';
    if (n === 'prioritaria') return 'fa-arrow-up';
    if (n === 'media') return 'fa-equals';
    if (n === 'baja') return 'fa-arrow-down';
    if (n === 'muy baja') return 'fa-angle-double-down';
    return 'fa-minus';
  }

  prioridadIconClass(prioridad: string): string {
    const n = this.normalizarPrioridad(prioridad);
    if (n === 'muy prioritaria') return 'cp-priority-icon--very-high';
    if (n === 'prioritaria') return 'cp-priority-icon--high';
    if (n === 'media') return 'cp-priority-icon--medium';
    if (n === 'baja') return 'cp-priority-icon--low';
    if (n === 'muy baja') return 'cp-priority-icon--very-low';
    return 'cp-priority-icon--none';
  }

  informadorActividad(p: ProyectoTableroItem): string {
    return p.responsable || 'Sin asignar';
  }

  nombreTruncado(nombre: string, max = 18): string {
    const texto = String(nombre || '').trim();
    if (!texto || this.normalizar(texto) === 'sin asignar') return 'Sin asignar';
    if (texto.length <= max) return texto.toUpperCase();
    return `${texto.slice(0, max).trim()}…`;
  }

  formatearFechaHoraActividad(valor: string | null | undefined): string {
    const fecha = this.parsearFechaHora(valor);
    if (!fecha) return '—';
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const hh = String(fecha.getHours()).padStart(2, '0');
    const min = String(fecha.getMinutes()).padStart(2, '0');
    return `${fecha.getDate()} ${meses[fecha.getMonth()]} ${fecha.getFullYear()}, ${hh}:${min}`;
  }

  formatearFechaVencimiento(p: ProyectoTableroItem): string {
    const fecha = this.calcularFechaVencimiento(p);
    if (!fecha) return 'Ninguno';
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${fecha.getDate()} ${meses[fecha.getMonth()]} ${fecha.getFullYear()}`;
  }

  vencimientoVencido(p: ProyectoTableroItem): boolean {
    if (this.actividadFinalizada(p.estatus)) return false;
    const fecha = this.calcularFechaVencimiento(p);
    if (!fecha) return false;
    return fecha.getTime() < this.inicioDia(new Date()).getTime();
  }

  private calcularFechaVencimiento(p: ProyectoTableroItem): Date | null {
    const compromiso = this.parsearFechaIso(p.fechaCompromiso);
    if (compromiso) return compromiso;

    const base = this.parsearFechaHora(p.createdAt);
    if (!base) return null;
    const copia = new Date(base);
    const n = this.normalizarPrioridad(p.prioridad);
    if (n === 'muy prioritaria') {
      copia.setDate(copia.getDate() + 14);
      return copia;
    }
    if (n === 'prioritaria') {
      copia.setMonth(copia.getMonth() + 1);
      return copia;
    }
    if (n === 'media') {
      copia.setMonth(copia.getMonth() + 2);
      return copia;
    }
    if (n === 'baja') {
      copia.setMonth(copia.getMonth() + 3);
      return copia;
    }
    if (n === 'muy baja') {
      copia.setMonth(copia.getMonth() + 6);
      return copia;
    }
    return null;
  }

  private timestampActividad(valor: string | null | undefined): number {
    const fecha = this.parsearFechaHora(valor);
    return fecha ? fecha.getTime() : 0;
  }

  private parsearFechaHora(valor: unknown): Date | null {
    if (!valor) return null;
    const fecha = new Date(String(valor));
    return Number.isNaN(fecha.getTime()) ? null : fecha;
  }

  toggleSeccionBacklog(seccion: 'sprint' | 'pendientes'): void {
    this.backlogSeccionColapsada[seccion] = !this.backlogSeccionColapsada[seccion];
  }

  get proyectosBacklogFiltrados(): ProyectoTableroItem[] {
    const q = this.normalizar(this.busquedaBacklog);
    const responsable = this.normalizar(this.filtroResponsable);

    return this.proyectos.filter((p) => {
      if (responsable) {
        if (!this.coincideFiltroResponsable(p, responsable)) return false;
      }
      if (!q) return true;
      return [p.folio, p.nombreProyecto, p.responsable, p.prioridad, p.estatus]
        .some((campo) => this.normalizar(campo).includes(q));
    });
  }

  get sprintActivoItems(): ProyectoTableroItem[] {
    return this.proyectosBacklogFiltrados
      .filter((p) => {
        const n = this.normalizar(p.estatus);
        return n === 'en proceso' || n === 'en revision' || n === 'en revisión' || n === 'concluido';
      })
      .sort((a, b) => this.ordenFechaCompromiso(a) - this.ordenFechaCompromiso(b));
  }

  get backlogPendienteItems(): ProyectoTableroItem[] {
    return this.proyectosBacklogFiltrados
      .filter((p) => {
        const n = this.normalizar(p.estatus);
        return !n || n === 'no iniciado';
      })
      .sort((a, b) => this.ordenFechaCompromiso(a) - this.ordenFechaCompromiso(b));
  }

  private ordenFechaCompromiso(item: ProyectoTableroItem): number {
    const fecha = this.parsearFechaIso(item.fechaCompromiso);
    if (fecha) return fecha.getTime();
    return Number.MAX_SAFE_INTEGER - this.ordenPrioridad(item.prioridad);
  }

  rangoSprintActivo(): string {
    const items = this.sprintActivoItems;
    if (!items.length) return 'Sin fechas';

    const fechas = items
      .flatMap((p) => [this.parsearFechaIso(p.createdAt), this.parsearFechaIso(p.updatedAt)])
      .filter((f): f is Date => !!f);

    if (!fechas.length) return 'Ciclo actual';

    const min = new Date(Math.min(...fechas.map((f) => f.getTime())));
    const max = new Date(Math.max(...fechas.map((f) => f.getTime())));
    return `${this.formatearFechaCorta(min)} – ${this.formatearFechaCorta(max)}`;
  }

  contarEstatusBacklog(items: ProyectoTableroItem[], tipo: 'todo' | 'progress' | 'done'): number {
    return items.filter((p) => {
      const n = this.normalizar(p.estatus);
      if (tipo === 'done') return n === 'concluido';
      if (tipo === 'progress') return n === 'en proceso';
      return !n || n === 'no iniciado';
    }).length;
  }

  private ordenPrioridad(prioridad: string): number {
    const n = this.normalizarPrioridad(prioridad);
    if (n === 'muy prioritaria') return 0;
    if (n === 'prioritaria') return 1;
    if (n === 'media') return 2;
    if (n === 'baja') return 3;
    if (n === 'muy baja') return 4;
    if (n === 'ninguna') return 5;
    return 6;
  }

  private normalizarPrioridad(prioridad: string): string {
    const n = this.normalizar(prioridad);
    if (n === 'inmediato') return 'muy prioritaria';
    if (n === 'mediano plazo') return 'media';
    if (n === 'largo plazo') return 'baja';
    return n;
  }

  private formatearFechaCorta(fecha: Date): string {
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${fecha.getDate()} ${meses[fecha.getMonth()]}`;
  }

  get graficoDashboardActivo(): 'estado' | 'prioridad' {
    return this.slidesGraficosDashboard[this.graficoDashboardIndice]?.id || 'estado';
  }

  get slideGraficoDashboardActual() {
    return this.slidesGraficosDashboard[this.graficoDashboardIndice];
  }

  siguienteGraficoDashboard(): void {
    this.graficoDashboardIndice = (this.graficoDashboardIndice + 1) % this.slidesGraficosDashboard.length;
    this.reiniciarCarruselDashboardTimer();
    this.refrescarChartsDashboard();
  }

  anteriorGraficoDashboard(): void {
    this.graficoDashboardIndice =
      (this.graficoDashboardIndice - 1 + this.slidesGraficosDashboard.length) % this.slidesGraficosDashboard.length;
    this.reiniciarCarruselDashboardTimer();
    this.refrescarChartsDashboard();
  }

  irGraficoDashboard(indice: number): void {
    if (indice >= 0 && indice < this.slidesGraficosDashboard.length && indice !== this.graficoDashboardIndice) {
      this.graficoDashboardIndice = indice;
      this.reiniciarCarruselDashboardTimer();
      this.refrescarChartsDashboard();
    }
  }

  private refrescarChartsDashboard(): void {
    setTimeout(() => {
      this.actualizarVistaChartsDashboard();
    }, 180);
  }

  trackByResponsable(_index: number, item: CargaEquipoItem): string {
    return item.responsable;
  }

  trackByActividad(_index: number, item: ProyectoTableroItem): string {
    return item.folio || item.nombreProyecto || String(_index);
  }

  trackByActividadResponsable(_index: number, item: ActividadResponsableItem): string {
    return item.clave;
  }

  trackByGrupoProyecto(_index: number, grupo: GrupoActividadesProyecto): string {
    return grupo.folio || grupo.proyectoNombre;
  }

  desglosarActividadesTexto(texto: string | undefined): string[] {
    const raw = String(texto || '').trim();
    if (!raw) return [];

    const porLinea = raw
      .split(/\r?\n+/)
      .map((linea) => linea.trim())
      .filter(Boolean);

    const lineas = porLinea.length ? porLinea : [raw];
    const normalizadas: string[] = [];

    for (const linea of lineas) {
      const partes = linea
        .split(/(?=\s*\d+[\.\)]\s)/)
        .map((parte) => parte.trim())
        .filter(Boolean);

      const bloques = partes.length > 1 ? partes : [linea];
      for (const bloque of bloques) {
        const limpio = bloque
          .replace(/^(\d+[\.\)]\s*)/, '')
          .replace(/^[-•*–—]\s+/, '')
          .trim();
        if (limpio) normalizadas.push(limpio);
      }
    }

    return [...new Set(normalizadas)];
  }

  inferirEstadoActividad(
    indice: number,
    total: number,
    avance: number,
    estatus: string
  ): 'concluida' | 'en-curso' | 'pendiente' {
    if (this.normalizar(estatus) === 'concluido' || avance >= 100) return 'concluida';

    const completadas = Math.min(total, Math.floor((avance / 100) * total));
    if (indice < completadas) return 'concluida';
    if (indice === completadas && avance > 0) return 'en-curso';
    if (this.normalizar(estatus) === 'en proceso' && completadas === 0 && indice === 0) return 'en-curso';
    return 'pendiente';
  }

  etiquetaEstadoActividad(estatus: ActividadResponsableItem['estatus']): string {
    if (estatus === 'concluida') return 'Concluida';
    if (estatus === 'en-curso') return 'En curso';
    return 'Pendiente';
  }

  claseEstadoActividad(estatus: ActividadResponsableItem['estatus']): string {
    if (estatus === 'concluida') return 'cp-dash-act-estado--done';
    if (estatus === 'en-curso') return 'cp-dash-act-estado--progress';
    return 'cp-dash-act-estado--todo';
  }

  get actividadesResponsableSeleccionadas(): ActividadResponsableItem[] {
    if (!this.filtroResponsable) return [];

    const responsable = this.normalizar(this.filtroResponsable);
    const proyectos = this.proyectos
      .filter((p) => this.normalizar(p.responsable || 'Sin asignar') === responsable)
      .sort((a, b) => this.ordenPrioridad(a.prioridad) - this.ordenPrioridad(b.prioridad));

    const resultado: ActividadResponsableItem[] = [];

    for (const proyecto of proyectos) {
      const lineas = this.desglosarActividadesTexto(proyecto.actividadesAccion);
      const actividades = lineas.length
        ? lineas
        : [proyecto.condicionRequerimiento || proyecto.nombreProyecto || 'Actividad sin detallar'];

      actividades.forEach((actividad, indice) => {
        resultado.push({
          clave: `${proyecto.id || proyecto.folio || 'p'}-${indice}`,
          proyectoId: proyecto.id,
          proyectoNombre: proyecto.nombreProyecto || proyecto.folio,
          folio: proyecto.folio,
          actividad,
          numero: indice + 1,
          totalEnProyecto: actividades.length,
          condicionRequerimiento: proyecto.condicionRequerimiento || '',
          fechaInicio: proyecto.fechaInicio || '',
          fechaCompromiso: proyecto.fechaCompromiso || '',
          prioridad: proyecto.prioridad,
          estatus: this.inferirEstadoActividad(indice, actividades.length, proyecto.avance, proyecto.estatus)
        });
      });
    }

    return resultado;
  }

  get actividadesResponsableAgrupadas(): GrupoActividadesProyecto[] {
    const grupos = new Map<string, GrupoActividadesProyecto>();

    for (const actividad of this.actividadesResponsableSeleccionadas) {
      const clave = actividad.folio || actividad.proyectoNombre;
      if (!grupos.has(clave)) {
        grupos.set(clave, {
          folio: actividad.folio,
          proyectoNombre: actividad.proyectoNombre,
          actividades: []
        });
      }
      grupos.get(clave)!.actividades.push(actividad);
    }

    return Array.from(grupos.values());
  }

  get totalActividadesResponsable(): number {
    return this.actividadesResponsableSeleccionadas.length;
  }

  limpiarFiltroResponsable(): void {
    this.filtroResponsable = '';
  }

  seleccionarResponsable(responsable: string): void {
    this.filtroResponsable = this.filtroResponsable === responsable ? '' : responsable;
  }

  seleccionarPrioridadDashboard(prioridad: string): void {
    this.filtroPrioridadDashboard = this.filtroPrioridadDashboard === prioridad ? '' : prioridad;
  }

  prioridadDashboardActiva(prioridad: string): boolean {
    return this.filtroPrioridadDashboard === prioridad;
  }

  limpiarFiltroPrioridadDashboard(): void {
    if (!this.filtroPrioridadDashboard) return;
    this.filtroPrioridadDashboard = '';
  }

  onPrioridadChartClick(_event: any): void {
    // El gráfico radial de prioridad ya no filtra desde el chart.
  }

  mezclaCargaEquipo(responsable: string, maxProyectos: number): {
    concluidos: number;
    enCurso: number;
    pendientes: number;
    anchoConcluidos: number;
    anchoEnCurso: number;
    anchoPendientes: number;
  } {
    const r = this.resumenCargaEquipo(responsable);
    const base = Math.max(maxProyectos, 1);
    return {
      ...r,
      anchoConcluidos: Math.round((r.concluidos / base) * 100),
      anchoEnCurso: Math.round((r.enCurso / base) * 100),
      anchoPendientes: Math.round((r.pendientes / base) * 100)
    };
  }

  colorPrioridadSistema(prioridad: string): string {
    const clave = this.prioridadesRegistro.find((p) => this.normalizarPrioridad(p) === this.normalizarPrioridad(prioridad));
    if (clave && this.coloresPrioridadSistema[clave]) {
      return this.coloresPrioridadSistema[clave];
    }
    return '#94a3b8';
  }

  formatearFechaProyecto(valor: string | null | undefined): string {
    const fecha = this.parsearFechaIso(valor);
    if (!fecha) return '—';
    const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    return `${fecha.getDate()} ${meses[fecha.getMonth()]} ${fecha.getFullYear()}`;
  }

  /** Muestra fecha/hora ya guardada en hora México (YYYY-MM-DD HH:mm:ss). */
  formatearFechaHoraAuditoria(valor: string | null | undefined): string {
    const crudo = String(valor || '').trim();
    if (!crudo) return '—';
    const match = crudo.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    if (match) {
      const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
      const day = Number(match[3]);
      const month = Number(match[2]) - 1;
      const year = match[1];
      return `${day} ${meses[month]} ${year}, ${match[4]}:${match[5]}`;
    }
    return this.formatearFechaProyecto(crudo);
  }

  resumenCargaEquipo(responsable: string): { concluidos: number; enCurso: number; pendientes: number } {
    const items = this.proyectos.filter((p) => (p.responsable || 'Sin asignar') === responsable);
    let concluidos = 0;
    let enCurso = 0;
    let pendientes = 0;

    for (const p of items) {
      const estatus = this.normalizar(p.estatus);
      if (estatus === 'concluido' || p.avance >= 100) {
        concluidos += 1;
      } else if (estatus === 'en proceso' || p.avance > 0) {
        enCurso += 1;
      } else {
        pendientes += 1;
      }
    }

    return { concluidos, enCurso, pendientes };
  }

  abrirRegistro(): void {
    if (this.esConsultaEmpresa) return;
    this.registroModo = 'crear';
    this.registroEditarIndice = null;
    this.errorRegistro = '';
    this.formRegistro = this.formRegistroVacio();
    this.formRegistro.empresaId = this.empresaSeleccionadaId;
    this.formRegistro.empresaNombre = this.empresaSeleccionadaNombre === 'Todas las empresas' ? '' : this.empresaSeleccionadaNombre;
    this.formRegistro.folio = this.generarFolioAutomatico();
    this.sincronizarBusquedasRegistro();
    this.mostrarRegistro = true;
  }

  abrirEdicionProyecto(
    proyecto: ProyectoTableroItem,
    indice: number,
    grupo: GrupoGestionProyecto | null = null
  ): void {
    if (!this.puedeEditarProyectoGestion(grupo || this.grupoGestionSeleccionado)) return;
    this.registroModo = 'editar';
    this.registroEditarIndice = indice;
    this.registroEditarGrupo = grupo || this.grupoGestionSeleccionado;
    this.errorRegistro = '';
    this.formRegistro = this.proyectoAFormRegistro(proyecto);
    this.sincronizarBusquedasRegistro();
    this.mostrarRegistro = true;
  }

  cerrarRegistro(): void {
    if (this.guardandoRegistro) return;
    this.mostrarRegistro = false;
    this.errorRegistro = '';
    this.registroModo = 'crear';
    this.registroEditarIndice = null;
    this.registroEditarGrupo = null;
    this.cerrarComboboxesRegistro();
  }

  private generarFolioAutomatico(): string {
    const hoy = new Date();
    const dd = String(hoy.getDate()).padStart(2, '0');
    const mm = String(hoy.getMonth() + 1).padStart(2, '0');
    const yy = String(hoy.getFullYear()).slice(-2);
    const prefijo = `SP-${dd}${mm}${yy}-`;

    const candidatos = [...this.proyectos, ...this.proyectosGestion]
      .map((p) => String(p?.folio || ''))
      .filter((folio) => folio.startsWith(prefijo))
      .map((folio) => {
        const sec = Number.parseInt(folio.substring(prefijo.length), 10);
        return Number.isFinite(sec) ? sec : 0;
      });

    const siguiente = (candidatos.length ? Math.max(...candidatos) : 0) + 1;
    return `${prefijo}${String(siguiente).padStart(3, '0')}`;
  }

  anchoCargaEquipo(item: CargaEquipoItem): number {
    if (!item.maxProyectos) return 0;
    return Math.round((item.total / item.maxProyectos) * 100);
  }

  etiquetaAvanceInstructor(item: ProgresoActividadesItem): string {
    if (!item.totalActividades) return '0%';
    return `${item.avancePromedio}%`;
  }

  estadoAvanceInstructor(avance: number): 'done' | 'progress' | 'todo' {
    if (avance >= 100) return 'done';
    if (avance > 0) return 'progress';
    return 'todo';
  }

  guardarRegistro(): void {
    if (this.registroModo === 'editar' && !this.puedeEditarProyectoGestion(this.grupoGestionSeleccionado)) {
      this.errorRegistro = 'No tienes permiso para editar este proyecto.';
      return;
    }
    const nombre = String(this.formRegistro.nombreProyecto || '').trim();
    if (!nombre) {
      this.errorRegistro = 'El nombre del proyecto es obligatorio.';
      return;
    }

    if (this.registroModo === 'editar' && this.registroEditarIndice !== null) {
      const base = this.proyectosGestion[this.registroEditarIndice];
      if (!base) {
        this.errorRegistro = 'No se encontró el proyecto a editar.';
        return;
      }

      const actualizado = this.formRegistroAProyecto(base, this.formRegistro);
      this.aplicarEdicionProyectoDesdeRegistro(actualizado, this.registroEditarGrupo, this.registroEditarIndice);

      const nuevaClave = `${actualizado.empresaId || 'sin-empresa'}|${this.normalizar(actualizado.folio || actualizado.nombreProyecto || `idx-${this.registroEditarIndice}`)}`;
      this.gestionProyectoSeleccionadoClave = nuevaClave;
      this.gestionNivelVista = 'actividades';
      this.gestionCambiosPendientes = true;
      this.persistirBorradorGestion();
      this.reconstruirGestionVista();

      this.mostrarRegistro = false;
      this.registroModo = 'crear';
      this.registroEditarIndice = null;
      this.registroEditarGrupo = null;
      this.guardarGestion();
      return;
    }

    this.guardandoRegistro = true;
    this.errorRegistro = '';

    const equipo = this.componerResponsablesDesdeForm(this.formRegistro);
    this.backend.crearControlProyecto({
      empresaId: this.formRegistro.empresaId,
      empresaNombre: this.formRegistro.empresaNombre,
      folio: this.formRegistro.folio.trim() || undefined,
      nombreProyecto: nombre,
      item: this.formRegistro.item.trim(),
      condicionRequerimiento: this.formRegistro.condicionRequerimiento.trim(),
      actividadesAccion: this.formRegistro.actividadesAccion.trim(),
      referenciaNormativa: this.formRegistro.referenciaNormativa.trim(),
      responsable: equipo.responsable,
      responsableUsuarioIds: equipo.responsableUsuarioIds,
      fechaInicio: this.formRegistro.fechaInicio || undefined,
      fechaCompromiso: this.formRegistro.fechaCompromiso || undefined,
      duracionEstimada: this.formRegistro.duracionEstimada || undefined,
      entregables: this.formRegistro.entregables.trim(),
      prioridad: this.formRegistro.prioridad || undefined,
      estatus: this.formRegistro.estatus || undefined,
      avance: this.formRegistro.avance
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.guardandoRegistro = false;
          if (!res?.success) {
            this.errorRegistro = res?.message || 'No se pudo registrar el proyecto.';
            return;
          }
          this.mostrarRegistro = false;
          // Recargar con el filtro actual; la empresa elegida en el modal puede ser distinta.
          this.cargarDashboard();
        },
        error: (err) => {
          this.guardandoRegistro = false;
          this.errorRegistro = err?.error?.message || 'No se pudo registrar el proyecto.';
        }
      });
  }

  private formRegistroVacio(): FormRegistroProyecto {
    return {
      empresaId: null,
      empresaNombre: '',
      nombreProyecto: '',
      folio: '',
      item: '',
      condicionRequerimiento: '',
      actividadesAccion: '',
      referenciaNormativa: '',
      responsable: '',
      responsableUsuarioId: null,
      colaboradores: [],
      colaboradoresUsuarioIds: [],
      fechaInicio: '',
      fechaCompromiso: '',
      duracionEstimada: '',
      avance: 0,
      entregables: '',
      prioridad: 'Media',
      estatus: 'No iniciado'
    };
  }

  private proyectoAFormRegistro(proyecto: ProyectoTableroItem): FormRegistroProyecto {
    const ids = this.parseResponsableUsuarioIds(proyecto.responsableUsuarioIds);
    const lista = this.responsablesDe(proyecto);
    const principal = lista[0] || '';
    const colaboradores = lista.slice(1);
    return {
      empresaId: proyecto.empresaId || null,
      empresaNombre: proyecto.empresaNombre || '',
      nombreProyecto: proyecto.nombreProyecto || '',
      folio: proyecto.folio || '',
      item: proyecto.item || '',
      condicionRequerimiento: proyecto.condicionRequerimiento || '',
      actividadesAccion: proyecto.actividadesAccion || '',
      referenciaNormativa: proyecto.referenciaNormativa || '',
      responsable: principal,
      responsableUsuarioId: ids[0] || this.resolverUsuarioIdPorNombre(principal),
      colaboradores,
      colaboradoresUsuarioIds: ids.slice(1),
      fechaInicio: proyecto.fechaInicio || '',
      fechaCompromiso: proyecto.fechaCompromiso || '',
      duracionEstimada: proyecto.duracionEstimada || '',
      avance: proyecto.avance,
      entregables: proyecto.entregables || '',
      prioridad: proyecto.prioridad || 'Media',
      estatus: proyecto.estatus || 'No iniciado'
    };
  }

  /**
   * Aplica datos generales del proyecto a todas las actividades del grupo.
   * Mutación in-place para no romper referencias usadas por la vista agrupada.
   */
  private aplicarEdicionProyectoDesdeRegistro(
    actualizado: ProyectoTableroItem,
    grupo: GrupoGestionProyecto | null,
    indiceFallback: number
  ): void {
    const indices = grupo?.actividades?.length
      ? grupo.actividades.map((a) => a.indice)
      : [indiceFallback];

    const camposCompartidos: Partial<ProyectoTableroItem> = {
      empresaId: actualizado.empresaId,
      empresaNombre: actualizado.empresaNombre,
      folio: actualizado.folio,
      nombreProyecto: actualizado.nombreProyecto,
      responsable: actualizado.responsable,
      responsableUsuarioIds: actualizado.responsableUsuarioIds,
      prioridad: actualizado.prioridad,
      duracionEstimada: actualizado.duracionEstimada || ''
    };

    for (const indice of indices) {
      const fila = this.proyectosGestion[indice];
      if (!fila) continue;
      Object.assign(fila, camposCompartidos);
    }

    // Fecha y estatus son de cada actividad. Copiarlos al resto reescribía la base.
    const filaEditada = this.proyectosGestion[indiceFallback];
    if (filaEditada) {
      filaEditada.fechaInicio = actualizado.fechaInicio;
      filaEditada.fechaCompromiso = actualizado.fechaCompromiso;
      filaEditada.estatus = actualizado.estatus;
      filaEditada.avance = actualizado.avance;
    }
  }

  private formRegistroAProyecto(base: ProyectoTableroItem, form: FormRegistroProyecto): ProyectoTableroItem {
    const equipo = this.componerResponsablesDesdeForm(form);
    return {
      ...base,
      empresaId: form.empresaId,
      empresaNombre: form.empresaNombre.trim(),
      folio: form.folio.trim(),
      nombreProyecto: form.nombreProyecto.trim(),
      item: form.item.trim(),
      condicionRequerimiento: form.condicionRequerimiento.trim(),
      actividadesAccion: form.actividadesAccion.trim(),
      referenciaNormativa: form.referenciaNormativa.trim(),
      responsable: equipo.responsable,
      responsableUsuarioIds: equipo.responsableUsuarioIds,
      fechaInicio: form.fechaInicio,
      fechaCompromiso: form.fechaCompromiso,
      duracionEstimada: form.duracionEstimada || '',
      avance: this.normalizarAvance(form.avance),
      entregables: form.entregables.trim(),
      prioridad: form.prioridad,
      estatus: form.estatus
    };
  }

  sincronizarGestionDesdeProyectos(): void {
    this.proyectosGestion = this.proyectos.map((p) => ({ ...p }));
    this.gestionCambiosPendientes = false;
    this.errorGestion = '';
    this.borradorGestionRecuperado = false;
    // Baseline = estado de BD; el borrador local se aplica después para marcar dirty.
    this.capturarBaselineGestion();
    if (this.restaurarBorradorGestionSiExiste()) {
      this.gestionCambiosPendientes = true;
      this.borradorGestionRecuperado = true;
    }
    this.limpiarFiltrosActividadesGestion();
    this.reconstruirGestionVista();
  }

  marcarGestionCambios(): void {
    if (this.esConsultaEmpresa) return;
    this.gestionCambiosPendientes = true;
    this.errorGestion = '';
    this.persistirBorradorGestion();
  }

  private actividadGestionPorIndice(indice: number): ProyectoTableroItem | null {
    return this.proyectosGestion[indice] || null;
  }

  private puedeEditarIndiceGestion(indice: number): boolean {
    return this.puedeEditarActividadGestion(
      this.actividadGestionPorIndice(indice),
      this.grupoGestionSeleccionado
    );
  }

  /** Al guardar: solo actividades que el usuario puede editar (responsable o admin). */
  private puedeEditarActividadAlGuardar(actividad: ProyectoTableroItem): boolean {
    return this.puedeEditarActividadGestion(actividad);
  }

  /** Firma de una actividad para detectar cambios reales antes de enviar al backend. */
  private firmaActividadGestion(p: ProyectoTableroItem): string {
    return JSON.stringify({
      id: p.id || null,
      empresaId: p.empresaId || null,
      folio: String(p.folio || '').trim(),
      nombreProyecto: String(p.nombreProyecto || '').trim(),
      item: String(p.item || '').trim(),
      actividadesAccion: String(p.actividadesAccion || '').trim(),
      condicionRequerimiento: String(p.condicionRequerimiento || '').trim(),
      referenciaNormativa: String(p.referenciaNormativa || '').trim(),
      observaciones: String(p.observaciones || '').trim(),
      entregables: String(p.entregables || '').trim(),
      responsable: String(p.responsable || '').trim(),
      responsableUsuarioIds: this.parseResponsableUsuarioIds(p.responsableUsuarioIds),
      fechaInicio: this.fechaInputGestion(p.fechaInicio),
      fechaCompromiso: this.fechaInputGestion(p.fechaCompromiso),
      duracionEstimada: String(p.duracionEstimada || '').trim(),
      prioridad: String(p.prioridad || '').trim(),
      estatus: String(p.estatus || '').trim(),
      avance: Number(p.avance) || 0,
      orden: Number(p.orden) || 0
    });
  }

  private gestionBaselinePorId = new Map<number, string>();

  private capturarBaselineGestion(): void {
    this.gestionBaselinePorId.clear();
    for (const p of this.proyectosGestion) {
      const id = Number(p?.id || 0);
      if (Number.isInteger(id) && id > 0) {
        this.gestionBaselinePorId.set(id, this.firmaActividadGestion(p));
      }
    }
  }

  /** ¿La actividad cambió respecto al último sync con BD? */
  private actividadGestionTieneCambios(p: ProyectoTableroItem): boolean {
    if (!p?.id) return true;
    const id = Number(p.id);
    const base = this.gestionBaselinePorId.get(id);
    if (!base) return true;
    return base !== this.firmaActividadGestion(p);
  }

  get proyectosGestionVisibles(): ProyectoTableroItem[] {
    const q = this.normalizar(this.busquedaGestion);
    if (!q) return this.proyectosGestion;
    return this.proyectosGestion.filter((p) =>
      [
        p.folio,
        p.nombreProyecto,
        p.item,
        p.condicionRequerimiento,
        p.actividadesAccion,
        p.referenciaNormativa,
        p.responsable,
        p.entregables,
        p.prioridad,
        p.estatus
      ].some((campo) => this.normalizar(campo).includes(q))
    );
  }

  onAvanceGestionChange(proyecto: ProyectoTableroItem): void {
    if (!this.puedeEditarActividadGestion(proyecto, this.grupoGestionSeleccionado)) return;
    const avance = this.normalizarAvance(proyecto.avance);
    proyecto.avance = avance;
    if (avance >= 100) proyecto.estatus = 'Concluido';
    else if (avance >= 75) proyecto.estatus = 'En revisión';
    else if (avance > 0) proyecto.estatus = 'En proceso';
    else proyecto.estatus = 'No iniciado';
    this.marcarGestionCambios();
  }

  refrescarDesdeBd(): void {
    if (this.sincronizandoDrive || this.guardandoGestion) return;
    this.sincronizandoDrive = true;
    this.errorGestion = '';
    this.backend.refrescarControlProyectosDesdeBd(this.empresaSeleccionadaId || undefined)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.sincronizandoDrive = false;
          if (!res?.success) {
            this.errorGestion = res?.message || 'No se pudo actualizar desde la base de datos.';
            return;
          }
          this.aplicarDashboard(res);
          this.sincronizarGestionDesdeProyectos();
        },
        error: (err) => {
          this.sincronizandoDrive = false;
          this.errorGestion = err?.error?.message || 'No se pudo actualizar desde la base de datos.';
        }
      });
  }

  indiceGestionProyecto(proyecto: ProyectoTableroItem): number {
    return this.proyectosGestion.findIndex((p) =>
      (p.id && proyecto.id && p.id === proyecto.id)
      || (p.folio && proyecto.folio && p.folio === proyecto.folio && p.nombreProyecto === proyecto.nombreProyecto)
      || p === proyecto
    );
  }

  agregarFilaGestion(): void {
    this.proyectosGestion = [
      ...this.proyectosGestion,
      {
        empresaId: this.empresaSeleccionadaId,
        empresaNombre: this.empresaSeleccionadaNombre === 'Todas las empresas' ? '' : this.empresaSeleccionadaNombre,
        folio: '',
        nombreProyecto: '',
        item: '1',
        condicionRequerimiento: '',
        actividadesAccion: '',
        referenciaNormativa: '',
        responsable: '',
        fechaInicio: '',
        fechaCompromiso: '',
        entregables: '',
        observaciones: '',
        prioridad: 'Media',
        estatus: 'No iniciado',
        avance: 0
      }
    ];
    this.gestionCambiosPendientes = true;
    this.persistirBorradorGestion();
    this.reconstruirGestionVista();
  }

  agregarActividadAProyecto(grupo: GrupoGestionProyecto): void {
    this.agregarActividadAProyectoYGuardar(grupo);
  }

  toggleMenuAgregarActividad(event: Event): void {
    event.stopPropagation();
    if (!this.puedeEditarProyectoGestion(this.grupoGestionSeleccionado)) return;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
    this.cerrarMenuResponsablesGestion();
    this.menuAgregarActividadAbierto = !this.menuAgregarActividadAbierto;
  }

  toggleMenuPrioridadGestion(event: Event, indice: number): void {
    event.stopPropagation();
    if (!this.puedeEditarIndiceGestion(indice)) return;
    this.menuAgregarActividadAbierto = false;
    this.cerrarMenuEstatusGestion();
    this.cerrarMenuResponsablesGestion();
    if (this.menuPrioridadGestionIndice === indice) {
      this.cerrarMenuPrioridadGestion();
      return;
    }
    const target = event.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect();
    const menuWidth = 180;
    const menuApproxHeight = 280;
    const gap = 6;
    let top = (rect?.bottom || 0) + gap;
    let left = Math.max(8, (rect?.right || menuWidth) - menuWidth);

    if (rect && top + menuApproxHeight > window.innerHeight - 8) {
      top = Math.max(8, rect.top - menuApproxHeight - gap);
    }
    if (left + menuWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - menuWidth - 8);
    }

    this.menuPrioridadGestionIndice = indice;
    this.menuPrioridadGestionStyle = {
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`
    };
  }

  cerrarMenuPrioridadGestion(): void {
    this.menuPrioridadGestionIndice = null;
    this.menuPrioridadGestionStyle = null;
  }

  toggleMenuEstatusGestion(event: Event, indice: number): void {
    event.stopPropagation();
    if (!this.puedeEditarIndiceGestion(indice)) return;
    this.menuAgregarActividadAbierto = false;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuResponsablesGestion();
    if (this.menuEstatusGestionIndice === indice) {
      this.cerrarMenuEstatusGestion();
      return;
    }
    const target = event.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect();
    const menuWidth = 200;
    const menuApproxHeight = 220;
    const gap = 6;
    // Preferir siempre debajo del botón; solo subir si no cabe abajo.
    let top = (rect?.bottom || 0) + gap;
    let left = Math.max(8, rect?.left || 0);

    if (rect && top + menuApproxHeight > window.innerHeight - 8) {
      const espacioAbajo = window.innerHeight - rect.bottom - 8;
      if (espacioAbajo < 120) {
        top = Math.max(8, rect.top - menuApproxHeight - gap);
      }
    }
    if (left + menuWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - menuWidth - 8);
    }

    this.menuEstatusGestionIndice = indice;
    this.menuEstatusGestionStyle = {
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`
    };
  }

  cerrarMenuEstatusGestion(): void {
    this.menuEstatusGestionIndice = null;
    this.menuEstatusGestionStyle = null;
  }

  toggleMenuResponsablesGestion(event: Event, indice: number): void {
    event.stopPropagation();
    if (!this.puedeEditarIndiceGestion(indice)) return;
    this.menuAgregarActividadAbierto = false;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
    if (this.menuResponsablesGestionIndice === indice) {
      this.cerrarMenuResponsablesGestion();
      return;
    }
    this.busquedaResponsablesGestion = '';
    const target = event.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect();
    const menuWidth = 260;
    const menuApproxHeight = 320;
    const gap = 6;
    let top = (rect?.bottom || 0) + gap;
    let left = Math.max(8, rect?.left || 0);

    if (rect && top + menuApproxHeight > window.innerHeight - 8) {
      top = Math.max(8, rect.top - menuApproxHeight - gap);
    }
    if (left + menuWidth > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - menuWidth - 8);
    }

    this.menuResponsablesGestionIndice = indice;
    this.menuResponsablesGestionStyle = {
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`
    };
  }

  cerrarMenuResponsablesGestion(): void {
    this.menuResponsablesGestionIndice = null;
    this.menuResponsablesGestionStyle = null;
    this.busquedaResponsablesGestion = '';
  }

  parseResponsables(valor: string | null | undefined): string[] {
    const s = String(valor || '').trim();
    if (!s || this.normalizar(s) === 'sin asignar') return [];
    if (s.startsWith('[')) {
      try {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) {
          return parsed.map((x) => String(x || '').trim()).filter(Boolean);
        }
      } catch {
        /* texto plano */
      }
    }
    return s.split(/\s*\|\s*/).map((x) => x.trim()).filter(Boolean);
  }

  parseResponsableUsuarioIds(valor: number[] | string | null | undefined): number[] {
    if (Array.isArray(valor)) {
      return valor
        .map((x) => Number(x))
        .filter((n) => Number.isInteger(n) && n > 0);
    }
    const s = String(valor || '').trim();
    if (!s) return [];
    if (s.startsWith('[')) {
      try {
        const parsed = JSON.parse(s);
        if (Array.isArray(parsed)) {
          return parsed
            .map((x) => Number(x))
            .filter((n) => Number.isInteger(n) && n > 0);
        }
      } catch {
        /* texto plano */
      }
    }
    return s.split(/\s*\|\s*/)
      .map((x) => Number(String(x || '').trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  }

  serializeResponsables(lista: string[]): string {
    const unique: string[] = [];
    const seen = new Set<string>();
    for (const nombre of lista || []) {
      const limpio = String(nombre || '').trim();
      if (!limpio || this.normalizar(limpio) === 'sin asignar') continue;
      const key = this.normalizar(limpio);
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(limpio);
    }
    return unique.join(this.RESPONSABLE_SEP);
  }

  private quitarTituloProfesional(texto: string): string {
    return String(texto || '')
      .replace(/^(ing\.?|lic\.?|mtro\.?|mtra\.?|dr\.?|dra\.?|arq\.?|c\.?p\.?)\s+/i, '')
      .trim();
  }

  private tokensNombre(texto: string): string[] {
    return this.normalizar(this.quitarTituloProfesional(texto))
      .split(/\s+/)
      .filter(Boolean);
  }

  private contieneTodosLosTokens(haystack: string, needle: string): boolean {
    const tokensNeedle = this.tokensNombre(needle);
    if (!tokensNeedle.length) return false;
    const tokensHay = new Set(this.tokensNombre(haystack));
    return tokensNeedle.every((t) => tokensHay.has(t));
  }

  /**
   * Resuelve el ID de trabajador a partir del nombre mostrado.
   * Exige coincidencia única (nombre completo o nombre+apellido) para evitar homónimos.
   */
  resolverUsuarioIdPorNombre(nombreResponsable: string): number | null {
    const limpio = this.normalizar(this.quitarTituloProfesional(nombreResponsable));
    if (!limpio || limpio === 'sin asignar') return null;

    const exactos = this.usuariosInternos.filter(
      (u) => this.normalizar(u.nombreCompleto) === limpio
    );
    if (exactos.length === 1) return exactos[0].id;

    const porNombreApellido = this.usuariosInternos.filter((u) => {
      const nom = this.normalizar(u.nombre);
      const ape = this.normalizar(u.apellido);
      if (!nom) return false;
      if (!this.contieneTodosLosTokens(limpio, nom)) return false;
      if (ape && !this.contieneTodosLosTokens(limpio, ape)) return false;
      // Si el responsable no trae apellido, solo aceptar si el nombre completo
      // del usuario empieza igual y no hay homónimos.
      if (!ape) return this.normalizar(u.nombreCompleto) === limpio;
      return true;
    });
    if (porNombreApellido.length === 1) return porNombreApellido[0].id;

    // Prefijo único: "Ing. José Luis" → "José Luis García" (solo si no hay ambigüedad)
    const porPrefijo = this.usuariosInternos.filter((u) => {
      const full = this.normalizar(u.nombreCompleto);
      return full === limpio || full.startsWith(`${limpio} `) || limpio.startsWith(`${full} `);
    });
    if (porPrefijo.length === 1) return porPrefijo[0].id;

    return null;
  }

  resolverUsuarioIdsPorResponsables(responsableCampo: string): number[] {
    const ids: number[] = [];
    const seen = new Set<number>();
    for (const nombre of this.parseResponsables(responsableCampo)) {
      const id = this.resolverUsuarioIdPorNombre(nombre);
      if (id && !seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  }

  private sincronizarIdsResponsables(proyecto: ProyectoTableroItem): void {
    const existentes = this.parseResponsableUsuarioIds(proyecto.responsableUsuarioIds);
    const resueltos = this.resolverUsuarioIdsPorResponsables(proyecto.responsable || '');
    const merged = Array.from(new Set([...existentes, ...resueltos]));
    // Si cambió la lista de nombres, preferir IDs que correspondan a esos nombres
    const porNombres = resueltos.length ? resueltos : merged;
    proyecto.responsableUsuarioIds = porNombres;
  }

  private coincideResponsableConPerfil(
    responsable: string,
    perfil: { nombre: string; apellido: string; completo: string },
    miId: number | null
  ): boolean {
    const limpio = this.normalizar(this.quitarTituloProfesional(responsable));
    if (!limpio) return false;

    // 1) Nombre completo exacto (sin título)
    if (perfil.completo && limpio === perfil.completo) return true;

    // 2) Nombre + apellido (ambos deben aparecer en el responsable)
    if (perfil.nombre && perfil.apellido) {
      if (this.contieneTodosLosTokens(limpio, perfil.nombre)
        && this.contieneTodosLosTokens(limpio, perfil.apellido)) {
        return true;
      }
    }

    // 3) Resolver contra catálogo por ID (cubre "Ing. José Luis" → usuario único)
    const resuelto = this.resolverUsuarioIdPorNombre(responsable);
    if (miId && resuelto === miId) return true;

    return false;
  }

  responsablesDe(proyecto: ProyectoTableroItem | null | undefined): string[] {
    return this.parseResponsables(proyecto?.responsable);
  }

  responsablePrincipal(proyecto: ProyectoTableroItem | null | undefined): string {
    return this.responsablesDe(proyecto)[0] || 'Sin asignar';
  }

  colaboradoresDe(proyecto: ProyectoTableroItem | null | undefined): string[] {
    return this.responsablesDe(proyecto).slice(1);
  }

  colaboradoresCountGrupo(grupo: GrupoGestionProyecto | null | undefined): number {
    const base = grupo?.actividades?.[0]?.proyecto;
    return this.colaboradoresDe(base).length;
  }

  actividadTieneResponsable(proyecto: ProyectoTableroItem, nombre: string): boolean {
    const target = this.normalizar(nombre);
    return this.responsablesDe(proyecto).some((r) => this.normalizar(r) === target);
  }

  actividadEsColaborador(proyecto: ProyectoTableroItem, nombre: string): boolean {
    const target = this.normalizar(nombre);
    return this.colaboradoresDe(proyecto).some((r) => this.normalizar(r) === target);
  }

  esResponsablePrincipalDe(proyecto: ProyectoTableroItem, nombre: string): boolean {
    const principal = this.responsablePrincipal(proyecto);
    if (!nombre || principal === 'Sin asignar') return false;
    return this.normalizar(principal) === this.normalizar(nombre);
  }

  coincideFiltroResponsable(proyecto: { responsable?: string } | null | undefined, responsableFiltro: string): boolean {
    const target = this.normalizar(responsableFiltro);
    if (!target) return true;
    const lista = this.parseResponsables(proyecto?.responsable);
    if (!lista.length) return target === 'sin asignar';
    return lista.some((r) => this.normalizar(r) === target);
  }

  private aplicarEquipoActividad(
    proyecto: ProyectoTableroItem,
    principal: string,
    colaboradores: string[]
  ): void {
    const principalLimpio = String(principal || '').trim();
    const cols = colaboradores
      .map((n) => String(n || '').trim())
      .filter((n) => n && this.normalizar(n) !== this.normalizar(principalLimpio));
    const lista = principalLimpio ? [principalLimpio, ...cols] : cols;
    proyecto.responsable = this.serializeResponsables(lista) || 'Sin asignar';
    proyecto.responsableUsuarioIds = this.resolverUsuarioIdsPorResponsables(proyecto.responsable);
    this.marcarGestionCambios();
  }

  /** Cambia el responsable principal de la actividad; los demás quedan como colaboradores. */
  setResponsablePrincipalActividad(proyecto: ProyectoTableroItem, nombre: string): void {
    if (!this.puedeEditarActividadGestion(proyecto, this.grupoGestionSeleccionado)) return;
    const actual = this.responsablePrincipal(proyecto);
    if (this.normalizar(actual) === this.normalizar(nombre)) return;
    const resto = this.responsablesDe(proyecto).filter(
      (r) => this.normalizar(r) !== this.normalizar(nombre)
    );
    this.aplicarEquipoActividad(proyecto, nombre, resto);
  }

  /** Agrega/quita colaboradores sin tocar al responsable principal. */
  toggleColaboradorActividad(proyecto: ProyectoTableroItem, nombre: string): void {
    if (!this.puedeEditarActividadGestion(proyecto, this.grupoGestionSeleccionado)) return;
    const principal = this.responsablePrincipal(proyecto);
    if (this.normalizar(nombre) === this.normalizar(principal) && principal !== 'Sin asignar') {
      return;
    }
    const cols = this.colaboradoresDe(proyecto);
    const target = this.normalizar(nombre);
    const idx = cols.findIndex((r) => this.normalizar(r) === target);
    if (idx >= 0) cols.splice(idx, 1);
    else cols.push(nombre);
    const principalValido = principal !== 'Sin asignar' ? principal : '';
    this.aplicarEquipoActividad(proyecto, principalValido, cols);
  }

  /** @deprecated Usar setResponsablePrincipalActividad / toggleColaboradorActividad */
  toggleResponsableActividad(proyecto: ProyectoTableroItem, nombre: string): void {
    const principal = this.responsablePrincipal(proyecto);
    if (this.normalizar(nombre) === this.normalizar(principal) || principal === 'Sin asignar') {
      this.setResponsablePrincipalActividad(proyecto, nombre);
      return;
    }
    if (this.actividadEsColaborador(proyecto, nombre)) {
      this.toggleColaboradorActividad(proyecto, nombre);
      return;
    }
    this.toggleColaboradorActividad(proyecto, nombre);
  }

  get usuariosResponsablesGestionFiltrados(): string[] {
    const q = this.normalizar(this.busquedaResponsablesGestion);
    const base = this.usuariosInternosNombres.length
      ? this.usuariosInternosNombres
      : this.responsablesTablero.filter((r) => this.normalizar(r) !== 'sin asignar');
    if (!q) return base;
    return base.filter((n) => this.normalizar(n).includes(q));
  }

  seleccionarEstatusGestion(proyecto: ProyectoTableroItem, estatus: string): void {
    if (!this.puedeEditarActividadGestion(proyecto, this.grupoGestionSeleccionado)) return;
    proyecto.estatus = estatus;
    proyecto.avance = this.avancePorEstatusActividad(estatus);
    this.cerrarMenuEstatusGestion();
    this.marcarGestionCambios();
  }

  seleccionarPrioridadGestion(proyecto: ProyectoTableroItem, prioridad: string): void {
    if (!this.puedeEditarActividadGestion(proyecto, this.grupoGestionSeleccionado)) return;
    proyecto.prioridad = prioridad;
    this.cerrarMenuPrioridadGestion();
    this.marcarGestionCambios();
  }

  agregarActividadAProyectoYGuardar(grupo: GrupoGestionProyecto): void {
    if (!this.puedeEditarProyectoGestion(grupo)) {
      this.errorGestion = 'No tienes permiso para agregar actividades.';
      return;
    }
    this.menuAgregarActividadAbierto = false;
    this.cerrarMenuPrioridadGestion();
    this.cerrarMenuEstatusGestion();
    const base = grupo.actividades[0]?.proyecto;
    if (!base) {
      this.errorGestion = 'No se encontró el proyecto base para agregar actividades.';
      return;
    }
    if (this.guardandoActividadGestion || this.guardandoGestion) return;

    // Si hay cambios pendientes, guardarlos primero y luego crear la actividad.
    if (this.gestionCambiosPendientes) {
      this.errorGestion = '';
      this.guardandoActividadGestion = true;
      this.guardarGestionYContinuar(() => {
        this.guardandoActividadGestion = false;
        const grupoActual = this.gestionAgrupadaLista.find((g) => g.clave === grupo.clave) || grupo;
        this.crearActividadNuevaEnProyecto(grupoActual);
      });
      return;
    }

    this.crearActividadNuevaEnProyecto(grupo);
  }

  private crearActividadNuevaEnProyecto(grupo: GrupoGestionProyecto): void {
    const base = grupo.actividades[0]?.proyecto;
    if (!base) {
      this.errorGestion = 'No se encontró el proyecto base para agregar actividades.';
      return;
    }
    if (this.guardandoActividadGestion || this.guardandoGestion) return;

    const siguienteOrden = Math.max(
      0,
      ...grupo.actividades.map((a) => Number(a.proyecto.orden) || 0)
    ) + 1;
    const siguienteItem = String(
      Math.max(
        siguienteOrden - 1,
        ...grupo.actividades.map((a) => Number.parseInt(String(a.proyecto.item || '0'), 10) || 0)
      ) + 1
    );

    this.guardandoActividadGestion = true;
    this.errorGestion = '';
    const claveSeleccion = grupo.clave;

    this.backend.crearControlProyecto({
      empresaId: base.empresaId ?? this.empresaSeleccionadaId,
      empresaNombre: base.empresaNombre || '',
      folio: base.folio || undefined,
      nombreProyecto: base.nombreProyecto || grupo.nombreProyecto || 'Proyecto sin nombre',
      item: siguienteItem,
      condicionRequerimiento: '',
      actividadesAccion: '',
      referenciaNormativa: '',
      responsable: base.responsable || '',
      responsableUsuarioIds: this.parseResponsableUsuarioIds(base.responsableUsuarioIds).length
        ? this.parseResponsableUsuarioIds(base.responsableUsuarioIds)
        : this.resolverUsuarioIdsPorResponsables(base.responsable || ''),
      fechaInicio: base.fechaInicio || undefined,
      fechaCompromiso: base.fechaCompromiso || undefined,
      duracionEstimada: base.duracionEstimada || undefined,
      entregables: '',
      observaciones: '',
      prioridad: base.prioridad || 'Media',
      estatus: 'No iniciado',
      avance: 0,
      orden: siguienteOrden
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          if (!res?.success) {
            this.guardandoActividadGestion = false;
            this.errorGestion = res?.message || 'No se pudo agregar la actividad.';
            return;
          }

          const restaurarVista = () => {
            this.guardandoActividadGestion = false;
            this.sincronizarGestionDesdeProyectos();
            this.gestionProyectoSeleccionadoClave = claveSeleccion;
            this.gestionNivelVista = 'actividades';
            this.asegurarSeleccionProyectoGestion();
          };

          // El endpoint ya devuelve dashboard; si no, recargar para no vaciar la gestión.
          if (Array.isArray(res?.actividades)) {
            this.aplicarDashboard(res);
            restaurarVista();
            return;
          }

          this.backend.obtenerDashboardControlProyectos(this.empresaSeleccionadaId || undefined)
            .pipe(takeUntil(this.destroy$))
            .subscribe({
              next: (dash) => {
                if (dash?.success) {
                  this.aplicarDashboard(dash);
                }
                restaurarVista();
              },
              error: () => {
                this.guardandoActividadGestion = false;
                this.errorGestion = 'La actividad se creó, pero no se pudo refrescar el tablero.';
                this.cargarDashboard();
              }
            });
        },
        error: (err) => {
          this.guardandoActividadGestion = false;
          this.errorGestion = err?.error?.message || 'No se pudo agregar la actividad.';
        }
      });
  }

  private guardarGestionYContinuar(onOk: () => void): void {
    const payload = this.proyectosGestion
      .filter((p) => this.puedeEditarActividadAlGuardar(p))
      .filter((p) => this.actividadGestionTieneCambios(p))
      .map((p) => {
        this.sincronizarIdsResponsables(p);
        return {
          id: p.id || undefined,
          empresaId: p.empresaId || this.empresaSeleccionadaId,
          empresaNombre: String(p.empresaNombre || (this.empresaSeleccionadaNombre === 'Todas las empresas' ? '' : this.empresaSeleccionadaNombre)).trim(),
          folio: String(p.folio || '').trim(),
          nombreProyecto: String(p.nombreProyecto || '').trim(),
          item: String(p.item || '').trim(),
          condicionRequerimiento: String(p.condicionRequerimiento || '').trim(),
          actividadesAccion: String(p.actividadesAccion || '').trim(),
          referenciaNormativa: String(p.referenciaNormativa || '').trim(),
          responsable: String(p.responsable || '').trim(),
          responsableUsuarioIds: this.parseResponsableUsuarioIds(p.responsableUsuarioIds),
          fechaInicio: p.fechaInicio || undefined,
          fechaCompromiso: p.fechaCompromiso || undefined,
          duracionEstimada: p.duracionEstimada || undefined,
          entregables: String(p.entregables || '').trim(),
          observaciones: String(p.observaciones || '').trim(),
          prioridad: p.prioridad || undefined,
          estatus: p.estatus || undefined,
          avance: p.avance,
          orden: Number(p.orden) > 0 ? Number(p.orden) : undefined
        };
      })
      .filter((p) =>
        p.nombreProyecto
        || p.folio
        || p.item
        || p.condicionRequerimiento
        || p.actividadesAccion
        || p.responsable
        || p.id
      );

    if (!payload.length) {
      this.gestionCambiosPendientes = false;
      this.limpiarBorradorGestion();
      onOk();
      return;
    }

    this.guardandoGestion = true;
    this.errorGestion = '';
    this.backend.guardarControlProyectos(payload, this.empresaSeleccionadaId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.guardandoGestion = false;
          if (!res?.success) {
            this.guardandoActividadGestion = false;
            this.errorGestion = res?.message || 'No se pudieron guardar los proyectos.';
            return;
          }
          this.gestionCambiosPendientes = false;
          this.aplicarDashboard(res);
          this.sincronizarGestionDesdeProyectos();
          onOk();
        },
        error: (err) => {
          this.guardandoGestion = false;
          this.guardandoActividadGestion = false;
          this.errorGestion = err?.error?.message || 'No se pudieron guardar los proyectos.';
        }
      });
  }

  actualizarProyectoGestion(
    grupo: GrupoGestionProyecto,
    campo: 'nombreProyecto' | 'responsable' | 'prioridad' | 'estatus' | 'fechaInicio' | 'fechaCompromiso',
    valor: string
  ): void {
    // Solo identidad/responsables del proyecto se propagan a todas las actividades.
    // estatus y fechas son por actividad: no se sobrescriben en bloque.
    const camposCompartidos = new Set(['nombreProyecto', 'responsable', 'prioridad']);
    if (!camposCompartidos.has(campo)) {
      this.errorGestion = 'Estatus y fechas de compromiso se editan por actividad, no a nivel proyecto.';
      return;
    }
    for (const { indice, proyecto } of grupo.actividades) {
      const fila = this.proyectosGestion[indice];
      if (!fila) continue;
      if (!this.puedeEditarActividadGestion(proyecto || fila, grupo)) continue;
      fila[campo] = valor;
      if (campo === 'responsable') {
        fila.responsableUsuarioIds = this.resolverUsuarioIdsPorResponsables(valor);
      }
    }
    if (campo === 'nombreProyecto') {
      grupo.nombreProyecto = valor || 'Proyecto sin nombre';
    }
    this.marcarGestionCambios();
  }

  desactivarProyectoGestion(grupo: GrupoGestionProyecto): void {
    if (!this.puedeDesactivarProyectoGestion || this.guardandoGestion || this.guardandoActividadGestion) return;
    if (this.gestionCambiosPendientes) {
      this.errorGestion = 'Guarda o descarta los cambios pendientes antes de desactivar el proyecto.';
      return;
    }

    const ids = grupo.actividades
      .map(({ proyecto }) => Number(proyecto?.id || 0))
      .filter((id) => Number.isInteger(id) && id > 0);
    if (!ids.length) {
      this.errorGestion = 'No hay actividades guardadas para desactivar.';
      return;
    }

    const ok = window.confirm(
      `¿Desactivar el proyecto "${grupo.nombreProyecto}"?\n\n`
      + `Se marcarán ${ids.length} actividad(es) como inactivas. `
      + 'Un Super Administrador puede restaurarlas desde la vista de eliminados.'
    );
    if (!ok) return;

    this.guardandoGestion = true;
    this.errorGestion = '';
    this.backend.desactivarProyectoControlProyectos(ids, this.empresaSeleccionadaId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.guardandoGestion = false;
          if (!res?.success) {
            this.errorGestion = res?.message || 'No se pudo desactivar el proyecto.';
            return;
          }
          this.aplicarDashboard(res);
          this.sincronizarGestionDesdeProyectos();
          this.volverAListaProyectosGestion();
        },
        error: (err) => {
          this.guardandoGestion = false;
          this.errorGestion = err?.error?.message || 'No se pudo desactivar el proyecto.';
        }
      });
  }

  quitarFilaGestion(indice: number): void {
    if (indice < 0 || indice >= this.proyectosGestion.length) return;
    if (this.guardandoGestion || this.guardandoActividadGestion) return;

    const actividad = this.proyectosGestion[indice];
    if (!this.puedeEliminarActividadGestion(actividad)) {
      this.errorGestion = actividad?.id
        ? 'No puedes desactivar la última actividad: eso eliminaría el proyecto. Solo un administrador puede desactivarlo.'
        : 'No tienes permiso para desactivar esta actividad.';
      return;
    }

    const claveSeleccion = this.gestionProyectoSeleccionadoClave;
    if (!actividad.id) {
      this.proyectosGestion = this.proyectosGestion.filter((_, i) => i !== indice);
      this.gestionCambiosPendientes = true;
      this.persistirBorradorGestion();
      this.reconstruirGestionVista();
      return;
    }
    if (this.gestionCambiosPendientes) {
      this.errorGestion = 'Guarda los cambios pendientes antes de desactivar una actividad.';
      return;
    }

    this.guardandoGestion = true;
    this.errorGestion = '';
    this.backend.desactivarControlProyectos([actividad.id], this.empresaSeleccionadaId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          this.guardandoGestion = false;
          if (!res?.success) {
            this.errorGestion = res?.message || 'No se pudo desactivar la actividad.';
            return;
          }
          this.aplicarDashboard(res);
          this.sincronizarGestionDesdeProyectos();
          if (claveSeleccion) {
            this.gestionProyectoSeleccionadoClave = claveSeleccion;
            this.gestionNivelVista = 'actividades';
            this.asegurarSeleccionProyectoGestion();
          }
        },
        error: (err) => {
          this.guardandoGestion = false;
          this.errorGestion = err?.error?.message || 'No se pudo desactivar la actividad.';
        }
      });
  }

  guardarGestion(silencioso = false): void {
    if (this.esConsultaEmpresa) return;
    if (this.guardandoGestion) {
      this.gestionGuardadoEnCola = true;
      return;
    }
    const payload = this.proyectosGestion
      .filter((p) => this.puedeEditarActividadAlGuardar(p))
      .filter((p) => this.actividadGestionTieneCambios(p))
      .map((p) => {
        this.sincronizarIdsResponsables(p);
        return {
          id: p.id || undefined,
          empresaId: p.empresaId || this.empresaSeleccionadaId,
          empresaNombre: String(p.empresaNombre || (this.empresaSeleccionadaNombre === 'Todas las empresas' ? '' : this.empresaSeleccionadaNombre)).trim(),
          folio: String(p.folio || '').trim(),
          nombreProyecto: String(p.nombreProyecto || '').trim(),
          item: String(p.item || '').trim(),
          condicionRequerimiento: String(p.condicionRequerimiento || '').trim(),
          actividadesAccion: String(p.actividadesAccion || '').trim(),
          referenciaNormativa: String(p.referenciaNormativa || '').trim(),
          responsable: String(p.responsable || '').trim(),
          responsableUsuarioIds: this.parseResponsableUsuarioIds(p.responsableUsuarioIds),
          fechaInicio: p.fechaInicio || undefined,
          fechaCompromiso: p.fechaCompromiso || undefined,
          duracionEstimada: p.duracionEstimada || undefined,
          entregables: String(p.entregables || '').trim(),
          observaciones: String(p.observaciones || '').trim(),
          prioridad: p.prioridad || undefined,
          estatus: p.estatus || undefined,
          avance: p.avance,
          orden: Number(p.orden) > 0 ? Number(p.orden) : undefined
        };
      })
      .filter((p) =>
        p.nombreProyecto
        || p.folio
        || p.item
        || p.condicionRequerimiento
        || p.actividadesAccion
        || p.responsable
        || p.id
      );

    if (!payload.length && !this.gestionCambiosPendientes) {
      if (!silencioso) {
        this.errorGestion = 'Agrega al menos una actividad (nombre, condición o acción) para guardar.';
      }
      return;
    }

    // Nada dirty y el usuario puede editar: no reenviar el portafolio completo.
    if (!payload.length) {
      this.gestionCambiosPendientes = false;
      this.limpiarBorradorGestion();
      return;
    }

    this.guardandoGestion = true;
    if (!silencioso) {
      this.errorGestion = '';
    }

    // En auto-guardado al salir no usamos takeUntil(destroy$) para no cancelar el request.
    const req$ = this.backend.guardarControlProyectos(payload, this.empresaSeleccionadaId);
    const obs$ = silencioso ? req$ : req$.pipe(takeUntil(this.destroy$));

    obs$.subscribe({
        next: (res) => {
          this.guardandoGestion = false;
          if (!res?.success) {
            if (!silencioso) {
              this.errorGestion = res?.message || 'No se pudieron guardar los proyectos.';
            }
            this.gestionGuardadoEnCola = false;
            return;
          }
          this.limpiarBorradorGestion();
          this.gestionCambiosPendientes = false;
          if (!this.gestionComponenteDestruido) {
            this.aplicarDashboard(res);
          }
          if (this.gestionGuardadoEnCola) {
            this.gestionGuardadoEnCola = false;
            this.guardarGestion(silencioso);
          }
        },
        error: (err) => {
          this.guardandoGestion = false;
          this.gestionGuardadoEnCola = false;
          this.persistirBorradorGestion();
          if (!silencioso) {
            const detalle = err?.error?.message || 'No se pudieron guardar los proyectos.';
            this.errorGestion = `${detalle} Los cambios siguen en este navegador.`;
          }
        }
      });
  }

  descartarCambiosGestion(): void {
    // Recarga limpia desde BD para recuperar controles/datos si el estado local quedó inconsistente.
    this.limpiarBorradorGestion();
    this.gestionCambiosPendientes = false;
    this.errorGestion = '';
    this.refrescarDesdeBd();
  }

  /** Normaliza a yyyy-MM-dd para <input type="date">. */
  fechaInputGestion(valor: string | null | undefined): string {
    const crudo = String(valor || '').trim();
    const iso = crudo.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
    const fecha = this.parsearFechaIso(crudo);
    if (!fecha) return '';
    const y = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, '0');
    const d = String(fecha.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  setFechaCompromisoGestion(proyecto: ProyectoTableroItem, valor: string): void {
    if (!this.puedeEditarActividadGestion(proyecto, this.grupoGestionSeleccionado)) return;
    const normalizada = this.fechaInputGestion(valor);
    const actual = this.fechaInputGestion(proyecto.fechaCompromiso);
    if (normalizada === actual) return;
    proyecto.fechaCompromiso = normalizada;
    this.marcarGestionCambios();
  }

  get tituloRegistroModal(): string {
    return this.registroModo === 'editar' ? 'Editar proyecto' : 'Registrar proyecto';
  }

  get textoBotonRegistroModal(): string {
    if (this.guardandoRegistro) return 'Guardando…';
    return this.registroModo === 'editar' ? 'Aplicar cambios' : 'Guardar proyecto';
  }

  private aplicarDashboard(res: any): void {
    if (!res || typeof res !== 'object') return;

    const k = res.kpis || {};
    const resumen = res.resumen || {};
    const tienePayloadDashboard = Array.isArray(res.actividades) || Array.isArray(res.proyectos);

    // Evita vaciar el tablero si la respuesta no trae el payload del dashboard
    // (p. ej. respuestas parciales de endpoints que solo confirman la operación).
    if (!tienePayloadDashboard) return;

    this.kpis = [
      {
        title: 'Finalizadas',
        value: String(k.finalizados || 0),
        subtitle: 'proyectos concluidos',
        icon: 'fa-check-circle'
      },
      {
        title: 'Actualizadas',
        value: String(k.actualizados || 0),
        subtitle: 'en los últimos 7 días',
        icon: 'fa-bolt'
      },
      {
        title: 'Proyectos',
        value: String(k.creados || 0),
        subtitle: 'registrados',
        icon: 'fa-plus-square'
      },
      {
        title: 'Avance global',
        value: `${resumen.avancePromedio || 0}%`,
        subtitle: 'promedio del portafolio',
        icon: 'fa-chart-line'
      }
    ];

    this.cargaEquipo = Array.isArray(res.cargaEquipo)
      ? res.cargaEquipo.map((c: any) => ({
        responsable: String(c?.responsable || 'Sin asignar'),
        total: Number(c?.total || 0),
        maxProyectos: Number(c?.maxProyectos || 1),
        avancePromedio: this.normalizarAvance(c?.avancePromedio)
      }))
      : [];

    this.progresoActividades = Array.isArray(res.progresoActividades)
      ? res.progresoActividades.map((p: any) => ({
        responsable: String(p?.responsable || 'Sin asignar'),
        totalActividades: Number(p?.totalActividades || 0),
        concluidas: Number(p?.concluidas || 0),
        avancePromedio: this.normalizarAvance(p?.avancePromedio)
      }))
      : [];

    if (Array.isArray(res.proyectos)) {
      this.proyectosResumen = res.proyectos;
    }
    if (Array.isArray(res.actividades)) {
      this.proyectos = res.actividades.map((p: any) => this.normalizarProyecto(p));
    }
    this.avancePromedioPortfolio = Number(resumen.avancePromedio || 0);

    this.actualizarCargaEquipoEnriquecida();

    this.responsablesTablero = Array.from(
      new Set(
        this.proyectos.flatMap((p) => {
          const lista = this.parseResponsables(p.responsable);
          return lista.length ? lista : ['Sin asignar'];
        })
      )
    ).sort((a, b) => a.localeCompare(b, 'es'));

    if (this.proyectoDashboardSeleccionadoClave) {
      const sigueValido = this.proyectosResumen.some(
        (p) => this.claveProyectoDashboard(p) === this.proyectoDashboardSeleccionadoClave
      );
      if (!sigueValido) {
        this.proyectoDashboardSeleccionadoClave = null;
      }
    }

    this.reconstruirCronograma();
    this.actualizarCharts(res);
    this.refrescarChartsDashboard();
    if (this.vistaActiva === 'gestion') {
      this.sincronizarGestionDesdeProyectos();
      this.abrirProyectoDesdeQuery();
      if (this.esConsultaEmpresa && this.gestionNivelVista === 'actividades') {
        setTimeout(() => this.irAHoy(), 120);
      }
    }
    this.cargando = false;
    this.errorCarga = false;
    this.activarIntroDashboardSiCorresponde();
  }

  private activarIntroDashboardSiCorresponde(): void {
    if (this.dashboardIntroMostrado) return;
    this.dashboardIntroMostrado = true;
    this.dashboardIntroActiva = true;
    setTimeout(() => {
      this.dashboardIntroActiva = false;
    }, 1100);
  }

  cargarDashboard(): void {
    this.cargando = true;
    this.errorCarga = false;

    this.backend.obtenerDashboardControlProyectos(this.empresaSeleccionadaId || undefined)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res) => {
          if (!res?.success) {
            this.errorCarga = true;
            this.cargando = false;
            return;
          }
          this.aplicarDashboard(res);
        },
        error: () => {
          this.errorCarga = true;
          this.cargando = false;
        }
      });
  }

  private actualizarCargaEquipoEnriquecida(): void {
    this.cargaEquipoEnriquecida = this.cargaEquipo.map((m) => ({
      ...m,
      ...this.mezclaCargaEquipo(m.responsable, m.maxProyectos)
    }));
  }

  estadoKey(estatus: string): 'done' | 'progress' | 'review' | 'todo' {
    const n = this.normalizar(estatus);
    if (n === 'concluido') return 'done';
    if (n === 'en revision' || n === 'en revisión') return 'review';
    if (n === 'en proceso') return 'progress';
    return 'todo';
  }

  get totalProyectos(): number {
    return this.proyectosResumen.length;
  }

  get proyectosActivos(): number {
    return this.proyectosResumen.filter((p) => {
      const estatus = this.normalizar(p.estatus);
      return estatus !== 'concluido';
    }).length;
  }

  get proyectosConcluidosDashboard(): number {
    return Math.max(this.totalProyectos - this.proyectosActivos, 0);
  }

  get estatusDominanteDashboard(): { etiqueta: string; pct: number } | null {
    if (!this.estatusDistribucion.length) return null;
    const dominante = this.estatusDistribucion.reduce((prev, item) => (item.total > prev.total ? item : prev), this.estatusDistribucion[0]);
    if (!dominante?.total) return null;
    return {
      etiqueta: dominante.etiqueta,
      pct: dominante.pct
    };
  }

  get actividadesDashboard(): ProyectoTableroItem[] {
    const q = this.normalizar(this.busquedaProyectoDashboard);
    const prioridadFiltro = this.filtroPrioridadDashboard
      ? this.normalizarPrioridad(this.filtroPrioridadDashboard)
      : '';

    return [...this.proyectos]
      .filter((p) => {
        const estatus = this.normalizar(p.estatus);
        if (estatus === 'concluido') return false;
        if (!p.nombreProyecto && !p.folio) return false;

        if (prioridadFiltro) {
          const prioridad = this.normalizarPrioridad(p.prioridad);
          if (prioridad !== prioridadFiltro) return false;
        }

        if (q) {
          const proyecto = this.normalizar(p.nombreProyecto || p.folio);
          if (!proyecto.includes(q)) return false;
        }

        return true;
      })
      .sort((a, b) => this.ordenPrioridad(a.prioridad) - this.ordenPrioridad(b.prioridad));
  }

  get actividadesDashboardTotalPaginas(): number {
    return Math.max(1, Math.ceil(this.actividadesDashboard.length / this.actividadesDashboardTamanoPagina));
  }

  get actividadesDashboardPaginaActual(): number {
    return Math.min(Math.max(1, this.actividadesDashboardPagina), this.actividadesDashboardTotalPaginas);
  }

  get actividadesDashboardPaginadas(): ProyectoTableroItem[] {
    const pagina = this.actividadesDashboardPaginaActual;
    const inicio = (pagina - 1) * this.actividadesDashboardTamanoPagina;
    return this.actividadesDashboard.slice(inicio, inicio + this.actividadesDashboardTamanoPagina);
  }

  onFiltroActividadesDashboardChange(): void {
    this.actividadesDashboardPagina = 1;
  }

  paginaActividadesDashboardAnterior(): void {
    const actual = this.actividadesDashboardPaginaActual;
    if (actual <= 1) return;
    this.actividadesDashboardPagina = actual - 1;
  }

  paginaActividadesDashboardSiguiente(): void {
    const actual = this.actividadesDashboardPaginaActual;
    if (actual >= this.actividadesDashboardTotalPaginas) return;
    this.actividadesDashboardPagina = actual + 1;
  }

  get proyectosResponsableSeleccionado(): ProyectoTableroItem[] {
    if (!this.filtroResponsable) return [];

    const responsable = this.normalizar(this.filtroResponsable);
    return [...this.proyectos]
      .filter((p) => this.normalizar(p.responsable || 'Sin asignar') === responsable)
      .sort((a, b) => this.ordenPrioridad(a.prioridad) - this.ordenPrioridad(b.prioridad));
  }

  iconoEstatusDistribucion(key: string): string {
    if (key === 'concluido') return 'fa-check-circle';
    if (key === 'en revision' || key === 'en revisión') return 'fa-eye';
    if (key === 'en proceso') return 'fa-spinner';
    return 'fa-clock';
  }

  prioridadClase(prioridad: string): string {
    const n = this.normalizarPrioridad(prioridad);
    if (n === 'muy prioritaria') return 'cp-priority--very-high';
    if (n === 'prioritaria') return 'cp-priority--high';
    if (n === 'media') return 'cp-priority--medium';
    if (n === 'baja') return 'cp-priority--low';
    if (n === 'muy baja') return 'cp-priority--very-low';
    return 'cp-priority--none';
  }

  colorAvatar(nombre: string): string {
    const paleta = ['#2563eb', '#0891b2', '#7c3aed', '#db2777', '#ea580c', '#059669', '#4f46e5'];
    const texto = String(nombre || 'Sin asignar');
    let hash = 0;
    for (let i = 0; i < texto.length; i++) {
      hash = texto.charCodeAt(i) + ((hash << 5) - hash);
    }
    return paleta[Math.abs(hash) % paleta.length];
  }

  iniciales(nombre: string): string {
    const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    if (!partes.length) return '–';
    const primera = partes[0].charAt(0);
    const ultima = partes.length > 1 ? partes[partes.length - 1].charAt(0) : '';
    return (primera + ultima).toUpperCase();
  }

  private normalizarProyecto(item: any): ProyectoTableroItem {
    const responsable = String(item?.responsable || '').trim() || 'Sin asignar';
    let responsableUsuarioIds = this.parseResponsableUsuarioIds(
      item?.responsableUsuarioIds ?? item?.responsable_usuario_ids
    );
    if (!responsableUsuarioIds.length) {
      responsableUsuarioIds = this.resolverUsuarioIdsPorResponsables(responsable);
    }
    return {
      id: item?.id ? Number(item.id) : undefined,
      empresaId: item?.empresaId ? Number(item.empresaId) : null,
      empresaNombre: String(item?.empresaNombre || '').trim(),
      folio: String(item?.folio || '').trim(),
      nombreProyecto: String(item?.nombreProyecto || '').trim(),
      item: String(item?.item || '').trim(),
      condicionRequerimiento: String(item?.condicionRequerimiento || '').trim(),
      actividadesAccion: String(item?.actividadesAccion || '').trim(),
      referenciaNormativa: String(item?.referenciaNormativa || '').trim(),
      responsable,
      responsableUsuarioIds,
      fechaInicio: this.fechaInputGestion(item?.fechaInicio),
      fechaCompromiso: this.fechaInputGestion(item?.fechaCompromiso),
      duracionEstimada: String(item?.duracionEstimada || item?.duracion_estimada || '').trim(),
      entregables: String(item?.entregables || '').trim(),
      observaciones: String(item?.observaciones || '').trim(),
      prioridad: String(item?.prioridad || '').trim() || 'Ninguna',
      estatus: String(item?.estatus || '').trim() || 'No iniciado',
      avance: this.normalizarAvance(item?.avance),
      orden: Number(item?.orden) > 0 ? Number(item.orden) : 0,
      activo: item?.activo !== false,
      modificadoPor: item?.modificadoPor || null,
      modificadoEn: item?.modificadoEn || null,
      creadoPor: item?.creadoPor || null,
      eliminadoPor: item?.eliminadoPor || null,
      eliminadoEn: item?.eliminadoEn || null,
      createdAt: item?.createdAt || null,
      updatedAt: item?.updatedAt || null
    };
  }

  private reconstruirCronograma(): void {
    this.proyectosCronograma = this.proyectos.map((p, index) => this.calcularFechasProyecto(p, index));
    this.calcularRangoYPeriodos();
  }

  private calcularFechasProyecto(p: ProyectoTableroItem, index: number): ProyectoCronogramaItem {
    const hoy = this.inicioDia(new Date());
    let fechaInicio = this.parsearFechaIso(p.fechaInicio)
      || this.parsearFechaFolio(p.folio)
      || this.parsearFechaIso(p.createdAt)
      || this.sumarDias(hoy, -30 - index * 7);

    const duracionDias = this.duracionPorPrioridad(p.prioridad);
    let fechaFin = this.parsearFechaIso(p.fechaCompromiso)
      || this.sumarDias(fechaInicio, duracionDias);

    const estatus = this.normalizar(p.estatus);
    if (estatus === 'concluido') {
      const finReal = this.parsearFechaIso(p.updatedAt);
      if (finReal && finReal >= fechaInicio) {
        fechaFin = finReal;
      }
    } else if (estatus === 'en proceso') {
      fechaFin = this.maxFecha(fechaFin, this.sumarDias(hoy, 14));
    } else if (fechaFin < hoy) {
      fechaFin = this.sumarDias(hoy, 21);
    }

    if (fechaFin <= fechaInicio) {
      fechaFin = this.sumarDias(fechaInicio, Math.max(duracionDias, 14));
    }

    return { ...p, fechaInicio, fechaFin };
  }

  private calcularRangoYPeriodos(): void {
    const hoy = this.inicioDia(new Date());
    const visibles = this.proyectosCronograma.length ? this.proyectosCronograma : [];

    let inicio = visibles.length
      ? new Date(Math.min(...visibles.map((p) => p.fechaInicio.getTime())))
      : this.sumarDias(hoy, -45);
    let fin = visibles.length
      ? new Date(Math.max(...visibles.map((p) => p.fechaFin.getTime())))
      : this.sumarDias(hoy, 90);

    inicio = this.sumarDias(inicio, -14);
    fin = this.sumarDias(fin, 21);

    this.rangoCronogramaInicio = this.alinearInicioPeriodo(inicio);
    this.rangoCronogramaFin = this.alinearFinPeriodo(fin);

    if (this.rangoCronogramaFin <= this.rangoCronogramaInicio) {
      this.rangoCronogramaFin = this.sumarDias(this.rangoCronogramaInicio, 90);
    }

    this.periodosTimeline = this.generarPeriodos();
    this.timelineAnchoTotal = this.periodosTimeline.reduce((acc, p) => acc + p.anchoPx, 0);

    const totalMs = this.rangoCronogramaFin.getTime() - this.rangoCronogramaInicio.getTime();
    this.posicionHoyPx = totalMs > 0
      ? ((hoy.getTime() - this.rangoCronogramaInicio.getTime()) / totalMs) * this.timelineAnchoTotal
      : 0;
  }

  private generarPeriodos(): PeriodoCronograma[] {
    const periodos: PeriodoCronograma[] = [];
    const cursor = new Date(this.rangoCronogramaInicio);
    const mesesCortos = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    if (this.escalaCronograma === 'semanas') {
      while (cursor < this.rangoCronogramaFin) {
        const finSemana = this.sumarDias(cursor, 7);
        periodos.push({
          label: `${cursor.getDate()} ${mesesCortos[cursor.getMonth()]}`,
          anchoPx: 72
        });
        cursor.setTime(finSemana.getTime());
      }
      return periodos;
    }

    if (this.escalaCronograma === 'trimestres') {
      while (cursor < this.rangoCronogramaFin) {
        const trimestre = Math.floor(cursor.getMonth() / 3) + 1;
        periodos.push({
          label: `T${trimestre} ${cursor.getFullYear()}`,
          anchoPx: 140
        });
        cursor.setMonth(cursor.getMonth() + 3, 1);
      }
      return periodos;
    }

    while (cursor < this.rangoCronogramaFin) {
      periodos.push({
        label: `${mesesCortos[cursor.getMonth()]} ${cursor.getFullYear()}`,
        anchoPx: 100
      });
      cursor.setMonth(cursor.getMonth() + 1, 1);
    }
    return periodos;
  }

  private duracionPorPrioridad(prioridad: string): number {
    const n = this.normalizarPrioridad(prioridad);
    if (n === 'muy prioritaria') return 14;
    if (n === 'prioritaria') return 28;
    if (n === 'media') return 60;
    if (n === 'baja') return 90;
    if (n === 'muy baja') return 180;
    return 60;
  }

  private parsearFechaFolio(folio: string): Date | null {
    const texto = String(folio || '');
    const matchPm = texto.match(/^PM-(\d{2})(\d{2})(\d{2})-\d+$/i);
    const matchSp = texto.match(/^SP-(\d{2})(\d{2})(\d{2})-\d+$/i);
    const match = matchPm || matchSp;
    if (!match) return null;
    const dd = Number(match[1]);
    const mm = Number(match[2]) - 1;
    const yy = 2000 + Number(match[3]);
    const fecha = new Date(yy, mm, dd);
    return Number.isNaN(fecha.getTime()) ? null : this.inicioDia(fecha);
  }

  private claveBorradorGestion(): string {
    const uid = this.auth.getUsuarioId() || 'anon';
    const emp = this.empresaSeleccionadaId || 'todas';
    return `cp-gestion-borrador-v1-${uid}-${emp}`;
  }

  private firmaGestion(lista: ProyectoTableroItem[]): string {
    return JSON.stringify(lista.map((p) => ({
      id: p.id || null,
      empresaId: p.empresaId || null,
      folio: String(p.folio || '').trim(),
      nombreProyecto: String(p.nombreProyecto || '').trim(),
      item: String(p.item || '').trim(),
      actividadesAccion: String(p.actividadesAccion || '').trim(),
      observaciones: String(p.observaciones || '').trim(),
      responsable: String(p.responsable || '').trim(),
      fechaInicio: this.fechaInputGestion(p.fechaInicio),
      fechaCompromiso: this.fechaInputGestion(p.fechaCompromiso),
      prioridad: String(p.prioridad || '').trim(),
      estatus: String(p.estatus || '').trim(),
      avance: Number(p.avance) || 0,
      orden: Number(p.orden) || 0
    })));
  }

  /** Copia local mientras se gestiona. Solo pasa a la base al presionar Guardar. */
  private persistirBorradorGestion(): void {
    if (this.esConsultaEmpresa || !this.gestionCambiosPendientes) return;
    try {
      localStorage.setItem(this.claveBorradorGestion(), JSON.stringify({
        guardadoEn: new Date().toISOString(),
        nivel: this.gestionNivelVista,
        claveProyecto: this.gestionProyectoSeleccionadoClave,
        actividades: this.proyectosGestion
      }));
    } catch {
      /* el navegador puede rechazar la escritura */
    }
  }

  private limpiarBorradorGestion(): void {
    this.borradorGestionRecuperado = false;
    try {
      localStorage.removeItem(this.claveBorradorGestion());
    } catch {
      /* ignore */
    }
  }

  private restaurarBorradorGestionSiExiste(): boolean {
    if (this.esConsultaEmpresa) return false;
    let parsed: any = null;
    try {
      const raw = localStorage.getItem(this.claveBorradorGestion());
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      return false;
    }
    const actividades = Array.isArray(parsed?.actividades) ? parsed.actividades : [];
    if (!actividades.length) return false;
    const normalizadas = actividades.map((p: any) => this.normalizarProyecto(p));
    if (this.firmaGestion(this.proyectosGestion) === this.firmaGestion(normalizadas)) {
      this.limpiarBorradorGestion();
      return false;
    }
    this.proyectosGestion = normalizadas;
    if (parsed.nivel === 'actividades' || parsed.nivel === 'proyectos') {
      this.gestionNivelVista = parsed.nivel;
    }
    if (parsed.claveProyecto) {
      this.gestionProyectoSeleccionadoClave = String(parsed.claveProyecto);
    }
    return true;
  }

  private parsearFechaIso(valor: unknown): Date | null {
    if (!valor) return null;
    if (valor instanceof Date) {
      return Number.isNaN(valor.getTime()) ? null : this.inicioDia(valor);
    }
    const crudo = String(valor).trim();
    const iso = crudo.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) {
      const fecha = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
      return Number.isNaN(fecha.getTime()) ? null : this.inicioDia(fecha);
    }
    const dmy = crudo.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (dmy) {
      let year = Number(dmy[3]);
      if (String(dmy[3]).length === 2) year += 2000;
      const fecha = new Date(year, Number(dmy[2]) - 1, Number(dmy[1]));
      return Number.isNaN(fecha.getTime()) ? null : this.inicioDia(fecha);
    }
    const fecha = new Date(crudo);
    return Number.isNaN(fecha.getTime()) ? null : this.inicioDia(fecha);
  }

  private inicioDia(fecha: Date): Date {
    return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  }

  private sumarDias(fecha: Date, dias: number): Date {
    const copia = new Date(fecha);
    copia.setDate(copia.getDate() + dias);
    return this.inicioDia(copia);
  }

  private maxFecha(a: Date, b: Date): Date {
    return a.getTime() >= b.getTime() ? a : b;
  }

  private alinearInicioPeriodo(fecha: Date): Date {
    const d = this.inicioDia(fecha);
    if (this.escalaCronograma === 'semanas') {
      const dia = d.getDay();
      const diff = dia === 0 ? -6 : 1 - dia;
      return this.sumarDias(d, diff);
    }
    if (this.escalaCronograma === 'trimestres') {
      const mes = Math.floor(d.getMonth() / 3) * 3;
      return new Date(d.getFullYear(), mes, 1);
    }
    return new Date(d.getFullYear(), d.getMonth(), 1);
  }

  private alinearFinPeriodo(fecha: Date): Date {
    const d = this.inicioDia(fecha);
    if (this.escalaCronograma === 'semanas') {
      return this.sumarDias(this.alinearInicioPeriodo(d), 7);
    }
    if (this.escalaCronograma === 'trimestres') {
      const mes = Math.floor(d.getMonth() / 3) * 3 + 3;
      return new Date(d.getFullYear(), mes, 0);
    }
    return new Date(d.getFullYear(), d.getMonth() + 1, 0);
  }

  private actualizarCharts(res: any): void {
    const distEstatus = Array.isArray(res?.distribuciones?.porEstatus) ? res.distribuciones.porEstatus : [];
    const distPrioridad = Array.isArray(res?.distribuciones?.porPrioridad) ? res.distribuciones.porPrioridad : [];

    const mapaEstatus = new Map<string, number>();
    for (const d of distEstatus) {
      const etiqueta = this.etiquetaEstatusDashboard(String(d?.etiqueta || ''));
      mapaEstatus.set(etiqueta, (mapaEstatus.get(etiqueta) || 0) + Number(d?.total || 0));
    }

    const estatusSeries = this.estatusDashboard.map((etiqueta) => mapaEstatus.get(etiqueta) || 0);
    const totalEstatus = estatusSeries.reduce((acc, n) => acc + n, 0) || 1;

    this.portfolioEstatusDistribucion = this.estatusDashboard.map((etiqueta) => {
      const clave = this.normalizar(etiqueta);
      const total = mapaEstatus.get(etiqueta) || 0;
      return {
        etiqueta,
        total,
        color: this.coloresEstatusSuaves[clave] || '#cbd5e1',
        key: clave,
        pct: Math.round((total / totalEstatus) * 100),
        alturaPct: 0,
        icono: this.iconoEstatusDistribucion(clave)
      };
    });

    const mapaPrioridad = new Map<string, number>();
    for (const d of distPrioridad) {
      const etiqueta = this.etiquetaPrioridadDashboard(String(d?.etiqueta || ''));
      mapaPrioridad.set(etiqueta, (mapaPrioridad.get(etiqueta) || 0) + Number(d?.total || 0));
    }

    const etiquetasPrioridad = [
      ...this.prioridadesRegistro,
      ...Array.from(mapaPrioridad.keys()).filter((etiqueta) => !this.prioridadesRegistro.includes(etiqueta))
    ];

    const prioridadTotales = etiquetasPrioridad.map((etiqueta) => mapaPrioridad.get(etiqueta) || 0);
    const prioridadMax = Math.max(...prioridadTotales, 1);
    const prioridadSuma = prioridadTotales.reduce((acc, n) => acc + n, 0) || 1;

    this.prioridadDistribucion = etiquetasPrioridad.map((etiqueta) => {
      const total = mapaPrioridad.get(etiqueta) || 0;
      return {
        etiqueta,
        total,
        color: this.coloresPrioridadSistema[etiqueta] || '#94a3b8',
        pct: Math.round((total / prioridadSuma) * 100),
        alturaPct: Math.max(Math.round((total / prioridadMax) * 100), total > 0 ? 18 : 6)
      };
    });

    const resumen = res?.resumen || {};
    const totalProy = Number(resumen.total || this.proyectosResumen.length || 0);
    const concluidos = Number(resumen.concluidos || 0);
    const enRevision = Number(resumen.enRevision || 0);
    const enProceso = Number(resumen.enProceso || 0);
    const noIniciados = Number(resumen.noIniciados || 0);

    this.portfolioResumenAvanceTarjetas = [
      {
        label: 'Concluidos',
        valor: concluidos,
        total: totalProy,
        detalle: `de ${totalProy} proyecto${totalProy === 1 ? '' : 's'}`,
        color: '#10b981',
        key: 'concluido',
        mostrarTotal: true
      },
      {
        label: 'En revisión',
        valor: enRevision,
        total: totalProy,
        detalle: 'en revisión',
        color: '#a855f7',
        key: 'en revision'
      },
      {
        label: 'En proceso',
        valor: enProceso,
        total: totalProy,
        detalle: 'activos',
        color: '#3b82f6',
        key: 'en proceso'
      },
      {
        label: 'No iniciados',
        valor: noIniciados,
        total: totalProy,
        detalle: 'pendientes',
        color: '#f59e0b',
        key: 'no iniciado'
      }
    ];

    this.actualizarVistaChartsDashboard();
  }

  private actualizarVistaChartsDashboard(): void {
    const proyecto = this.proyectoDashboardSeleccionado;
    if (proyecto) {
      this.aplicarDistribucionesDesdeItems(
        this.actividadesDelProyectoDashboard(proyecto),
        'actividad'
      );
    } else {
      this.estatusDistribucion = this.portfolioEstatusDistribucion.map((item) => ({ ...item }));
      this.resumenAvanceTarjetas = this.portfolioResumenAvanceTarjetas.map((item) => ({ ...item }));
      this.totalEstatusVista = this.estatusDistribucion.reduce((acc, item) => acc + item.total, 0);
      this.aplicarPrioridadDesdeItems(this.proyectosResumen);
    }

    this.actualizarChartEstado();
    this.actualizarChartPrioridadDistribucion();
  }

  private aplicarDistribucionesDesdeItems(
    items: Array<{ estatus?: string; prioridad?: string; avance?: number }>,
    unidad: 'proyecto' | 'actividad'
  ): void {
    const mapaEstatus = new Map<string, number>();
    for (const etiqueta of this.estatusDashboard) {
      mapaEstatus.set(etiqueta, 0);
    }

    for (const item of items) {
      const etiqueta = this.etiquetaEstatusDashboard(String(item?.estatus || 'No iniciado'));
      mapaEstatus.set(etiqueta, (mapaEstatus.get(etiqueta) || 0) + 1);
    }

    const total = items.length;
    this.totalEstatusVista = total;
    const totalBase = total || 1;

    this.estatusDistribucion = this.estatusDashboard.map((etiqueta) => {
      const clave = this.normalizar(etiqueta);
      const valor = mapaEstatus.get(etiqueta) || 0;
      return {
        etiqueta,
        total: valor,
        color: this.coloresEstatusSuaves[clave] || '#cbd5e1',
        key: clave,
        pct: Math.round((valor / totalBase) * 100),
        alturaPct: 0,
        icono: this.iconoEstatusDistribucion(clave)
      };
    });

    const unidadPlural = unidad === 'actividad'
      ? (total === 1 ? 'actividad' : 'actividades')
      : (total === 1 ? 'proyecto' : 'proyectos');

    this.resumenAvanceTarjetas = [
      {
        label: 'Concluidos',
        valor: mapaEstatus.get('Concluido') || 0,
        total,
        detalle: `de ${total} ${unidadPlural}`,
        color: '#10b981',
        key: 'concluido',
        mostrarTotal: true
      },
      {
        label: 'En revisión',
        valor: mapaEstatus.get('En revisión') || 0,
        total,
        detalle: unidad === 'actividad' ? 'en revisión' : 'en revisión',
        color: '#a855f7',
        key: 'en revision'
      },
      {
        label: 'En proceso',
        valor: mapaEstatus.get('En proceso') || 0,
        total,
        detalle: unidad === 'actividad' ? 'en proceso' : 'activos',
        color: '#3b82f6',
        key: 'en proceso'
      },
      {
        label: 'No iniciados',
        valor: mapaEstatus.get('No iniciado') || 0,
        total,
        detalle: 'pendientes',
        color: '#f59e0b',
        key: 'no iniciado'
      }
    ];

    this.aplicarPrioridadDesdeItems(items);
  }

  private aplicarPrioridadDesdeItems(
    items: Array<{ prioridad?: string }>
  ): void {
    const conteo = new Map<string, number>();
    for (const pr of this.prioridadesRegistro) {
      conteo.set(pr, 0);
    }

    for (const item of items) {
      const etiqueta = this.prioridadesRegistro.find(
        (pr) => this.normalizarPrioridad(pr) === this.normalizarPrioridad(item?.prioridad)
      ) || 'Ninguna';
      conteo.set(etiqueta, (conteo.get(etiqueta) || 0) + 1);
    }

    const valores = this.prioridadesRegistro.map((nombre) => conteo.get(nombre) || 0);
    const total = valores.reduce((acc, v) => acc + v, 0);
    this.totalPrioridadVista = total;

    this.prioridadDistribucionVista = this.prioridadesRegistro.map((nombre) => {
      const valor = conteo.get(nombre) || 0;
      return {
        etiqueta: nombre,
        total: valor,
        color: this.coloresPrioridadSistema[nombre] || '#94a3b8',
        pct: total ? Math.round((valor / total) * 100) : 0
      };
    });
  }

  private actualizarChartPrioridadDistribucion(): void {
    const valores = this.prioridadDistribucionVista.map((item) => item.total);
    const total = this.totalPrioridadVista;
    const unidad = this.hayProyectoDashboardSeleccionado ? 'actividad' : 'proyecto';

    const serieDatos = this.prioridadDistribucionVista
      .map((item) => {
        const colorBase = item.color || '#94a3b8';
        return {
          value: item.total,
          name: item.etiqueta,
          itemStyle: {
            color: {
              type: 'linear' as const,
              x: 0,
              y: 0,
              x2: 1,
              y2: 1,
              colorStops: [
                { offset: 0, color: colorBase },
                { offset: 1, color: this.colorPrioridadSuave(item.etiqueta) }
              ]
            },
            borderColor: '#ffffff',
            borderWidth: 2,
            borderRadius: 6,
            shadowBlur: item.total > 0 ? 8 : 0,
            shadowColor: item.total > 0 ? `${colorBase}55` : 'transparent'
          }
        };
      })
      .filter((item) => item.value > 0);

    const baseData = total
      ? serieDatos
      : [{ name: 'Sin datos', value: 1, itemStyle: { color: '#e8edf4', borderColor: '#fff', borderWidth: 2 } }];

    const padAngle = total > 1 ? 2 : 0;

    this.prioridadDistribucionChartOption = {
      animationDuration: 650,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(15, 23, 42, 0.95)',
        borderColor: 'rgba(148, 163, 184, 0.4)',
        textStyle: { color: '#f8fafc' },
        formatter: (params: any) => {
          if (!total) {
            return unidad === 'actividad' ? 'Sin actividades registradas' : 'Sin proyectos registrados';
          }
          const pct = Math.round(((Number(params?.value || 0)) / total) * 100);
          const label = unidad === 'actividad'
            ? `actividad${params.value === 1 ? '' : 'es'}`
            : `proyecto${params.value === 1 ? '' : 's'}`;
          return `${params.name}<br/><b>${params.value}</b> ${label} (${pct}%)`;
        }
      },
      series: [
        {
          type: 'pie',
          radius: ['56%', '82%'],
          center: ['50%', '50%'],
          startAngle: 90,
          minAngle: 8,
          padAngle,
          clockwise: true,
          avoidLabelOverlap: true,
          itemStyle: {
            borderColor: '#ffffff',
            borderWidth: 2,
            borderRadius: 6
          },
          label: { show: false },
          labelLine: { show: false },
          emphasis: {
            scale: true,
            scaleSize: 6,
            itemStyle: {
              shadowBlur: 14,
              shadowColor: 'rgba(15, 23, 42, 0.18)'
            }
          },
          data: baseData
        }
      ]
    };
  }

  private colorPrioridadSuave(prioridad: string): string {
    const mapa: Record<string, string> = {
      'Muy Prioritaria': '#f87171',
      Prioritaria: '#fb923c',
      Media: '#fbbf24',
      Baja: '#60a5fa',
      'Muy baja': '#a78bfa',
      Ninguna: '#94a3b8'
    };
    return mapa[prioridad] || '#cbd5e1';
  }

  private actualizarChartEstado(): void {
    const data = this.estatusDistribucion.map((item) => ({
      name: item.etiqueta,
      value: item.total,
      itemStyle: { color: item.color }
    }));

    const total = this.estatusDistribucion.reduce((acc, item) => acc + item.total, 0);
    this.totalEstatusVista = total;
    const vistaCompacta = this.esVistaCompacta();
    const vistaMuyCompacta = this.esVistaMuyCompacta();
    const unidad = this.hayProyectoDashboardSeleccionado ? 'actividad' : 'proyecto';

    const padAngle = total > 2 ? 1.5 : 0;
    const baseData = total ? data : [{ name: 'Sin datos', value: 1, itemStyle: { color: '#e2e8f0' } }];
    const radioInterno = vistaMuyCompacta ? '54%' : vistaCompacta ? '56%' : '58%';
    const radioExterno = vistaMuyCompacta ? '76%' : vistaCompacta ? '78%' : '80%';

    this.estadoChartOption = {
      animationDuration: 560,
      animationEasing: 'cubicOut',
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        borderColor: 'rgba(148, 163, 184, 0.35)',
        textStyle: { color: '#f8fafc' },
        formatter: (params: any) => {
          if (!total) {
            return unidad === 'actividad' ? 'Sin actividades registradas' : 'Sin proyectos registrados';
          }
          const label = unidad === 'actividad'
            ? `actividad${params.value === 1 ? '' : 'es'}`
            : `proyecto${params.value === 1 ? '' : 's'}`;
          return `${params.name}<br/><b>${params.value}</b> ${label} (${params.percent}%)`;
        }
      },
      series: [
        {
          type: 'pie',
          radius: [radioInterno, radioExterno],
          center: ['50%', '50%'],
          startAngle: 90,
          minAngle: 6,
          padAngle,
          clockwise: true,
          avoidLabelOverlap: true,
          itemStyle: {
            borderColor: '#f8fafc',
            borderWidth: 3,
            borderRadius: 8,
            shadowBlur: 6,
            shadowColor: 'rgba(15, 23, 42, 0.08)'
          },
          label: {
            show: false
          },
          labelLine: {
            show: false
          },
          emphasis: {
            scale: true,
            scaleSize: 6
          },
          data: baseData
        }
      ]
    };
  }

  private actualizarChartPrioridad(): void {
    const categorias = this.prioridadDistribucion.map((item) => item.etiqueta);
    const valores = this.prioridadDistribucion.map((item) => item.total);
    const total = valores.reduce((acc, n) => acc + n, 0);
    const max = Math.max(...valores, 1);
    const hayFiltro = !!this.filtroPrioridadDashboard;
    const vistaCompacta = this.esVistaCompacta();
    const vistaMuyCompacta = this.esVistaMuyCompacta();
    const grosorBarra = vistaMuyCompacta ? 12 : vistaCompacta ? 14 : 18;

    this.prioridadChartOption = {
      animationDuration: 620,
      animationEasing: 'cubicOut',
      grid: {
        top: vistaCompacta ? 6 : 10,
        right: vistaCompacta ? 10 : 14,
        bottom: 8,
        left: vistaCompacta ? 5 : 8,
        containLabel: true
      },
      tooltip: {
        trigger: 'item',
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        borderColor: 'rgba(148, 163, 184, 0.35)',
        textStyle: { color: '#f8fafc' },
        formatter: (params: any) => {
          if (!total) return 'Sin proyectos registrados';
          const pct = Math.round(((Number(params?.value || 0)) / total) * 100);
          return `${params.name}<br/><b>${params.value}</b> proyecto${params.value === 1 ? '' : 's'} (${pct}%)`;
        }
      },
      xAxis: {
        type: 'value',
        min: 0,
        max,
        splitNumber: 4,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#94a3b8',
          fontSize: vistaCompacta ? 9 : 10
        },
        splitLine: {
          lineStyle: {
            color: '#edf2f7',
            type: 'dashed'
          }
        }
      },
      yAxis: {
        type: 'category',
        inverse: true,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: '#334155',
          fontSize: vistaCompacta ? 10 : 11,
          fontWeight: 700,
          margin: vistaCompacta ? 8 : 12,
          formatter: (value: string) => this.etiquetaPrioridadCorta(value, vistaCompacta)
        },
        data: categorias
      },
      series: [
        {
          type: 'bar',
          silent: true,
          data: valores.map(() => max),
          barWidth: grosorBarra,
          barGap: '-100%',
          itemStyle: {
            color: '#eef2f7',
            borderRadius: 999
          },
          z: 1
        },
        {
          type: 'bar',
          data: this.prioridadDistribucion.map((item) => {
            const opacidad = hayFiltro && !this.prioridadDashboardActiva(item.etiqueta) ? 0.3 : 1;
            return {
              value: item.total,
              name: item.etiqueta,
              itemStyle: {
                color: item.color,
                opacity: opacidad,
                borderRadius: 999,
                shadowBlur: this.prioridadDashboardActiva(item.etiqueta) ? 10 : 0,
                shadowColor: this.prioridadDashboardActiva(item.etiqueta) ? item.color : 'transparent'
              }
            };
          }),
          barWidth: grosorBarra,
          z: 3,
          label: {
            show: true,
            position: 'right',
            distance: vistaCompacta ? 5 : 8,
            color: '#334155',
            fontWeight: 700,
            fontSize: vistaCompacta ? 10 : 11,
            formatter: (params: any) => {
              if (!total) return '';
              const value = Number(params?.value || 0);
              if (!value) return vistaCompacta ? '' : '0 · 0%';
              const pct = Math.round((Number(params?.value || 0) / total) * 100);
              return vistaCompacta ? `${value}` : `${value} · ${pct}%`;
            }
          }
        }
      ]
    };
  }

  private esVistaCompacta(): boolean {
    return typeof window !== 'undefined' ? window.innerWidth <= 1440 : false;
  }

  private esVistaMuyCompacta(): boolean {
    return typeof window !== 'undefined' ? window.innerWidth <= 1200 : false;
  }

  private etiquetaPrioridadCorta(etiqueta: string, compacta: boolean): string {
    const texto = String(etiqueta || '').trim();
    if (!compacta || texto.length <= 12) return texto;

    const n = this.normalizarPrioridad(texto);
    if (n === 'muy prioritaria') return 'Muy prior.';
    if (n === 'prioritaria') return 'Prioritaria';
    if (n === 'media') return 'Media';
    if (n === 'muy baja') return 'Muy baja';
    if (n === 'baja') return 'Baja';
    if (n === 'ninguna') return 'Ninguna';
    return `${texto.slice(0, 10).trim()}…`;
  }

  private etiquetaEstatusDashboard(valor: string): string {
    const n = this.normalizar(valor);
    if (n === 'concluido' || n === 'completado' || n === 'finalizado' || n === 'cerrado' || n === 'terminado') {
      return 'Concluido';
    }
    if (n === 'en revision' || n === 'en revisión') return 'En revisión';
    if (n === 'en proceso') return 'En proceso';
    if (n === 'no iniciado' || !n) return 'No iniciado';
    return 'No iniciado';
  }

  private etiquetaPrioridadDashboard(valor: string): string {
    const n = this.normalizarPrioridad(valor);
    const prioridad = this.prioridadesRegistro.find((item) => this.normalizarPrioridad(item) === n);
    if (prioridad) return prioridad;
    return String(valor || '').trim() || 'Ninguna';
  }

  private normalizarAvance(valor: unknown): number {
    const crudo = String(valor ?? '').trim().replace('%', '').replace(',', '.');
    if (!crudo) return 0;
    let n = Number(crudo);
    if (!Number.isFinite(n)) return 0;
    if (n > 0 && n < 1) n = n * 100;
    n = Math.round(n);
    if (n < 0) n = 0;
    if (n > 100) n = 100;
    return n;
  }

  private normalizar(texto: string): string {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }
}

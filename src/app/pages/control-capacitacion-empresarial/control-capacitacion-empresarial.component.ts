import { Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { AuthService } from 'src/app/services/auth.service';
import { BackendServices } from 'src/app/services/backend.services';
import { formatearFechaHoraDescargaMexico, obtenerFechaHoyLocal, partesFechaMexico } from 'src/app/utils/fecha.util';

export interface IndicadorCumplimientoControl {
  plazo_dias_habiles: number;
  entregadas_en_tiempo: number;
  entregadas_fuera_tiempo: number;
  pendientes_en_plazo: number;
  pendientes_vencidos: number;
}

export type AlertaPlazoEstatus = 'amarilla' | 'roja' | 'expirada';

export type EstadoPasoTimeline = 'done' | 'current' | 'pending';

export interface PasoTimelineGestion {
  id: string;
  etiqueta: string;
  fechaTexto: string;
  detalle?: string | null;
  estado: EstadoPasoTimeline;
  icono: string;
}

export interface RegistroControlCapacitacion {
  no: number;
  programado_id?: number;
  empresa_id?: number;
  empresa: string;
  nombre_curso: string;
  dia: string;
  fecha: string;
  fecha_inicio?: string;
  horario: string;
  horas: number | null;
  modalidad: string;
  instructor: string;
  lugar: string;
  numero_participantes: number;
  acreditaciones: string;
  estatus_acreditaciones: string;
  rfc: string;
  email_representante: string;
  observaciones: string;
  ultima_descarga_constancias_por?: string | null;
  ultima_descarga_constancias_fecha?: string | null;
  entregado_pendiente_acuse?: boolean;
  entregado_pendiente_acuse_por?: string | null;
  entregado_pendiente_acuse_fecha?: string | null;
  fecha_inicio_plazo_entrega?: string | null;
  fecha_cierre_plazo_entrega?: string | null;
  fecha_limite_plazo_entrega?: string | null;
  cumplimiento_plazo?: string | null;
  etiqueta_cumplimiento?: string | null;
  dias_habiles_restantes?: number | null;
  dias_habiles_usados?: number | null;
  plazo_dias_habiles?: number | null;
}

@Component({
  selector: 'app-control-capacitacion-empresarial',
  templateUrl: './control-capacitacion-empresarial.component.html',
  styleUrls: ['./control-capacitacion-empresarial.component.scss']
})
export class ControlCapacitacionEmpresarialComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();
  private readonly FILTROS_STORAGE_PREFIX = 'control-capacitacion-filtros';

  anioActual = new Date().getFullYear();
  esRootUser = false;

  // Documento oficial (Drive / PDF / editor)
  descargandoControl = false;
  descargandoControlExcel = false;
  controlExcelGenerado = false;
  controlExcelUltimaActualizacion: string | null = null;
  controlExcelFileId: string | null = null;
  mostrarControlEditorPantallaCompleta = false;
  controlVisorCargando = false;
  private autoUpdateIntervalId: ReturnType<typeof setInterval> | null = null;
  private readonly AUTO_UPDATE_MS = 60 * 60 * 1000;
  private readonly AUTO_UPDATE_STORAGE_KEY = 'controlExcelLastAutoGen';

  // Tabla
  loadingRegistros = true;
  registrosBD: RegistroControlCapacitacion[] = [];
  registrosFiltrados: RegistroControlCapacitacion[] = [];
  empresasUnicas: { id: number; nombre: string }[] = [];
  historialGestionSeleccionado: RegistroControlCapacitacion | null = null;
  marcandoPendienteAcuse = false;
  alertaPlazoDetalleVisible = false;
  alertaPlazoDetalleTexto = '';
  alertaPlazoDetalleTop = 0;
  alertaPlazoDetalleLeft = 0;
  alertaPlazoDetalleClave: string | null = null;

  // Filtros
  textoBusqueda = '';
  filtroEmpresa = '';
  /** Formato YYYY-MM (input type="month") */
  filtroMes = '';
  filtroEstatus = '';
  filtroDescarga = '';

  /** Se conserva para el indicador propio del Historial de Gestión (siguiente paso). */
  indicadorCumplimiento: IndicadorCumplimientoControl = {
    plazo_dias_habiles: 11,
    entregadas_en_tiempo: 0,
    entregadas_fuera_tiempo: 0,
    pendientes_en_plazo: 0,
    pendientes_vencidos: 0
  };

  readonly ESTATUS_PENDIENTE_ACUSE = 'Entregado, pendiente de acuse';

  readonly opcionesEstatus = [
    { value: '', label: 'Todos los estatus' },
    { value: 'Entregadas', label: 'Entregadas' },
    { value: 'Entregado, pendiente de acuse', label: 'Entregado, pendiente de acuse' },
    { value: 'Generadas', label: 'Generadas' },
    { value: 'No realizadas', label: 'No realizadas' }
  ];

  readonly opcionesDescarga = [
    { value: '', label: 'Todas las descargas' },
    { value: 'descargados', label: 'Documentos descargados' },
    { value: 'no_descargados', label: 'No descargados' }
  ];

  constructor(
    private backendService: BackendServices,
    private authService: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    if (!this.authService.esAdministradorOSuperior() && !this.authService.tieneRol('control_documental')) {
      this.router.navigate(['/dashboard']);
      return;
    }
    this.esRootUser = this.authService.esRoot();
    this.restaurarEstadoFiltros();
    this.cargarRegistros();
    this.cargarEstadoControlExcelDrive(this.anioActual);

    this.autoUpdateIntervalId = setInterval(() => {
      this.cargarEstadoControlExcelDrive(this.anioActual);
    }, this.AUTO_UPDATE_MS);
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.autoUpdateIntervalId) {
      clearInterval(this.autoUpdateIntervalId);
      this.autoUpdateIntervalId = null;
    }
    document.documentElement.style.overflow = '';
    document.body.style.overflow = '';
  }

  private getStorageKeyFiltros(): string {
    const usuarioId = this.authService.getUsuarioId() || 'anon';
    return `${this.FILTROS_STORAGE_PREFIX}-${usuarioId}`;
  }

  private guardarEstadoFiltros(): void {
    try {
      sessionStorage.setItem(this.getStorageKeyFiltros(), JSON.stringify({
        textoBusqueda: this.textoBusqueda,
        filtroEmpresa: this.filtroEmpresa,
        filtroMes: this.filtroMes,
        filtroEstatus: this.filtroEstatus,
        filtroDescarga: this.filtroDescarga
      }));
    } catch (_) { /* sessionStorage no disponible */ }
  }

  private restaurarEstadoFiltros(): void {
    try {
      const raw = sessionStorage.getItem(this.getStorageKeyFiltros());
      if (!raw) return;
      const estado = JSON.parse(raw);
      this.textoBusqueda = typeof estado.textoBusqueda === 'string' ? estado.textoBusqueda : '';
      this.filtroEmpresa = estado.filtroEmpresa != null ? String(estado.filtroEmpresa) : '';
      const mesGuardado = estado.filtroMes ?? estado.filtroFecha;
      this.filtroMes = this.normalizarFiltroMes(typeof mesGuardado === 'string' ? mesGuardado : '');
      this.filtroEstatus = typeof estado.filtroEstatus === 'string' ? estado.filtroEstatus : '';
      this.filtroDescarga = typeof estado.filtroDescarga === 'string' ? estado.filtroDescarga : '';
    } catch (_) { /* estado corrupto */ }
  }

  private actualizarIndicadorCumplimiento(res?: any): void {
    const ind = res?.indicador_cumplimiento;
    this.indicadorCumplimiento = {
      plazo_dias_habiles: Number(ind?.plazo_dias_habiles) || 11,
      entregadas_en_tiempo: Number(ind?.entregadas_en_tiempo) || 0,
      entregadas_fuera_tiempo: Number(ind?.entregadas_fuera_tiempo) || 0,
      pendientes_en_plazo: Number(ind?.pendientes_en_plazo) || 0,
      pendientes_vencidos: Number(ind?.pendientes_vencidos) || 0
    };
  }

  cargarRegistros(): void {
    this.loadingRegistros = true;
    this.backendService.obtenerRegistrosControlCapacitacion(this.anioActual)
      .pipe(takeUntil(this.destroy$))
      .subscribe(
        (res: any) => {
          this.registrosBD = ((res?.registros || []) as RegistroControlCapacitacion[])
            .map((r, i) => ({ ...r, no: i + 1 }));
          this.actualizarIndicadorCumplimiento(res);
          this.construirEmpresasUnicas();
          this.filtrarRegistros();
          this.loadingRegistros = false;
        },
        () => {
          this.registrosBD = [];
          this.registrosFiltrados = [];
          this.actualizarIndicadorCumplimiento(null);
          this.loadingRegistros = false;
        }
      );
  }

  private construirEmpresasUnicas(): void {
    const map = new Map<number, string>();
    this.registrosBD.forEach((r) => {
      if (r.empresa_id && r.empresa) {
        map.set(r.empresa_id, r.empresa);
      }
    });
    this.empresasUnicas = Array.from(map.entries())
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  }

  filtrarRegistros(): void {
    let resultado = [...this.registrosBD];

    if (this.filtroEmpresa) {
      resultado = resultado.filter((r) => String(r.empresa_id) === this.filtroEmpresa);
    }

    if (this.filtroMes) {
      resultado = resultado.filter((r) => this.registroCoincideMes(r.fecha, this.filtroMes));
    }

    if (this.filtroEstatus) {
      resultado = resultado.filter((r) => r.estatus_acreditaciones === this.filtroEstatus);
    }

    if (this.filtroDescarga) {
      resultado = resultado.filter((r) => {
        const descargado = this.registroTieneDescarga(r);
        if (this.filtroDescarga === 'descargados') return descargado;
        if (this.filtroDescarga === 'no_descargados') return !descargado;
        return true;
      });
    }

    if (this.textoBusqueda && this.textoBusqueda.trim()) {
      const texto = this.textoBusqueda.toLowerCase().trim();
      resultado = resultado.filter((r) =>
        (r.nombre_curso && r.nombre_curso.toLowerCase().includes(texto)) ||
        (r.empresa && r.empresa.toLowerCase().includes(texto)) ||
        (r.instructor && r.instructor.toLowerCase().includes(texto))
      );
    }

    // Conservar el "No" original de cada registro (asignado al cargar la lista
    // base), para que el número siga perteneciendo a la misma empresa/curso
    // aunque se apliquen filtros.
    this.registrosFiltrados = resultado;
    this.guardarEstadoFiltros();
  }

  private normalizarFiltroMes(valor: string): string {
    if (!valor) return '';
    if (/^\d{4}-\d{2}$/.test(valor)) return valor;
    if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor.slice(0, 7);
    return '';
  }

  private registroCoincideMes(fechaDisplay: string, mesInput: string): boolean {
    const mes = this.normalizarFiltroMes(mesInput);
    if (!mes) return true;
    const [anioFiltro, mesFiltro] = mes.split('-');
    const partes = String(fechaDisplay || '').trim().split('/');
    if (partes.length !== 3) return false;
    const [, mesRegistro, anioRegistro] = partes;
    return mesRegistro === mesFiltro && anioRegistro === anioFiltro;
  }

  limpiarFiltros(): void {
    this.textoBusqueda = '';
    this.filtroEmpresa = '';
    this.filtroMes = '';
    this.filtroEstatus = '';
    this.filtroDescarga = '';
    this.filtrarRegistros();
  }

  get hayFiltrosActivos(): boolean {
    return !!(this.textoBusqueda || this.filtroEmpresa || this.filtroMes || this.filtroEstatus || this.filtroDescarga);
  }

  registroTieneDescarga(registro: RegistroControlCapacitacion): boolean {
    const por = String(registro?.ultima_descarga_constancias_por || '').trim();
    const fecha = String(registro?.ultima_descarga_constancias_fecha || '').trim();
    return !!(por || fecha);
  }

  get hayRegistrosBase(): boolean {
    return this.registrosBD.length > 0;
  }

  get hayRegistrosFiltrados(): boolean {
    return this.registrosFiltrados.length > 0;
  }

  trackByRegistro(_index: number, row: RegistroControlCapacitacion): string | number {
    // Clave estable para que Angular reutilice las filas al filtrar (evita el
    // colapso de la tabla y el salto de scroll en cada tecla/selección).
    if (row.programado_id != null) return row.programado_id;
    return `${row.empresa_id ?? ''}|${row.nombre_curso}|${row.fecha}|${row.horario}`;
  }

  claseEstatus(estatus: string): string {
    const val = (estatus || '').toLowerCase();
    if (val === 'entregadas') return 'estatus--entregadas';
    if (val === 'entregado, pendiente de acuse') return 'estatus--pendiente-acuse';
    if (val === 'generadas') return 'estatus--generadas';
    return 'estatus--no-realizadas';
  }

  /**
   * Alerta visual de plazo de entrega (junto a Descarga):
   * - Amarilla: quedan de 3 a 11 días hábiles (aún vigente)
   * - Roja: quedan menos de 3 días hábiles (aún vigente)
   * - Expirada: ya pasó el límite de 11 días hábiles (día 0 no cuenta)
   */
  alertaPlazo(registro: RegistroControlCapacitacion | null): AlertaPlazoEstatus | null {
    if (!registro) return null;
    const estatus = registro.estatus_acreditaciones || '';
    const pendienteEntrega = estatus === 'Generadas' || estatus === this.ESTATUS_PENDIENTE_ACUSE;
    if (!pendienteEntrega || !registro.fecha_inicio_plazo_entrega) return null;

    if (registro.cumplimiento_plazo === 'pendiente_fuera_tiempo') {
      return 'expirada';
    }

    const dias = registro.dias_habiles_restantes;
    const diasNum = dias == null ? null : Number(dias);
    if (diasNum == null || Number.isNaN(diasNum)) return null;
    if (diasNum < 3) return 'roja';
    if (diasNum <= 11) return 'amarilla';
    return null;
  }

  titleAlertaPlazo(registro: RegistroControlCapacitacion | null): string {
    const alerta = this.alertaPlazo(registro);
    if (!alerta) return '';
    const dias = registro?.dias_habiles_restantes;
    const limite = registro?.fecha_limite_plazo_entrega
      ? this.formatearSoloFecha(registro.fecha_limite_plazo_entrega)
      : '—';
    if (alerta === 'expirada') {
      const vencidos = this.diasVencidosPlazo(registro);
      const textoDias = vencidos == null
        ? 'ya pasó el plazo de 11 días hábiles'
        : (vencidos === 1 ? 'lleva 1 día vencido' : `lleva ${vencidos} días vencido`);
      return `Formato expirado: ${textoDias}. Límite: ${limite}`;
    }
    if (alerta === 'roja') {
      return `Plazo vigente: quedan ${dias ?? 0} día(s) hábil(es). Límite: ${limite}`;
    }
    return `Plazo vigente: quedan ${dias} día(s) hábil(es) (de 3 a 11). Límite: ${limite}`;
  }

  /** Días de calendario transcurridos desde el límite hasta hoy (México). */
  diasVencidosPlazo(registro: RegistroControlCapacitacion | null): number | null {
    if (!registro || this.alertaPlazo(registro) !== 'expirada') return null;
    const limite = this.parseSoloDia(registro.fecha_limite_plazo_entrega);
    const hoy = this.parseSoloDia(this.fechaHoyMexico());
    if (!limite || !hoy) return null;
    const ms = hoy.getTime() - limite.getTime();
    if (ms <= 0) return 1;
    return Math.max(1, Math.round(ms / 86400000));
  }

  private fechaHoyMexico(): string {
    const p = partesFechaMexico(new Date());
    return `${p.year}-${p.month}-${p.day}`;
  }

  private parseSoloDia(valor?: string | null): Date | null {
    const match = String(valor || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12, 0, 0, 0);
  }

  /**
   * En PC el title nativo sigue sirviendo al pasar el mouse.
   * En móvil/tablet un toque en el icono muestra el detalle del plazo.
   */
  mostrarDetalleAlertaPlazo(event: Event, registro: RegistroControlCapacitacion): void {
    event.stopPropagation();
    event.preventDefault();

    const clave = this.claveDetalleAlertaPlazo(registro);
    if (this.alertaPlazoDetalleVisible && this.alertaPlazoDetalleClave === clave) {
      this.cerrarDetalleAlertaPlazo();
      return;
    }

    const texto = this.titleAlertaPlazo(registro);
    if (!texto) return;

    const target = event.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect();
    const margen = 12;
    const ancho = Math.min(280, window.innerWidth - margen * 2);
    const leftBase = rect
      ? rect.left + (rect.width / 2) - (ancho / 2)
      : margen;
    const left = Math.min(Math.max(margen, leftBase), window.innerWidth - ancho - margen);
    const topAbajo = rect ? rect.bottom + 8 : 72;
    const topArriba = rect ? rect.top - 8 : 72;
    const mostrarArriba = topAbajo + 72 > window.innerHeight && topArriba > 80;

    this.alertaPlazoDetalleTexto = texto;
    this.alertaPlazoDetalleLeft = left;
    this.alertaPlazoDetalleTop = mostrarArriba ? topArriba : topAbajo;
    this.alertaPlazoDetalleClave = clave;
    this.alertaPlazoDetalleVisible = true;
  }

  alertaPlazoDetalleAbierto(registro: RegistroControlCapacitacion | null): boolean {
    return this.alertaPlazoDetalleVisible
      && this.alertaPlazoDetalleClave === this.claveDetalleAlertaPlazo(registro);
  }

  private claveDetalleAlertaPlazo(registro: RegistroControlCapacitacion | null): string {
    if (!registro) return '';
    return String(registro.programado_id || registro.no || '');
  }

  cerrarDetalleAlertaPlazo(): void {
    this.alertaPlazoDetalleVisible = false;
    this.alertaPlazoDetalleTexto = '';
    this.alertaPlazoDetalleClave = null;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClickCerrarAlertaPlazo(event: Event): void {
    if (!this.alertaPlazoDetalleVisible) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('.plazo-alerta-trigger') || target?.closest('.plazo-alerta-detalle')) return;
    this.cerrarDetalleAlertaPlazo();
  }

  @HostListener('window:scroll')
  @HostListener('window:resize')
  onViewportChangeCerrarAlertaPlazo(): void {
    if (this.alertaPlazoDetalleVisible) this.cerrarDetalleAlertaPlazo();
  }

  formatearSoloFecha(valor?: string | null): string {
    const texto = String(valor || '').trim();
    const match = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return this.formatearFechaDescarga(valor);
    return `${match[3]}/${match[2]}/${match[1]}`;
  }

  pasosTimelineGestion(registro: RegistroControlCapacitacion | null): PasoTimelineGestion[] {
    if (!registro) return [];

    const estatus = registro.estatus_acreditaciones || '';
    const tieneGeneradas = !!(registro.fecha_inicio_plazo_entrega
      || estatus === 'Generadas'
      || estatus === this.ESTATUS_PENDIENTE_ACUSE
      || estatus === 'Entregadas');
    const tienePendienteAcuse = this.tieneRegistroPendienteAcuse(registro)
      || estatus === this.ESTATUS_PENDIENTE_ACUSE
      || estatus === 'Entregadas';
    const tieneEntregadas = !!(registro.fecha_cierre_plazo_entrega || estatus === 'Entregadas');

    const pasosBase: Array<Omit<PasoTimelineGestion, 'estado'> & { completado: boolean }> = [
      {
        id: 'no_iniciado',
        etiqueta: 'No iniciado',
        fechaTexto: registro.fecha
          ? `${registro.fecha}${registro.dia ? ' · ' + registro.dia : ''}`
          : 'Sin fecha',
        detalle: 'Lanzamiento / programación del curso',
        icono: 'fa-flag',
        completado: true
      },
      {
        id: 'generado',
        etiqueta: 'Generado',
        fechaTexto: registro.fecha_inicio_plazo_entrega
          ? this.formatearFechaDescarga(registro.fecha_inicio_plazo_entrega)
          : (tieneGeneradas ? 'Registrado' : 'Pendiente'),
        detalle: 'Constancias generadas',
        icono: 'fa-file-alt',
        completado: tieneGeneradas
      },
      {
        id: 'pendiente_acuse',
        etiqueta: 'Entregado, pendiente de acuse',
        fechaTexto: registro.entregado_pendiente_acuse_fecha
          ? this.formatearFechaDescarga(registro.entregado_pendiente_acuse_fecha)
          : (tienePendienteAcuse ? 'Registrado' : 'Pendiente'),
        detalle: registro.entregado_pendiente_acuse_por
          ? `Marcado por ${registro.entregado_pendiente_acuse_por}`
          : 'Entrega documental pendiente de acuse',
        icono: 'fa-file-signature',
        completado: tienePendienteAcuse
      },
      {
        id: 'entregado',
        etiqueta: 'Entregado',
        fechaTexto: registro.fecha_cierre_plazo_entrega
          ? this.formatearFechaDescarga(registro.fecha_cierre_plazo_entrega)
          : (tieneEntregadas ? 'Registrado' : 'Pendiente'),
        detalle: 'Anexo SP-F-03 firmado / entrega cerrada',
        icono: 'fa-check-circle',
        completado: tieneEntregadas
      }
    ];

    let currentAsignado = false;
    return pasosBase.map((paso) => {
      let estado: EstadoPasoTimeline = 'pending';
      if (paso.completado) {
        estado = 'done';
      } else if (!currentAsignado) {
        estado = 'current';
        currentAsignado = true;
      }
      return {
        id: paso.id,
        etiqueta: paso.etiqueta,
        fechaTexto: paso.fechaTexto,
        detalle: paso.detalle,
        icono: paso.icono,
        estado
      };
    });
  }

  textoEstadoPaso(estado: EstadoPasoTimeline): string {
    if (estado === 'done') return 'Completado';
    if (estado === 'current') return 'Actual';
    return 'Pendiente';
  }

  trackByPasoTimeline(_index: number, paso: PasoTimelineGestion): string {
    return paso.id;
  }

  estaPendienteAcuse(registro: RegistroControlCapacitacion | null): boolean {
    return (registro?.estatus_acreditaciones || '') === this.ESTATUS_PENDIENTE_ACUSE;
  }

  tieneRegistroPendienteAcuse(registro: RegistroControlCapacitacion | null): boolean {
    if (!registro) return false;
    const por = String(registro.entregado_pendiente_acuse_por || '').trim();
    const fecha = String(registro.entregado_pendiente_acuse_fecha || '').trim();
    return !!(registro.entregado_pendiente_acuse || por || fecha || this.estaPendienteAcuse(registro));
  }

  puedeAlternarPendienteAcuse(registro: RegistroControlCapacitacion | null): boolean {
    if (!registro || Number(registro.programado_id || 0) <= 0) return false;
    const estatus = registro.estatus_acreditaciones || '';
    return estatus === 'Generadas' || estatus === this.ESTATUS_PENDIENTE_ACUSE;
  }

  textoBotonPendienteAcuse(registro: RegistroControlCapacitacion | null): string {
    if (this.marcandoPendienteAcuse) return 'Actualizando...';
    return this.estaPendienteAcuse(registro) ? 'Revertir a Generadas' : 'Pendiente de acuse';
  }

  iconoPendienteAcuse(registro: RegistroControlCapacitacion | null): string {
    if (this.marcandoPendienteAcuse) return 'fa-spinner fa-spin';
    return this.estaPendienteAcuse(registro) ? 'fa-undo' : 'fa-file-signature';
  }

  // ——— Documento oficial (misma lógica que dashboard) ———

  cargarEstadoControlExcelDrive(anio: number = this.anioActual): void {
    this.backendService.obtenerEstadoControlCapacitacionExcelDrive(anio)
      .pipe(takeUntil(this.destroy$))
      .subscribe(
        (res: any) => {
          this.controlExcelGenerado = !!res?.success && !!res?.exists;
          this.controlExcelUltimaActualizacion = res?.file?.modifiedTime || null;
          const nuevoFileId = res?.file?.id || null;
          if (nuevoFileId && nuevoFileId !== this.controlExcelFileId) {
            this.controlVisorCargando = true;
          }
          this.controlExcelFileId = nuevoFileId;
          this.checkAndMaybeAutoUpdateControl();
        },
        () => {
          this.controlExcelGenerado = false;
          this.controlExcelUltimaActualizacion = null;
          this.controlExcelFileId = null;
          this.controlVisorCargando = false;
        }
      );
  }

  descargarControlCapacitacionPdf(): void {
    if (this.descargandoControl) return;
    this.descargandoControl = true;

    this.backendService.descargarControlCapacitacionPdf()
      .pipe(takeUntil(this.destroy$))
      .subscribe(
        (blob: Blob) => {
          const fecha = obtenerFechaHoyLocal();
          const nombreArchivo = `control-capacitacion-empresarial-${fecha}.pdf`;
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = nombreArchivo;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.URL.revokeObjectURL(url);
          this.descargandoControl = false;
        },
        () => {
          this.descargandoControl = false;
          Swal.fire({
            title: 'Error',
            text: 'No se pudo generar el PDF del Control de Capacitación Empresarial',
            icon: 'error',
            confirmButtonColor: '#38512F'
          });
        }
      );
  }

  descargarControlCapacitacionExcel(showAlert: boolean = true): void {
    if (this.descargandoControlExcel) return;
    this.descargandoControlExcel = true;

    try {
      localStorage.setItem(this.AUTO_UPDATE_STORAGE_KEY, String(Date.now()));
    } catch (_) { /* ignore */ }

    this.backendService.guardarControlCapacitacionExcelDrive(this.anioActual)
      .pipe(takeUntil(this.destroy$))
      .subscribe(
        (res: any) => {
          this.descargandoControlExcel = false;
          this.controlExcelGenerado = true;
          this.controlExcelUltimaActualizacion = res?.file?.modifiedTime || new Date().toISOString();
          this.controlExcelFileId = res?.file?.id || null;

          if (showAlert) {
            const actionTxt = res?.action === 'actualizado' ? 'actualizado' : 'generado';
            Swal.fire({
              title: 'Listo',
              text: `El Control de Capacitación Empresarial fue ${actionTxt} en Drive.`,
              icon: 'success',
              confirmButtonColor: '#38512F'
            });
          }

          this.cargarEstadoControlExcelDrive();
          this.cargarRegistros();
        },
        () => {
          this.descargandoControlExcel = false;
          if (showAlert) {
            Swal.fire({
              title: 'Error',
              text: 'No se pudo guardar el Control de Capacitación Empresarial en Drive',
              icon: 'error',
              confirmButtonColor: '#38512F'
            });
          }
        }
      );
  }

  private checkAndMaybeAutoUpdateControl(force: boolean = false): void {
    try {
      const now = Date.now();
      const lastClient = Number(localStorage.getItem(this.AUTO_UPDATE_STORAGE_KEY) || '0');
      const lastModified = this.controlExcelUltimaActualizacion
        ? new Date(this.controlExcelUltimaActualizacion).getTime()
        : 0;
      const ageMs = lastModified ? (now - lastModified) : Infinity;
      const needsUpdate = force || (!lastModified || ageMs >= this.AUTO_UPDATE_MS);
      const clientThrottled = (now - lastClient) < this.AUTO_UPDATE_MS;

      if (needsUpdate && !clientThrottled && !this.descargandoControlExcel) {
        try { localStorage.setItem(this.AUTO_UPDATE_STORAGE_KEY, String(now)); } catch (_) {}
        this.descargarControlCapacitacionExcel(false);
      }
    } catch (e) {
      console.error('Error en verificación automática del control Excel', e);
    }
  }

  toggleControlEditorPantallaCompleta(): void {
    if (!this.controlExcelFileId) {
      Swal.fire({
        title: 'Sin archivo',
        text: 'Primero genera el Control de Capacitación Empresarial para poder abrir el editor integrado.',
        icon: 'info',
        confirmButtonColor: '#38512F'
      });
      return;
    }

    this.mostrarControlEditorPantallaCompleta = !this.mostrarControlEditorPantallaCompleta;
    if (this.mostrarControlEditorPantallaCompleta) {
      this.controlVisorCargando = true;
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    }
  }

  get controlExcelEmbedUrl(): string {
    if (!this.controlExcelFileId) return '';
    return `https://docs.google.com/spreadsheets/d/${this.controlExcelFileId}/edit?usp=sharing`;
  }

  onControlIframeLoad(): void {
    this.controlVisorCargando = false;
  }

  abrirHistorialGestion(registro: RegistroControlCapacitacion): void {
    this.historialGestionSeleccionado = registro;
  }

  cerrarHistorialGestion(): void {
    this.historialGestionSeleccionado = null;
    this.marcandoPendienteAcuse = false;
  }

  alternarPendienteAcuse(): void {
    const registro = this.historialGestionSeleccionado;
    if (!registro || !this.puedeAlternarPendienteAcuse(registro) || this.marcandoPendienteAcuse) {
      return;
    }

    const programadoId = Number(registro.programado_id);
    const activar = !this.estaPendienteAcuse(registro);

    this.marcandoPendienteAcuse = true;
    this.backendService.marcarEntregadoPendienteAcuse(programadoId, activar)
      .pipe(takeUntil(this.destroy$))
      .subscribe(
        (res: any) => {
          const nuevoEstatus = res?.data?.estatus_acreditaciones
            || (activar ? this.ESTATUS_PENDIENTE_ACUSE : 'Generadas');
          const por = res?.data?.entregado_pendiente_acuse_por || null;
          const fecha = res?.data?.entregado_pendiente_acuse_fecha || null;
          const pendiente = !!res?.data?.entregado_pendiente_acuse;

          this.registrosBD = this.registrosBD.map((row) => {
            if (Number(row.programado_id) !== programadoId) return row;
            return {
              ...row,
              estatus_acreditaciones: nuevoEstatus,
              entregado_pendiente_acuse: pendiente,
              entregado_pendiente_acuse_por: por,
              entregado_pendiente_acuse_fecha: fecha
            };
          });
          this.filtrarRegistros();

          if (this.historialGestionSeleccionado
            && Number(this.historialGestionSeleccionado.programado_id) === programadoId) {
            this.historialGestionSeleccionado = {
              ...this.historialGestionSeleccionado,
              estatus_acreditaciones: nuevoEstatus,
              entregado_pendiente_acuse: pendiente,
              entregado_pendiente_acuse_por: por,
              entregado_pendiente_acuse_fecha: fecha
            };
          }

          this.marcandoPendienteAcuse = false;
        },
        (err) => {
          this.marcandoPendienteAcuse = false;
          Swal.fire({
            title: 'Error',
            text: err?.error?.message || 'No se pudo actualizar el estatus.',
            icon: 'error',
            confirmButtonColor: '#38512F'
          });
        }
      );
  }

  formatearFechaDescarga(valor?: string | null): string {
    return formatearFechaHoraDescargaMexico(valor);
  }
}

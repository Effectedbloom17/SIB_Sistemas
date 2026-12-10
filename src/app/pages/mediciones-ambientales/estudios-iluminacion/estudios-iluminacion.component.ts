import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { BackendServices } from 'src/app/services/backend.services';
import Swal from 'sweetalert2';

type Vista = 'empresas' | 'menu' | 'estudios' | 'nodos';

interface AreaNom025 {
  clave: string;
  etiquetaCorta?: string;
  areaTrabajo: string;
  tareaVisual: string;
  luxMinimos: number;
}

interface FilaPotencia {
  clave: string;
  areaTrabajo: string;
  numLamparas: number | null;
  potencia: number | null;
}

interface FilaTipo {
  clave: string;
  areaTrabajo: string;
  tipoIluminacion: string;
}

interface FilaPuesto {
  clave: string;
  areaTrabajo: string;
  descripcion: string;
}

/** Imagen del apartado A (con texto que se imprime arriba de ella en el Word). */
interface ImagenPlano {
  driveFileId: string;
  nombre?: string | null;
  mime?: string | null;
  titulo: string;
  /** Solo en pantalla: vista previa (data URL local o miniatura de Drive). */
  previewUrl?: string | null;
  /** Solo en pantalla: 'error' cuando no se pudo cargar la vista previa. */
  previewEstado?: 'ok' | 'error';
}

type FaseSubidaPlano = 'leyendo' | 'subiendo' | 'drive' | 'preview' | 'listo' | 'error';

interface ProgresoSubidaPlano {
  actual: number;
  total: number;
  nombre: string;
  fase: FaseSubidaPlano;
  /** Avance del envío al servidor (0-100). */
  pct: number;
  errores: { nombre: string; mensaje: string }[];
}

interface FilaMedicion {
  orden: number;
  clave: string;
  areaTrabajo: string;
  tareaVisual: string;
  nmi: number | null;
  medicionLux: number | null;
  resultadoIlum: string;
  e1: number | null;
  e2: number | null;
  kf: number | null;
  resultadoRefl: string;
  /** true = agregada a mano en Medición (no viene del reconocimiento). */
  manual?: boolean;
}

@Component({
  selector: 'app-estudios-iluminacion',
  templateUrl: './estudios-iluminacion.component.html',
  styleUrls: ['./estudios-iluminacion.component.scss']
})
export class EstudiosIluminacionComponent implements OnInit, OnDestroy {
  vista: Vista = 'empresas';
  cargando = false;
  guardando = false;
  subiendoPlanos = false;
  planosProgreso: ProgresoSubidaPlano | null = null;

  empresas: any[] = [];
  empresasFiltradas: any[] = [];
  textoBusqueda = '';
  empresaSeleccionada: any = null;

  estudios: any[] = [];
  estudioSeleccionado: any = null;
  areas: AreaNom025[] = [];

  nodoActivo = 'reconocimiento';
  readonly nodos = [
    { id: 'reconocimiento', nombre: 'Reconocimiento', icono: 'fa-search', codigo: 'SP-F-25' },
    { id: 'medicion', nombre: 'Medición', icono: 'fa-ruler-combined', codigo: 'SP-F-26' },
    { id: 'informe', nombre: 'Informe', icono: 'fa-file-alt', codigo: 'SP-F-27' }
  ];

  potenciaFilas: FilaPotencia[] = [];
  tipoIluminacion: FilaTipo[] = [];
  puestosLocalizada: FilaPuesto[] = [];
  observaciones = '';
  planosLista: ImagenPlano[] = [];
  areaMenuAbierto: number | null = null;
  wordUrl: string | null = null;
  sheetUrl: string | null = null;
  completado = false;
  medicionCompletada = false;
  borradorLocalActivo = false;

  // SP-F-26 · Resultados de la medición
  medEmpresa = '';
  medDepartamento = '';
  medFecha = '';
  medObservador = '';
  medObservadorInput = '';
  observadoresLista: string[] = [];
  obsInputFocused = false;
  medHoraInicio = '';
  medHoraFin = '';
  readonly luxometroFijo = {
    marca: 'LUTRON',
    modelo: 'LX-1108',
    serie: 'S.007722'
  };
  medLuxMarca = this.luxometroFijo.marca;
  medLuxModelo = this.luxometroFijo.modelo;
  medLuxSerie = this.luxometroFijo.serie;
  medMaxParedes: number | null = 60;
  medMaxPlano: number | null = 50;
  medicionFilas: FilaMedicion[] = [];
  ayudaTabla1Abierta = false;
  /** Índice de fila con alerta Tabla 1 abierta (null = ninguna). */
  ayudaFilaExpandida: number | null = null;

  private logoErrorIds = new Set<number>();
  logoBiznagaOk = true;
  visorPlanosAbierto = false;
  visorPlanoUrl: string | null = null;
  visorPlanoTitulo = '';
  editorWordAbierto = false;
  editorWordUrlSafe: SafeResourceUrl | null = null;
  editorWordCargando = false;
  editorSheetAbierto = false;
  editorSheetUrlSafe: SafeResourceUrl | null = null;
  editorSheetCargando = false;
  modalNuevaMedicion = false;
  private borradorTimer: ReturnType<typeof setTimeout> | null = null;
  private progresoTimer: ReturnType<typeof setInterval> | null = null;
  private readonly borradorKeyPrefix = 'spf25-rec-borrador:';
  private readonly borradorMedicionKeyPrefix = 'spf26-med-borrador:';
  /** Copia del último estado del servidor (para descartar borrador). */
  private medicionSnapshotServidor: any = null;
  private reconocimientoSnapshotServidor: any = null;

  @ViewChild('planosInput') planosInput?: ElementRef<HTMLInputElement>;

  constructor(
    private backend: BackendServices,
    private sanitizer: DomSanitizer
  ) {}

  onLogoBiznagaError(): void {
    this.logoBiznagaOk = false;
  }

  ngOnInit(): void {
    this.cargarEmpresas();
  }

  ngOnDestroy(): void {
    this.persistirBorradorLocal(true);
    this.persistirBorradorMedicion(true);
    this.limpiarTimerBorrador();
    this.detenerProgresoGuardado();
    this.cerrarVisorPlanos();
    this.cerrarEditorWord();
    this.cerrarEditorSheet();
    this.cerrarAyudaTabla1();
  }

  @HostListener('document:click')
  cerrarMenusArea(): void {
    this.areaMenuAbierto = null;
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    this.persistirBorradorLocal(true);
    this.persistirBorradorMedicion(true);
  }

  @HostListener('input')
  onFormInput(): void {
    if (this.vista !== 'nodos') return;
    if (this.nodoActivo === 'reconocimiento') {
      this.programarBorradorLocal();
    } else if (this.nodoActivo === 'medicion') {
      this.recalcularFilasMedicion();
      this.programarBorradorMedicion();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.ayudaTabla1Abierta) {
      this.cerrarAyudaTabla1();
      return;
    }
    if (this.editorSheetAbierto) {
      this.cerrarEditorSheet();
      return;
    }
    if (this.editorWordAbierto) {
      this.cerrarEditorWord();
      return;
    }
    if (this.visorPlanosAbierto) {
      this.cerrarVisorPlanos();
      return;
    }
    if (this.modalNuevaMedicion) {
      this.cerrarModalNuevaMedicion();
    }
  }

  get codigoNodoActivo(): string {
    return this.nodos.find((n) => n.id === this.nodoActivo)?.codigo || 'SP-F-25';
  }

  get empresasConEstudios(): any[] {
    return (this.empresasFiltradas || []).filter((e) => Number(e.estudios_totales || 0) > 0);
  }

  get empresasSinEstudios(): any[] {
    return (this.empresasFiltradas || []).filter((e) => Number(e.estudios_totales || 0) <= 0);
  }

  get filasTipoVisibles(): FilaTipo[] {
    return this.tipoIluminacion.filter((f) => !!f.clave);
  }

  get filasPuestosVisibles(): FilaPuesto[] {
    return this.puestosLocalizada.filter((f) => !!f.clave);
  }

  get tareasVisuales() {
    return this.potenciaFilas
      .filter((f) => !!f.clave)
      .map((f) => {
        const area = this.areas.find((a) => a.clave === f.clave);
        return {
          clave: f.clave,
          areaTrabajo: f.areaTrabajo || area?.areaTrabajo || '',
          tareaVisual: area?.tareaVisual || '',
          luxMinimos: area?.luxMinimos ?? null
        };
      });
  }

  get progresoNodos(): number {
    return this.progresoEstudio(this.estudioSeleccionado, this.completado);
  }

  progresoEstudio(estudio: any, forzarCompletado = false): number {
    const estado = estudio?.nodosEstado || {};
    const total = this.nodos.length || 1;
    let done = 0;
    if (estado.reconocimiento === 'completo' || forzarCompletado) done += 1;
    if (estado.medicion === 'completo') done += 1;
    if (estado.informe === 'completo') done += 1;
    return Math.round((done / total) * 100);
  }

  cargarEmpresas(): void {
    this.cargando = true;
    this.backend.listarEmpresasEstudiosIluminacion().subscribe({
      next: (res) => {
        this.empresas = res?.empresas || [];
        this.filtrarEmpresas();
        this.cargando = false;
      },
      error: () => {
        this.cargando = false;
        Swal.fire('Error', 'No se pudieron cargar las empresas', 'error');
      }
    });
  }

  filtrarEmpresas(): void {
    const q = this.textoBusqueda.trim().toLowerCase();
    if (!q) {
      this.empresasFiltradas = [...this.empresas];
      return;
    }
    this.empresasFiltradas = this.empresas.filter((e) =>
      String(e.nombre_empresa || '').toLowerCase().includes(q)
      || String(e.rfc || '').toLowerCase().includes(q)
      || String(e.ciudad || '').toLowerCase().includes(q)
      || String(e.estado || '').toLowerCase().includes(q)
    );
  }

  getIniciales(nombre: string): string {
    return String(nombre || '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('');
  }

  getLogoUrl(empresa: any): string | null {
    if (!empresa) return null;
    const id = Number(empresa.empresa_id || 0);
    if (id && this.logoErrorIds.has(id)) return null;
    return this.backend.resolverUrlDrivePreview(empresa.logo || empresa.logo_url || null);
  }

  onLogoError(empresa: any): void {
    const id = Number(empresa?.empresa_id || 0);
    if (id) this.logoErrorIds.add(id);
    if (empresa) {
      empresa.logo = null;
      empresa.logo_url = null;
    }
  }

  trackPlano(_i: number, img: ImagenPlano): string {
    return img.driveFileId;
  }

  esImagenPlano(img: ImagenPlano): boolean {
    return this.esMimeImagen(img?.mime, img?.nombre);
  }

  abrirVisorPlanos(img: ImagenPlano, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (!img?.previewUrl) return;
    this.visorPlanoUrl = img.previewUrl;
    this.visorPlanoTitulo = img.titulo || img.nombre || '';
    this.visorPlanosAbierto = true;
    document.body.classList.add('visor-fullscreen-open');
  }

  cerrarVisorPlanos(): void {
    this.visorPlanosAbierto = false;
    this.visorPlanoUrl = null;
    document.body.classList.remove('visor-fullscreen-open');
  }

  private extraerDriveDocId(url: string | null | undefined): string | null {
    const raw = String(url || '').trim();
    if (!raw) return null;
    const m = raw.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
    return m?.[1] || null;
  }

  abrirEditorWord(): void {
    const id = this.extraerDriveDocId(this.wordUrl);
    if (!id) {
      Swal.fire({
        icon: 'info',
        title: 'Documento no disponible',
        text: 'Guarda el reconocimiento primero para generar el Word en Drive.',
        timer: 2400,
        showConfirmButton: false
      });
      return;
    }
    const embed = `https://docs.google.com/document/d/${encodeURIComponent(id)}/edit?usp=sharing`;
    this.editorWordUrlSafe = this.sanitizer.bypassSecurityTrustResourceUrl(embed);
    this.editorWordCargando = true;
    this.editorWordAbierto = true;
    document.body.classList.add('visor-fullscreen-open');
  }

  onEditorWordCargado(): void {
    this.editorWordCargando = false;
  }

  cerrarEditorWord(): void {
    this.editorWordAbierto = false;
    this.editorWordCargando = false;
    this.editorWordUrlSafe = null;
    document.body.classList.remove('visor-fullscreen-open');
  }

  dispararSeleccionPlanos(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.planosInput?.nativeElement?.click();
  }

  quitarImagenPlano(idx: number, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const img = this.planosLista[idx];
    if (!img) return;
    this.planosLista.splice(idx, 1);
    this.programarBorradorLocal();
  }

  abrirEmpresa(empresa: any): void {
    this.empresaSeleccionada = empresa;
    this.estudios = [];
    this.estudioSeleccionado = null;
    this.vista = 'menu';
  }

  volverEmpresas(): void {
    this.vista = 'empresas';
    this.empresaSeleccionada = null;
    this.estudios = [];
    this.estudioSeleccionado = null;
    this.cargarEmpresas();
  }

  volverMenu(): void {
    this.vista = 'menu';
    this.estudioSeleccionado = null;
    this.resetFormulario();
  }

  elegirNuevaMedicion(): void {
    this.crearEstudio();
  }

  elegirArchivero(): void {
    this.vista = 'estudios';
    this.cargarEstudios();
  }

  cargarEstudios(): void {
    if (!this.empresaSeleccionada?.empresa_id) return;
    this.cargando = true;
    this.backend.listarEstudiosIluminacionEmpresa(this.empresaSeleccionada.empresa_id).subscribe({
      next: (res) => {
        this.estudios = res?.estudios || [];
        this.cargando = false;
      },
      error: () => {
        this.cargando = false;
        Swal.fire('Error', 'No se pudieron cargar los estudios', 'error');
      }
    });
  }

  crearEstudio(): void {
    if (!this.empresaSeleccionada?.empresa_id) return;
    this.modalNuevaMedicion = true;
  }

  cerrarModalNuevaMedicion(): void {
    if (this.guardando) return;
    this.modalNuevaMedicion = false;
  }

  confirmarNuevaMedicion(): void {
    if (!this.empresaSeleccionada?.empresa_id || this.guardando) return;
    this.guardando = true;
    this.backend.crearEstudioIluminacion({
      empresaId: this.empresaSeleccionada.empresa_id,
      nombreEmpresa: this.empresaSeleccionada.nombre_empresa
    }).subscribe({
      next: (res) => {
        this.guardando = false;
        this.modalNuevaMedicion = false;
        const estudio = res?.estudio;
        if (estudio) {
          this.abrirEstudio(estudio);
        } else {
          this.cargarEstudios();
        }
      },
      error: (err) => {
        this.guardando = false;
        Swal.fire('Error', err?.error?.message || 'No se pudo crear el estudio', 'error');
      }
    });
  }

  abrirEstudio(estudio: any): void {
    this.estudioSeleccionado = estudio;
    this.nodoActivo = 'reconocimiento';
    this.vista = 'nodos';
    this.cargarReconocimiento();
  }

  volverEstudios(): void {
    this.vista = 'estudios';
    this.estudioSeleccionado = null;
    this.resetFormulario();
    this.cargarEstudios();
  }

  getUbicacion(empresa: any): string {
    if (!empresa) return '';
    return [empresa.ciudad, empresa.estado].filter(Boolean).join(', ');
  }

  resetFormulario(): void {
    this.persistirBorradorLocal(true);
    this.persistirBorradorMedicion(true);
    this.potenciaFilas = [];
    this.tipoIluminacion = [];
    this.puestosLocalizada = [];
    this.observaciones = '';
    this.planosLista = [];
    this.planosProgreso = null;
    this.areaMenuAbierto = null;
    this.wordUrl = null;
    this.sheetUrl = null;
    this.completado = false;
    this.medicionCompletada = false;
    this.borradorLocalActivo = false;
    this.resetFormularioMedicion();
  }

  private resetFormularioMedicion(): void {
    this.medEmpresa = this.nombreEmpresaMedicion;
    this.medDepartamento = '';
    this.medFecha = '';
    this.medObservador = '';
    this.medObservadorInput = '';
    this.observadoresLista = [];
    this.obsInputFocused = false;
    this.medHoraInicio = '';
    this.medHoraFin = '';
    this.medLuxMarca = this.luxometroFijo.marca;
    this.medLuxModelo = this.luxometroFijo.modelo;
    this.medLuxSerie = this.luxometroFijo.serie;
    this.medMaxParedes = 60;
    this.medMaxPlano = 50;
    this.medicionFilas = [];
    this.ayudaTabla1Abierta = false;
    this.ayudaFilaExpandida = null;
  }

  /** Empresa del estudio actual: siempre automática, nunca editable. */
  get nombreEmpresaMedicion(): string {
    return String(
      this.empresaSeleccionada?.nombre_empresa
      || this.estudioSeleccionado?.nombreEmpresa
      || this.estudioSeleccionado?.nombre_empresa
      || ''
    ).trim();
  }

  private sincronizarEmpresaMedicion(): void {
    this.medEmpresa = this.nombreEmpresaMedicion;
  }

  private parseObservadores(raw: string | null | undefined): string[] {
    return String(raw || '')
      .split(';')
      .map((n) => n.trim())
      .filter((n) => !!n);
  }

  private sincronizarObservadoresDesdeTexto(raw?: string | null): void {
    this.observadoresLista = this.parseObservadores(
      raw != null ? raw : this.medObservador
    );
    this.medObservador = this.observadoresLista.join('; ');
    this.medObservadorInput = '';
  }

  private commitObservadores(): void {
    this.medObservador = this.observadoresLista.join('; ');
    this.programarBorradorMedicion();
  }

  focusObservadorInput(): void {
    const el = document.querySelector('.spf26-obs__input') as HTMLInputElement | null;
    el?.focus();
  }

  onObservadorKeydown(ev: KeyboardEvent): void {
    const key = ev.key;
    if (key === ';' || key === 'Enter') {
      ev.preventDefault();
      this.agregarObservadorDesdeInput();
      return;
    }
    if (key === 'Backspace' && !this.medObservadorInput && this.observadoresLista.length) {
      this.observadoresLista.pop();
      this.commitObservadores();
    }
  }

  onObservadorBlur(): void {
    this.obsInputFocused = false;
    this.agregarObservadorDesdeInput();
  }

  private agregarObservadorDesdeInput(): void {
    const partes = this.parseObservadores(this.medObservadorInput);
    if (!partes.length) {
      this.medObservadorInput = '';
      return;
    }
    const existentes = new Set(this.observadoresLista.map((n) => n.toLowerCase()));
    for (const nombre of partes) {
      if (existentes.has(nombre.toLowerCase())) continue;
      this.observadoresLista.push(nombre);
      existentes.add(nombre.toLowerCase());
    }
    this.medObservadorInput = '';
    this.commitObservadores();
  }

  quitarObservador(index: number): void {
    if (index < 0 || index >= this.observadoresLista.length) return;
    this.observadoresLista.splice(index, 1);
    this.commitObservadores();
  }

  cargarReconocimiento(): void {
    if (!this.estudioSeleccionado?.id) return;
    this.cargando = true;
    this.backend.obtenerEstudioIluminacion(this.estudioSeleccionado.id).subscribe({
      next: (res) => {
        this.estudioSeleccionado = res?.estudio || this.estudioSeleccionado;
        this.areas = res?.areas || [];
        const rec = res?.reconocimiento || {};
        this.aplicarDatosReconocimiento(rec);
        this.reconocimientoSnapshotServidor = {
          potenciaFilas: this.potenciaFilas.map((f) => ({ ...f })),
          tipoIluminacion: this.tipoIluminacion.map((f) => ({ ...f })),
          puestosLocalizada: this.puestosLocalizada.map((f) => ({ ...f })),
          observaciones: this.observaciones,
          planosLista: this.planosLista.map((p) => ({ ...p })),
          wordSistemaUrl: this.wordUrl,
          completado: this.completado
        };
        const draftRec = this.leerBorradorLocal();
        // Textos de imágenes escritos pero aún sin guardar: no se pierden al recargar.
        if (draftRec && Array.isArray(draftRec.planosLista)) {
          for (const img of this.planosLista) {
            const delBorrador = draftRec.planosLista.find((p: any) => p?.driveFileId === img.driveFileId);
            if (delBorrador && String(delBorrador.titulo || '').trim() && !img.titulo) {
              img.titulo = String(delBorrador.titulo);
            }
          }
        }
        const hayDraft = !!(draftRec && (
          (draftRec.potenciaFilas || []).some((f: any) => f?.clave)
          || !!String(draftRec.observaciones || '').trim()
          || (draftRec.tipoIluminacion || []).some((f: any) => f?.tipoIluminacion)
          || (draftRec.puestosLocalizada || []).some((f: any) => f?.descripcion)
        ));
        this.borradorLocalActivo = hayDraft;
        if (this.potenciaFilas.length === 0) {
          this.agregarFilaPotencia();
        }
        this.cargando = false;
      },
      error: () => {
        this.cargando = false;
        const restoLocal = this.restaurarBorradorLocalSiAplica(true);
        if (restoLocal) {
          this.borradorLocalActivo = true;
          return;
        }
        Swal.fire('Error', 'No se pudo cargar el reconocimiento', 'error');
      }
    });
  }

  private aplicarDatosReconocimiento(rec: any): void {
    this.potenciaFilas = (rec?.potenciaFilas || []).map((f: any) => ({
      clave: f.clave || '',
      areaTrabajo: f.areaTrabajo || '',
      numLamparas: f.numLamparas ?? null,
      potencia: f.potencia ?? null
    }));
    this.sincronizarFilasDerivadas(rec);
    this.observaciones = rec?.observaciones || '';
    this.aplicarListaPlanos(rec);
    this.wordUrl = rec?.wordSistemaUrl || this.wordUrl;
    this.completado = !!rec?.completado;
  }

  sincronizarFilasDerivadas(rec?: any): void {
    const tipoMap = new Map(
      ((rec?.tipoIluminacion || this.tipoIluminacion) as FilaTipo[]).map((f) => [f.clave, f])
    );
    const puestoMap = new Map(
      ((rec?.puestosLocalizada || this.puestosLocalizada) as FilaPuesto[]).map((f) => [f.clave, f])
    );
    this.tipoIluminacion = this.potenciaFilas.map((f) => ({
      clave: f.clave,
      areaTrabajo: f.areaTrabajo,
      tipoIluminacion: tipoMap.get(f.clave)?.tipoIluminacion || ''
    }));
    this.puestosLocalizada = this.potenciaFilas.map((f) => ({
      clave: f.clave,
      areaTrabajo: f.areaTrabajo,
      descripcion: puestoMap.get(f.clave)?.descripcion || ''
    }));
  }

  puedeAgregarArea(): boolean {
    if (!this.areas.length) return false;
    const usadas = new Set(this.potenciaFilas.filter((f) => f.clave).map((f) => f.clave));
    const quedanAreasLibres = this.areas.some((a) => !usadas.has(a.clave));
    const hayFilaVacia = this.potenciaFilas.some((f) => !f.clave);
    return quedanAreasLibres && !hayFilaVacia;
  }

  agregarFilaPotencia(): void {
    if (this.potenciaFilas.length > 0 && !this.puedeAgregarArea()) return;
    this.potenciaFilas.push({
      clave: '',
      areaTrabajo: '',
      numLamparas: null,
      potencia: null
    });
    this.sincronizarFilasDerivadas();
    this.programarBorradorLocal();
  }

  eliminarFilaPotencia(index: number): void {
    if (this.potenciaFilas.length <= 1) {
      this.potenciaFilas = [{
        clave: '',
        areaTrabajo: '',
        numLamparas: null,
        potencia: null
      }];
    } else {
      this.potenciaFilas.splice(index, 1);
    }
    this.sincronizarFilasDerivadas();
    this.programarBorradorLocal();
  }

  onAreaChange(fila: FilaPotencia): void {
    const area = this.areas.find((a) => a.clave === fila.clave);
    fila.areaTrabajo = area?.areaTrabajo || '';
    this.sincronizarFilasDerivadas();
    this.programarBorradorLocal();
  }

  areasDisponiblesPara(fila: FilaPotencia): AreaNom025[] {
    const usadas = new Set(
      this.potenciaFilas.filter((f) => f !== fila && f.clave).map((f) => f.clave)
    );
    return this.areas.filter((a) => !usadas.has(a.clave) || a.clave === fila.clave);
  }

  etiquetaCortaArea(clave: string): string {
    const area = this.areas.find((a) => a.clave === clave);
    return area?.etiquetaCorta || area?.areaTrabajo || 'Área seleccionada';
  }

  luxDeArea(clave: string): number | null {
    return this.areas.find((a) => a.clave === clave)?.luxMinimos ?? null;
  }

  toggleAreaMenu(index: number, event: Event): void {
    event.stopPropagation();
    this.areaMenuAbierto = this.areaMenuAbierto === index ? null : index;
  }

  elegirArea(fila: FilaPotencia, area: AreaNom025, event: Event): void {
    event.stopPropagation();
    fila.clave = area.clave;
    this.onAreaChange(fila);
    this.areaMenuAbierto = null;
  }

  private claveBorradorLocal(estudioId?: number | string | null): string | null {
    const id = estudioId ?? this.estudioSeleccionado?.id;
    if (id == null || id === '') return null;
    return `${this.borradorKeyPrefix}${id}`;
  }

  private limpiarTimerBorrador(): void {
    if (this.borradorTimer) {
      clearTimeout(this.borradorTimer);
      this.borradorTimer = null;
    }
  }

  programarBorradorLocal(): void {
    this.limpiarTimerBorrador();
    this.borradorTimer = setTimeout(() => this.persistirBorradorLocal(), 450);
  }

  persistirBorradorLocal(forzar = false): void {
    const key = this.claveBorradorLocal();
    if (!key || this.vista !== 'nodos') return;
    try {
      const payload = {
        updatedAt: Date.now(),
        potenciaFilas: this.potenciaFilas,
        tipoIluminacion: this.tipoIluminacion,
        puestosLocalizada: this.puestosLocalizada,
        observaciones: this.observaciones,
        planosLista: this.planosLista.map((p) => this.imagenPlanoPersistible(p)),
        wordUrl: this.wordUrl,
        completado: this.completado
      };
      const serial = JSON.stringify(payload);
      if (!forzar && !this.potenciaFilas.some((f) => f.clave) && !this.observaciones?.trim() && !this.planosLista.length) {
        return;
      }
      localStorage.setItem(key, serial);
      this.borradorLocalActivo = true;
    } catch {
      /* cuota / modo privado */
    }
  }

  private leerBorradorLocal(): any | null {
    const key = this.claveBorradorLocal();
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private limpiarBorradorLocal(): void {
    const key = this.claveBorradorLocal();
    if (!key) return;
    try {
      localStorage.removeItem(key);
    } catch { /* ignore */ }
    this.borradorLocalActivo = false;
  }

  private restaurarBorradorLocalSiAplica(forzar = false): boolean {
    const draft = this.leerBorradorLocal();
    if (!draft) {
      this.borradorLocalActivo = false;
      return false;
    }
    const tieneDatos = (draft.potenciaFilas || []).some((f: any) => f?.clave)
      || !!String(draft.observaciones || '').trim()
      || !!(draft.tipoIluminacion || []).some((f: any) => f?.tipoIluminacion)
      || !!(draft.puestosLocalizada || []).some((f: any) => f?.descripcion);
    if (!tieneDatos && !forzar) {
      this.borradorLocalActivo = false;
      return false;
    }
    // Las imágenes ya subidas viven en el servidor; el borrador aporta sus textos y las que se quitaron.
    let planosVigentes: any[] = draft.planosLista || [];
    if (this.planosLista.length && Array.isArray(draft.planosLista)) {
      const delBorrador = new Map<string, any>(
        draft.planosLista.map((p: any) => [String(p?.driveFileId || ''), p])
      );
      planosVigentes = this.planosLista
        .filter((p) => delBorrador.has(p.driveFileId))
        .map((p) => ({
          ...this.imagenPlanoPersistible(p),
          titulo: String(delBorrador.get(p.driveFileId)?.titulo ?? p.titulo ?? '')
        }));
    } else if (this.planosLista.length) {
      planosVigentes = this.planosLista.map((p) => this.imagenPlanoPersistible(p));
    }
    this.aplicarDatosReconocimiento({
      ...draft,
      planosLista: planosVigentes,
      wordSistemaUrl: draft.wordUrl || this.wordUrl
    });
    this.borradorLocalActivo = true;
    return true;
  }

  private mostrarProgresoGuardado(marcarCompleto: boolean): void {
    this.detenerProgresoGuardado();
    let pct = 6;
    const pintar = (valor: number, msg?: string) => {
      const bar = document.getElementById('spf25-save-bar');
      const pctEl = document.getElementById('spf25-save-pct');
      const msgEl = document.getElementById('spf25-save-msg');
      if (bar) bar.style.width = `${valor}%`;
      if (pctEl) pctEl.textContent = `${Math.round(valor)}%`;
      if (msg && msgEl) msgEl.textContent = msg;
    };

    Swal.fire({
      title: '',
      html: `
        <div class="spf25-save-progress">
          <div class="spf25-save-progress__icon"><i class="fas fa-database"></i></div>
          <h3>Guardando reconocimiento</h3>
          <p id="spf25-save-msg">${marcarCompleto
            ? 'Persistiendo en BD y sincronizando Drive…'
            : 'Guardando en base de datos y actualizando el documento…'}</p>
          <div class="spf25-save-progress__track">
            <div id="spf25-save-bar" class="spf25-save-progress__bar" style="width:6%"></div>
          </div>
          <div class="spf25-save-progress__meta">
            <span>Progreso</span>
            <b id="spf25-save-pct">6%</b>
          </div>
        </div>
      `,
      showConfirmButton: false,
      allowOutsideClick: false,
      allowEscapeKey: false,
      customClass: { popup: 'spf25-save-swal' },
      didOpen: () => {
        this.progresoTimer = setInterval(() => {
          const paso = pct < 35 ? 4.2 : pct < 70 ? 2.4 : 1.1;
          pct = Math.min(92, pct + paso);
          const msg = pct < 30
            ? 'Escribiendo en la base de datos…'
            : pct < 60
              ? 'Preparando documento en Drive…'
              : pct < 85
                ? 'Rellenando tablas y planos…'
                : 'Generando PDF cache…';
          pintar(pct, msg);
        }, 380);
      }
    });
  }

  private cerrarProgresoGuardado(ok: boolean, mensaje: string): void {
    this.detenerProgresoGuardado();
    const bar = document.getElementById('spf25-save-bar');
    const pctEl = document.getElementById('spf25-save-pct');
    const msgEl = document.getElementById('spf25-save-msg');
    if (bar) bar.style.width = '100%';
    if (pctEl) pctEl.textContent = '100%';
    if (msgEl) msgEl.textContent = mensaje;
    setTimeout(() => {
      Swal.close();
      if (ok) {
        Swal.fire({
          icon: 'success',
          title: mensaje,
          text: 'Se actualizó la BD y el Word/PDF en Drive.',
          timer: 1800,
          showConfirmButton: false
        });
      }
    }, ok ? 280 : 0);
  }

  private detenerProgresoGuardado(): void {
    if (this.progresoTimer) {
      clearInterval(this.progresoTimer);
      this.progresoTimer = null;
    }
  }

  private esMimeImagen(mime?: string | null, nombre?: string | null): boolean {
    if (mime && String(mime).toLowerCase().startsWith('image/')) return true;
    return /\.(png|jpe?g|gif|webp|bmp)$/i.test(String(nombre || ''));
  }

  private urlPreviewPlano(img: { driveFileId?: string | null; nombre?: string | null; mime?: string | null }): string | null {
    if (!img?.driveFileId || !this.esMimeImagen(img.mime, img.nombre)) return null;
    return this.backend.resolverUrlDrivePreview(img.driveFileId)
      || this.backend.obtenerUrlDrivePreview(img.driveFileId);
  }

  /** Solo los campos que se guardan en BD (sin la URL de vista previa). */
  private imagenPlanoPersistible(p: ImagenPlano): ImagenPlano {
    return {
      driveFileId: p.driveFileId,
      nombre: p.nombre ?? null,
      mime: p.mime ?? null,
      titulo: p.titulo || ''
    };
  }

  /** Reemplaza la lista de imágenes del apartado A con la que viene del servidor/borrador. */
  private aplicarListaPlanos(rec: any): void {
    const fuente: any[] = Array.isArray(rec?.planosLista)
      ? rec.planosLista
      : (rec?.planos?.driveFileId ? [rec.planos] : []);
    // Conserva las vistas previas locales (data URL) de las imágenes que siguen en la lista.
    const previosLocales = new Map<string, string | null | undefined>(
      this.planosLista.map((p) => [p.driveFileId, p.previewUrl])
    );
    const lista: ImagenPlano[] = fuente
      .filter((p) => p?.driveFileId)
      .map((p) => {
        const local = previosLocales.get(p.driveFileId);
        return {
          driveFileId: p.driveFileId,
          nombre: p.nombre ?? null,
          mime: p.mime ?? null,
          titulo: String(p.titulo || ''),
          previewUrl: local && local.startsWith('data:') ? local : this.urlPreviewPlano(p),
          previewEstado: 'ok' as const
        };
      });
    this.planosLista = lista;
  }

  seleccionarNodo(id: string): void {
    if (id === 'informe') {
      Swal.fire({
        icon: 'info',
        title: 'Próximamente',
        text: 'El nodo de Informe (SP-F-27) se habilitará en una siguiente entrega.',
        timer: 2200,
        showConfirmButton: false
      });
      return;
    }
    if (id !== 'reconocimiento' && id !== 'medicion') return;
    this.nodoActivo = id;
    if (id === 'medicion') {
      this.cargarMedicion();
    } else if (id === 'reconocimiento' && this.estudioSeleccionado?.id) {
      this.cargarReconocimiento();
    }
  }

  isNodoCompleto(id: string): boolean {
    const estado = this.estudioSeleccionado?.nodosEstado || {};
    if (id === 'reconocimiento') {
      return this.completado || estado.reconocimiento === 'completo';
    }
    if (id === 'medicion') {
      return this.medicionCompletada || estado.medicion === 'completo';
    }
    if (id === 'informe') {
      return estado.informe === 'completo';
    }
    return false;
  }

  isNodoBloqueado(id: string): boolean {
    // Reconocimiento y Medición se navegan libremente; Informe aún no.
    return id === 'informe';
  }

  onSeleccionarPlanos(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const archivos = Array.from(input.files || []);
    input.value = '';
    if (!archivos.length || !this.estudioSeleccionado?.id) return;

    this.subiendoPlanos = true;
    this.planosProgreso = {
      actual: 1,
      total: archivos.length,
      nombre: archivos[0].name,
      fase: 'leyendo',
      pct: 0,
      errores: []
    };
    this.subirArchivosPlanos(archivos, 0, 0);
  }

  readonly fasesSubidaPlano: { id: FaseSubidaPlano; etiqueta: string; icono: string }[] = [
    { id: 'leyendo', etiqueta: 'Leer', icono: 'fa-file-image' },
    { id: 'subiendo', etiqueta: 'Enviar', icono: 'fa-cloud-upload-alt' },
    { id: 'drive', etiqueta: 'Drive', icono: 'fa-hdd' },
    { id: 'preview', etiqueta: 'Vista previa', icono: 'fa-eye' },
    { id: 'listo', etiqueta: 'Listo', icono: 'fa-check' }
  ];

  indiceFaseSubida(fase: FaseSubidaPlano): number {
    return this.fasesSubidaPlano.findIndex((f) => f.id === fase);
  }

  get mensajeSubidaPlano(): string {
    const p = this.planosProgreso;
    if (!p) return '';
    switch (p.fase) {
      case 'leyendo': return 'Leyendo el archivo seleccionado…';
      case 'subiendo': return `Enviando al servidor… ${p.pct}%`;
      case 'drive': return 'Guardando en Drive (carpeta Repositorio) y registrando en la base de datos…';
      case 'preview': return 'Preparando la vista previa…';
      default: return 'Imagen agregada. Escribe el texto que irá arriba de ella.';
    }
  }

  private actualizarProgresoPlano(cambios: Partial<ProgresoSubidaPlano>): void {
    if (this.planosProgreso) {
      this.planosProgreso = { ...this.planosProgreso, ...cambios };
    }
  }

  private leerArchivoComoDataUrl(file: File): Promise<string | null> {
    return new Promise((resolve) => {
      if (!file.type.startsWith('image/')) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });
  }

  private finalizarSubidaPlanos(subidos: number): void {
    const errores = this.planosProgreso?.errores || [];
    this.subiendoPlanos = false;
    if (subidos > 0) {
      this.programarBorradorLocal();
    }
    if (!errores.length) {
      setTimeout(() => {
        if (!this.subiendoPlanos) this.planosProgreso = null;
      }, subidos > 0 ? 2200 : 0);
      return;
    }
    // Con errores el panel se queda visible para que el usuario vea qué falló.
    this.actualizarProgresoPlano({ fase: 'error' });
  }

  cerrarProgresoPlanos(): void {
    if (this.subiendoPlanos) return;
    this.planosProgreso = null;
  }

  /** Sube los archivos en orden; cada uno se suma a la lista con su propio texto superior. */
  private async subirArchivosPlanos(archivos: File[], idx: number, subidos: number): Promise<void> {
    if (idx >= archivos.length) {
      this.finalizarSubidaPlanos(subidos);
      return;
    }
    const file = archivos[idx];
    this.actualizarProgresoPlano({
      actual: idx + 1,
      nombre: file.name,
      fase: 'leyendo',
      pct: 0
    });

    // La vista previa local se arma antes de subir, con data URL (Angular bloquea blob: en <img>).
    const previewLocal = await this.leerArchivoComoDataUrl(file);
    this.actualizarProgresoPlano({ fase: 'subiendo', pct: 0 });

    this.backend.subirPlanosReconocimientoIluminacion(this.estudioSeleccionado.id, file).subscribe({
      next: (ev: any) => {
        if (ev?.type === HttpEventType.UploadProgress) {
          const total = ev.total || file.size || 1;
          const pct = Math.min(100, Math.round((ev.loaded / total) * 100));
          this.actualizarProgresoPlano({ pct, fase: pct >= 100 ? 'drive' : 'subiendo' });
          return;
        }
        if (ev?.type !== HttpEventType.Response) return;

        const img = ev.body?.imagen;
        if (!img?.driveFileId) {
          this.registrarErrorSubidaPlano(file.name, 'El servidor no devolvió la imagen guardada.');
          this.subirArchivosPlanos(archivos, idx + 1, subidos);
          return;
        }
        this.actualizarProgresoPlano({ fase: 'preview', pct: 100 });
        this.planosLista.push({
          driveFileId: img.driveFileId,
          nombre: img.nombre ?? file.name,
          mime: img.mime ?? file.type,
          titulo: '',
          previewUrl: previewLocal || this.urlPreviewPlano(img),
          previewEstado: 'ok'
        });
        this.actualizarProgresoPlano({ fase: 'listo' });
        // Breve pausa para que se vea el paso "Listo" antes de pasar a la siguiente.
        setTimeout(() => this.subirArchivosPlanos(archivos, idx + 1, subidos + 1), archivos.length > 1 ? 350 : 0);
      },
      error: (err) => {
        const msg = err?.error?.message
          || (err?.status === 0 ? 'No hay conexión con el servidor.' : `Error ${err?.status || ''} al subir.`);
        this.registrarErrorSubidaPlano(file.name, msg);
        this.subirArchivosPlanos(archivos, idx + 1, subidos);
      }
    });
  }

  private registrarErrorSubidaPlano(nombre: string, mensaje: string): void {
    const errores = [...(this.planosProgreso?.errores || []), { nombre, mensaje }];
    this.actualizarProgresoPlano({ errores });
  }

  /** La vista previa falló: primero se intenta con Drive; si también falla, se ofrece reintentar. */
  onPlanosPreviewError(img: ImagenPlano): void {
    const driveUrl = this.urlPreviewPlano(img);
    if (img.previewUrl && img.previewUrl.startsWith('data:') && driveUrl) {
      img.previewUrl = driveUrl;
      return;
    }
    img.previewUrl = null;
    img.previewEstado = 'error';
  }

  reintentarPreviewPlano(img: ImagenPlano, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const base = this.urlPreviewPlano(img);
    if (!base) return;
    img.previewEstado = 'ok';
    img.previewUrl = `${base}${base.includes('?') ? '&' : '?'}r=${Date.now()}`;
  }

  payloadReconocimiento(marcarCompleto = false) {
    return {
      potenciaFilas: this.potenciaFilas
        .filter((f) => f.clave)
        .map((f) => ({
          clave: f.clave,
          areaTrabajo: f.areaTrabajo,
          numLamparas: Number(f.numLamparas) || 0,
          potencia: Number(f.potencia) || 0
        })),
      tipoIluminacion: this.tipoIluminacion.map((f) => ({
        clave: f.clave,
        areaTrabajo: f.areaTrabajo,
        tipoIluminacion: f.tipoIluminacion
      })),
      puestosLocalizada: this.puestosLocalizada.map((f) => ({
        clave: f.clave,
        areaTrabajo: f.areaTrabajo,
        descripcion: f.descripcion
      })),
      observaciones: this.observaciones,
      planosLista: this.planosLista.map((p) => this.imagenPlanoPersistible(p)),
      completado: marcarCompleto || this.completado
    };
  }

  guardar(marcarCompleto = false): void {
    if (!this.estudioSeleccionado?.id) return;
    const filasValidas = this.potenciaFilas.filter((f) => f.clave);
    if (!filasValidas.length) {
      Swal.fire('Atención', 'Agrega al menos un área de trabajo en el apartado B.', 'warning');
      return;
    }
    this.persistirBorradorLocal(true);
    this.guardando = true;
    this.mostrarProgresoGuardado(marcarCompleto);
    this.backend.guardarReconocimientoIluminacion(
      this.estudioSeleccionado.id,
      this.payloadReconocimiento(marcarCompleto)
    ).subscribe({
      next: (res) => {
        this.guardando = false;
        this.estudioSeleccionado = res?.estudio || this.estudioSeleccionado;
        const rec = res?.reconocimiento || {};
        this.completado = !!rec.completado;
        this.wordUrl = rec.wordSistemaUrl || res?.wordUrl || this.wordUrl;
        if (Array.isArray(rec.planosLista)) this.aplicarListaPlanos(rec);
        this.limpiarBorradorLocal();
        this.cerrarProgresoGuardado(true, marcarCompleto ? 'Nodo completado' : 'Guardado');
        if (marcarCompleto) {
          setTimeout(() => this.seleccionarNodo('medicion'), 900);
        }
      },
      error: (err) => {
        this.guardando = false;
        this.detenerProgresoGuardado();
        Swal.fire({
          icon: 'error',
          title: 'Error al guardar',
          text: err?.error?.message || 'No se pudo guardar. El borrador local se conservó en este equipo.',
          confirmButtonText: 'Entendido'
        });
      }
    });
  }

  descargarPdf(): void {
    if (!this.estudioSeleccionado?.id) return;
    this.guardando = true;
    this.backend.descargarPdfReconocimientoIluminacion(this.estudioSeleccionado.id).subscribe({
      next: (blob) => {
        this.guardando = false;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `SP-F-25_${this.estudioSeleccionado.codigoCarpeta || 'Reconocimiento'}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.guardando = false;
        Swal.fire('Error', 'No se pudo descargar el PDF. Guarda el reconocimiento primero.', 'error');
      }
    });
  }

  // ── SP-F-26 · Medición ────────────────────────────────────────────────

  private extraerDriveSheetId(url: string | null | undefined): string | null {
    const raw = String(url || '').trim();
    if (!raw) return null;
    const m = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    return m?.[1] || null;
  }

  abrirEditorSheet(): void {
    const id = this.extraerDriveSheetId(this.sheetUrl);
    if (!id) {
      Swal.fire({
        icon: 'info',
        title: 'Hoja no disponible',
        text: 'Guarda la medición primero para generar el Excel en Drive.',
        timer: 2400,
        showConfirmButton: false
      });
      return;
    }
    const embed = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/edit?usp=sharing`;
    this.editorSheetUrlSafe = this.sanitizer.bypassSecurityTrustResourceUrl(embed);
    this.editorSheetCargando = true;
    this.editorSheetAbierto = true;
    document.body.classList.add('visor-fullscreen-open');
  }

  onEditorSheetCargado(): void {
    this.editorSheetCargando = false;
  }

  cerrarEditorSheet(): void {
    this.editorSheetAbierto = false;
    this.editorSheetCargando = false;
    this.editorSheetUrlSafe = null;
    document.body.classList.remove('visor-fullscreen-open');
  }

  private calcularKfLocal(e1: number | null, e2: number | null): number | null {
    if (e1 == null || e2 == null || Number(e1) === 0) return null;
    return Math.round((Number(e2) / Number(e1)) * 1000) / 10;
  }

  /** Recalcula resultados sin recrear filas (evita perder el foco al teclear). */
  recalcularFilasMedicion(): void {
    const maxPlano = this.medMaxPlano != null ? Number(this.medMaxPlano) : 50;
    for (const f of this.medicionFilas || []) {
      const medicionLux = f.medicionLux != null && f.medicionLux !== ('' as any)
        ? Number(f.medicionLux)
        : null;
      const e1 = f.e1 != null && f.e1 !== ('' as any) ? Number(f.e1) : null;
      const e2 = f.e2 != null && f.e2 !== ('' as any) ? Number(f.e2) : null;
      const nmi = f.nmi != null ? Number(f.nmi) : null;
      const kf = this.calcularKfLocal(
        Number.isFinite(e1 as number) ? e1 : null,
        Number.isFinite(e2 as number) ? e2 : null
      );
      f.medicionLux = Number.isFinite(medicionLux as number) ? medicionLux : null;
      f.e1 = Number.isFinite(e1 as number) ? e1 : null;
      f.e2 = Number.isFinite(e2 as number) ? e2 : null;
      f.kf = kf;
      f.resultadoIlum =
        nmi != null && medicionLux != null && Number.isFinite(medicionLux)
          ? (medicionLux >= nmi ? 'Cumple' : 'No cumple')
          : '';
      f.resultadoRefl =
        kf != null && Number.isFinite(maxPlano)
          ? (kf <= maxPlano ? 'Cumple' : 'No cumple')
          : '';
    }
  }

  trackByFilaMedicion(index: number, fila: FilaMedicion): string {
    return `${fila?.manual ? 'm' : 'r'}-${fila?.clave || ''}-${fila?.orden || index}`;
  }

  /** Limita Paredes / Plano de trabajo al rango 0–100 %. */
  onMaxReflexionChange(campo: 'paredes' | 'plano'): void {
    if (campo === 'paredes') {
      this.medMaxParedes = this.clampPorcentaje(this.medMaxParedes);
    } else {
      this.medMaxPlano = this.clampPorcentaje(this.medMaxPlano);
    }
    this.recalcularFilasMedicion();
    this.programarBorradorMedicion();
  }

  private clampPorcentaje(valor: number | null): number | null {
    if (valor == null || valor === ('' as any)) return null;
    const n = Number(valor);
    if (!Number.isFinite(n)) return null;
    return Math.min(100, Math.max(0, Math.round(n)));
  }

  private mapFilaMedicion(f: any, i: number): FilaMedicion {
    const area = f?.clave ? this.areas.find((a) => a.clave === f.clave) : null;
    return {
      orden: f?.orden || i + 1,
      clave: f?.clave || '',
      areaTrabajo: f?.areaTrabajo || area?.areaTrabajo || '',
      tareaVisual: f?.tareaVisual || area?.tareaVisual || '',
      nmi: f?.nmi ?? area?.luxMinimos ?? null,
      medicionLux: f?.medicionLux ?? null,
      resultadoIlum: f?.resultadoIlum || '',
      e1: f?.e1 ?? null,
      e2: f?.e2 ?? null,
      kf: f?.kf ?? null,
      resultadoRefl: f?.resultadoRefl || '',
      manual: !!f?.manual
    };
  }

  /** Áreas NOM-025 del reconocimiento (apartado B) → filas de medición. */
  private construirFilasMedicionDesdePotencia(): FilaMedicion[] {
    return (this.potenciaFilas || [])
      .filter((f) => !!f.clave)
      .map((f, i) => {
        const area = this.areas.find((a) => a.clave === f.clave);
        return this.mapFilaMedicion({
          orden: i + 1,
          clave: f.clave,
          areaTrabajo: f.areaTrabajo || area?.areaTrabajo || '',
          tareaVisual: area?.tareaVisual || '',
          nmi: area?.luxMinimos ?? null,
          manual: false
        }, i);
      });
  }

  private aplicarLuxometroFijo(): void {
    this.medLuxMarca = this.luxometroFijo.marca;
    this.medLuxModelo = this.luxometroFijo.modelo;
    this.medLuxSerie = this.luxometroFijo.serie;
  }

  private aplicarDatosMedicion(med: any): void {
    this.sincronizarEmpresaMedicion();
    this.medDepartamento = med?.departamento || '';
    this.medFecha = med?.fecha || '';
    this.sincronizarObservadoresDesdeTexto(med?.observador || '');
    this.medHoraInicio = med?.horaInicio || '';
    this.medHoraFin = med?.horaFin || '';
    this.aplicarLuxometroFijo();
    this.medMaxParedes = med?.maxParedes ?? 60;
    this.medMaxPlano = med?.maxPlanoTrabajo ?? 50;
    let filas = (med?.filas || [])
      .filter((f: any) => f?.clave || f?.areaTrabajo || f?.manual)
      .map((f: any, i: number) => this.mapFilaMedicion(f, i));
    // Fallback: áreas del reconocimiento ya cargadas en memoria / apartado B.
    if (!filas.length) {
      filas = this.construirFilasMedicionDesdePotencia();
    }
    this.medicionFilas = filas;
    this.sheetUrl = med?.sheetSistemaUrl || this.sheetUrl;
    this.medicionCompletada = !!med?.completado;
    this.recalcularFilasMedicion();
  }

  areaTrabajoDeFila(fila: FilaMedicion): string {
    if (fila.areaTrabajo) return fila.areaTrabajo;
    return this.areas.find((a) => a.clave === fila.clave)?.areaTrabajo || '';
  }

  toggleAyudaFila(index: number): void {
    this.ayudaFilaExpandida = this.ayudaFilaExpandida === index ? null : index;
  }

  ayudaFilaVisible(index: number): boolean {
    return this.ayudaFilaExpandida === index;
  }

  abrirAyudaTabla1(): void {
    this.ayudaTabla1Abierta = true;
    document.body.classList.add('visor-fullscreen-open');
  }

  cerrarAyudaTabla1(): void {
    this.ayudaTabla1Abierta = false;
    document.body.classList.remove('visor-fullscreen-open');
  }

  puedeAgregarFilaMedicion(): boolean {
    return this.medicionFilas.length < 40;
  }

  agregarFilaMedicionManual(): void {
    if (!this.puedeAgregarFilaMedicion()) return;
    this.medicionFilas.push(this.mapFilaMedicion({
      orden: this.medicionFilas.length + 1,
      clave: '',
      areaTrabajo: '',
      tareaVisual: '',
      nmi: null,
      manual: true
    }, this.medicionFilas.length));
    this.programarBorradorMedicion();
  }

  eliminarFilaMedicionManual(index: number): void {
    const fila = this.medicionFilas[index];
    if (!fila?.manual) return;
    this.medicionFilas.splice(index, 1);
    this.medicionFilas.forEach((f, i) => { f.orden = i + 1; });
    this.recalcularFilasMedicion();
    this.programarBorradorMedicion();
  }

  onMedicionAreaManual(fila: FilaMedicion): void {
    const area = this.areas.find((a) => a.clave === fila.clave);
    if (area) {
      fila.areaTrabajo = area.areaTrabajo;
      fila.tareaVisual = area.tareaVisual || '';
      fila.nmi = area.luxMinimos ?? null;
    }
    fila.manual = true;
    this.recalcularFilasMedicion();
    this.programarBorradorMedicion();
  }

  areasDisponiblesMedicion(fila: FilaMedicion): AreaNom025[] {
    const usadas = new Set(
      this.medicionFilas.filter((f) => f !== fila && f.clave).map((f) => f.clave)
    );
    return this.areas.filter((a) => !usadas.has(a.clave) || a.clave === fila.clave);
  }

  private capturarSnapshotMedicionServidor(): void {
    this.medicionSnapshotServidor = {
      empresa: this.nombreEmpresaMedicion,
      departamento: this.medDepartamento,
      fecha: this.medFecha,
      observador: this.observadoresLista.join('; '),
      horaInicio: this.medHoraInicio,
      horaFin: this.medHoraFin,
      luxometroMarca: this.luxometroFijo.marca,
      luxometroModelo: this.luxometroFijo.modelo,
      luxometroSerie: this.luxometroFijo.serie,
      maxParedes: this.medMaxParedes,
      maxPlanoTrabajo: this.medMaxPlano,
      filas: this.medicionFilas.map((f) => ({ ...f })),
      sheetSistemaUrl: this.sheetUrl,
      completado: this.medicionCompletada
    };
  }

  private leerBorradorMedicionRaw(): any | null {
    const key = this.claveBorradorMedicion();
    if (!key) return null;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private draftMedicionTieneCambios(draft: any): boolean {
    if (!draft) return false;
    const headers =
      !!String(draft.departamento || '').trim()
      || !!String(draft.observador || '').trim()
      || !!String(draft.horaInicio || '').trim()
      || !!String(draft.horaFin || '').trim();
    const medidas = (draft.filas || []).some((f: any) =>
      f?.manual
      || f?.medicionLux != null || f?.e1 != null || f?.e2 != null
      || !!String(f?.tareaVisual || '').trim()
    );
    return headers || medidas;
  }

  /**
   * Aplica borrador sobre la base del servidor/reconocimiento.
   * Nunca reemplaza áreas NOM-025 por un arreglo vacío del draft.
   */
  private aplicarBorradorMedicionSobreBase(draft: any): void {
    if (!draft) return;
    const baseFilas = (this.medicionSnapshotServidor?.filas?.length
      ? this.medicionSnapshotServidor.filas
      : this.medicionFilas.length
        ? this.medicionFilas
        : this.construirFilasMedicionDesdePotencia()
    ).map((f: FilaMedicion) => ({ ...f }));

    this.sincronizarEmpresaMedicion();
    if (draft.departamento != null) this.medDepartamento = draft.departamento;
    if (draft.fecha != null) this.medFecha = draft.fecha;
    if (draft.observador != null) this.sincronizarObservadoresDesdeTexto(draft.observador);
    if (draft.horaInicio != null) this.medHoraInicio = draft.horaInicio;
    if (draft.horaFin != null) this.medHoraFin = draft.horaFin;
    this.aplicarLuxometroFijo();
    if (draft.maxParedes != null) this.medMaxParedes = draft.maxParedes;
    if (draft.maxPlanoTrabajo != null) this.medMaxPlano = draft.maxPlanoTrabajo;
    if (draft.sheetUrl) this.sheetUrl = draft.sheetUrl;

    const draftFilas = draft.filas || [];
    const draftMap = new Map<string, any>(
      draftFilas
        .filter((f: any) => f?.clave)
        .map((f: any) => [String(f.clave), f] as [string, any])
    );
    const fusion = baseFilas.map((b, i) => {
      const d = draftMap.get(String(b.clave));
      if (!d) return this.mapFilaMedicion(b, i);
      return this.mapFilaMedicion({
        ...b,
        tareaVisual: d.tareaVisual != null && String(d.tareaVisual).trim() !== ''
          ? d.tareaVisual
          : b.tareaVisual,
        nmi: d.nmi ?? b.nmi,
        medicionLux: d.medicionLux ?? b.medicionLux,
        e1: d.e1 ?? b.e1,
        e2: d.e2 ?? b.e2,
        manual: !!b.manual
      }, i);
    });
    const baseClaves = new Set(baseFilas.map((b) => String(b.clave || '')));
    const extrasManuales = draftFilas
      .filter((f: any) => f?.manual || (f?.clave && !baseClaves.has(String(f.clave))))
      .map((f: any, i: number) => this.mapFilaMedicion({ ...f, manual: true }, fusion.length + i));
    this.medicionFilas = [...fusion, ...extrasManuales];
    this.recalcularFilasMedicion();
    this.borradorLocalActivo = true;
  }

  private restaurarMedicionDesdeServidor(): void {
    if (this.medicionSnapshotServidor) {
      this.aplicarDatosMedicion(this.medicionSnapshotServidor);
    }
    this.limpiarBorradorMedicion();
  }

  mostrarInfoBorradorLocal(): void {
    const enMedicion = this.nodoActivo === 'medicion';
    Swal.fire({
      toast: true,
      position: 'top-end',
      icon: 'info',
      title: 'Borrador local',
      html: enMedicion
        ? 'Hay cambios en este equipo sin publicar.<br>Puedes recuperarlos o volver a la versión del servidor.'
        : 'Hay cambios en este equipo sin publicar.<br>Puedes recuperarlos o volver a la versión del servidor.',
      showConfirmButton: true,
      showDenyButton: true,
      confirmButtonText: 'Recuperar',
      denyButtonText: 'Versión servidor',
      confirmButtonColor: '#A67D6D',
      denyButtonColor: '#8A7168',
      timer: undefined,
      timerProgressBar: false
    }).then((r) => {
      if (r.isConfirmed) {
        if (enMedicion) {
          const draft = this.leerBorradorMedicionRaw();
          if (draft) this.aplicarBorradorMedicionSobreBase(draft);
        } else {
          this.restaurarBorradorLocalSiAplica(true);
        }
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'success',
          title: 'Borrador recuperado',
          showConfirmButton: false,
          timer: 1800
        });
      } else if (r.isDenied) {
        if (enMedicion) {
          this.restaurarMedicionDesdeServidor();
        } else if (this.reconocimientoSnapshotServidor) {
          this.aplicarDatosReconocimiento(this.reconocimientoSnapshotServidor);
          this.limpiarBorradorLocal();
        } else {
          this.limpiarBorradorLocal();
          this.cargarReconocimiento();
        }
        Swal.fire({
          toast: true,
          position: 'top-end',
          icon: 'success',
          title: 'Versión del servidor restaurada',
          showConfirmButton: false,
          timer: 1800
        });
      }
    });
  }

  private claveBorradorMedicion(estudioId?: number | string | null): string | null {
    const id = estudioId ?? this.estudioSeleccionado?.id;
    if (id == null || id === '') return null;
    return `${this.borradorMedicionKeyPrefix}${id}`;
  }

  programarBorradorMedicion(): void {
    this.limpiarTimerBorrador();
    this.borradorTimer = setTimeout(() => this.persistirBorradorMedicion(), 450);
  }

  persistirBorradorMedicion(forzar = false): void {
    const key = this.claveBorradorMedicion();
    if (!key || this.vista !== 'nodos') return;
    try {
      const payload = {
        updatedAt: Date.now(),
        empresa: this.nombreEmpresaMedicion,
        departamento: this.medDepartamento,
        fecha: this.medFecha,
        observador: this.observadoresLista.join('; '),
        horaInicio: this.medHoraInicio,
        horaFin: this.medHoraFin,
        luxometroMarca: this.luxometroFijo.marca,
        luxometroModelo: this.luxometroFijo.modelo,
        luxometroSerie: this.luxometroFijo.serie,
        maxParedes: this.medMaxParedes,
        maxPlanoTrabajo: this.medMaxPlano,
        filas: this.medicionFilas,
        sheetUrl: this.sheetUrl,
        completado: this.medicionCompletada
      };
      if (!forzar
        && !this.medicionFilas.some((f) => f.medicionLux != null || f.e1 != null || f.e2 != null)
        && !this.observadoresLista.length
        && !this.medObservadorInput?.trim()
        && !this.medDepartamento?.trim()) {
        return;
      }
      localStorage.setItem(key, JSON.stringify(payload));
      this.borradorLocalActivo = true;
    } catch { /* cuota */ }
  }

  private limpiarBorradorMedicion(): void {
    const key = this.claveBorradorMedicion();
    if (!key) return;
    try { localStorage.removeItem(key); } catch { /* ignore */ }
    this.borradorLocalActivo = false;
  }

  private marcarBorradorMedicionSiExiste(): boolean {
    const draft = this.leerBorradorMedicionRaw();
    if (!draft || !this.draftMedicionTieneCambios(draft)) {
      if (draft && !this.draftMedicionTieneCambios(draft)) {
        this.limpiarBorradorMedicion();
      }
      this.borradorLocalActivo = false;
      return false;
    }
    this.borradorLocalActivo = true;
    return true;
  }

  cargarMedicion(): void {
    if (!this.estudioSeleccionado?.id) return;
    this.cargando = true;
    this.backend.obtenerMedicionIluminacion(this.estudioSeleccionado.id).subscribe({
      next: (res) => {
        this.estudioSeleccionado = res?.estudio || this.estudioSeleccionado;
        this.areas = res?.areas || this.areas;
        const rec = res?.reconocimiento;
        if (rec?.potenciaFilas?.length) {
          this.potenciaFilas = (rec.potenciaFilas || []).map((f: any) => ({
            clave: f.clave || '',
            areaTrabajo: f.areaTrabajo || '',
            numLamparas: f.numLamparas ?? null,
            potencia: f.potencia ?? null
          }));
        }
        this.aplicarDatosMedicion(res?.medicion || {});
        if (!this.medicionFilas.length) {
          this.medicionFilas = this.construirFilasMedicionDesdePotencia();
          this.recalcularFilasMedicion();
        }
        this.capturarSnapshotMedicionServidor();
        this.marcarBorradorMedicionSiExiste();
        this.cargando = false;
      },
      error: (err) => {
        this.cargando = false;
        Swal.fire(
          'Error',
          err?.error?.message || 'No se pudo cargar la medición SP-F-26',
          'error'
        );
      }
    });
  }

  payloadMedicion(marcarCompleto = false) {
    this.recalcularFilasMedicion();
    this.sincronizarEmpresaMedicion();
    this.agregarObservadorDesdeInput();
    const filas = this.medicionFilas
      .filter((f) => !!(f.clave || f.areaTrabajo?.trim()))
      .map((f, i) => ({ ...f, orden: i + 1 }));
    return {
      empresa: this.nombreEmpresaMedicion,
      departamento: this.medDepartamento,
      fecha: this.medFecha,
      observador: this.observadoresLista.join('; '),
      horaInicio: this.medHoraInicio,
      horaFin: this.medHoraFin,
      luxometroMarca: this.luxometroFijo.marca,
      luxometroModelo: this.luxometroFijo.modelo,
      luxometroSerie: this.luxometroFijo.serie,
      maxParedes: this.medMaxParedes,
      maxPlanoTrabajo: this.medMaxPlano,
      filas,
      completado: marcarCompleto || this.medicionCompletada
    };
  }

  private mostrarProgresoGuardadoMedicion(marcarCompleto: boolean): void {
    this.detenerProgresoGuardado();
    let pct = 6;
    const pintar = (valor: number, msg?: string) => {
      const bar = document.getElementById('spf25-save-bar');
      const pctEl = document.getElementById('spf25-save-pct');
      const msgEl = document.getElementById('spf25-save-msg');
      if (bar) bar.style.width = `${valor}%`;
      if (pctEl) pctEl.textContent = `${Math.round(valor)}%`;
      if (msg && msgEl) msgEl.textContent = msg;
    };

    Swal.fire({
      title: '',
      html: `
        <div class="spf25-save-progress">
          <div class="spf25-save-progress__icon"><i class="fas fa-table"></i></div>
          <h3>Guardando medición</h3>
          <p id="spf25-save-msg">${marcarCompleto
            ? 'Persistiendo en BD y sincronizando Excel en Drive…'
            : 'Guardando en base de datos y actualizando la hoja…'}</p>
          <div class="spf25-save-progress__track">
            <div id="spf25-save-bar" class="spf25-save-progress__bar" style="width:6%"></div>
          </div>
          <div class="spf25-save-progress__meta">
            <span>Progreso</span>
            <b id="spf25-save-pct">6%</b>
          </div>
        </div>
      `,
      showConfirmButton: false,
      allowOutsideClick: false,
      allowEscapeKey: false,
      customClass: { popup: 'spf25-save-swal' },
      didOpen: () => {
        this.progresoTimer = setInterval(() => {
          const paso = pct < 35 ? 4.2 : pct < 70 ? 2.4 : 1.1;
          pct = Math.min(92, pct + paso);
          const msg = pct < 30
            ? 'Escribiendo en la base de datos…'
            : pct < 60
              ? 'Copiando / abriendo hoja sistema…'
              : pct < 85
                ? 'Rellenando celdas SP-F-26…'
                : 'Generando PDF cache…';
          pintar(pct, msg);
        }, 380);
      }
    });
  }

  guardarMedicion(marcarCompleto = false): void {
    if (!this.estudioSeleccionado?.id) return;
    const filasConArea = this.medicionFilas.filter((f) => !!(f.clave || f.areaTrabajo?.trim()));
    if (marcarCompleto && !filasConArea.length) {
      Swal.fire(
        'Atención',
        'Registra al menos un área de trabajo en la tabla de evaluación.',
        'warning'
      );
      return;
    }
    this.persistirBorradorMedicion(true);
    this.guardando = true;
    this.mostrarProgresoGuardadoMedicion(marcarCompleto);
    this.backend.guardarMedicionIluminacion(
      this.estudioSeleccionado.id,
      this.payloadMedicion(marcarCompleto)
    ).subscribe({
      next: (res) => {
        this.guardando = false;
        this.estudioSeleccionado = res?.estudio || this.estudioSeleccionado;
        const med = res?.medicion || {};
        this.aplicarDatosMedicion(med);
        this.sheetUrl = med.sheetSistemaUrl || res?.sheetUrl || this.sheetUrl;
        this.limpiarBorradorMedicion();
        this.detenerProgresoGuardado();
        const bar = document.getElementById('spf25-save-bar');
        const pctEl = document.getElementById('spf25-save-pct');
        const msgEl = document.getElementById('spf25-save-msg');
        if (bar) bar.style.width = '100%';
        if (pctEl) pctEl.textContent = '100%';
        if (msgEl) msgEl.textContent = marcarCompleto ? 'Nodo completado' : 'Guardado';
        setTimeout(() => {
          Swal.close();
          Swal.fire({
            icon: 'success',
            title: marcarCompleto ? 'Nodo completado' : 'Guardado',
            text: 'Se actualizó la BD y el Excel/PDF en Drive.',
            timer: 1800,
            showConfirmButton: false
          });
        }, 280);
      },
      error: (err) => {
        this.guardando = false;
        this.detenerProgresoGuardado();
        Swal.fire({
          icon: 'error',
          title: 'Error al guardar',
          text: err?.error?.message || 'No se pudo guardar. El borrador local se conservó.',
          confirmButtonText: 'Entendido'
        });
      }
    });
  }

  descargarPdfMedicion(): void {
    if (!this.estudioSeleccionado?.id) return;
    this.guardando = true;
    this.backend.descargarPdfMedicionIluminacion(this.estudioSeleccionado.id).subscribe({
      next: (blob) => {
        this.guardando = false;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `SP-F-26_${this.estudioSeleccionado.codigoCarpeta || 'Medicion'}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.guardando = false;
        Swal.fire('Error', 'No se pudo descargar el PDF. Guarda la medición primero.', 'error');
      }
    });
  }
}

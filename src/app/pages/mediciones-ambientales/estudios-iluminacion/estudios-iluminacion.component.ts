import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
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
    { id: 'medicion', nombre: 'Medición', icono: 'fa-ruler-combined', codigo: 'Próx.' },
    { id: 'informe', nombre: 'Informe', icono: 'fa-file-alt', codigo: 'SP-F-27' }
  ];

  potenciaFilas: FilaPotencia[] = [];
  tipoIluminacion: FilaTipo[] = [];
  puestosLocalizada: FilaPuesto[] = [];
  observaciones = '';
  planos: { driveFileId?: string; nombre?: string; mime?: string } | null = null;
  planosPreviewUrl: string | null = null;
  planosEsImagen = false;
  areaMenuAbierto: number | null = null;
  wordUrl: string | null = null;
  completado = false;
  borradorLocalActivo = false;

  private logoErrorIds = new Set<number>();
  logoBiznagaOk = true;
  private planosBlobUrl: string | null = null;
  visorPlanosAbierto = false;
  editorWordAbierto = false;
  editorWordUrlSafe: SafeResourceUrl | null = null;
  editorWordCargando = false;
  modalNuevaMedicion = false;
  private borradorTimer: ReturnType<typeof setTimeout> | null = null;
  private progresoTimer: ReturnType<typeof setInterval> | null = null;
  private readonly borradorKeyPrefix = 'spf25-rec-borrador:';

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
    this.limpiarTimerBorrador();
    this.detenerProgresoGuardado();
    this.limpiarPreviewLocal();
    this.cerrarVisorPlanos();
    this.cerrarEditorWord();
  }

  @HostListener('document:click')
  cerrarMenusArea(): void {
    this.areaMenuAbierto = null;
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    this.persistirBorradorLocal(true);
  }

  @HostListener('input')
  onFormInput(): void {
    if (this.vista === 'nodos' && this.nodoActivo === 'reconocimiento') {
      this.programarBorradorLocal();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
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

  onPlanosPreviewError(): void {
    this.planosPreviewUrl = null;
  }

  abrirVisorPlanos(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    if (!this.planosPreviewUrl) return;
    this.visorPlanosAbierto = true;
    document.body.classList.add('visor-fullscreen-open');
  }

  cerrarVisorPlanos(): void {
    this.visorPlanosAbierto = false;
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
    this.potenciaFilas = [];
    this.tipoIluminacion = [];
    this.puestosLocalizada = [];
    this.observaciones = '';
    this.planos = null;
    this.limpiarPreviewLocal();
    this.planosPreviewUrl = null;
    this.planosEsImagen = false;
    this.areaMenuAbierto = null;
    this.wordUrl = null;
    this.completado = false;
    this.borradorLocalActivo = false;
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
        const restoLocal = this.restaurarBorradorLocalSiAplica();
        if (this.potenciaFilas.length === 0) {
          this.agregarFilaPotencia();
        }
        this.cargando = false;
        if (restoLocal) {
          Swal.fire({
            icon: 'info',
            title: 'Borrador local recuperado',
            text: 'Se restauraron cambios guardados en este equipo (sin internet o sin publicar).',
            timer: 2600,
            showConfirmButton: false
          });
        }
      },
      error: () => {
        this.cargando = false;
        const restoLocal = this.restaurarBorradorLocalSiAplica(true);
        if (restoLocal) {
          Swal.fire({
            icon: 'warning',
            title: 'Sin conexión al servidor',
            text: 'Se cargó el último borrador local de este estudio.',
            timer: 2800,
            showConfirmButton: false
          });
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
    this.planos = rec?.planos || null;
    this.aplicarPreviewPlanos(this.planos);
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
        planos: this.planos,
        wordUrl: this.wordUrl,
        completado: this.completado
      };
      const serial = JSON.stringify(payload);
      if (!forzar && !this.potenciaFilas.some((f) => f.clave) && !this.observaciones?.trim() && !this.planos) {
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
    const planosPrevios = this.planos;
    this.aplicarDatosReconocimiento({
      ...draft,
      planos: draft.planos?.driveFileId ? draft.planos : (planosPrevios || draft.planos),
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

  private limpiarPreviewLocal(): void {
    if (this.planosBlobUrl) {
      URL.revokeObjectURL(this.planosBlobUrl);
      this.planosBlobUrl = null;
    }
  }

  private esMimeImagen(mime?: string | null, nombre?: string | null): boolean {
    if (mime && String(mime).toLowerCase().startsWith('image/')) return true;
    return /\.(png|jpe?g|gif|webp|bmp)$/i.test(String(nombre || ''));
  }

  private aplicarPreviewPlanos(
    planos: { driveFileId?: string; nombre?: string; mime?: string } | null,
    localUrl?: string | null
  ): void {
    this.planosEsImagen = this.esMimeImagen(planos?.mime, planos?.nombre);
    if (localUrl && this.planosEsImagen) {
      if (this.planosBlobUrl && this.planosBlobUrl !== localUrl) {
        this.limpiarPreviewLocal();
      }
      this.planosBlobUrl = localUrl;
      this.planosPreviewUrl = localUrl;
      return;
    }
    this.limpiarPreviewLocal();
    if (this.planosEsImagen && planos?.driveFileId) {
      this.planosPreviewUrl = this.backend.resolverUrlDrivePreview(planos.driveFileId)
        || this.backend.obtenerUrlDrivePreview(planos.driveFileId);
      return;
    }
    this.planosPreviewUrl = null;
  }

  seleccionarNodo(id: string): void {
    if (id !== 'reconocimiento') {
      Swal.fire({
        icon: 'info',
        title: 'Próximamente',
        text: 'Este nodo se habilitará en una siguiente entrega.',
        timer: 2200,
        showConfirmButton: false
      });
      return;
    }
    this.nodoActivo = id;
  }

  isNodoCompleto(id: string): boolean {
    if (id === 'reconocimiento') {
      return this.completado || this.estudioSeleccionado?.nodosEstado?.reconocimiento === 'completo';
    }
    return false;
  }

  onSeleccionarPlanos(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.estudioSeleccionado?.id) return;

    const localPreview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    if (localPreview) {
      this.aplicarPreviewPlanos(
        { nombre: file.name, mime: file.type },
        localPreview
      );
    }

    this.subiendoPlanos = true;
    this.backend.subirPlanosReconocimientoIluminacion(this.estudioSeleccionado.id, file).subscribe({
      next: (res) => {
        this.subiendoPlanos = false;
        this.planos = res?.planos || null;
        this.aplicarPreviewPlanos(this.planos, localPreview);
        this.programarBorradorLocal();
        Swal.fire({
          icon: 'success',
          title: 'Planos cargados',
          timer: 1400,
          showConfirmButton: false
        });
      },
      error: (err) => {
        this.subiendoPlanos = false;
        if (!this.planos?.driveFileId) {
          this.aplicarPreviewPlanos(null);
        }
        this.programarBorradorLocal();
        Swal.fire('Error', err?.error?.message || 'No se pudieron subir los planos', 'error');
      }
    });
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
      planos: this.planos,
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
        this.planos = rec.planos || this.planos;
        this.limpiarBorradorLocal();
        this.cerrarProgresoGuardado(true, marcarCompleto ? 'Nodo completado' : 'Guardado');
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
}

import { Component, ElementRef, HostListener, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { forkJoin, of, Subject } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { environment } from 'src/environments/environment';
import { AuthService } from 'src/app/services/auth.service';
import { BackendServices } from 'src/app/services/backend.services';
import { SEG_NORMATIVAS_CATEGORIAS, SegNormativaResumen } from './seguridad-normativas.catalog';

interface EmpresaOpcion {
  empresa_id: number;
  nombre_empresa: string;
  rfc?: string;
  ciudad?: string;
  estado?: string;
  logo?: string | null;
}

/** Tarjeta de empresa para responsables (estilo gestión). */
interface EmpresaPuntosCard {
  empresa_id: number;
  empresa_nombre: string;
  avance: number;
  normativas: number;
  puntos_asignados: number;
  puntos_con_evidencia: number;
  documentos: number;
  ultima_gestion?: string | null;
  logo?: string | null;
}

interface EmpleadoOpcion {
  empleado_id: number;
  nombre: string;
  puesto: string;
}

interface ResponsableAsignado {
  empleado_id: number;
  nombre: string;
  puesto: string;
}

interface PuntoAccion {
  requisito_id: number;
  accion_score: number;
}

interface NormaAsignada {
  normativa_id: number;
  codigo: string;
  titulo: string;
  categoria_id: string;
  total_requisitos: number;
  empleados: ResponsableAsignado[];
  requisito_ids: number[];
  /** Niveles de acción a conservar al publicar (p. ej. al clonar un año previo). */
  puntos_accion: PuntoAccion[];
}

interface HistorialSugerido {
  id: number;
  anio: number;
  total_normativas: number;
  total_puntos: number;
  publicado_por?: string | null;
  normas_resumen: Array<{
    normativa_id: number;
    codigo: string | null;
    titulo: string | null;
    puntos: number;
    responsable?: string | null;
  }>;
  payload: PayloadAsignacion;
}

interface ImagenPunto {
  id: number;
  ruta: string;
  nombre: string;
}

interface PuntoNorma {
  id: number;
  punto_norma: string;
  descripcion: string;
  descripcion_html: string | null;
  tipo_evidencia: string | null;
  periodicidad: string | null;
  evidencia_requerida: string | null;
  formato_nombre: string | null;
  imagenes: ImagenPunto[];
  cap: string;
  sec: string;
}

interface CapituloVista {
  clave: string;
  total: number;
  seleccionados: number;
}

interface PayloadAsignacion {
  paso: number;
  vista?: string;
  normas: Array<{
    normativa_id: number;
    empleados: ResponsableAsignado[];
    requisito_ids: number[];
    puntos?: PuntoAccion[];
  }>;
}

interface BorradorLocal {
  pendienteServidor: boolean;
  savedAt: number;
  payload: PayloadAsignacion;
}

type EstadoGuardado = 'limpio' | 'pendiente' | 'guardando' | 'guardado' | 'error';

@Component({
  selector: 'app-seguridad-asignacion',
  templateUrl: './seguridad-asignacion.component.html',
  styleUrls: ['./seguridad.shared.scss', './seguridad-asignacion.component.scss']
})
export class SeguridadAsignacionComponent implements OnInit, OnDestroy {
  readonly categorias = SEG_NORMATIVAS_CATEGORIAS;
  readonly pasos = ['Asignación', 'Puntos', 'Resumen'];

  @ViewChild('empBox') empBox?: ElementRef<HTMLElement>;
  @ViewChild('anclaEmpresa') anclaEmpresa?: ElementRef<HTMLElement>;
  @ViewChild('anclaNormas') anclaNormas?: ElementRef<HTMLElement>;
  @ViewChild('anclaResp') anclaResp?: ElementRef<HTMLElement>;

  paso = 0;
  /** Paso más alto ya alcanzado en el borrador. No cambia la vista al elegir empresa. */
  progreso = 0;
  bloqueActivo: 'empresa' | 'normas' | 'resp' = 'empresa';
  listaEmpresasAbierta = false;
  empresaColapsada = false;
  empresas: EmpresaOpcion[] = [];
  empresasFiltradas: EmpresaOpcion[] = [];
  busquedaEmpresa = '';
  empresa: EmpresaOpcion | null = null;
  cargandoEmpresas = true;

  catalogo: SegNormativaResumen[] = [];
  catalogoFiltrado: SegNormativaResumen[] = [];
  busquedaNorma = '';
  categoriaActiva = '';
  cargandoCatalogo = true;
  normas: NormaAsignada[] = [];
  publicadasIds = new Set<number>();

  usuarios: EmpleadoOpcion[] = [];
  usuariosFiltrados: EmpleadoOpcion[] = [];
  cargandoUsuarios = false;
  busquedaUsuario = '';
  normaFocoId: number | null = null;

  normaActivaId: number | null = null;
  puntosCache = new Map<number, PuntoNorma[]>();
  cargandoPuntos = false;
  errorPuntos: string | null = null;
  busquedaPunto = '';
  filtroEvidencia: '' | 'documental' | 'fisico' = '';
  puntoEnfoque: PuntoNorma | null = null;
  /** Id del punto fijado con clic. Mientras exista, el hover solo remarca y no cambia el detalle. */
  puntoFijadoId: number | null = null;
  puntoHoverId: number | null = null;
  fichaAnim = 0;
  fichaMovil = false;
  imagenAbierta: string | null = null;
  lecturaHtml: SafeHtml | null = null;
  imagenesSobrantes: ImagenPunto[] = [];
  resumenNormaId: number | null = null;
  resumenGrupos: Array<{ clave: string; puntos: PuntoNorma[] }> = [];
  resumenPuntoId: number | null = null;
  resumenFloatTip: {
    top: number;
    left: number;
    width: number;
    flecha: number;
    debajo: boolean;
    titulo: string;
    texto: string;
  } | null = null;
  readonly usaHover = typeof window !== 'undefined'
    && !!window.matchMedia?.('(hover: hover) and (pointer: fine)')?.matches;
  capitulosAbiertos = new Set<string>();

  estadoGuardado: EstadoGuardado = 'limpio';
  guardadoPor = '';
  guardadoEn: string | null = null;
  avisoRecuperado = '';
  publicando = false;
  guardandoAsignacion = false;

  /** Año del ciclo de asignación en curso. */
  anioCiclo = new Date().getFullYear();
  /** Si se está reutilizando la asignación de un año anterior. */
  clonarDesdeAnio: number | null = null;
  nuevoCiclo = false;
  historialSugerido: HistorialSugerido | null = null;
  historialAplicado = false;

  private readonly destroy$ = new Subject<void>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pubProgressTimer: ReturnType<typeof setInterval> | null = null;
  private sucio = false;
  private enVuelo = false;
  private cargaToken = 0;
  private aplicando = false;
  /** True mientras se carga el estado del servidor; evita autosave vacío. */
  private cargaEnCurso = false;

  constructor(
    private backend: BackendServices,
    private auth: AuthService,
    private router: Router,
    private ngZone: NgZone,
    private sanitizer: DomSanitizer
  ) {}

  /**
   * Solo Dirección General (marisol12, leonel58) y superadministrador asignan/publican.
   * El resto gestiona puntos de las normativas ya asignadas a su cargo.
   */
  get puedeEditarAsignacion(): boolean {
    return this.auth.puedeAsignarNormativasSeguridad();
  }

  /** Puede marcar/quitar puntos: asignadores, o responsables con normativas a cargo. */
  get puedeGestionarPuntos(): boolean {
    return this.puedeEditarAsignacion || this.normas.length > 0;
  }

  get usuarioActualId(): number {
    return Number(this.auth.getUsuarioId() || 0);
  }

  get tituloHero(): string {
    return this.puedeEditarAsignacion ? 'Asignación de Normativas' : 'Selección de puntos';
  }

  /** Pasos del stepper visibles según perfil. */
  get pasosVisibles(): Array<{ nombre: string; indice: number }> {
    if (this.puedeEditarAsignacion) {
      return this.pasos.map((nombre, indice) => ({ nombre, indice }));
    }
    return [
      { nombre: 'Puntos', indice: 1 },
      { nombre: 'Resumen', indice: 2 }
    ];
  }

  /** Responsable sin empresa: tablero de empresas a cargo. */
  get muestraTableroEmpresas(): boolean {
    return !this.puedeEditarAsignacion && !this.empresa;
  }

  empresasPuntos: EmpresaPuntosCard[] = [];
  empresasPuntosFiltradas: EmpresaPuntosCard[] = [];
  busquedaEmpresaPuntos = '';
  cargandoEmpresasPuntos = false;

  ngOnInit(): void {
    if (this.puedeEditarAsignacion) {
      this.cargarEmpresas();
      this.cargarCatalogo();
      this.cargarUsuarios();
    } else {
      this.cargarEmpresasPuntos();
      this.cargarCatalogo();
    }
  }

  ngOnDestroy(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.detenerProgresoPublicacion();
    this.flush();
    this.destroy$.next();
    this.destroy$.complete();
  }

  @HostListener('document:click', ['$event'])
  cerrarBuscadorEmpresa(ev: MouseEvent): void {
    const caja = this.empBox?.nativeElement;
    const nodo = ev.target as Node | null;
    if (!caja || !nodo || caja.contains(nodo)) return;
    this.listaEmpresasAbierta = false;
  }

  @HostListener('window:beforeunload')
  alSalir(): void {
    // DG/root: la asignación durable es «Guardar asignación» en BD; no depender de local.
    if (this.puedeEditarAsignacion) return;
    if (!this.empresa || this.cargaEnCurso) return;
    if (this.estadoGuardado === 'guardado' && !this.sucio && !this.enVuelo) return;
    const payload = this.armarPayload();
    // No enviar borrador vacío al cerrar: puede pisar datos del servidor.
    if (!payload.normas?.length) return;
    this.persistirLocal(true);
    const token = this.auth.getToken();
    if (!token) return;
    fetch(`${environment.apiUrl}/seguridad/asignacion/borrador`, {
      method: 'PUT',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        empresa_id: this.empresa.empresa_id,
        payload
      })
    }).catch(() => undefined);
  }

  get normaActiva(): NormaAsignada | null {
    return this.normas.find((n) => n.normativa_id === this.normaActivaId) || null;
  }

  get puntosActivos(): PuntoNorma[] {
    if (!this.normaActivaId) return [];
    return this.puntosCache.get(this.normaActivaId) || [];
  }

  get textoGuardado(): string {
    if (this.estadoGuardado === 'guardando' || this.estadoGuardado === 'pendiente') return 'Guardando avance…';
    if (this.estadoGuardado === 'error') return 'Sin conexión. El avance sigue en este equipo.';
    if (this.estadoGuardado === 'guardado' && this.guardadoEn) {
      const hora = new Date(this.guardadoEn);
      const hh = Number.isNaN(hora.getTime())
        ? ''
        : hora.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
      return hh ? `Avance guardado ${hh}` : 'Avance guardado';
    }
    return 'El avance se guarda solo';
  }

  iniciales(nombre: string): string {
    const partes = String(nombre || '').trim().split(/\s+/).slice(0, 2);
    return partes.map((p) => p.charAt(0)).join('').toUpperCase() || 'E';
  }

  nombreCorto(nombre: string): string {
    const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    if (partes.length <= 2) return partes.join(' ');
    return `${partes[0]} ${partes[1]}`;
  }

  iconoCategoria(id: string): string {
    return this.categorias.find((c) => c.id === id)?.iconClass || 'fas fa-book';
  }

  urlPortada(item: SegNormativaResumen): string | null {
    const ruta = item.imagen_portada;
    if (!ruta) return null;
    if (/^https?:/i.test(ruta)) return ruta;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    return `${base}${ruta.startsWith('/') ? ruta : `/${ruta}`}`;
  }

  abrirBuscadorEmpresa(): void {
    this.listaEmpresasAbierta = true;
  }

  cargarEmpresas(): void {
    this.cargandoEmpresas = true;
    this.backend.obtenerEmpresas().pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {
        const lista = Array.isArray(res?.empresas) ? res.empresas : [];
        this.empresas = lista
          .map((e: any) => ({
            empresa_id: Number(e.empresa_id),
            nombre_empresa: String(e.nombre_empresa || '').trim(),
            rfc: e.rfc || '',
            ciudad: e.ciudad || '',
            estado: e.estado || '',
            logo: e.logo || e.logo_url || null
          }))
          .filter((e: EmpresaOpcion) => e.empresa_id > 0 && e.nombre_empresa)
          .sort((a: EmpresaOpcion, b: EmpresaOpcion) => a.nombre_empresa.localeCompare(b.nombre_empresa, 'es'));
        this.filtrarEmpresas();
        this.cargandoEmpresas = false;
      },
      error: () => {
        this.empresas = [];
        this.empresasFiltradas = [];
        this.cargandoEmpresas = false;
      }
    });
  }

  /** Empresas donde el responsable tiene normativas a cargo (publicadas o en borrador). */
  cargarEmpresasPuntos(): void {
    this.cargandoEmpresasPuntos = true;
    forkJoin({
      gestion: this.backend.listarEmpresasGestionSeguridad(true),
      empresas: this.backend.obtenerEmpresas().pipe(catchError(() => of({ empresas: [] })))
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ({ gestion, empresas }: any) => {
          const logos = new Map<number, string | null>();
          for (const e of empresas?.empresas || []) {
            const id = Number(e.empresa_id);
            if (id > 0) logos.set(id, e.logo || e.logo_url || null);
          }
          const lista = Array.isArray(gestion?.empresas) ? gestion.empresas : [];
          this.empresasPuntos = lista
            .map((e: any) => {
              const empresaId = Number(e.empresa_id);
              return {
                empresa_id: empresaId,
                empresa_nombre: String(e.empresa_nombre || e.nombre_empresa || '').trim(),
                avance: Math.max(0, Math.min(100, Number(e.avance) || 0)),
                normativas: Number(e.normativas) || 0,
                puntos_asignados: Number(e.puntos_asignados) || 0,
                puntos_con_evidencia: Number(e.puntos_con_evidencia) || 0,
                documentos: Number(e.documentos) || 0,
                ultima_gestion: e.ultima_gestion || null,
                logo: logos.get(empresaId) || null
              } as EmpresaPuntosCard;
            })
            .filter((e: EmpresaPuntosCard) => e.empresa_id > 0 && e.empresa_nombre);
          this.filtrarEmpresasPuntos();
          this.cargandoEmpresasPuntos = false;
        },
        error: () => {
          this.empresasPuntos = [];
          this.empresasPuntosFiltradas = [];
          this.cargandoEmpresasPuntos = false;
        }
      });
  }

  logoEmpresaPuntos(emp: EmpresaPuntosCard): string | null {
    return emp?.logo ? this.backend.resolverUrlDrivePreview(emp.logo) : null;
  }

  tonoAvance(pct: number): 'low' | 'mid' | 'high' {
    const n = Number(pct) || 0;
    if (n >= 70) return 'high';
    if (n >= 35) return 'mid';
    return 'low';
  }

  filtrarEmpresasPuntos(): void {
    const q = this.busquedaEmpresaPuntos.trim().toLowerCase();
    this.empresasPuntosFiltradas = !q
      ? [...this.empresasPuntos]
      : this.empresasPuntos.filter((e) => e.empresa_nombre.toLowerCase().includes(q));
  }

  anilloAvanceStyle(pct: number): { [key: string]: string } {
    const n = Math.max(0, Math.min(100, Number(pct) || 0));
    const color = n >= 70 ? '#16a34a' : n >= 35 ? '#d97706' : '#e11d48';
    return {
      background: `conic-gradient(${color} ${n * 3.6}deg, rgba(226, 232, 240, 0.55) 0deg)`
    };
  }

  fechaCorta(valor: string | null | undefined): string {
    if (!valor) return '';
    const d = new Date(valor);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  abrirEmpresaPuntos(card: EmpresaPuntosCard): void {
    const emp: EmpresaOpcion = {
      empresa_id: card.empresa_id,
      nombre_empresa: card.empresa_nombre
    };
    this.seleccionarEmpresa(emp);
  }

  volverAEmpresasPuntos(): void {
    this.limpiarEmpresa();
    if (!this.empresasPuntos.length) this.cargarEmpresasPuntos();
  }

  totalNormasPuntos(): number {
    return this.empresasPuntos.reduce((sum, e) => sum + (e.normativas || 0), 0);
  }

  cargarCatalogo(): void {
    this.cargandoCatalogo = true;
    this.backend.listarSeguridadNormativas().pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {
        this.catalogo = res?.normativas || [];
        this.aplicarFiltroNormas();
        this.cargandoCatalogo = false;
        this.hidratarNormasSeleccionadas();
      },
      error: () => {
        this.catalogo = [];
        this.cargandoCatalogo = false;
      }
    });
  }

  filtrarEmpresas(): void {
    const q = this.busquedaEmpresa.trim().toLowerCase();
    this.empresasFiltradas = !q
      ? [...this.empresas]
      : this.empresas.filter((e) =>
        e.nombre_empresa.toLowerCase().includes(q) ||
        (e.rfc || '').toLowerCase().includes(q) ||
        (e.ciudad || '').toLowerCase().includes(q)
      );
  }

  logoEmpresa(empresa: EmpresaOpcion): string | null {
    return this.backend.resolverUrlDrivePreview(empresa.logo);
  }

  seleccionarEmpresa(empresa: EmpresaOpcion): void {
    if (this.empresa?.empresa_id === empresa.empresa_id) {
      this.listaEmpresasAbierta = false;
      return;
    }
    this.flush();
    this.empresa = empresa;
    this.paso = 0;
    this.listaEmpresasAbierta = false;
    this.busquedaEmpresa = '';
    this.filtrarEmpresas();
    this.reiniciarTrabajo();
    this.empresaColapsada = true;
    this.bloqueActivo = 'normas';
    this.cargarEstado(empresa.empresa_id);
  }

  irBloque(bloque: 'empresa' | 'normas' | 'resp'): void {
    if (bloque === 'normas' && !this.empresa) return;
    if (bloque === 'resp' && !this.normas.length) return;
    this.bloqueActivo = bloque;
    if (bloque === 'empresa') this.empresaColapsada = false;
    this.desplazarAlBloque(bloque);
  }

  expandirEmpresa(): void {
    this.empresaColapsada = false;
    this.bloqueActivo = 'empresa';
    this.desplazarAlBloque('empresa');
  }

  copiarDesdeFoco(): void {
    const norma = this.normaEnFoco();
    if (norma) this.copiarResponsables(norma);
  }

  limpiarEmpresa(): void {
    this.flush();
    this.empresa = null;
    this.busquedaEmpresa = '';
    this.reiniciarTrabajo();
    this.paso = 0;
    this.progreso = 0;
    this.bloqueActivo = 'empresa';
    this.empresaColapsada = false;
  }

  private reiniciarTrabajo(): void {
    this.normas = [];
    this.publicadasIds = new Set();
    this.normaFocoId = null;
    this.normaActivaId = null;
    this.capitulosAbiertos = new Set();
    this.busquedaPunto = '';
    this.avisoRecuperado = '';
    this.estadoGuardado = 'limpio';
    this.guardadoPor = '';
    this.guardadoEn = null;
    this.sucio = false;
    this.clonarDesdeAnio = null;
    this.nuevoCiclo = false;
    this.historialSugerido = null;
    this.historialAplicado = false;
    this.anioCiclo = new Date().getFullYear();
  }

  private cargarUsuarios(): void {
    this.cargandoUsuarios = true;
    this.backend.obtenerUsuarios().pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {
        const lista = Array.isArray(res?.usuarios) ? res.usuarios : [];
        this.usuarios = lista
          .filter((u: any) => {
            const rol = String(u?.rol || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
            return rol !== 'empresa' && rol !== 'usuario empresa';
          })
          .map((u: any) => ({
            empleado_id: Number(u.id || u.usuario_id || 0),
            nombre: [u.nombre, u.apellido, u.apellido_paterno, u.apellido_materno]
              .map((p: any) => String(p || '').trim()).filter(Boolean).join(' ') || String(u.username || u.email || '').trim(),
            puesto: String(u.rol || u.area_departamento || '').trim()
          }))
          .filter((u: EmpleadoOpcion) => u.empleado_id > 0 && !!u.nombre)
          .sort((a: EmpleadoOpcion, b: EmpleadoOpcion) => a.nombre.localeCompare(b.nombre, 'es'));
        this.filtrarUsuarios();
        this.cargandoUsuarios = false;
        this.limpiarResponsablesAjenos();
      },
      error: () => {
        this.usuarios = [];
        this.usuariosFiltrados = [];
        this.cargandoUsuarios = false;
      }
    });
  }

  filtrarUsuarios(): void {
    const q = this.busquedaUsuario.trim().toLowerCase();
    this.usuariosFiltrados = !q
      ? [...this.usuarios]
      : this.usuarios.filter((u) =>
        u.nombre.toLowerCase().includes(q) || u.puesto.toLowerCase().includes(q)
      );
  }

  private limpiarResponsablesAjenos(): void {
    if (!this.usuarios.length || !this.normas.length) return;
    const validos = new Set(this.usuarios.map((u) => u.empleado_id));
    let quito = false;
    for (const norma of this.normas) {
      const siguientes = norma.empleados.filter((e) => validos.has(e.empleado_id));
      if (siguientes.length !== norma.empleados.length) {
        norma.empleados = siguientes;
        quito = true;
      }
    }
    if (quito && !this.aplicando) this.marcarCambio();
  }

  private cargarEstado(empresaId: number): void {
    const token = ++this.cargaToken;
    const anio = new Date().getFullYear();
    this.cargaEnCurso = true;
    this.backend.obtenerEstadoSeguridadAsignacion(empresaId, anio).pipe(takeUntil(this.destroy$)).subscribe({
      next: (res: any) => {
        if (token !== this.cargaToken || this.empresa?.empresa_id !== empresaId) {
          if (token === this.cargaToken) this.cargaEnCurso = false;
          return;
        }
        this.anioCiclo = Number(res?.anio) || anio;
        this.publicadasIds = new Set((res?.publicada_ids || []).map((id: any) => Number(id)));
        this.historialSugerido = res?.historial_previo?.payload
          ? {
              id: Number(res.historial_previo.id),
              anio: Number(res.historial_previo.anio),
              total_normativas: Number(res.historial_previo.total_normativas) || 0,
              total_puntos: Number(res.historial_previo.total_puntos) || 0,
              publicado_por: res.historial_previo.publicado_por || null,
              normas_resumen: Array.isArray(res.historial_previo.normas_resumen)
                ? res.historial_previo.normas_resumen
                : [],
              payload: res.historial_previo.payload
            }
          : null;

        const normasBorrador = Array.isArray(res?.borrador?.payload?.normas)
          ? res.borrador.payload.normas
          : [];
        const normasPublicada = Array.isArray(res?.publicada?.normas) ? res.publicada.normas : [];
        const servidorTieneDatos = normasBorrador.length > 0 || normasPublicada.length > 0;

        // DG/root: prioriza siempre la BD (asignación publicada o borrador servidor).
        // Responsables: pueden recuperar local pendiente con contenido.
        if (this.puedeEditarAsignacion) {
          this.borrarLocal(empresaId);
        } else {
          const local = this.leerLocal(empresaId);
          const normasLocal = Array.isArray(local?.payload?.normas) ? local!.payload.normas : [];
          if (local?.pendienteServidor && !normasLocal.length && servidorTieneDatos) {
            this.borrarLocal(empresaId);
          }
        }

        this.aplicando = true;
        if (!this.puedeEditarAsignacion) {
          const localUsable = this.leerLocal(empresaId);
          const normasLocalUsable = Array.isArray(localUsable?.payload?.normas)
            ? localUsable!.payload.normas
            : [];
          if (localUsable?.pendienteServidor && normasLocalUsable.length) {
            this.aplicarPayload(localUsable.payload);
            this.avisoRecuperado = 'Se recuperó el avance que no había llegado al servidor.';
            this.aplicando = false;
            this.cargaEnCurso = false;
            this.enfocarAsignacion();
            this.marcarCambio();
            return;
          }
        }
        // Preferir asignación ya guardada en seg_asignacion sobre borrador.
        if (normasPublicada.length) {
          this.aplicarPayload(res.publicada);
          this.estadoGuardado = 'guardado';
          this.avisoRecuperado = this.puedeEditarAsignacion
            ? 'Asignación cargada desde la base de datos. Use «Guardar asignación» para actualizarla.'
            : 'Normativas publicadas a su cargo. Puede ajustar los puntos marcados.';
        } else if (normasBorrador.length) {
          this.aplicarPayload(res.borrador.payload);
          this.guardadoPor = res.borrador.actualizado_por || '';
          this.guardadoEn = res.borrador.updated_at || null;
          this.estadoGuardado = 'guardado';
          this.avisoRecuperado = this.puedeEditarAsignacion
            ? 'Continuamos con el borrador del servidor. Pulse «Guardar asignación» para fijarla en BD.'
            : 'Normativas a su cargo: organice los puntos y el avance se guarda solo.';
        }
        this.aplicando = false;
        this.cargaEnCurso = false;
        this.enfocarAsignacion();
        if (this.puedeEditarAsignacion && res?.sugerir_historial && this.historialSugerido) {
          this.ofrecerHistorialPrevio();
        }
      },
      error: () => {
        if (token !== this.cargaToken) return;
        const local = this.leerLocal(empresaId);
        const normasLocal = Array.isArray(local?.payload?.normas) ? local!.payload.normas : [];
        if (local && normasLocal.length) {
          this.aplicando = true;
          this.aplicarPayload(local.payload);
          this.aplicando = false;
          this.avisoRecuperado = 'Se recuperó el avance guardado en este equipo.';
          this.cargaEnCurso = false;
          this.enfocarAsignacion();
          if (local.pendienteServidor) this.marcarCambio();
        } else {
          if (local && !normasLocal.length) this.borrarLocal(empresaId);
          this.cargaEnCurso = false;
          this.enfocarAsignacion();
        }
      }
    });
  }

  ofrecerHistorialPrevio(): void {
    const h = this.historialSugerido;
    if (!h || !this.empresa) return;
    const filas = (h.normas_resumen || []).slice(0, 10).map((n) => {
      const codigo = this.escaparHtml(n.codigo || `Norma ${n.normativa_id}`);
      return `<li><strong>${codigo}</strong> · ${Number(n.puntos) || 0} puntos</li>`;
    }).join('');
    const mas = (h.normas_resumen?.length || 0) > 10
      ? `<li>… y ${(h.normas_resumen.length - 10)} más</li>`
      : '';

    Swal.fire({
      icon: 'question',
      title: `Asignación ${h.anio} encontrada`,
      html: `
        <p style="text-align:left;margin:0 0 .75rem;color:#374151;font-size:.95rem;line-height:1.45">
          En <strong>${h.anio}</strong> se asignaron
          <strong>${h.total_normativas}</strong> normativa(s) y
          <strong>${h.total_puntos}</strong> punto(s) a
          <strong>${this.escaparHtml(this.empresa.nombre_empresa)}</strong>.
        </p>
        <p style="text-align:left;margin:0 0 .5rem;color:#6b7280;font-size:.85rem">
          ¿Desea repetir esa asignación para <strong>${this.anioCiclo}</strong>?
          Se conservarán normativas, puntos y nivel de acción.
          Fechas, evidencias y observaciones se inician en blanco.
        </p>
        <ul style="text-align:left;margin:.5rem 0 0;padding-left:1.1rem;color:#1f2937;font-size:.86rem;max-height:9rem;overflow:auto">
          ${filas}${mas}
        </ul>
      `,
      showCancelButton: true,
      confirmButtonText: `Usar asignación ${h.anio}`,
      cancelButtonText: 'Empezar de nuevo',
      confirmButtonColor: '#b91c1c',
      reverseButtons: true,
      width: 560
    }).then((r) => {
      if (r.isConfirmed) this.aplicarHistorialSugerido();
    });
  }

  aplicarHistorialSugerido(): void {
    const h = this.historialSugerido;
    if (!h?.payload || !this.empresa) return;
    this.aplicando = true;
    this.aplicarPayload(h.payload);
    this.clonarDesdeAnio = h.anio;
    this.nuevoCiclo = true;
    this.historialAplicado = true;
    this.avisoRecuperado =
      `Se cargó la asignación de ${h.anio}. Al publicar se abre el ciclo ${this.anioCiclo} sin fechas, evidencias ni observaciones previas.`;
    this.aplicando = false;
    this.enfocarAsignacion();
    this.marcarCambio();
    if (this.paso < 1 && this.normas.every((n) => n.requisito_ids.length)) {
      this.progreso = Math.max(this.progreso, 1);
    }
  }

  aplicarFiltroNormas(): void {
    const q = this.busquedaNorma.trim().toLowerCase();
    this.catalogoFiltrado = this.catalogo.filter((n) => {
      if (this.categoriaActiva && n.categoria_id !== this.categoriaActiva) return false;
      if (!q) return true;
      return n.codigo.toLowerCase().includes(q) || n.titulo.toLowerCase().includes(q);
    });
  }

  seleccionarCategoria(id: string): void {
    this.categoriaActiva = this.categoriaActiva === id ? '' : id;
    this.aplicarFiltroNormas();
  }

  contarPorCategoria(id: string): number {
    return this.catalogo.filter((n) => n.categoria_id === id).length;
  }

  estaSeleccionada(id: number): boolean {
    return this.normas.some((n) => n.normativa_id === id);
  }

  private avisarSoloLecturaAsignacion(): void {
    Swal.fire({
      icon: 'info',
      title: 'Asignación restringida',
      text: 'Solo Dirección General y el superadministrador pueden asignar normativas. Usted puede gestionar los puntos de las que ya tiene a cargo.',
      confirmButtonColor: '#b91c1c'
    });
  }

  toggleNorma(item: SegNormativaResumen): void {
    if (!this.puedeEditarAsignacion) {
      this.avisarSoloLecturaAsignacion();
      return;
    }
    const idx = this.normas.findIndex((n) => n.normativa_id === item.id);
    if (idx >= 0) {
      const norma = this.normas[idx];
      const tieneTrabajo = norma.empleados.length > 0 || norma.requisito_ids.length > 0;
      if (tieneTrabajo) {
        Swal.fire({
          title: `Quitar ${item.codigo}`,
          text: 'Se perderán los responsables y puntos marcados de esta normativa en el borrador.',
          icon: 'warning',
          showCancelButton: true,
          confirmButtonText: 'Quitar',
          cancelButtonText: 'Cancelar',
          confirmButtonColor: '#b91c1c'
        }).then((r) => {
          if (!r.isConfirmed) return;
          this.normas = this.normas.filter((n) => n.normativa_id !== item.id);
          if (this.normaActivaId === item.id) this.normaActivaId = this.normas[0]?.normativa_id || null;
          if (this.normaFocoId === item.id) this.normaFocoId = this.normas[0]?.normativa_id || null;
          this.marcarCambio();
        });
        return;
      }
      this.normas = this.normas.filter((n) => n.normativa_id !== item.id);
      if (this.normaActivaId === item.id) this.normaActivaId = this.normas[0]?.normativa_id || null;
      if (this.normaFocoId === item.id) this.normaFocoId = this.normas[0]?.normativa_id || null;
    } else {
      const norma = this.nuevaNorma(item);
      this.normas = [...this.normas, norma];
      this.normaFocoId = item.id;
      this.marcarCambio();
      this.pedirResponsable(norma);
      return;
    }
    this.marcarCambio();
  }

  seleccionarVisibles(): void {
    const ids = new Set(this.normas.map((n) => n.normativa_id));
    const agregar = this.catalogoFiltrado
      .filter((n) => !ids.has(n.id))
      .map((n) => this.nuevaNorma(n));
    this.normas = [...this.normas, ...agregar];
    this.marcarCambio();
  }

  private nuevaNorma(item: SegNormativaResumen): NormaAsignada {
    return {
      normativa_id: item.id,
      codigo: item.codigo,
      titulo: item.titulo,
      categoria_id: item.categoria_id,
      total_requisitos: item.total_requisitos || 0,
      empleados: [],
      requisito_ids: [],
      puntos_accion: []
    };
  }

  enfocarNorma(norma: NormaAsignada): void {
    this.normaFocoId = norma.normativa_id;
  }

  normaEnFoco(): NormaAsignada | null {
    return this.normas.find((n) => n.normativa_id === this.normaFocoId) || this.normas[0] || null;
  }

  usuarioAsignado(norma: NormaAsignada | null, usuarioId: number): boolean {
    return !!norma?.empleados.some((e) => e.empleado_id === usuarioId);
  }

  alternarUsuario(usuario: EmpleadoOpcion): void {
    const norma = this.normaEnFoco();
    if (!norma) return;
    if (this.usuarioAsignado(norma, usuario.empleado_id)) {
      this.quitarResponsable(norma, usuario.empleado_id);
      return;
    }
    norma.empleados = [{
      empleado_id: usuario.empleado_id,
      nombre: usuario.nombre,
      puesto: usuario.puesto
    }];
    this.marcarCambio();
  }

  quitarResponsable(norma: NormaAsignada, empleadoId: number): void {
    norma.empleados = norma.empleados.filter((e) => e.empleado_id !== empleadoId);
    this.marcarCambio();
  }

  copiarResponsables(origen: NormaAsignada): void {
    if (!origen.empleados.length) return;
    this.normas.forEach((norma) => {
      if (norma.normativa_id === origen.normativa_id) return;
      norma.empleados = origen.empleados.map((e) => ({ ...e }));
    });
    this.marcarCambio();
  }

  abrirNormaPuntos(norma: NormaAsignada): void {
    this.normaActivaId = norma.normativa_id;
    this.busquedaPunto = '';
    this.filtroEvidencia = '';
    this.puntoEnfoque = null;
    this.puntoFijadoId = null;
    this.puntoHoverId = null;
    this.fichaAnim = 0;
    this.fichaMovil = false;
    this.imagenAbierta = null;
    this.lecturaHtml = null;
    this.imagenesSobrantes = [];
    this.capitulosAbiertos = new Set();
    this.errorPuntos = null;
    if (this.puntosCache.has(norma.normativa_id)) {
      this.abrirPrimerCapitulo(norma);
      return;
    }
    this.cargandoPuntos = true;
    this.backend.listarPuntosSeguridadAsignacion(norma.normativa_id)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          const puntos = (res?.puntos || []).map((p: any) => this.etiquetarPunto(p));
          this.puntosCache.set(norma.normativa_id, puntos);
          this.cargandoPuntos = false;
          this.abrirPrimerCapitulo(norma);
        },
        error: (err: any) => {
          this.errorPuntos = err?.error?.message || 'No se pudieron cargar los puntos.';
          this.cargandoPuntos = false;
        }
      });
  }

  private etiquetarPunto(raw: any): PuntoNorma {
    const punto = String(raw.punto_norma || '').trim();
    const partes = punto.split('.').filter(Boolean);
    return {
      id: Number(raw.id),
      punto_norma: punto,
      descripcion: String(raw.descripcion || '').trim(),
      descripcion_html: raw.descripcion_html ? String(raw.descripcion_html) : null,
      tipo_evidencia: raw.tipo_evidencia || null,
      periodicidad: raw.periodicidad || null,
      evidencia_requerida: raw.evidencia_requerida || null,
      formato_nombre: raw.formato_nombre || null,
      imagenes: Array.isArray(raw.imagenes)
        ? raw.imagenes.map((img: any) => ({
          id: Number(img.id),
          ruta: String(img.ruta || ''),
          nombre: String(img.nombre || '')
        })).filter((img: ImagenPunto) => !!img.ruta)
        : [],
      cap: partes[0] || 'General',
      sec: partes.length >= 2 ? `${partes[0]}.${partes[1]}` : (punto || 'General')
    };
  }

  estaPunto(norma: NormaAsignada | null, id: number): boolean {
    return !!norma?.requisito_ids.includes(id);
  }

  togglePunto(norma: NormaAsignada, id: number): void {
    if (!this.puedeGestionarPuntos) {
      this.avisarSoloLecturaAsignacion();
      return;
    }
    if (norma.requisito_ids.includes(id)) {
      norma.requisito_ids = norma.requisito_ids.filter((x) => x !== id);
      norma.puntos_accion = (norma.puntos_accion || []).filter((p) => p.requisito_id !== id);
    } else {
      norma.requisito_ids = [...norma.requisito_ids, id];
    }
    this.marcarCambio();
  }

  capitulos(norma: NormaAsignada): CapituloVista[] {
    const puntos = this.puntosCache.get(norma.normativa_id) || [];
    const mapa = new Map<string, CapituloVista>();
    for (const p of puntos) {
      let cap = mapa.get(p.cap);
      if (!cap) {
        cap = { clave: p.cap, total: 0, seleccionados: 0 };
        mapa.set(p.cap, cap);
      }
      cap.total += 1;
      if (norma.requisito_ids.includes(p.id)) cap.seleccionados += 1;
    }
    return Array.from(mapa.values()).sort((a, b) => {
      if (a.clave === 'General') return 1;
      if (b.clave === 'General') return -1;
      return a.clave.localeCompare(b.clave, 'es', { numeric: true });
    });
  }

  puntosDeCapitulo(norma: NormaAsignada, clave: string): PuntoNorma[] {
    return (this.puntosCache.get(norma.normativa_id) || []).filter((p) => p.cap === clave);
  }

  capituloAbierto(clave: string): boolean {
    return this.capitulosAbiertos.has(clave);
  }

  totalPuntosNorma(norma: NormaAsignada): number {
    return norma.total_requisitos || this.puntosCache.get(norma.normativa_id)?.length || 0;
  }

  porcentajePuntos(norma: NormaAsignada): number {
    const total = this.totalPuntosNorma(norma);
    if (!total) return 0;
    return Math.min(100, (norma.requisito_ids.length / total) * 100);
  }

  grupoMarcado(norma: NormaAsignada, puntos: PuntoNorma[]): boolean {
    return puntos.length > 0 && puntos.every((p) => norma.requisito_ids.includes(p.id));
  }

  tonoEvidencia(tipo: string | null): string {
    const t = (tipo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    const documental = t.includes('DOCUMENTAL');
    const fisico = t.includes('FISICO');
    if (documental && fisico) return 'mixto';
    if (fisico) return 'fisico';
    if (documental) return 'documental';
    return 'otro';
  }

  etiquetaEvidencia(tipo: string | null): string {
    const tono = this.tonoEvidencia(tipo);
    if (tono === 'documental') return 'Documental';
    if (tono === 'fisico') return 'Físico';
    if (tono === 'mixto') return 'Doc. o físico';
    const limpio = String(tipo || '').trim();
    return limpio.length > 16 ? `${limpio.slice(0, 14).trim()}…` : limpio;
  }

  tonosDisponibles(): string[] {
    const set = new Set<string>();
    for (const punto of this.puntosActivos) {
      const tono = this.tonoEvidencia(punto.tipo_evidencia);
      if (tono === 'mixto' || tono === 'documental') set.add('documental');
      if (tono === 'mixto' || tono === 'fisico') set.add('fisico');
    }
    return Array.from(set);
  }

  puntosFiltrados(puntos: PuntoNorma[]): PuntoNorma[] {
    if (!this.filtroEvidencia) return puntos;
    return puntos.filter((punto) => {
      const tono = this.tonoEvidencia(punto.tipo_evidencia);
      if (this.filtroEvidencia === 'documental') return tono === 'documental' || tono === 'mixto';
      return tono === 'fisico' || tono === 'mixto';
    });
  }

  puntosCapituloVisibles(norma: NormaAsignada, clave: string): PuntoNorma[] {
    return this.puntosFiltrados(this.puntosDeCapitulo(norma, clave));
  }

  hayPuntosVisibles(norma: NormaAsignada): boolean {
    return this.puntosFiltrados(this.puntosCache.get(norma.normativa_id) || []).length > 0;
  }

  private cargarDetalle(punto: PuntoNorma): void {
    const mismo = this.puntoEnfoque?.id === punto.id && this.lecturaHtml != null;
    this.puntoEnfoque = punto;
    if (mismo) return;
    this.pintarLectura(punto);
    this.fichaAnim += 1;
  }

  trackByPuntoId(_i: number, punto: PuntoNorma): number {
    return punto.id;
  }

  trackByCapClave(_i: number, cap: CapituloVista): string {
    return cap.clave;
  }

  onPillEnter(punto: PuntoNorma): void {
    if (!this.usaHover) return;
    if (this.puntoHoverId !== punto.id) this.puntoHoverId = punto.id;
    // Con un punto fijado, el hover solo remarca; no cambia la descripción.
    if (this.puntoFijadoId != null) return;
    if (this.puntoEnfoque?.id === punto.id && this.lecturaHtml != null) return;
    try {
      this.cargarDetalle(punto);
    } catch {
      this.puntoEnfoque = punto;
      this.lecturaHtml = this.sanitizer.bypassSecurityTrustHtml(
        this.escaparHtml(punto.descripcion || 'Sin descripción').replace(/\n/g, '<br>')
      );
      this.imagenesSobrantes = punto.imagenes || [];
      this.fichaAnim += 1;
    }
  }

  onPillLeave(): void {
    if (this.puntoHoverId == null) return;
    this.puntoHoverId = null;
  }

  pulsarPunto(_norma: NormaAsignada, punto: PuntoNorma, ev?: Event): void {
    if (ev instanceof PointerEvent && ev.button !== 0) return;
    ev?.preventDefault();
    ev?.stopPropagation();
    // Mismo punto fijado → liberar. Otro punto → reemplaza el fijo de inmediato.
    if (this.puntoFijadoId === punto.id) {
      this.puntoFijadoId = null;
      return;
    }
    this.puntoFijadoId = punto.id;
    this.puntoHoverId = null;
    this.imagenAbierta = null;
    try {
      this.cargarDetalle(punto);
    } catch {
      this.puntoEnfoque = punto;
      this.lecturaHtml = this.sanitizer.bypassSecurityTrustHtml(
        this.escaparHtml(punto.descripcion || 'Sin descripción').replace(/\n/g, '<br>')
      );
      this.imagenesSobrantes = punto.imagenes || [];
      this.fichaAnim += 1;
    }
    if (!this.usaHover) this.fichaMovil = true;
  }

  irACapitulo(clave: string): void {
    const nodo = document.getElementById(`pto-cap-${clave}`);
    const tablero = nodo?.closest('.pto-board') as HTMLElement | null;
    if (!nodo || !tablero) return;
    const destino = nodo.getBoundingClientRect().top - tablero.getBoundingClientRect().top + tablero.scrollTop - 40;
    tablero.scrollTo({ top: Math.max(0, destino), behavior: 'smooth' });
  }

  cerrarFicha(): void {
    this.fichaMovil = false;
    this.imagenAbierta = null;
  }

  alClicDescripcion(ev: MouseEvent): void {
    const img = (ev.target as HTMLElement | null)?.closest?.('img');
    if (img instanceof HTMLImageElement && img.src) this.imagenAbierta = img.src;
  }

  private pintarLectura(punto: PuntoNorma): void {
    const usadas = new Set<number>();
    const origen = punto.descripcion_html
      || this.escaparHtml(punto.descripcion || 'Sin descripción').replace(/\n/g, '<br>');
    const doc = new DOMParser().parseFromString(origen, 'text/html');
    doc.body.querySelectorAll('span.seg-ref').forEach((span) => {
      const img = this.tomarImagen(punto, usadas, span.getAttribute('data-nombre'), span.getAttribute('data-src'));
      span.replaceWith(img ? this.nodoImagen(doc, punto, img) : doc.createTextNode(''));
    });
    this.incrustarMenciones(doc, punto, usadas);
    this.lecturaHtml = this.sanitizer.bypassSecurityTrustHtml(this.serializarSeguro(doc.body));
    this.imagenesSobrantes = punto.imagenes.filter((img) => !usadas.has(img.id));
  }

  private incrustarMenciones(doc: Document, punto: PuntoNorma, usadas: Set<number>): void {
    for (const img of punto.imagenes) {
      if (usadas.has(img.id)) continue;
      const token = img.nombre.replace(/\.[^.]+$/, '').trim();
      if (token.length < 3) continue;
      const nodo = this.buscarTexto(doc.body, token);
      if (!nodo?.textContent) continue;
      const idx = nodo.textContent.toLowerCase().indexOf(token.toLowerCase());
      if (idx < 0) continue;
      const padre = nodo.parentNode;
      if (!padre) continue;
      const frag = doc.createDocumentFragment();
      const antes = nodo.textContent.slice(0, idx);
      const despues = nodo.textContent.slice(idx + token.length);
      if (antes) frag.appendChild(doc.createTextNode(antes));
      frag.appendChild(this.nodoImagen(doc, punto, img));
      if (despues) frag.appendChild(doc.createTextNode(despues));
      padre.replaceChild(frag, nodo);
      usadas.add(img.id);
    }
  }

  private buscarTexto(raiz: Node, token: string): Text | null {
    const pila = Array.from(raiz.childNodes);
    const q = token.toLowerCase();
    while (pila.length) {
      const nodo = pila.shift();
      if (!nodo) continue;
      if (nodo.nodeType === Node.TEXT_NODE && (nodo.textContent || '').toLowerCase().includes(q)) return nodo as Text;
      pila.unshift(...Array.from(nodo.childNodes));
    }
    return null;
  }

  private tomarImagen(punto: PuntoNorma, usadas: Set<number>, nombre: string | null, src: string | null): ImagenPunto | null {
    const limpio = (nombre || '').trim().toLowerCase();
    const ruta = (src || '').trim();
    const hallada = punto.imagenes.find((img) => {
      if (usadas.has(img.id)) return false;
      if (limpio && img.nombre.trim().toLowerCase() === limpio) return true;
      return !!ruta && (img.ruta === ruta || img.ruta.endsWith(ruta) || ruta.endsWith(img.ruta));
    }) || punto.imagenes.find((img) => !usadas.has(img.id) && !nombre && !src);
    if (!hallada) return null;
    usadas.add(hallada.id);
    return hallada;
  }

  private nodoImagen(doc: Document, punto: PuntoNorma, img: ImagenPunto): HTMLImageElement {
    const el = doc.createElement('img');
    el.className = 'pto-inline';
    el.src = this.urlArchivo(img.ruta) || '';
    el.alt = img.nombre || punto.punto_norma || 'Imagen del punto';
    return el;
  }

  private serializarSeguro(raiz: Node): string {
    let out = '';
    raiz.childNodes.forEach((nodo) => {
      if (nodo.nodeType === Node.TEXT_NODE) {
        out += this.escaparHtml(nodo.textContent || '');
        return;
      }
      if (!(nodo instanceof HTMLElement)) return;
      const tag = nodo.tagName;
      if (tag === 'BR') { out += '<br>'; return; }
      if (tag === 'IMG' && nodo.classList.contains('pto-inline')) {
        const src = nodo.getAttribute('src') || '';
        if (!src) return;
        out += `<img class="pto-inline" src="${this.escaparHtml(src)}" alt="${this.escaparHtml(nodo.getAttribute('alt') || '')}">`;
        return;
      }
      const mapa: Record<string, string> = { STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', U: 'u' };
      if (mapa[tag]) {
        out += `<${mapa[tag]}>${this.serializarSeguro(nodo)}</${mapa[tag]}>`;
        return;
      }
      if ((tag === 'P' || tag === 'DIV') && out && !out.endsWith('<br>')) out += '<br>';
      out += this.serializarSeguro(nodo);
    });
    return out.replace(/(^|<br>)(\s*)([a-zA-Z]\))/g, '$1$2<strong>$3</strong>');
  }

  urlArchivo(ruta: string | null | undefined): string | null {
    if (!ruta) return null;
    if (/^https?:/i.test(ruta)) return ruta;
    const base = environment.apiUrl.replace(/\/api\/?$/, '');
    return `${base}${ruta.startsWith('/') ? ruta : `/${ruta}`}`;
  }

  private abrirPrimerCapitulo(norma: NormaAsignada): void {
    const caps = this.capitulos(norma);
    const primero = caps.find((c) => c.clave !== 'General') || caps[0];
    this.capitulosAbiertos = new Set(primero ? [primero.clave] : []);
  }

  toggleGrupo(norma: NormaAsignada, puntos: PuntoNorma[]): void {
    if (!puntos.length) return;
    const todos = puntos.every((p) => norma.requisito_ids.includes(p.id));
    const ids = new Set(puntos.map((p) => p.id));
    if (todos) {
      norma.requisito_ids = norma.requisito_ids.filter((id) => !ids.has(id));
      norma.puntos_accion = (norma.puntos_accion || []).filter((p) => !ids.has(p.requisito_id));
    } else {
      const actual = new Set(norma.requisito_ids);
      puntos.forEach((p) => actual.add(p.id));
      norma.requisito_ids = Array.from(actual);
    }
    this.marcarCambio();
  }

  seleccionarTodosPuntos(norma: NormaAsignada): void {
    const puntos = this.puntosCache.get(norma.normativa_id) || [];
    if (puntos.length > 80) {
      Swal.fire({
        title: `Marcar ${puntos.length} puntos`,
        text: 'Puede dejar marcada toda la norma y después quitar capítulos que no apliquen.',
        icon: 'question',
        showCancelButton: true,
        confirmButtonText: 'Marcar todos',
        cancelButtonText: 'Cancelar',
        confirmButtonColor: '#b91c1c'
      }).then((r) => {
        if (!r.isConfirmed) return;
        norma.requisito_ids = puntos.map((p) => p.id);
        this.marcarCambio();
      });
      return;
    }
    norma.requisito_ids = puntos.map((p) => p.id);
    this.marcarCambio();
  }

  limpiarPuntos(norma: NormaAsignada): void {
    norma.requisito_ids = [];
    this.marcarCambio();
  }

  resultadosBusqueda(norma: NormaAsignada): PuntoNorma[] {
    const q = this.busquedaPunto.trim().toLowerCase();
    if (q.length < 2) return [];
    const puntos = this.puntosCache.get(norma.normativa_id) || [];
    return puntos.filter((p) =>
      p.punto_norma.toLowerCase().includes(q) ||
      p.descripcion.toLowerCase().includes(q) ||
      (p.tipo_evidencia || '').toLowerCase().includes(q) ||
      (p.formato_nombre || '').toLowerCase().includes(q)
    ).slice(0, 80);
  }

  totalCoincidencias(norma: NormaAsignada): number {
    const q = this.busquedaPunto.trim().toLowerCase();
    if (q.length < 2) return 0;
    const puntos = this.puntosCache.get(norma.normativa_id) || [];
    return puntos.filter((p) =>
      p.punto_norma.toLowerCase().includes(q) ||
      p.descripcion.toLowerCase().includes(q) ||
      (p.tipo_evidencia || '').toLowerCase().includes(q) ||
      (p.formato_nombre || '').toLowerCase().includes(q)
    ).length;
  }

  irAPaso(destino: number): void {
    if (destino === this.paso) return;
    if (!this.puedeEditarAsignacion && destino === 0) {
      this.volverAEmpresasPuntos();
      return;
    }
    if (destino < this.paso) {
      this.paso = destino;
      this.persistirPaso();
      return;
    }
    for (let i = this.paso; i < destino; i++) {
      if (!this.puedeEditarAsignacion && i === 0) continue;
      if (!this.pasoValido(i)) {
        this.paso = i;
        this.avisarPaso(i);
        return;
      }
    }
    this.paso = destino;
    this.progreso = Math.max(this.progreso, destino);
    this.persistirPaso();
    if (destino === 1 && this.normas.length) {
      this.abrirNormaPuntos(this.normaActiva || this.normas[0]);
    }
    if (destino === 2) this.prepararResumen();
  }

  siguiente(): void {
    if (!this.pasoValido(this.paso)) {
      this.avisarPaso(this.paso);
      return;
    }
    this.paso = Math.min(2, this.paso + 1);
    this.progreso = Math.max(this.progreso, this.paso);
    this.persistirPaso();
    if (this.paso === 1 && this.normas.length) {
      this.abrirNormaPuntos(this.normaActiva || this.normas[0]);
    }
    if (this.paso === 2) this.prepararResumen();
  }

  anterior(): void {
    if (!this.puedeEditarAsignacion && this.paso <= 1) {
      this.volverAEmpresasPuntos();
      return;
    }
    this.paso = Math.max(0, this.paso - 1);
    this.persistirPaso();
  }

  private persistirPaso(): void {
    if (this.empresa) this.marcarCambio();
  }

  private pasoValido(indice: number): boolean {
    if (indice === 0) {
      return !!this.empresa
        && this.normas.length > 0
        && this.normas.every((n) => n.empleados.length === 1);
    }
    // Puntos opcionales: se pueden completar después (consultores / actualizar gestión).
    if (indice === 1) return this.normas.length > 0;
    return true;
  }

  private avisarPaso(indice: number): void {
    let text = 'Revise la selección.';
    if (indice === 0) {
      if (!this.empresa) text = 'Seleccione la empresa.';
      else if (!this.normas.length) text = 'Seleccione al menos una normativa.';
      else text = 'Cada normativa necesita un responsable. La misma persona puede quedar en varias.';
    } else if (indice === 1) {
      text = 'Seleccione al menos una normativa antes de continuar.';
    }
    Swal.fire({
      icon: 'info',
      title: 'Falta completar la asignación',
      text,
      confirmButtonColor: '#b91c1c'
    });
  }

  normasSinResponsable(): number {
    return this.normas.filter((n) => n.empleados.length < 1).length;
  }

  normasSinPuntos(): number {
    return this.normas.filter((n) => n.requisito_ids.length < 1).length;
  }

  totalPuntosMarcados(): number {
    return this.normas.reduce((sum, n) => sum + n.requisito_ids.length, 0);
  }

  /** Persiste normativas + responsables en seg_asignacion (sin exigir puntos). */
  guardarAsignacion(): void {
    if (!this.empresa || this.guardandoAsignacion || !this.puedeEditarAsignacion) return;
    if (!this.pasoValido(0)) {
      this.avisarPaso(0);
      return;
    }

    Swal.fire({
      title: 'Guardar asignación',
      html: `Se guardarán <strong>${this.normas.length}</strong> normativa(s) de
        <strong>${this.escaparHtml(this.empresa.nombre_empresa)}</strong> con sus responsables
        en la base de datos.<br><small style="color:#6b7280">Los consultores ya podrán verlas
        en Selección de puntos. Los puntos se marcan después.</small>`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Guardar en BD',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#b91c1c'
    }).then((r) => {
      if (!r.isConfirmed || !this.empresa) return;
      this.guardandoAsignacion = true;
      this.estadoGuardado = 'guardando';
      this.backend.guardarAsignacionSeguridad(
        this.empresa.empresa_id,
        this.armarPayload(),
        this.anioCiclo
      )
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (res: any) => {
            this.guardandoAsignacion = false;
            this.sucio = false;
            this.estadoGuardado = 'guardado';
            this.guardadoEn = new Date().toISOString();
            this.guardadoPor = res?.historial?.publicado_por || this.guardadoPor || 'guardado';
            this.borrarLocal(this.empresa!.empresa_id);
            this.publicadasIds = new Set([
              ...this.publicadasIds,
              ...this.normas.map((n) => n.normativa_id)
            ]);
            this.avisoRecuperado =
              `Asignación guardada en BD (${this.normas.length} normativa(s)). Ya no depende del borrador local.`;
            Swal.fire({
              icon: 'success',
              title: 'Asignación guardada',
              html: `Quedó registrada para <strong>${this.escaparHtml(this.empresa!.nombre_empresa)}</strong>.
                Pascual, Irvin u otros responsables ya pueden abrir Selección de puntos.`,
              showCancelButton: true,
              confirmButtonText: 'Continuar a puntos',
              cancelButtonText: 'Quedarme aquí',
              confirmButtonColor: '#b91c1c'
            }).then((go) => {
              if (go.isConfirmed) this.siguiente();
            });
          },
          error: (err: any) => {
            this.guardandoAsignacion = false;
            this.estadoGuardado = 'error';
            Swal.fire({
              icon: 'error',
              title: 'No se pudo guardar',
              text: err?.error?.message || 'Revise normativas y responsables e intente de nuevo.',
              confirmButtonColor: '#b91c1c'
            });
          }
        });
    });
  }

  publicar(): void {
    if (!this.empresa || this.publicando) return;

    if (this.puedeEditarAsignacion) {
      for (let i = 0; i <= 1; i++) {
        if (!this.pasoValido(i)) {
          this.paso = i;
          this.avisarPaso(i);
          return;
        }
      }
    } else if (!this.pasoValido(1) || !this.totalPuntosMarcados()) {
      // Consultores: pueden pasar a Resumen sin puntos, pero al actualizar gestión sí deben marcar alguno.
      this.paso = 1;
      if (!this.pasoValido(1)) this.avisarPaso(1);
      else {
        Swal.fire({
          icon: 'info',
          title: 'Falta completar la asignación',
          text: 'Marque al menos un punto en sus normativas antes de actualizar gestión.',
          confirmButtonColor: '#b91c1c'
        });
      }
      return;
    }

    const esResponsable = !this.puedeEditarAsignacion;
    const sinPuntos = this.normasSinPuntos();
    const retiradas = esResponsable
      ? 0
      : [...this.publicadasIds].filter((id) => !this.normas.some((n) => n.normativa_id === id)).length;
    const extra = retiradas
      ? ` Se retirarán ${retiradas} normativa(s) que ya estaban en gestión y quedaron fuera.`
      : '';
    const puntosTxt = sinPuntos
      ? (sinPuntos === this.normas.length
        ? ' Sin puntos por ahora: se podrán completar después.'
        : ` ${sinPuntos} normativa(s) van sin puntos (se pueden completar después).`)
      : '';
    const cicloTxt = esResponsable
      ? ` Sus ${this.normas.length} normativa(s) quedarán actualizadas en Gestión de Normativas.`
      : (this.nuevoCiclo
        ? ` Ciclo ${this.anioCiclo}: se reinician fechas, evidencias del año y observaciones; se conserva el nivel de acción.`
        : ` Quedará registrada en el historial ${this.anioCiclo}.`);
    Swal.fire({
      title: esResponsable ? 'Actualizar Gestión de Normativas' : 'Publicar en Gestión de Normativas',
      text: esResponsable
        ? `Se actualizarán ${this.normas.length} normativa(s) de ${this.empresa.nombre_empresa}.${puntosTxt}${cicloTxt}`
        : `Se asignarán ${this.normas.length} normativa(s) a ${this.empresa.nombre_empresa}.${extra}${puntosTxt}${cicloTxt} Se generará la matriz Word/PDF en Normativas ${this.anioCiclo}.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: esResponsable ? 'Actualizar gestión' : 'Publicar',
      cancelButtonText: 'Seguir editando',
      confirmButtonColor: '#b91c1c'
    }).then((r) => {
      if (!r.isConfirmed || !this.empresa) return;
      this.publicando = true;
      this.abrirProgresoPublicacion();
      this.backend.publicarSeguridadAsignacion(this.empresa.empresa_id, this.armarPayload(), {
        anio: this.anioCiclo,
        nuevo_ciclo: esResponsable ? false : this.nuevoCiclo,
        clonar_desde_anio: esResponsable ? null : this.clonarDesdeAnio
      })
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (res: any) => {
            this.cerrarProgresoPublicacion(100, 'Descargando PDF…');
            this.publicando = false;
            this.borrarLocal(this.empresa!.empresa_id);
            this.sucio = false;
            this.estadoGuardado = 'guardado';
            this.historialAplicado = false;
            this.clonarDesdeAnio = null;
            this.nuevoCiclo = false;
            this.historialSugerido = null;
            this.publicadasIds = new Set([
              ...this.publicadasIds,
              ...this.normas.map((n) => n.normativa_id)
            ]);
            const pdfsDescargados = this.descargarPdfsMatriz(Array.isArray(res?.pdfs) ? res.pdfs : []);
            const avisoMatriz = res?.matriz?.error
              ? ` La asignación quedó en gestión, pero la matriz Word/PDF no se generó: ${res.matriz.error}`
              : (pdfsDescargados
                ? ' Se descargó el PDF de la matriz de normativas.'
                : '');
            setTimeout(() => {
              Swal.fire({
                icon: 'success',
                title: esResponsable ? 'Gestión actualizada' : 'Asignación publicada',
                html: esResponsable
                  ? `Los puntos quedaron en Gestión de Normativas. Ya puede cargar evidencias.${avisoMatriz}`
                  : `Guardada en el historial ${this.anioCiclo}. Ya puede cargar documentos en Gestión de Normativas.${avisoMatriz}`,
                confirmButtonText: 'Ir a gestión',
                showCancelButton: true,
                cancelButtonText: 'Quedarme aquí',
                confirmButtonColor: '#b91c1c'
              }).then((go) => {
                if (go.isConfirmed && this.empresa) {
                  this.router.navigate(['/seguridad/gestion/empresa', this.empresa.empresa_id]);
                }
              });
            }, 280);
          },
          error: (err: any) => {
            this.detenerProgresoPublicacion();
            this.publicando = false;
            Swal.fire({
              icon: 'error',
              title: 'No se publicó',
              text: err?.error?.message || 'Revise responsables y puntos.',
              confirmButtonColor: '#b91c1c'
            });
          }
        });
    });
  }

  private abrirProgresoPublicacion(): void {
    this.detenerProgresoPublicacion();
    let pct = 4;
    const etapas = [
      { min: 0, key: 'guardar', msg: 'Guardando asignación en el sistema…' },
      { min: 18, key: 'plantilla', msg: 'Copiando plantilla Word en Drive…' },
      { min: 38, key: 'relleno', msg: 'Rellenando normativas y puntos…' },
      { min: 58, key: 'formato', msg: 'Aplicando formato de la matriz…' },
      { min: 76, key: 'pdf', msg: 'Generando PDF en Normativas…' },
      { min: 92, key: 'fin', msg: 'Finalizando…' }
    ];
    const mensajeDe = (valor: number) => {
      let actual = etapas[0];
      for (const e of etapas) {
        if (valor >= e.min) actual = e;
      }
      return actual;
    };
    const pintar = (valor: number, msgOverride?: string) => {
      const etapa = mensajeDe(valor);
      const bar = document.getElementById('seg-pub-bar');
      const fill = document.getElementById('seg-pub-fill');
      const label = document.getElementById('seg-pub-msg');
      const pctLabel = document.getElementById('seg-pub-pct');
      const ring = document.getElementById('seg-pub-ring');
      if (bar) bar.style.width = `${valor}%`;
      if (fill) fill.style.width = `${valor}%`;
      if (label) label.textContent = msgOverride || etapa.msg;
      if (pctLabel) pctLabel.textContent = `${Math.round(valor)}%`;
      if (ring) {
        const deg = Math.round((valor / 100) * 360);
        ring.style.background = `conic-gradient(#b91c1c ${deg}deg, #f1f5f9 ${deg}deg)`;
      }
      document.querySelectorAll('[data-seg-pub-step]').forEach((nodo) => {
        const el = nodo as HTMLElement;
        const key = el.getAttribute('data-seg-pub-step') || '';
        const idx = etapas.findIndex((e) => e.key === key);
        const actualIdx = etapas.findIndex((e) => e.key === etapa.key);
        el.classList.toggle('is-done', idx >= 0 && idx < actualIdx);
        el.classList.toggle('is-active', key === etapa.key);
      });
    };

    Swal.fire({
      title: '',
      html: `
        <div class="seg-pub">
          <div class="seg-pub__hero">
            <div class="seg-pub__ring-wrap">
              <div id="seg-pub-ring" class="seg-pub__ring"></div>
              <div class="seg-pub__ring-core">
                <i class="fas fa-cloud-upload-alt" aria-hidden="true"></i>
              </div>
            </div>
            <div class="seg-pub__titles">
              <span class="seg-pub__eyebrow">Seguridad · Normativas</span>
              <strong>Publicando asignación</strong>
              <p id="seg-pub-msg">Guardando asignación en el sistema…</p>
            </div>
          </div>

          <div class="seg-pub__meter">
            <div class="seg-pub__track">
              <div id="seg-pub-bar" class="seg-pub__bar" style="width:4%"></div>
              <div id="seg-pub-fill" class="seg-pub__glow" style="width:4%"></div>
            </div>
            <div class="seg-pub__meta">
              <span>Progreso</span>
              <b id="seg-pub-pct">4%</b>
            </div>
          </div>

          <ol class="seg-pub__steps">
            <li data-seg-pub-step="guardar" class="is-active"><i class="fas fa-database"></i><span>Guardar</span></li>
            <li data-seg-pub-step="plantilla"><i class="fas fa-copy"></i><span>Plantilla</span></li>
            <li data-seg-pub-step="relleno"><i class="fas fa-list-ol"></i><span>Puntos</span></li>
            <li data-seg-pub-step="formato"><i class="fas fa-magic"></i><span>Formato</span></li>
            <li data-seg-pub-step="pdf"><i class="fas fa-file-pdf"></i><span>PDF</span></li>
            <li data-seg-pub-step="fin"><i class="fas fa-check"></i><span>Listo</span></li>
          </ol>
        </div>
      `,
      customClass: {
        popup: 'seg-pub-swal',
        htmlContainer: 'seg-pub-swal__html'
      },
      width: 460,
      padding: '1.15rem 1.2rem 1.25rem',
      background: '#fff',
      allowOutsideClick: false,
      allowEscapeKey: false,
      showConfirmButton: false,
      didOpen: () => {
        pintar(pct);
        this.pubProgressTimer = setInterval(() => {
          const paso = pct < 40 ? 3.4 : pct < 70 ? 2.3 : 1.15;
          pct = Math.min(94, pct + paso);
          pintar(pct);
        }, 420);
      }
    });
  }

  private cerrarProgresoPublicacion(pct = 100, msg = 'Listo'): void {
    this.detenerProgresoPublicacion();
    const bar = document.getElementById('seg-pub-bar');
    const fill = document.getElementById('seg-pub-fill');
    const label = document.getElementById('seg-pub-msg');
    const pctLabel = document.getElementById('seg-pub-pct');
    const ring = document.getElementById('seg-pub-ring');
    if (bar) bar.style.width = `${pct}%`;
    if (fill) fill.style.width = `${pct}%`;
    if (label) label.textContent = msg;
    if (pctLabel) pctLabel.textContent = `${Math.round(pct)}%`;
    if (ring) ring.style.background = `conic-gradient(#16a34a 360deg, #f1f5f9 360deg)`;
    document.querySelectorAll('[data-seg-pub-step]').forEach((nodo) => {
      const el = nodo as HTMLElement;
      el.classList.add('is-done');
      el.classList.remove('is-active');
    });
  }

  private detenerProgresoPublicacion(): void {
    if (this.pubProgressTimer) {
      clearInterval(this.pubProgressTimer);
      this.pubProgressTimer = null;
    }
  }

  /** Descarga automática del PDF de matriz (mismo patrón que PIPC). */
  private descargarPdfsMatriz(pdfs: Array<{ filename?: string; base64?: string; mime_type?: string }>): number {
    let n = 0;
    for (let i = 0; i < pdfs.length; i++) {
      const pdf = pdfs[i];
      if (!pdf?.base64) continue;
      try {
        const blob = this.base64ABlob(pdf.base64, pdf.mime_type || 'application/pdf');
        const url = window.URL.createObjectURL(blob);
        const enlace = document.createElement('a');
        enlace.href = url;
        enlace.download = pdf.filename || `Matriz_normativas_${i + 1}.pdf`;
        enlace.click();
        window.URL.revokeObjectURL(url);
        n += 1;
      } catch {
        /* ignore download failures */
      }
    }
    return n;
  }

  private base64ABlob(base64: string, mimeType: string): Blob {
    const byteCharacters = atob(base64);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    return new Blob([new Uint8Array(byteNumbers)], { type: mimeType });
  }

  private marcarCambio(): void {
    if (this.aplicando || this.cargaEnCurso || !this.empresa || !this.puedeGestionarPuntos) return;
    this.sucio = true;
    this.estadoGuardado = 'pendiente';
    this.persistirLocal(true);
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 700);
  }

  private armarPayload(): PayloadAsignacion {
    return {
      paso: this.paso,
      vista: 'compacta',
      normas: this.normas.map((n) => {
        const ids = new Set(n.requisito_ids);
        const puntos = (n.puntos_accion || []).filter(
          (p) => ids.has(p.requisito_id) && [0, 20, 40, 60, 80, 100].includes(Number(p.accion_score))
        );
        return {
          normativa_id: n.normativa_id,
          empleados: n.empleados.map((e) => ({ ...e })),
          requisito_ids: [...n.requisito_ids],
          puntos: puntos.map((p) => ({
            requisito_id: p.requisito_id,
            accion_score: Number(p.accion_score)
          }))
        };
      })
    };
  }

  consultaResp: Record<number, string> = {};

  escribirResp(norma: NormaAsignada, valor: string): void {
    this.consultaResp = { ...this.consultaResp, [norma.normativa_id]: valor };
    this.enfocarNorma(norma);
  }

  sugerenciasResp(norma: NormaAsignada): EmpleadoOpcion[] {
    const q = (this.consultaResp[norma.normativa_id] || '').trim().toLowerCase();
    if (!q) return [];
    return this.usuarios.filter((u) =>
      !norma.empleados.some((e) => e.empleado_id === u.empleado_id) &&
      (u.nombre.toLowerCase().includes(q) || (u.puesto || '').toLowerCase().includes(q))
    ).slice(0, 6);
  }

  elegirResponsable(norma: NormaAsignada, usuario: EmpleadoOpcion): void {
    if (!this.puedeEditarAsignacion) {
      this.avisarSoloLecturaAsignacion();
      return;
    }
    this.enfocarNorma(norma);
    this.alternarUsuario(usuario);
    this.consultaResp = { ...this.consultaResp, [norma.normativa_id]: '' };
  }

  private pedirResponsable(norma: NormaAsignada): void {
    const disponibles = this.usuarios.filter((u) => !norma.empleados.some((e) => e.empleado_id === u.empleado_id));
    const lista = disponibles.map((u) => `
      <button type="button" class="asig-resp-pick" data-id="${u.empleado_id}">
        <span class="asig-resp-pick__av">${this.escaparHtml(this.iniciales(u.nombre))}</span>
        <span class="asig-resp-pick__txt">
          <strong>${this.escaparHtml(u.nombre)}</strong>
          <small>${this.escaparHtml(u.puesto || 'Responsable')}</small>
        </span>
      </button>
    `).join('');
    const vacio = this.cargandoUsuarios
      ? 'Cargando responsables del sistema…'
      : 'No hay responsables disponibles en el sistema.';

    Swal.fire({
      title: norma.codigo,
      html: `
        <p class="asig-resp-lead">Elige al responsable disponible</p>
        <div class="asig-resp-alert">
          ${disponibles.length
            ? `<input type="search" class="asig-resp-q" placeholder="Buscar por nombre o puesto…" aria-label="Filtrar responsables">
               <div class="asig-resp-list">${lista}</div>
               <p class="asig-resp-none" hidden>Nadie coincide con esa búsqueda.</p>`
            : `<p class="asig-resp-none">${vacio}</p>`}
        </div>
      `,
      showConfirmButton: false,
      showCancelButton: true,
      cancelButtonText: 'Después',
      buttonsStyling: false,
      width: 460,
      customClass: {
        popup: 'asig-resp-popup',
        title: 'asig-resp-title',
        htmlContainer: 'asig-resp-html',
        cancelButton: 'asig-resp-later'
      },
      didOpen: () => {
        const root = Swal.getHtmlContainer();
        if (!root) return;
        const input = root.querySelector('.asig-resp-q') as HTMLInputElement | null;
        const botones = Array.from(root.querySelectorAll('.asig-resp-pick')) as HTMLButtonElement[];
        const aviso = root.querySelector('.asig-resp-none') as HTMLElement | null;
        const filtrar = () => {
          const q = (input?.value || '').trim().toLowerCase();
          let visibles = 0;
          botones.forEach((btn) => {
            const texto = (btn.textContent || '').toLowerCase();
            const ok = !q || texto.includes(q);
            btn.hidden = !ok;
            if (ok) visibles += 1;
          });
          if (aviso && botones.length) aviso.hidden = visibles > 0;
        };
        input?.addEventListener('input', filtrar);
        botones.forEach((btn) => {
          btn.addEventListener('click', () => {
            const id = Number(btn.dataset['id']);
            const usuario = this.usuarios.find((u) => u.empleado_id === id);
            if (!usuario) return;
            this.ngZone.run(() => {
              this.elegirResponsable(norma, usuario);
              Swal.close();
            });
          });
        });
        input?.focus();
      }
    });
  }

  private escaparHtml(valor: string): string {
    return String(valor || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private enfocarAsignacion(): void {
    if (this.normas.length && !this.normaFocoId) this.normaFocoId = this.normas[0].normativa_id;
    // Responsables: nunca ven el paso Asignación; van directo a Puntos.
    if (!this.puedeEditarAsignacion) {
      if (!this.normas.length) {
        this.paso = 1;
        this.progreso = Math.max(this.progreso, 1);
        return;
      }
      this.paso = 1;
      this.progreso = Math.max(this.progreso, 1);
      this.abrirNormaPuntos(this.normaActiva || this.normas[0]);
      return;
    }
    this.paso = 0;
  }

  private desplazarAlBloque(bloque: 'empresa' | 'normas' | 'resp'): void {
    window.setTimeout(() => {
      const ancla = bloque === 'empresa'
        ? this.anclaEmpresa
        : bloque === 'normas'
          ? this.anclaNormas
          : this.anclaResp;
      const el = ancla?.nativeElement;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY - 16;
      window.scrollTo({ top: Math.max(0, top), left: 0, behavior: 'smooth' });
    }, 90);
  }

  private aplicarPayload(payload: PayloadAsignacion | null | undefined): void {
    const normas = Array.isArray(payload?.normas) ? payload!.normas : [];
    this.progreso = Math.max(this.progreso, this.pasoDesdePayload(payload));
    this.paso = 0;
    this.normas = normas.map((item) => {
      const cat = this.catalogo.find((c) => c.id === Number(item.normativa_id));
      const requisitoIds = (item.requisito_ids || []).map((id) => Number(id)).filter((id) => id > 0);
      const ids = new Set(requisitoIds);
      const puntosAccion = (item.puntos || [])
        .map((p) => ({
          requisito_id: Number(p.requisito_id),
          accion_score: Number(p.accion_score)
        }))
        .filter((p) => ids.has(p.requisito_id) && [0, 20, 40, 60, 80, 100].includes(p.accion_score));
      return {
        normativa_id: Number(item.normativa_id),
        codigo: cat?.codigo || `Norma ${item.normativa_id}`,
        titulo: cat?.titulo || 'Normativa del catálogo',
        categoria_id: cat?.categoria_id || '',
        total_requisitos: cat?.total_requisitos || requisitoIds.length || 0,
        empleados: (item.empleados || []).slice(0, 1).map((e) => ({
          empleado_id: Number(e.empleado_id),
          nombre: e.nombre || `Empleado ${e.empleado_id}`,
          puesto: e.puesto || ''
        })),
        requisito_ids: requisitoIds,
        puntos_accion: puntosAccion
      };
    }).filter((n) => n.normativa_id > 0);
    if (this.normas.length) this.normaFocoId = this.normas[0].normativa_id;
    this.limpiarResponsablesAjenos();
  }

  private pasoDesdePayload(payload: PayloadAsignacion | null | undefined): number {
    const n = Math.max(0, Number(payload?.paso) || 0);
    if (payload?.vista === 'compacta') return Math.min(2, n);
    if (n <= 2) return 0;
    if (n === 3) return 1;
    return 2;
  }

  resumenCorto(texto: string): string {
    const limpio = String(texto || '').replace(/\s+/g, ' ').trim();
    if (!limpio) return 'Sin descripción';
    const frase = limpio.split(/(?<=\.)\s/)[0];
    const base = frase.length < limpio.length && frase.length <= 140 ? frase : limpio;
    return base.length > 120 ? `${base.slice(0, 117).trim()}…` : base;
  }

  /** Una idea corta de lo que pide el punto. El texto completo vive en Normativas. */
  resumenPunto(texto: string): string {
    let limpio = String(texto || '').replace(/\s+/g, ' ').trim();
    if (!limpio) return 'Sin descripción';
    limpio = limpio.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    const frase = (limpio.split(/(?<=\.)\s/)[0] || limpio).replace(/[.]+$/, '').trim();
    const coma = frase.split(',')[0].trim();
    const base = coma.length >= 28 && coma.length < frase.length ? coma : frase;
    const max = 72;
    if (base.length <= max) return base;
    const recorte = base.slice(0, max + 1);
    const espacio = recorte.lastIndexOf(' ');
    return `${(espacio > 28 ? recorte.slice(0, espacio) : base.slice(0, max)).trim()}…`;
  }

  resumenCapitulos(norma: NormaAsignada): Array<{ clave: string; puntos: PuntoNorma[] }> {
    const marcados = new Set(norma.requisito_ids);
    const puntos = (this.puntosCache.get(norma.normativa_id) || []).filter((p) => marcados.has(p.id));
    const mapa = new Map<string, PuntoNorma[]>();
    for (const punto of puntos) {
      if (!mapa.has(punto.cap)) mapa.set(punto.cap, []);
      mapa.get(punto.cap)!.push(punto);
    }
    return Array.from(mapa.entries())
      .sort((a, b) => {
        if (a[0] === 'General') return 1;
        if (b[0] === 'General') return -1;
        return a[0].localeCompare(b[0], 'es', { numeric: true });
      })
      .map(([clave, lista]) => ({ clave, puntos: lista }));
  }

  portadaNorma(norma: NormaAsignada): string | null {
    const item = this.catalogo.find((c) => c.id === norma.normativa_id);
    return item ? this.urlPortada(item) : null;
  }

  get normaResumen(): NormaAsignada | null {
    if (this.resumenNormaId == null) return null;
    return this.normas.find((n) => n.normativa_id === this.resumenNormaId) || null;
  }

  tipResumen(norma: NormaAsignada): string {
    const titulo = (norma.titulo || '').trim();
    if (!titulo) return 'Sin descripción disponible.';
    if (titulo.length <= 160) return titulo;
    const corte = titulo.slice(0, 161);
    const espacio = corte.lastIndexOf(' ');
    return `${(espacio > 90 ? corte.slice(0, espacio) : titulo.slice(0, 160)).trim()}…`;
  }

  tipPuntoResumen(punto: PuntoNorma): string {
    const texto = (punto.descripcion || 'Sin descripción.').replace(/\s+/g, ' ').trim();
    if (texto.length <= 180) return texto;
    const corte = texto.slice(0, 181);
    const espacio = corte.lastIndexOf(' ');
    return `${(espacio > 100 ? corte.slice(0, espacio) : texto.slice(0, 180)).trim()}…`;
  }

  trackResumenCap = (_: number, grupo: { clave: string }): string => grupo.clave;
  trackResumenPunto = (_: number, punto: PuntoNorma): number => punto.id;

  ubicarTipCard(norma: NormaAsignada, ev?: Event): void {
    if (!this.usaHover || this.resumenPuntoId != null) return;
    const nodo = (ev?.currentTarget as HTMLElement | null) || null;
    if (!nodo) return;
    this.mostrarFloatTip(nodo, norma.codigo, this.tipResumen(norma), 288);
  }

  soltarTipCard(): void {
    if (this.resumenPuntoId != null) return;
    this.resumenFloatTip = null;
  }

  abrirResumen(norma: NormaAsignada): void {
    if (this.resumenNormaId === norma.normativa_id) return;
    this.resumenNormaId = norma.normativa_id;
    this.resumenPuntoId = null;
    this.resumenFloatTip = null;
    this.refrescarResumenGrupos();
  }

  previsualizarPuntoResumen(punto: PuntoNorma, ev?: Event): void {
    if (!this.usaHover || this.resumenPuntoId != null) return;
    const nodo = (ev?.currentTarget as HTMLElement | null) || null;
    if (!nodo) return;
    this.mostrarFloatTip(nodo, punto.punto_norma || 'Punto', this.tipPuntoResumen(punto), 320);
  }

  soltarPuntoResumen(): void {
    if (!this.usaHover || this.resumenPuntoId != null) return;
    this.resumenFloatTip = null;
  }

  seleccionarPuntoResumen(punto: PuntoNorma, ev?: Event): void {
    ev?.preventDefault();
    ev?.stopPropagation();
    const nodo = (ev?.currentTarget as HTMLElement | null) || null;
    if (this.resumenPuntoId === punto.id) {
      this.resumenPuntoId = null;
      this.resumenFloatTip = null;
      return;
    }
    this.resumenPuntoId = punto.id;
    if (nodo) {
      this.mostrarFloatTip(nodo, punto.punto_norma || 'Punto', this.tipPuntoResumen(punto), 320);
    }
  }

  /** Límites del área visible (contenido, no sidebar) para no cortar el tip. */
  private areaVisibleTip(ancla: HTMLElement): { left: number; right: number; top: number; bottom: number } {
    const panel = (ancla.closest('.asig-panel, .main-content, .page-content') as HTMLElement | null)
      || (document.querySelector('.main-content') as HTMLElement | null);
    if (panel) {
      const r = panel.getBoundingClientRect();
      return {
        left: Math.max(0, r.left),
        right: Math.min(window.innerWidth, r.right),
        top: Math.max(0, r.top),
        bottom: Math.min(window.innerHeight, r.bottom)
      };
    }
    return { left: 0, right: window.innerWidth, top: 0, bottom: window.innerHeight };
  }

  private mostrarFloatTip(ancla: HTMLElement, titulo: string, texto: string, anchoMax: number): void {
    const rect = ancla.getBoundingClientRect();
    const margen = 12;
    const area = this.areaVisibleTip(ancla);
    const leftMin = area.left + margen;
    const leftMax = area.right - margen;
    const usable = Math.max(160, leftMax - leftMin);
    const width = Math.min(anchoMax, usable);
    const centro = rect.left + rect.width / 2;
    let left = centro - width / 2;
    if (left < leftMin) left = leftMin;
    if (left + width > leftMax) left = Math.max(leftMin, leftMax - width);
    const flecha = Math.max(16, Math.min(width - 16, centro - left));

    // Preferir arriba; si no cabe, abrir debajo del punto.
    const altoAprox = 118;
    const espacioArriba = rect.top - area.top;
    const debajo = espacioArriba < altoAprox + margen;
    const top = debajo
      ? Math.min(area.bottom - margen, rect.bottom + 10)
      : Math.max(area.top + margen, rect.top - 8);

    this.resumenFloatTip = {
      top,
      left,
      width,
      flecha,
      debajo,
      titulo,
      texto
    };
  }

  private refrescarResumenGrupos(): void {
    const norma = this.normaResumen;
    this.resumenGrupos = norma ? this.resumenCapitulos(norma) : [];
  }

  private prepararResumen(): void {
    this.precargarPuntos();
    this.resumenPuntoId = null;
    this.resumenFloatTip = null;
    if (this.resumenNormaId == null || !this.normas.some((n) => n.normativa_id === this.resumenNormaId)) {
      this.resumenNormaId = this.normas[0]?.normativa_id ?? null;
    }
    this.refrescarResumenGrupos();
  }

  totalCapitulosMarcados(): number {
    return this.normas.reduce((sum, norma) => sum + this.resumenCapitulos(norma).length, 0);
  }

  private precargarPuntos(): void {
    for (const norma of this.normas) {
      if (this.puntosCache.has(norma.normativa_id)) continue;
      this.backend.listarPuntosSeguridadAsignacion(norma.normativa_id)
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (res: any) => {
            const puntos = (res?.puntos || []).map((p: any) => this.etiquetarPunto(p));
            this.puntosCache.set(norma.normativa_id, puntos);
            if (this.paso === 2 && this.resumenNormaId === norma.normativa_id) {
              this.refrescarResumenGrupos();
            }
          }
        });
    }
  }

  private hidratarNormasSeleccionadas(): void {
    this.normas = this.normas.map((n) => {
      const cat = this.catalogo.find((c) => c.id === n.normativa_id);
      if (!cat) return n;
      return {
        ...n,
        codigo: cat.codigo,
        titulo: cat.titulo,
        categoria_id: cat.categoria_id,
        total_requisitos: cat.total_requisitos || n.total_requisitos
      };
    });
  }

  private claveLocal(empresaId: number): string {
    return `sib.seg.asignacion.${empresaId}`;
  }

  private persistirLocal(pendiente: boolean): void {
    if (!this.empresa || this.cargaEnCurso) return;
    // Asignadores: no usar localStorage; la fuente de verdad es la BD.
    if (this.puedeEditarAsignacion) {
      this.borrarLocal(this.empresa.empresa_id);
      return;
    }
    const payload = this.armarPayload();
    // No cachear borradores vacíos: al reabrir podrían pisar el servidor.
    if (!payload.normas?.length) {
      this.borrarLocal(this.empresa.empresa_id);
      return;
    }
    const data: BorradorLocal = {
      pendienteServidor: pendiente,
      savedAt: Date.now(),
      payload
    };
    try {
      localStorage.setItem(this.claveLocal(this.empresa.empresa_id), JSON.stringify(data));
    } catch {
      /* cuota llena: el servidor sigue siendo el respaldo */
    }
  }

  private leerLocal(empresaId: number): BorradorLocal | null {
    try {
      const raw = localStorage.getItem(this.claveLocal(empresaId));
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data?.payload) return null;
      return data as BorradorLocal;
    } catch {
      return null;
    }
  }

  private borrarLocal(empresaId: number): void {
    localStorage.removeItem(this.claveLocal(empresaId));
  }

  private flush(): void {
    if (!this.empresa || !this.sucio || this.enVuelo || this.cargaEnCurso) return;
    const payload = this.armarPayload();
    // Nunca subir autosave vacío: el backend también lo ignora, pero evitamos la ida.
    if (!payload.normas?.length) {
      this.sucio = false;
      this.borrarLocal(this.empresa.empresa_id);
      this.estadoGuardado = this.normas.length ? 'pendiente' : 'limpio';
      return;
    }
    this.sucio = false;
    this.enVuelo = true;
    this.estadoGuardado = 'guardando';
    const empresaId = this.empresa.empresa_id;
    this.backend.guardarBorradorSeguridadAsignacion(empresaId, payload)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.enVuelo = false;
          if (this.empresa?.empresa_id !== empresaId) return;
          if (this.sucio) {
            this.flush();
            return;
          }
          // Si el servidor conservó el borrador previo, no marcar local como sincronizado vacío.
          if (res?.conservado) {
            this.borrarLocal(empresaId);
            this.estadoGuardado = 'guardado';
            this.guardadoEn = res?.updated_at || this.guardadoEn;
            this.guardadoPor = res?.actualizado_por || this.guardadoPor;
            return;
          }
          this.persistirLocal(false);
          this.guardadoEn = res?.updated_at || new Date().toISOString();
          this.guardadoPor = res?.actualizado_por || '';
          this.estadoGuardado = 'guardado';
        },
        error: () => {
          this.enVuelo = false;
          this.sucio = true;
          this.persistirLocal(true);
          if (this.empresa?.empresa_id === empresaId) this.estadoGuardado = 'error';
        }
      });
  }
}

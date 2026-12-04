import jsPDF from 'jspdf';

export interface Spf03PdfDatos {
  nombreEmpresa: string;
  fechaEntrega: string;
  personaEntrega: string;
  personaRecibe: string;
  observaciones: string;
  items: string[];
  firmaPng: string | null;
}

export interface Spf03FirmaPaquete {
  cifrado: string;
  salt: string;
  iv: string;
  iteraciones: number;
}

export function lienzoTieneTrazo(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || !canvas.width || !canvas.height) return false;
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 12) return true;
  }
  return false;
}

/** Copia pixelada de todo el lienzo, del mismo modo que la zona de firma del SGC. */
export function pixelarLienzoFirma(canvas: HTMLCanvasElement): string {
  const copia = document.createElement('canvas');
  copia.width = canvas.width;
  copia.height = canvas.height;
  const ctx = copia.getContext('2d');
  if (!ctx) throw new Error('No se pudo proteger la firma.');
  ctx.drawImage(canvas, 0, 0);
  const bloque = Math.max(8, Math.floor(copia.width / 36));
  const muestra = ctx.getImageData(0, 0, copia.width, copia.height);
  const out = ctx.createImageData(copia.width, copia.height);
  for (let y = 0; y < copia.height; y += bloque) {
    for (let x = 0; x < copia.width; x += bloque) {
      const i = ((y * copia.width) + x) * 4;
      const r = muestra.data[i];
      const g = muestra.data[i + 1];
      const b = muestra.data[i + 2];
      const a = muestra.data[i + 3];
      for (let dy = 0; dy < bloque && y + dy < copia.height; dy += 1) {
        for (let dx = 0; dx < bloque && x + dx < copia.width; dx += 1) {
          const j = (((y + dy) * copia.width) + (x + dx)) * 4;
          out.data[j] = r;
          out.data[j + 1] = g;
          out.data[j + 2] = b;
          out.data[j + 3] = a;
        }
      }
    }
  }
  ctx.putImageData(out, 0, 0);
  return copia.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
}

export function construirPdfEntregaSpf03(datos: Spf03PdfDatos, logoDataUrl?: string | null): Blob {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter', compress: true });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margen = 14;
  const ancho = pageW - margen * 2;
  let y = 12;

  if (logoDataUrl) {
    try {
      pdf.addImage(logoDataUrl, 'PNG', margen, 8, 32, 14);
    } catch {
      /* el PDF sigue sin el logo */
    }
  }
  pdf.setTextColor(56, 81, 47);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  const metaX = pageW - margen;
  pdf.text('Código  SP-F-03', metaX, 12, { align: 'right' });
  pdf.text('Revisión  01', metaX, 16.5, { align: 'right' });
  pdf.text('Fecha de rev.  08-10-25', metaX, 21, { align: 'right' });

  y = 30;
  pdf.setFillColor(56, 81, 47);
  pdf.rect(0, y, pageW, 16, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text('Sistema de gestión de calidad [8.6]', pageW / 2, y + 6, { align: 'center' });
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text('Control de entrega de documentos', pageW / 2, y + 12, { align: 'center' });
  y += 22;

  const linea = (etiqueta: string, valor: string): void => {
    pdf.setTextColor(56, 81, 47);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text(etiqueta, margen, y);
    y += 4;
    pdf.setDrawColor(213, 221, 210);
    pdf.setFillColor(244, 247, 242);
    pdf.roundedRect(margen, y, ancho, 8, 1.5, 1.5, 'FD');
    pdf.setTextColor(50, 50, 93);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    const texto = pdf.splitTextToSize(valor || '—', ancho - 4);
    pdf.text(texto[0] || '—', margen + 2, y + 5.4);
    y += 12;
  };

  linea('Nombre de la empresa', datos.nombreEmpresa);
  linea('Fecha de entrega de documento(s)', datos.fechaEntrega);
  linea('Nombre completo de la persona que entrega', datos.personaEntrega);

  pdf.setTextColor(56, 81, 47);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.text('DOCUMENTO(S) O MATERIAL(ES) ENTREGADOS', margen, y);
  y += 3;
  const colItem = 16;
  pdf.setFillColor(56, 81, 47);
  pdf.rect(margen, y, ancho, 7, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFontSize(8);
  pdf.text('Item', margen + 3, y + 4.8);
  pdf.text('Descripción', margen + colItem + 2, y + 4.8);
  y += 7;

  const itemsRaw = Array.isArray(datos.items) ? datos.items : [];
  const items = itemsRaw.map((item) => String(item || '').trim()).filter((item) => !!item);
  const filas = items.length ? items : ['—'];
  filas.forEach((item, index) => {
    const lineas = pdf.splitTextToSize(item || ' ', ancho - colItem - 4);
    const alto = Math.max(7, lineas.length * 4.2 + 2.4);
    if (y + alto > pageH - 20) {
      pdf.addPage();
      y = 16;
    }
    pdf.setDrawColor(213, 221, 210);
    pdf.rect(margen, y, ancho, alto, 'S');
    pdf.setTextColor(56, 81, 47);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9);
    pdf.text(String(index + 1), margen + colItem / 2, y + 5, { align: 'center' });
    pdf.setTextColor(50, 50, 93);
    pdf.setFont('helvetica', 'normal');
    pdf.text(lineas, margen + colItem + 2, y + 5);
    y += alto;
  });

  y += 6;
  if (y > pageH - 55) {
    pdf.addPage();
    y = 16;
  }
  pdf.setTextColor(56, 81, 47);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(8);
  pdf.text('Observaciones', margen, y);
  y += 3;
  const obs = pdf.splitTextToSize(datos.observaciones || '—', ancho - 4);
  const altoObs = Math.max(16, obs.length * 4.4 + 4);
  pdf.setDrawColor(213, 221, 210);
  pdf.roundedRect(margen, y, ancho, altoObs, 1.5, 1.5, 'S');
  pdf.setTextColor(50, 50, 93);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.text(obs, margen + 2, y + 5);
  y += altoObs + 10;

  if (y > pageH - 48) {
    pdf.addPage();
    y = 20;
  }
  const firmaW = 70;
  const firmaH = 24;
  const firmaX = (pageW - firmaW) / 2;
  if (datos.firmaPng) {
    const src = datos.firmaPng.startsWith('data:')
      ? datos.firmaPng
      : `data:image/png;base64,${datos.firmaPng}`;
    try {
      pdf.addImage(src, 'PNG', firmaX, y, firmaW, firmaH);
    } catch {
      /* sin imagen si el PNG no se puede incrustar */
    }
    y += firmaH + 2;
  } else {
    y += 16;
  }
  pdf.setDrawColor(50, 50, 93);
  pdf.setLineWidth(0.3);
  pdf.line(firmaX, y, firmaX + firmaW, y);
  y += 5;
  pdf.setTextColor(82, 96, 109);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  const nombre = pdf.splitTextToSize(datos.personaRecibe || ' ', firmaW);
  pdf.text(nombre, pageW / 2, y, { align: 'center' });
  y += nombre.length * 3.6 + 3;
  pdf.setFontSize(7.5);
  pdf.text('Nombre y firma de la persona que recibe', pageW / 2, y, { align: 'center' });

  return pdf.output('blob');
}

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Institution, ReportSettings } from '../types';
import { resolveAssetUrl } from './api';

export interface RaporBundleItem {
  student: Record<string, unknown>;
  academicGrades: Array<Record<string, unknown>>;
  pesantrenGrades: Array<Record<string, unknown>>;
  tahfidz?: Record<string, unknown>;
  worship?: Record<string, unknown>;
  character?: Record<string, unknown>;
  language?: Record<string, unknown>;
  discipline?: Record<string, unknown>;
  extracurriculars: Array<Record<string, unknown>>;
  attendance?: Record<string, unknown>;
  homeroomNote?: Record<string, unknown>;
  summary?: Record<string, unknown>;
}

export interface RaporPrintResponse {
  institution: Institution;
  reportSettings: ReportSettings;
  academicYear: { id: number; name: string };
  semester: { id: number; name: string; number: number };
  reports: RaporBundleItem[];
}

async function loadImageAsDataUrl(url: string, opacity = 1): Promise<string | null> {
  if (!url) return null;
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Image load failed'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 300;
    canvas.height = img.naturalHeight || 300;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.globalAlpha = opacity;
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function drawWatermark(doc: jsPDF, watermarkImg: string | null) {
  if (!watermarkImg) return;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const size = 82;
  doc.addImage(watermarkImg, 'PNG', (pageW - size) / 2, (pageH - size) / 2, size, size);
}

function drawKopSurat(
  doc: jsPDF,
  institution: Institution,
  logoImg: string | null
) {
  const pageW = doc.internal.pageSize.getWidth();
  if (logoImg) {
    doc.addImage(logoImg, 'PNG', 14, 10, 20, 20);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(11, 93, 59);
  doc.text((institution.foundation_name || 'YAYASAN PONDOK PESANTREN QUR\'AN ASSALAAM').toUpperCase(), pageW / 2 + 6, 14, { align: 'center' });
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text((institution.name || 'MADRASAH ALIYAH PONDOK PESANTREN QUR\'AN ASSALAAM').toUpperCase(), pageW / 2 + 6, 20, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${institution.address}, Desa ${institution.village}, Kec. ${institution.district}, ${institution.regency}, ${institution.province}`,
    pageW / 2 + 6,
    25,
    { align: 'center' }
  );
  doc.text(`NSM: ${institution.nsm}  |  NSP: ${institution.nsp}  |  NPSN: ${institution.npsn}  |  ${institution.tagline}`, pageW / 2 + 6, 29.5, { align: 'center' });
  doc.setDrawColor(11, 93, 59);
  doc.setLineWidth(0.7);
  doc.line(14, 32.5, pageW - 14, 32.5);
  doc.setLineWidth(0.2);
  doc.line(14, 33.5, pageW - 14, 33.5);
}

export async function generateRaporPdf(
  bundle: RaporPrintResponse,
  mode: 'lengkap' | 'pesantren' | 'tahfidz' = 'lengkap',
  fileNameOverride?: string
): Promise<void> {
  const { institution, reportSettings, academicYear, semester, reports } = bundle;
  if (!reports || reports.length === 0) return;

  const orientation = reportSettings.orientation === 'landscape' ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
  });

  const logoSrc = resolveAssetUrl(institution.logo_url);
  const logoImg = await loadImageAsDataUrl(logoSrc, 1);
  const watermarkImg = reportSettings.show_watermark ? await loadImageAsDataUrl(logoSrc, 0.08) : null;
  const headSigImg = await loadImageAsDataUrl(resolveAssetUrl(institution.headmaster_sig_url, ''), 1);
  const pesSigImg = await loadImageAsDataUrl(resolveAssetUrl(institution.pesantren_sig_url, ''), 1);
  const stampImg = await loadImageAsDataUrl(resolveAssetUrl(institution.stamp_url, ''), 0.85);

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  reports.forEach((rep, repIdx) => {
    if (repIdx > 0) doc.addPage();
    const st = rep.student;

    // -----------------------------------------------------------------------
    // HALAMAN 1: SAMPUL RAPORT
    // -----------------------------------------------------------------------
    drawWatermark(doc, watermarkImg);
    doc.setDrawColor(11, 93, 59);
    doc.setLineWidth(1.2);
    doc.rect(12, 12, pageW - 24, pageH - 24);
    doc.setDrawColor(212, 160, 23);
    doc.setLineWidth(0.4);
    doc.rect(14, 14, pageW - 28, pageH - 28);

    if (logoImg) {
      doc.addImage(logoImg, 'PNG', (pageW - 38) / 2, 34, 38, 38);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(11, 93, 59);
    doc.text('RAPOR DIGITAL PESANTREN', pageW / 2, 86, { align: 'center' });

    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text((institution.name || 'MA-PPQ ASSALAAM').toUpperCase(), pageW / 2, 95, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(180, 130, 10);
    doc.text(`${institution.tagline}  ·  ${institution.slogan}`, pageW / 2, 103, { align: 'center' });

    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${institution.address}, Desa ${institution.village}, Kec. ${institution.district}, ${institution.regency}`,
      pageW / 2,
      111,
      { align: 'center' }
    );

    // Nama Santri Box
    doc.setDrawColor(11, 93, 59);
    doc.setLineWidth(0.5);
    doc.roundedRect(30, 135, pageW - 60, 24, 2, 2);
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text('NAMA PESERTA DIDIK / SANTRI', pageW / 2, 143, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(String(st.full_name || '').toUpperCase(), pageW / 2, 152, { align: 'center' });

    doc.roundedRect(45, 166, pageW - 90, 16, 2, 2);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`NIS: ${st.nis || '-'}   |   NISN: ${st.nisn || '-'}`, pageW / 2, 176, { align: 'center' });

    autoTable(doc, {
      startY: 196,
      margin: { left: 40, right: 40 },
      theme: 'plain',
      styles: { fontSize: 10, cellPadding: 2.5 },
      body: [
        ['Kelas Sekolah', ':', String(st.school_class_name || '-')],
        ['Kelas Pesantren', ':', String(st.pesantren_class_name || '-')],
        ['Semester', ':', `${semester?.name || '-'} (${semester?.number || 1})`],
        ['Tahun Pelajaran', ':', academicYear?.name || '-'],
      ],
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 93, 59);
    doc.text('KEMENTERIAN AGAMA REPUBLIK INDONESIA', pageW / 2, pageH - 30, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`${institution.regency}, ${institution.province}`, pageW / 2, pageH - 24, { align: 'center' });

    // -----------------------------------------------------------------------
    // HALAMAN 2: IDENTITAS SANTRI & LEMBAGA
    // -----------------------------------------------------------------------
    doc.addPage();
    drawWatermark(doc, watermarkImg);
    drawKopSurat(doc, institution, logoImg);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('IDENTITAS PESERTA DIDIK & LEMBAGA', pageW / 2, 42, { align: 'center' });

    autoTable(doc, {
      startY: 48,
      theme: 'grid',
      headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 9 },
      styles: { fontSize: 9, cellPadding: 2.5 },
      head: [['Keterangan Data Santri', 'Isian Data']],
      body: [
        ['Nama Lengkap Santri', String(st.full_name || '-')],
        ['Nomor Induk Santri (NIS) / NISN', `${st.nis || '-'} / ${st.nisn || '-'}`],
        ['NIK', String(st.nik || '-')],
        ['Jenis Kelamin', st.gender === 'P' ? 'Perempuan' : 'Laki-laki'],
        ['Tempat, Tanggal Lahir', `${st.birth_place || '-'}, ${st.birth_date || '-'}`],
        ['Kelas Sekolah / Madrasah', String(st.school_class_name || '-')],
        ['Kelas Kepesantrenan', String(st.pesantren_class_name || '-')],
        ['Tahun Masuk', String(st.entry_year || '-')],
        ['Alamat Santri', String(st.address || '-')],
        ['Nama Orang Tua / Wali', String(st.parent_name || '-')],
        ['Nomor HP Orang Tua / Wali', String(st.parent_phone || '-')],
      ],
    });

    autoTable(doc, {
      startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
      theme: 'grid',
      headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 9 },
      styles: { fontSize: 9, cellPadding: 2.5 },
      head: [['Identitas Madrasah & Pondok Pesantren', 'Keterangan']],
      body: [
        ['Nama Madrasah', institution.name],
        ['Nama Pondok Pesantren', institution.pesantren_name],
        ['NSM / NSP / NPSN', `${institution.nsm} / ${institution.nsp} / ${institution.npsn}`],
        ['Yayasan Penyelenggara', institution.foundation_name],
        ['Kepala Madrasah', `${institution.headmaster_name} (NIP. ${institution.headmaster_nip})`],
        ['Ketua Bidang Pesantren', institution.pesantren_head_name],
        ['Alamat Lembaga', `${institution.address}, ${institution.village}, ${institution.district}, ${institution.regency}`],
      ],
    });

    // -----------------------------------------------------------------------
    // HALAMAN 3: AKADEMIK PESANTREN & TAHFIDZ AL-QUR'AN
    // -----------------------------------------------------------------------
    if (mode === 'lengkap' || mode === 'tahfidz') {
      doc.addPage();
      drawWatermark(doc, watermarkImg);
      drawKopSurat(doc, institution, logoImg);

      let cursorY = 40;
      if (mode === 'lengkap') {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text('A. HASIL PENILAIAN AKADEMIK PESANTREN', 14, cursorY);

        autoTable(doc, {
          startY: cursorY + 3,
          theme: 'grid',
          headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 8.5 },
          styles: { fontSize: 8.5, cellPadding: 2.2 },
          head: [['No', 'Mata Pelajaran', 'KKM', 'Nilai Akhir', 'Predikat', 'Deskripsi Capaian Pembelajaran']],
          body: rep.academicGrades.map((g, i) => [
            i + 1,
            String(g.subject_name || ''),
            String(g.kkm || 75),
            String(g.final_score || 0),
            String(g.predicate || '-'),
            String(g.description || '-'),
          ]),
        });
        cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
      }

      if (reportSettings.show_tahfidz_page || mode === 'tahfidz') {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(15, 23, 42);
        doc.text("B. HASIL PENILAIAN TAHFIDZ AL-QUR'AN", 14, cursorY);

        const th = rep.tahfidz || {};
        autoTable(doc, {
          startY: cursorY + 3,
          theme: 'grid',
          headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 8.5 },
          styles: { fontSize: 8.5, cellPadding: 2.2 },
          head: [['Aspek Capaian Tahfidz', 'Hasil / Keterangan']],
          body: [
            ['Hafalan Awal Semester', `${th.initial_juz ?? 0} Juz`],
            ['Tambahan Hafalan Semester Ini', `${th.added_juz ?? 0} Juz`],
            ['Total Hafalan Akhir Semester', `${th.final_juz ?? 0} Juz (Target: ${th.target_juz ?? 3} Juz)`],
            ['Persentase Pencapaian Target', `${th.achievement_pct ?? 0}%`],
            ['Tasmi / Semaan Capaian', String(th.tasmi_semaan || '-')],
            ['Surat Pilihan / Tajwid / Yanbu\'a', `${th.chosen_surah_score ?? 0} / ${th.tajwid_score ?? 0} / ${th.yanbua_score ?? 0}`],
            ['Nilai Akhir Tahfidz', String(th.final_score ?? 0)],
            ['Catatan Pembimbing Tahfidz', String(th.supervisor_note || '-')],
          ],
        });

        // Vector Bar Chart: Perkembangan Hafalan Santri
        const chartTop = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
        let hist: Array<{ bulan: string; juz: number }> = [];
        try {
          hist = th.history_json ? JSON.parse(String(th.history_json)) : [];
        } catch {
          hist = [];
        }
        if (hist.length > 0 && chartTop + 48 < pageH - 18) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(9.5);
          doc.text('Grafik Perkembangan Hafalan Santri (Juz)', 14, chartTop);
          const boxX = 14;
          const boxY = chartTop + 3;
          const boxW = pageW - 28;
          const boxH = 38;
          doc.setDrawColor(203, 213, 225);
          doc.rect(boxX, boxY, boxW, boxH);

          const maxJuz = Math.max(1, ...hist.map((h) => Number(h.juz) || 0), Number(th.target_juz) || 3);
          const barW = Math.min(18, (boxW - 24) / hist.length - 6);
          hist.forEach((h, idx) => {
            const x = boxX + 14 + idx * ((boxW - 24) / hist.length);
            const hRatio = Math.min(1, (Number(h.juz) || 0) / maxJuz);
            const barH = Math.max(2, hRatio * (boxH - 14));
            const y = boxY + boxH - 8 - barH;
            doc.setFillColor(11, 93, 59);
            doc.rect(x, y, barW, barH, 'F');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            doc.setTextColor(15, 23, 42);
            doc.text(String(h.juz), x + barW / 2, y - 1.5, { align: 'center' });
            doc.text(String(h.bulan), x + barW / 2, boxY + boxH - 2.5, { align: 'center' });
          });
        }
      }
    }

    // -----------------------------------------------------------------------
    // HALAMAN 4: HASIL PENILAIAN KEPESANTRENAN (KELAS 10/11/12)
    // -----------------------------------------------------------------------
    if ((mode === 'lengkap' || mode === 'pesantren') && reportSettings.show_pesantren_page) {
      doc.addPage();
      drawWatermark(doc, watermarkImg);
      drawKopSurat(doc, institution, logoImg);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(`C. HASIL PENILAIAN KEPESANTRENAN (KELAS ${st.grade_level || 10})`, 14, 40);

      autoTable(doc, {
        startY: 44,
        theme: 'grid',
        headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 8 },
        styles: { fontSize: 7.8, cellPadding: 1.8 },
        head: [['No', 'Bidang', 'Materi / Kitab', 'Nilai', 'Predikat', 'Deskripsi Capaian']],
        body: rep.pesantrenGrades.map((pg, idx) => [
          idx + 1,
          String(pg.category || ''),
          String(pg.subject_name || ''),
          String(pg.score || 0),
          String(pg.predicate || '-'),
          String(pg.description || '-'),
        ]),
      });
    }

    // -----------------------------------------------------------------------
    // HALAMAN 5: IBADAH, AKHLAK, BAHASA & KEDISIPLINAN ASRAMA
    // -----------------------------------------------------------------------
    if (mode === 'lengkap' || mode === 'pesantren') {
      doc.addPage();
      drawWatermark(doc, watermarkImg);
      drawKopSurat(doc, institution, logoImg);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text('D. PENILAIAN IBADAH, AKHLAK, BAHASA & KEDISIPLINAN ASRAMA', 14, 40);

      const w = rep.worship || {};
      const c = rep.character || {};
      const lang = rep.language || {};
      const disc = rep.discipline || {};

      autoTable(doc, {
        startY: 44,
        theme: 'grid',
        headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 8.5 },
        styles: { fontSize: 8.5, cellPadding: 2.5 },
        head: [['Aspek Pembinaan Santri', 'Skor / Nilai', 'Predikat', 'Deskripsi Perkembangan']],
        body: [
          [
            '1. Sikap Spiritual & Ibadah Harian',
            `${w.average_score ?? '-'} / 4`,
            String(w.predicate || '-'),
            String(w.description || '-'),
          ],
          [
            '2. Adab (Akhlakul Karimah)',
            `${c.average_score ?? '-'} / 4`,
            String(c.predicate || '-'),
            String(c.description || '-'),
          ],
          [
            '3. Bahasa Arab (Lughoh, Mufradat & Komunikasi)',
            String(lang.final_score ?? '-'),
            String(lang.predicate || '-'),
            String(lang.description || '-'),
          ],
          [
            '4. Kedisiplinan, Peduli Lingkungan & Sikap Sosial Asrama',
            `${disc.average_score ?? '-'} / 4`,
            String(disc.predicate || '-'),
            String(disc.supervisor_note || '-'),
          ],
        ],
      });
    }

    // -----------------------------------------------------------------------
    // HALAMAN 6: EKSTRA, KEHADIRAN, CATATAN WALI & LEMBAR PENGESAHAN
    // -----------------------------------------------------------------------
    doc.addPage();
    drawWatermark(doc, watermarkImg);
    drawKopSurat(doc, institution, logoImg);

    let y6 = 40;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text('E. KEGIATAN EKSTRAKURIKULER', 14, y6);

    autoTable(doc, {
      startY: y6 + 2.5,
      theme: 'grid',
      headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 8.5 },
      styles: { fontSize: 8.5, cellPadding: 2 },
      head: [['No', 'Nama Kegiatan Ekstrakurikuler', 'Nilai', 'Predikat', 'Deskripsi']],
      body:
        rep.extracurriculars.length > 0
          ? rep.extracurriculars.map((ex, i) => [
              i + 1,
              String(ex.activity_name || ''),
              String(ex.score || 0),
              String(ex.predicate || '-'),
              String(ex.description || '-'),
            ])
          : [['1', 'Muhadharah', '-', '-', 'Belum dinilai']],
    });

    y6 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
    doc.setFont('helvetica', 'bold');
    doc.text('F. REKAPITULASI KEHADIRAN', 14, y6);
    const att = rep.attendance || {};
    autoTable(doc, {
      startY: y6 + 2.5,
      theme: 'grid',
      headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 8.5 },
      styles: { fontSize: 8.5, cellPadding: 2 },
      head: [['Sakit (Hari)', 'Izin (Hari)', 'Tanpa Keterangan (Hari)']],
      body: [[String(att.sick ?? 0), String(att.permission ?? 0), String(att.absent ?? 0)]],
    });

    y6 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
    if (reportSettings.show_homeroom_page) {
      const hn = rep.homeroomNote || {};
      const sum = rep.summary || {};
      doc.setFont('helvetica', 'bold');
      doc.text('G. CATATAN WALI KELAS & KEPUTUSAN', 14, y6);
      autoTable(doc, {
        startY: y6 + 2.5,
        theme: 'grid',
        headStyles: { fillColor: [11, 93, 59], textColor: 255, fontSize: 8.5 },
        styles: { fontSize: 8.5, cellPadding: 2.2 },
        body: [
          ['Catatan Wali Kelas', String(hn.homeroom_note || '-')],
          ['Catatan Perkembangan Santri', String(hn.development_note || '-')],
          [
            'Peringkat & Rata-Rata',
            reportSettings.show_rank
              ? `Rata-rata: ${sum.overall_average ?? 0}  |  Peringkat Kelas: ${sum.class_rank ?? '-'}`
              : `Rata-rata Keseluruhan: ${sum.overall_average ?? 0}`,
          ],
          ['Keputusan Kelas / Semester', String(hn.promotion_decision || 'Naik / Lanjut ke Semester Berikutnya')],
        ],
      });
      y6 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
    }

    // Lembar Pengesahan
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`${reportSettings.report_city || institution.regency}, ${reportSettings.report_date}`, pageW - 60, y6);
    y6 += 6;

    const col1X = 20;
    const col2X = pageW - 65;

    if (reportSettings.show_parent_sig) {
      doc.text('Mengetahui,', col1X, y6);
      doc.text('Orang Tua / Wali Santri', col1X, y6 + 4.5);
      doc.text('( ........................................ )', col1X, y6 + 24);
    }

    doc.text('Wali Kelas,', col2X, y6);
    doc.setFont('helvetica', 'bold');
    doc.text(String(st.homeroom_teacher_name || 'Wali Kelas'), col2X, y6 + 24);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`NIP/NIK. ${st.homeroom_teacher_nip || '-'}`, col2X, y6 + 28);

    const row2Y = y6 + 38;
    doc.setFontSize(9);
    if (reportSettings.show_pesantren_sig) {
      doc.text('Ketua Bidang Pesantren,', col1X, row2Y);
      if (pesSigImg) doc.addImage(pesSigImg, 'PNG', col1X, row2Y + 2, 28, 14);
      doc.setFont('helvetica', 'bold');
      doc.text(institution.pesantren_head_name || '-', col1X, row2Y + 22);
      doc.setFont('helvetica', 'normal');
    }

    if (reportSettings.show_headmaster_sig) {
      doc.text('Kepala Madrasah,', col2X, row2Y);
      if (stampImg) doc.addImage(stampImg, 'PNG', col2X - 12, row2Y + 2, 20, 20);
      if (headSigImg) doc.addImage(headSigImg, 'PNG', col2X + 4, row2Y + 2, 28, 14);
      doc.setFont('helvetica', 'bold');
      doc.text(institution.headmaster_name || '-', col2X, row2Y + 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.text(`NIP. ${institution.headmaster_nip || '-'}`, col2X, row2Y + 26);
    }
  });

  // Page numbers on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Rapor Digital Pesantren MA-PPQ Assalaam · TA ${academicYear?.name || ''} · Semester ${semester?.name || ''}`,
      14,
      pageH - 7
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageW - 14, pageH - 7, { align: 'right' });
  }

  const defaultFile =
    reports.length === 1
      ? `Rapor_${String(reports[0].student.full_name).replace(/\s+/g, '_')}_${mode}.pdf`
      : `Rapor_Kelas_${mode}_${academicYear?.name?.replace('/', '-') || '2026'}.pdf`;

  doc.save(fileNameOverride || defaultFile);
}

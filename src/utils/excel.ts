import * as XLSX from 'xlsx';

export function exportRowsToExcel(rows: Array<Record<string, unknown>>, sheetName: string, fileName: string): void {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`);
}

export function downloadOfficialTemplate(
  type:
    | 'santri'
    | 'guru'
    | 'kelas'
    | 'mapel'
    | 'tugas'
    | 'nilai_akademik'
    | 'nilai_pesantren'
    | 'nilai_tahfidz'
    | 'nilai_akhlak'
    | 'nilai_ekstra'
): void {
  const templates: Record<string, { sheet: string; file: string; rows: Array<Record<string, unknown>> }> = {
    santri: {
      sheet: 'Template_Santri',
      file: 'Template_Resmi_Data_Santri_MAPQ_Assalaam.xlsx',
      rows: [
        {
          NIS: '261099',
          NISN: '0094129099',
          NIK: '3204281203090099',
          'Nama Lengkap': 'Contoh Santri Assalaam',
          'L/P': 'L',
          'Tempat Lahir': 'Bandung',
          'Tanggal Lahir': '2009-05-10',
          'Nama Orang Tua': 'H. Sulaiman',
          'HP Orang Tua': '081220001122',
          Alamat: 'Desa Pinggirsari Arjasari',
          'Kelas Sekolah': 'X-A',
          'Kelas Pesantren': 'Kelas Kitab Ula',
          'Tahun Masuk': 2026,
          Status: 'Aktif',
        },
      ],
    },
    guru: {
      sheet: 'Template_Guru',
      file: 'Template_Resmi_Data_Guru_MAPQ_Assalaam.xlsx',
      rows: [
        {
          'NIK/NIP': '198804122015011001',
          'Nama Lengkap': 'Ust. Abdullah Hakim, S.Pd.I.',
          'L/P': 'L',
          Pendidikan: 'S1',
          'Mata Pelajaran': 'Kitab, Keasalaman',
          'Bidang Tugas': 'Guru Mapel',
        },
      ],
    },
    kelas: {
      sheet: 'Template_Kelas',
      file: 'Template_Resmi_Data_Kelas.xlsx',
      rows: [{ Tipe: 'sekolah', 'Nama Kelas': 'X-C', Tingkat: 10, 'Wali Kelas': 'Ust. Muhammad Ridwan, S.Pd.I.' }],
    },
    mapel: {
      sheet: 'Template_Mapel',
      file: 'Template_Resmi_Mata_Pelajaran.xlsx',
      rows: [{ Kode: 'FQH-05', 'Nama Mapel': 'Fiqih Ibadah', Kategori: 'Akademik Pesantren', KKM: 75, Target: 85 }],
    },
    tugas: {
      sheet: 'Template_Tugas_Mengajar',
      file: 'Template_Resmi_Tugas_Mengajar.xlsx',
      rows: [{ 'Nama Guru': 'Ust. Ahmad Syafii, Lc.', 'Mata Pelajaran': 'Kitab', 'Kelas Sekolah': 'XI-A', 'Kelas Pesantren': 'Kelas Kitab Wustho' }],
    },
    nilai_akademik: {
      sheet: 'Template_Nilai_Akademik',
      file: 'Template_Resmi_Nilai_Akademik.xlsx',
      rows: [{ NIS: '261001', 'Mata Pelajaran': 'Keasalaman', Nilai: 88 }],
    },
    nilai_pesantren: {
      sheet: 'Template_Nilai_Kepesantrenan',
      file: 'Template_Resmi_Nilai_Kepesantrenan.xlsx',
      rows: [{ NIS: '261001', 'Materi Kepesantrenan': 'SHOLAT', Nilai: 90 }],
    },
    nilai_tahfidz: {
      sheet: 'Template_Nilai_Tahfidz',
      file: 'Template_Resmi_Nilai_Tahfidz.xlsx',
      rows: [{ NIS: '261001', 'Juz Awal': 1, 'Tambahan Juz': 2, 'Target Juz': 3, 'Tasmi Semaan': 'Lulus Semaan Juz 30', Nilai: 92 }],
    },
    nilai_akhlak: {
      sheet: 'Template_Nilai_Akhlak',
      file: 'Template_Resmi_Nilai_Akhlak.xlsx',
      rows: [{ NIS: '261001', 'Skala Ibadah (1-4)': 4, 'Skala Adab (1-4)': 4 }],
    },
    nilai_ekstra: {
      sheet: 'Template_Nilai_Ekstra',
      file: 'Template_Resmi_Nilai_Ekstrakurikuler.xlsx',
      rows: [{ NIS: '261001', Ekstrakurikuler: 'Muhadharah', Nilai: 89 }],
    },
  };

  const tpl = templates[type];
  exportRowsToExcel(tpl.rows, tpl.sheet, tpl.file);
}

export async function parseExcelFile(file: File): Promise<Array<Record<string, unknown>>> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheet = wb.SheetNames[0];
  if (!firstSheet) return [];
  const ws = wb.Sheets[firstSheet];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
}

export interface UnifiedClassTemplatePayload {
  schoolClass: { id: number; name: string; grade_level: number };
  academicYear?: { id: number; name: string };
  semester?: { id: number; name: string };
  students: Array<{ id: number; nis: string; nisn: string; full_name: string }>;
  subjects: Array<{ id: number; code: string; name: string; category: string }>;
  pesantrenSubjects: Array<{ id: number; grade_level: number; category: string; name: string }>;
  extracurriculars: Array<{ id: number; name: string; mandatory_all: number }>;
  existing: {
    grades: Array<{ student_id: number; subject_id: number; daily_score: number; exam_score: number }>;
    pesantrenGrades: Array<{ student_id: number; pesantren_subject_id: number; score: number }>;
    tahfidzRecords: Array<{
      student_id: number;
      initial_juz: number;
      added_juz: number;
      target_juz: number;
      tasmi_semaan: string;
      chosen_surah_score: number;
      tajwid_score: number;
      yanbua_score: number;
      final_score: number;
      supervisor_note: string;
    }>;
    extraScores: Array<{ student_id: number; extracurricular_id: number; score: number }>;
    worshipRows: Array<{ student_id: number; average_score: number }>;
    characterRows: Array<{ student_id: number; average_score: number }>;
    languageRows: Array<{ student_id: number; mufradat_score: number; daily_comm_score: number }>;
    disciplineRows: Array<{ student_id: number; average_score: number }>;
    attendanceRows: Array<{ student_id: number; sick: number; permission: number; absent: number }>;
    homeroomNotes: Array<{
      student_id: number;
      homeroom_note: string;
      development_note: string;
      promotion_decision: string;
    }>;
  };
}

export function exportUnifiedClassTemplate(payload: UnifiedClassTemplatePayload): void {
  const { schoolClass, academicYear, semester, students, subjects, pesantrenSubjects, extracurriculars, existing } = payload;

  const gradeMap = new Map(existing.grades.map((g) => [`${g.student_id}:${g.subject_id}`, g]));
  const pesMap = new Map(existing.pesantrenGrades.map((g) => [`${g.student_id}:${g.pesantren_subject_id}`, g]));
  const tahfidzMap = new Map(existing.tahfidzRecords.map((t) => [t.student_id, t]));
  const extraMap = new Map(existing.extraScores.map((e) => [`${e.student_id}:${e.extracurricular_id}`, e]));
  const worshipMap = new Map(existing.worshipRows.map((w) => [w.student_id, w]));
  const charMap = new Map(existing.characterRows.map((c) => [c.student_id, c]));
  const langMap = new Map(existing.languageRows.map((l) => [l.student_id, l]));
  const discMap = new Map(existing.disciplineRows.map((d) => [d.student_id, d]));
  const attMap = new Map(existing.attendanceRows.map((a) => [a.student_id, a]));
  const waliMap = new Map(existing.homeroomNotes.map((h) => [h.student_id, h]));

  // Sheet 1: Akademik Pesantren
  const akademikRows = students.map((st) => {
    const row: Record<string, unknown> = {
      NIS: st.nis,
      'Nama Santri': st.full_name,
      'Kelas Sekolah': schoolClass.name,
    };
    subjects.forEach((subj) => {
      const g = gradeMap.get(`${st.id}:${subj.id}`);
      row[`${subj.name} - Harian`] = g ? g.daily_score : '';
      row[`${subj.name} - Ujian`] = g ? g.exam_score : '';
    });
    return row;
  });

  // Sheet 2: Kepesantrenan Kelas (10/11/12)
  const pesantrenRows = students.map((st) => {
    const row: Record<string, unknown> = {
      NIS: st.nis,
      'Nama Santri': st.full_name,
      'Kelas Sekolah': schoolClass.name,
    };
    pesantrenSubjects.forEach((ps) => {
      const pg = pesMap.get(`${st.id}:${ps.id}`);
      row[`[${ps.category}] ${ps.name}`] = pg ? pg.score : '';
    });
    return row;
  });

  // Sheet 3: Tahfidz Al-Quran
  const tahfidzRows = students.map((st) => {
    const th = tahfidzMap.get(st.id);
    return {
      NIS: st.nis,
      'Nama Santri': st.full_name,
      'Kelas Sekolah': schoolClass.name,
      'Juz Awal': th ? th.initial_juz : '',
      'Tambahan Juz': th ? th.added_juz : '',
      'Target Juz': th ? th.target_juz : 3,
      'Tasmi / Semaan': th ? th.tasmi_semaan : '',
      'Nilai Surat Pilihan': th ? th.chosen_surah_score : '',
      'Nilai Tajwid': th ? th.tajwid_score : '',
      'Nilai Yanbua': th ? th.yanbua_score : '',
      'Nilai Akhir Tahfidz': th ? th.final_score : '',
      'Catatan Pembimbing': th ? th.supervisor_note : '',
    };
  });

  // Sheet 4: Ekstrakurikuler
  const ekstraRows = students.map((st) => {
    const row: Record<string, unknown> = {
      NIS: st.nis,
      'Nama Santri': st.full_name,
      'Kelas Sekolah': schoolClass.name,
    };
    extracurriculars.forEach((ex) => {
      const es = extraMap.get(`${st.id}:${ex.id}`);
      row[ex.name] = es ? es.score : '';
    });
    return row;
  });

  // Sheet 5: Ibadah, Akhlak, Bahasa, Asrama, Kehadiran & Catatan Wali
  const pembinaanRows = students.map((st) => {
    const w = worshipMap.get(st.id);
    const c = charMap.get(st.id);
    const l = langMap.get(st.id);
    const d = discMap.get(st.id);
    const a = attMap.get(st.id);
    const h = waliMap.get(st.id);
    return {
      NIS: st.nis,
      'Nama Santri': st.full_name,
      'Kelas Sekolah': schoolClass.name,
      'Skor Ibadah (1-4)': w ? w.average_score : '',
      'Skor Adab/Akhlak (1-4)': c ? c.average_score : '',
      'Nilai Mufradat Bahasa': l ? l.mufradat_score : '',
      'Nilai Komunikasi Bahasa': l ? l.daily_comm_score : '',
      'Skor Asrama & Disiplin (1-4)': d ? d.average_score : '',
      Sakit: a ? a.sick : '',
      Izin: a ? a.permission : '',
      'Tanpa Keterangan': a ? a.absent : '',
      'Catatan Wali Kelas': h ? h.homeroom_note : '',
      'Catatan Perkembangan': h ? h.development_note : '',
      'Keputusan Naik/Lanjut': h ? h.promotion_decision : '',
    };
  });

  // Sheet 6: Petunjuk Pengisian
  const guideRows = [
    { Bagian: 'Identitas Template', Keterangan: `Kelas Sekolah ${schoolClass.name} (Tingkat ${schoolClass.grade_level}) · TA ${academicYear?.name || '-'} · Semester ${semester?.name || '-'}` },
    { Bagian: 'Aturan Penting', Keterangan: 'Jangan mengubah kolom NIS atau Kelas Sekolah agar sistem dapat membaca dan mengisi nilai santri secara otomatis sesuai kelas.' },
    { Bagian: 'Sheet Akademik_Pesantren', Keterangan: 'Isi nilai Harian dan Ujian skala 0-100. Jika dikosongkan, sistem tidak akan menimpa nilai lama.' },
    { Bagian: `Sheet Kepesantrenan_Kls_${schoolClass.grade_level}`, Keterangan: 'Isi nilai tiap materi Keasalaman, Tahfidz, Kitab, dan Lughoh skala 0-100 sesuai kurikulum kelas.' },
    { Bagian: 'Sheet Tahfidz_AlQuran', Keterangan: 'Isi Juz Awal, Tambahan Juz, Target Juz, dan skor penilaian (0-100). Persentase & nilai akhir dihitung otomatis bila dikosongkan.' },
    { Bagian: 'Sheet Ekstrakurikuler', Keterangan: 'Isi nilai kegiatan ekstrakurikuler (Muhadharah, Seni dan Budaya, dll) skala 0-100. Predikat & deskripsi dibuat otomatis.' },
    { Bagian: 'Sheet Pembinaan_Absen_Wali', Keterangan: 'Skor Ibadah, Adab, Asrama menggunakan skala 1-4; Bahasa menggunakan skala 0-100; Sakit/Izin/Tanpa Keterangan menggunakan angka hari.' },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(akademikRows), 'Akademik_Pesantren');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pesantrenRows), `Kepesantrenan_Kls_${schoolClass.grade_level}`);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(tahfidzRows), 'Tahfidz_AlQuran');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ekstraRows), 'Ekstrakurikuler');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pembinaanRows), 'Pembinaan_Absen_Wali');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(guideRows), 'Petunjuk_Pengisian');

  const safeClass = schoolClass.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeYear = (academicYear?.name || 'TA').replace(/[^a-zA-Z0-9_-]+/g, '-');
  XLSX.writeFile(wb, `Template_Penilaian_Terpadu_${safeClass}_${safeYear}.xlsx`);
}

export async function parseMultiSheetExcelFile(file: File): Promise<{
  akademik: Array<Record<string, unknown>>;
  kepesantrenan: Array<Record<string, unknown>>;
  tahfidz: Array<Record<string, unknown>>;
  ekstra: Array<Record<string, unknown>>;
  pembinaan: Array<Record<string, unknown>>;
  detectedSheets: string[];
}> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const result = {
    akademik: [] as Array<Record<string, unknown>>,
    kepesantrenan: [] as Array<Record<string, unknown>>,
    tahfidz: [] as Array<Record<string, unknown>>,
    ekstra: [] as Array<Record<string, unknown>>,
    pembinaan: [] as Array<Record<string, unknown>>,
    detectedSheets: wb.SheetNames,
  };

  for (const name of wb.SheetNames) {
    const lower = name.toLowerCase();
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[name], { defval: '' });
    if (lower.includes('akademik')) result.akademik = rows;
    else if (lower.includes('kepesantrenan')) result.kepesantrenan = rows;
    else if (lower.includes('tahfidz')) result.tahfidz = rows;
    else if (lower.includes('ekstra')) result.ekstra = rows;
    else if (lower.includes('pembinaan') || lower.includes('ibadah') || lower.includes('absen')) result.pembinaan = rows;
  }

  return result;
}


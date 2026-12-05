import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { hashPassword } from './auth.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const DB_FILE_PATH = path.join(DATA_DIR, 'raport_assalaam.db');

export function createDatabase(): Database.Database {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new Database(DB_FILE_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  initializeSchema(db);
  seedDatabaseIfEmpty(db);
  return db;
}

export function initializeSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS permissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      module TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role_permissions (
      role_id INTEGER NOT NULL,
      permission_id INTEGER NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS institutions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      pesantren_name TEXT NOT NULL,
      nsm TEXT NOT NULL DEFAULT '',
      nsp TEXT NOT NULL DEFAULT '',
      npsn TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      village TEXT NOT NULL DEFAULT '',
      district TEXT NOT NULL DEFAULT '',
      regency TEXT NOT NULL DEFAULT '',
      province TEXT NOT NULL DEFAULT '',
      headmaster_name TEXT NOT NULL DEFAULT '',
      headmaster_nip TEXT NOT NULL DEFAULT '',
      pesantren_head_name TEXT NOT NULL DEFAULT '',
      foundation_name TEXT NOT NULL DEFAULT '',
      vision TEXT NOT NULL DEFAULT '',
      mission TEXT NOT NULL DEFAULT '',
      tagline TEXT NOT NULL DEFAULT '',
      slogan TEXT NOT NULL DEFAULT '',
      logo_url TEXT NOT NULL DEFAULT '',
      headmaster_sig_url TEXT NOT NULL DEFAULT '',
      pesantren_sig_url TEXT NOT NULL DEFAULT '',
      stamp_url TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS academic_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      is_active INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS semesters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      number INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nik_nip TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT 'L',
      education TEXT NOT NULL DEFAULT 'S1',
      subjects_taught TEXT NOT NULL DEFAULT '',
      task_field TEXT NOT NULL DEFAULT 'Guru Mapel',
      is_active INTEGER NOT NULL DEFAULT 1,
      photo_url TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK(type IN ('sekolah', 'pesantren')),
      name TEXT NOT NULL,
      grade_level INTEGER NOT NULL DEFAULT 10,
      homeroom_teacher_id INTEGER,
      academic_year_id INTEGER,
      FOREIGN KEY (homeroom_teacher_id) REFERENCES teachers(id) ON DELETE SET NULL,
      FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nis TEXT NOT NULL UNIQUE,
      nisn TEXT NOT NULL UNIQUE,
      nik TEXT NOT NULL DEFAULT '',
      full_name TEXT NOT NULL,
      gender TEXT NOT NULL DEFAULT 'L',
      birth_place TEXT NOT NULL DEFAULT '',
      birth_date TEXT NOT NULL DEFAULT '',
      parent_name TEXT NOT NULL DEFAULT '',
      parent_phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      school_class_id INTEGER,
      pesantren_class_id INTEGER,
      entry_year INTEGER NOT NULL DEFAULT 2026,
      status TEXT NOT NULL DEFAULT 'Aktif' CHECK(status IN ('Aktif', 'Mutasi', 'Alumni')),
      photo_url TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (school_class_id) REFERENCES classes(id) ON DELETE SET NULL,
      FOREIGN KEY (pesantren_class_id) REFERENCES classes(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT,
      full_name TEXT NOT NULL,
      password_hash TEXT,
      role_id INTEGER NOT NULL,
      teacher_id INTEGER,
      student_id INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      avatar_url TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (role_id) REFERENCES roles(id),
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE SET NULL,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS user_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Akademik Pesantren',
      group_name TEXT NOT NULL DEFAULT 'Kelompok A',
      grade_level INTEGER NOT NULL DEFAULT 0,
      kkm REAL NOT NULL DEFAULT 75,
      target_score REAL NOT NULL DEFAULT 85,
      weight_daily REAL NOT NULL DEFAULT 40,
      weight_exam REAL NOT NULL DEFAULT 60
    );

    CREATE TABLE IF NOT EXISTS pesantren_subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade_level INTEGER NOT NULL CHECK(grade_level IN (10, 11, 12)),
      category TEXT NOT NULL CHECK(category IN ('KEASALAMAN', 'TAHFIDZ', 'KITAB', 'KITAB UMUM', 'LUGHOH')),
      name TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 1,
      kkm REAL NOT NULL DEFAULT 75
    );

    CREATE TABLE IF NOT EXISTS teacher_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      subject_id INTEGER,
      pesantren_subject_id INTEGER,
      school_class_id INTEGER,
      pesantren_class_id INTEGER,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Belum Mengisi' CHECK(status IN ('Belum Mengisi', 'Dalam Proses', 'Selesai', 'Terkunci')),
      last_updated_at TEXT NOT NULL DEFAULT '',
      reminder_note TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
      FOREIGN KEY (pesantren_subject_id) REFERENCES pesantren_subjects(id) ON DELETE CASCADE,
      FOREIGN KEY (school_class_id) REFERENCES classes(id) ON DELETE SET NULL,
      FOREIGN KEY (pesantren_class_id) REFERENCES classes(id) ON DELETE SET NULL,
      FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
      FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      subject_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      teacher_id INTEGER,
      daily_score REAL NOT NULL DEFAULT 0,
      exam_score REAL NOT NULL DEFAULT 0,
      final_score REAL NOT NULL DEFAULT 0,
      predicate TEXT NOT NULL DEFAULT 'D',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'submitted', 'locked')),
      updated_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, subject_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
      FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
      FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS grade_components (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade_id INTEGER NOT NULL,
      component_name TEXT NOT NULL,
      weight REAL NOT NULL DEFAULT 50,
      score REAL NOT NULL DEFAULT 0,
      FOREIGN KEY (grade_id) REFERENCES grades(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS pesantren_grades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      pesantren_subject_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      teacher_id INTEGER,
      score REAL NOT NULL DEFAULT 0,
      predicate TEXT NOT NULL DEFAULT 'D',
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'submitted', 'locked')),
      updated_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, pesantren_subject_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (pesantren_subject_id) REFERENCES pesantren_subjects(id) ON DELETE CASCADE,
      FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
      FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
      FOREIGN KEY (teacher_id) REFERENCES teachers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS tahfidz_targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      grade_level INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      target_juz REAL NOT NULL DEFAULT 2,
      notes TEXT NOT NULL DEFAULT '',
      UNIQUE(grade_level, academic_year_id, semester_id),
      FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
      FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tahfidz_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      initial_juz REAL NOT NULL DEFAULT 0,
      added_juz REAL NOT NULL DEFAULT 0,
      final_juz REAL NOT NULL DEFAULT 0,
      target_juz REAL NOT NULL DEFAULT 2,
      achievement_pct REAL NOT NULL DEFAULT 0,
      tasmi_semaan TEXT NOT NULL DEFAULT '',
      chosen_surah_score REAL NOT NULL DEFAULT 0,
      tajwid_score REAL NOT NULL DEFAULT 0,
      yanbua_score REAL NOT NULL DEFAULT 0,
      final_score REAL NOT NULL DEFAULT 0,
      supervisor_note TEXT NOT NULL DEFAULT '',
      history_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
      FOREIGN KEY (academic_year_id) REFERENCES academic_years(id) ON DELETE CASCADE,
      FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS worship_assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      scores_json TEXT NOT NULL DEFAULT '{}',
      average_score REAL NOT NULL DEFAULT 0,
      predicate TEXT NOT NULL DEFAULT 'Baik',
      description TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS character_assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      scores_json TEXT NOT NULL DEFAULT '{}',
      average_score REAL NOT NULL DEFAULT 0,
      predicate TEXT NOT NULL DEFAULT 'Baik',
      description TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS language_assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      lughoh_avg_score REAL NOT NULL DEFAULT 0,
      mufradat_score REAL NOT NULL DEFAULT 0,
      daily_comm_score REAL NOT NULL DEFAULT 0,
      final_score REAL NOT NULL DEFAULT 0,
      predicate TEXT NOT NULL DEFAULT 'B',
      description TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS discipline_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      discipline_json TEXT NOT NULL DEFAULT '{}',
      environment_json TEXT NOT NULL DEFAULT '{}',
      social_json TEXT NOT NULL DEFAULT '{}',
      average_score REAL NOT NULL DEFAULT 0,
      predicate TEXT NOT NULL DEFAULT 'Baik',
      supervisor_note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS extracurriculars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      mandatory_all INTEGER NOT NULL DEFAULT 1,
      instructor_id INTEGER,
      schedule TEXT NOT NULL DEFAULT 'Sabtu, 15:30 WIB',
      FOREIGN KEY (instructor_id) REFERENCES teachers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS extracurricular_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      extracurricular_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      score REAL NOT NULL DEFAULT 0,
      predicate TEXT NOT NULL DEFAULT 'B',
      description TEXT NOT NULL DEFAULT '',
      UNIQUE(extracurricular_id, student_id, academic_year_id, semester_id),
      FOREIGN KEY (extracurricular_id) REFERENCES extracurriculars(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cocurriculars (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      goal TEXT NOT NULL DEFAULT '',
      instructor_id INTEGER,
      school_class_id INTEGER,
      pesantren_class_id INTEGER,
      schedule TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (instructor_id) REFERENCES teachers(id) ON DELETE SET NULL,
      FOREIGN KEY (school_class_id) REFERENCES classes(id) ON DELETE SET NULL,
      FOREIGN KEY (pesantren_class_id) REFERENCES classes(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS cocurricular_scores (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cocurricular_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      score REAL NOT NULL DEFAULT 0,
      predicate TEXT NOT NULL DEFAULT 'B',
      description TEXT NOT NULL DEFAULT '',
      UNIQUE(cocurricular_id, student_id, academic_year_id, semester_id),
      FOREIGN KEY (cocurricular_id) REFERENCES cocurriculars(id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      sick INTEGER NOT NULL DEFAULT 0,
      permission INTEGER NOT NULL DEFAULT 0,
      absent INTEGER NOT NULL DEFAULT 0,
      UNIQUE(student_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS homeroom_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      homeroom_note TEXT NOT NULL DEFAULT '',
      development_note TEXT NOT NULL DEFAULT '',
      promotion_decision TEXT NOT NULL DEFAULT 'Naik Kelas / Lanjut Semester',
      updated_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS report_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      academic_year_id INTEGER NOT NULL,
      semester_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Draft' CHECK(status IN ('Draft', 'Diajukan Guru', 'Diperiksa Wali Kelas', 'Divalidasi Admin', 'Disetujui Kepala', 'Final')),
      locked INTEGER NOT NULL DEFAULT 0,
      average_academic REAL NOT NULL DEFAULT 0,
      average_pesantren REAL NOT NULL DEFAULT 0,
      overall_average REAL NOT NULL DEFAULT 0,
      class_rank INTEGER NOT NULL DEFAULT 0,
      approved_by TEXT NOT NULL DEFAULT '',
      approved_at TEXT NOT NULL DEFAULT '',
      UNIQUE(student_id, academic_year_id, semester_id),
      FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS report_settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paper_size TEXT NOT NULL DEFAULT 'A4',
      orientation TEXT NOT NULL DEFAULT 'portrait',
      show_watermark INTEGER NOT NULL DEFAULT 1,
      show_rank INTEGER NOT NULL DEFAULT 1,
      show_pesantren_page INTEGER NOT NULL DEFAULT 1,
      show_tahfidz_page INTEGER NOT NULL DEFAULT 1,
      show_homeroom_page INTEGER NOT NULL DEFAULT 1,
      show_parent_sig INTEGER NOT NULL DEFAULT 1,
      show_pesantren_sig INTEGER NOT NULL DEFAULT 1,
      show_headmaster_sig INTEGER NOT NULL DEFAULT 1,
      kkm_global REAL NOT NULL DEFAULT 75,
      predikat_a_min REAL NOT NULL DEFAULT 90,
      predikat_b_min REAL NOT NULL DEFAULT 80,
      predikat_c_min REAL NOT NULL DEFAULT 70,
      weight_pesantren REAL NOT NULL DEFAULT 40,
      weight_tahfidz REAL NOT NULL DEFAULT 30,
      weight_akhlak REAL NOT NULL DEFAULT 30,
      report_city TEXT NOT NULL DEFAULT 'Kabupaten Bandung',
      report_date TEXT NOT NULL DEFAULT '20 Desember 2026'
    );

    CREATE TABLE IF NOT EXISTS signatures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      title TEXT NOT NULL,
      signer_name TEXT NOT NULL,
      nip TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS backups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      scope TEXT NOT NULL,
      file_name TEXT NOT NULL,
      record_count INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT '',
      schedule_auto TEXT NOT NULL DEFAULT 'Mingguan',
      payload_json TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      username TEXT NOT NULL DEFAULT '',
      action TEXT NOT NULL,
      module TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL DEFAULT ''
    );
  `);
}

function seedDatabaseIfEmpty(db: Database.Database): void {
  const roleCount = (db.prepare('SELECT COUNT(*) as c FROM roles').get() as { c: number }).c;
  if (roleCount > 0) return;

  const insertTransaction = db.transaction(() => {
    // 1. Roles
    const roleNames = [
      ['Super Admin', 'Akses penuh seluruh sistem, konfigurasi, pengguna, dan backup'],
      ['Kepala Madrasah', 'Pengesahan rapor final, monitoring mutu akademik dan kepesantrenan'],
      ['Pimpinan Pesantren', 'Pengesahan rapor kepesantrenan, tahfidz, dan pembinaan santri'],
      ['Admin Madrasah', 'Pengelolaan master madrasah, siswa, guru, KKM, dan cetak rapor'],
      ['Admin Pesantren', 'Pengelolaan kelas pesantren, kitab, tahfidz, ibadah, dan asrama'],
      ['Guru', 'Pengisian nilai akademik pesantren, materi kepesantrenan, dan kirim nilai'],
      ['Wali Kelas', 'Monitoring kelengkapan nilai kelas, absensi, catatan wali, dan ajukan final'],
      ['Pembimbing', 'Penilaian tahfidz Al-Qur\'an, ibadah, akhlak, bahasa, dan asrama'],
      ['Pembina Ekstrakurikuler', 'Pengisian nilai ekstrakurikuler dan kokurikuler santri'],
      ['Santri', 'Melihat progres tahfidz, rekap nilai, dan cetak rapor pribadi'],
      ['Orang Tua/Wali', 'Memantau capaian belajar, akhlak, kehadiran, dan unduh rapor anak'],
    ];
    const insertRole = db.prepare('INSERT INTO roles (name, description) VALUES (?, ?)');
    for (const [name, desc] of roleNames) insertRole.run(name, desc);

    // Permissions
    const permDefs = [
      ['dashboard.view', 'Lihat Dashboard Analitik', 'Dashboard'],
      ['institution.edit', 'Ubah Profil Madrasah & Pesantren', 'Profil'],
      ['settings.manage', 'Kelola Pengaturan Lembaga, Kelas, Mapel, KKM', 'Pengaturan'],
      ['teachers.manage', 'Kelola Data Guru & Ustadz', 'Guru'],
      ['students.manage', 'Kelola Data Santri, Mutasi, Naik Kelas', 'Siswa'],
      ['grades.input', 'Input & Impor Nilai Akademik/Kepesantrenan', 'Penilaian'],
      ['tahfidz.input', 'Input Nilai & Capaian Tahfidz Al-Qur\'an', 'Tahfidz'],
      ['character.input', 'Input Ibadah, Akhlak, Bahasa & Asrama', 'Pembinaan'],
      ['extra.input', 'Input Ekstrakurikuler & Kokurikuler', 'Ekstra'],
      ['homeroom.manage', 'Kelola Catatan Wali Kelas & Absensi', 'Wali Kelas'],
      ['rapor.print', 'Cetak & Unduh PDF Rapor', 'Rapor'],
      ['rapor.approve', 'Validasi & Finalisasi Rapor', 'Kirim Nilai'],
      ['admin.users', 'Kelola Akun Pengguna & Hak Akses', 'Administrasi'],
      ['admin.backup', 'Backup & Restore Database', 'Administrasi'],
    ];
    const insertPerm = db.prepare('INSERT INTO permissions (code, label, module) VALUES (?, ?, ?)');
    for (const [c, l, m] of permDefs) insertPerm.run(c, l, m);

    const roleRows = db.prepare('SELECT id, name FROM roles').all() as { id: number; name: string }[];
    const permRows = db.prepare('SELECT id, code FROM permissions').all() as { id: number; code: string }[];
    const permMap = new Map(permRows.map((p) => [p.code, p.id]));
    const insertRP = db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)');

    const rolePermGrant: Record<string, string[]> = {
      'Super Admin': permRows.map((p) => p.code),
      'Kepala Madrasah': ['dashboard.view', 'institution.edit', 'rapor.print', 'rapor.approve'],
      'Pimpinan Pesantren': ['dashboard.view', 'institution.edit', 'tahfidz.input', 'character.input', 'rapor.print', 'rapor.approve'],
      'Admin Madrasah': ['dashboard.view', 'institution.edit', 'settings.manage', 'teachers.manage', 'students.manage', 'rapor.print', 'rapor.approve'],
      'Admin Pesantren': ['dashboard.view', 'institution.edit', 'settings.manage', 'teachers.manage', 'students.manage', 'grades.input', 'tahfidz.input', 'character.input', 'rapor.print'],
      'Guru': ['dashboard.view', 'grades.input', 'tahfidz.input'],
      'Wali Kelas': ['dashboard.view', 'grades.input', 'homeroom.manage', 'character.input', 'rapor.print', 'rapor.approve'],
      'Pembimbing': ['dashboard.view', 'tahfidz.input', 'character.input', 'grades.input'],
      'Pembina Ekstrakurikuler': ['dashboard.view', 'extra.input'],
      'Santri': ['dashboard.view', 'rapor.print'],
      'Orang Tua/Wali': ['dashboard.view', 'rapor.print'],
    };

    for (const r of roleRows) {
      for (const code of rolePermGrant[r.name] || []) {
        const pid = permMap.get(code);
        if (pid) insertRP.run(r.id, pid);
      }
    }

    // 2. Institution
    db.prepare(
      `INSERT INTO institutions (
        name, pesantren_name, nsm, nsp, npsn, address, village, district, regency, province,
        headmaster_name, headmaster_nip, pesantren_head_name, foundation_name,
        vision, mission, tagline, slogan, logo_url, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      'Madrasah Aliyah Pondok Pesantren Qur\'an Assalaam',
      'Pondok Pesantren Qur\'an Assalaam',
      '131232040042',
      '510032040118',
      '69984210',
      'Jl. Babakan Siliwangi 04/07',
      'Pinggirsari',
      'Arjasari',
      'Kabupaten Bandung',
      'Jawa Barat',
      'H. Ahmad Fauzi, S.Pd.I., M.Pd.',
      '197805142005011004',
      'KH. Cecep Abdurrahman, Lc., M.Ag.',
      'Yayasan Pendidikan Islam Assalaam Arjasari',
      'Terwujudnya Generasi Qur\'ani yang Berakhlakul Karimah, Menguasai Khazanah Kitab Turats, dan Unggul dalam Prestasi Akademik.',
      '1. Menyelenggarakan pendidikan terpadu madrasah aliyah dan kepesantrenan.\n2. Membina tahfidz Al-Qur\'an bersanad dengan target hafalan terukur.\n3. Membiasakan ibadah harian, adab islami, dan kemandirian asrama.\n4. Mengembangkan penguasaan bahasa Arab dan kajian kitab kuning.',
      'NYANTRI - NYAKOLA - NYANTIKA',
      'Mencetak Generasi Qurani Berprestasi.',
      '/src/assets/images/logo_assalaam_1796444498704.jpg',
      new Date().toISOString()
    );

    // 3. Report Settings
    db.prepare(`INSERT INTO report_settings (id) VALUES (1)`).run();

    // 4. Academic Years & Semesters
    db.prepare('INSERT INTO academic_years (name, is_active) VALUES (?, ?)').run('2024/2025', 0);
    db.prepare('INSERT INTO academic_years (name, is_active) VALUES (?, ?)').run('2025/2026', 0);
    const ayActive = db.prepare('INSERT INTO academic_years (name, is_active) VALUES (?, ?)').run('2026/2027', 1);
    const ayId = Number(ayActive.lastInsertRowid);

    const sem1 = db.prepare('INSERT INTO semesters (name, number, is_active) VALUES (?, ?, ?)').run('Ganjil', 1, 1);
    db.prepare('INSERT INTO semesters (name, number, is_active) VALUES (?, ?, ?)').run('Genap', 2, 0);
    const semId = Number(sem1.lastInsertRowid);

    // 5. Teachers
    const teacherSeed = [
      ['197805142005011004', 'H. Ahmad Fauzi, S.Pd.I., M.Pd.', 'L', 'S2', 'Keasalaman', 'Kepala Madrasah', 1],
      ['198103122007011008', 'KH. Cecep Abdurrahman, Lc., M.Ag.', 'L', 'S2', 'Kitab Kuning & Tasawuf', 'Pimpinan Pesantren', 1],
      ['198607212010011003', 'Ust. Muhammad Ridwan, S.Pd.I.', 'L', 'S1', 'Keasalaman, Kitab', 'Wali Kelas X-A', 1],
      ['198911042014021002', 'Ust. Ahmad Syafii, Lc.', 'L', 'S1', 'Lughoh, Kitab', 'Wali Kelas XI-A', 1],
      ['198402192009011006', 'Ust. Dede Kurniawan, M.Ag.', 'L', 'S2', 'Kitab, Keasalaman', 'Wali Kelas XII-A', 1],
      ['199205082018012004', 'Ustadzah Siti Maryam, S.Ag.', 'P', 'S1', 'Tahfidz Al-Qur\'an', 'Pembimbing Tahfidz', 1],
      ['199008172016011009', 'Ust. Hasan Basri, S.Pd.', 'L', 'S1', 'Muhadharah & Seni Budaya', 'Pembina Ekstrakurikuler', 1],
      ['199401252020012005', 'Ustadzah Nurlaila Sari, S.Pd.I.', 'P', 'S1', 'Keasalaman & Ibadah Putri', 'Wali Kelas X-B', 1],
    ];
    const insertTeacher = db.prepare(
      'INSERT INTO teachers (nik_nip, full_name, gender, education, subjects_taught, task_field, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const teacherIds: number[] = [];
    for (const t of teacherSeed) {
      const r = insertTeacher.run(...t);
      teacherIds.push(Number(r.lastInsertRowid));
    }

    // 6. Classes (Sekolah & Pesantren)
    const insertClass = db.prepare(
      'INSERT INTO classes (type, name, grade_level, homeroom_teacher_id, academic_year_id) VALUES (?, ?, ?, ?, ?)'
    );
    const classXA = Number(insertClass.run('sekolah', 'X-A', 10, teacherIds[2], ayId).lastInsertRowid);
    const classXB = Number(insertClass.run('sekolah', 'X-B', 10, teacherIds[7], ayId).lastInsertRowid);
    const classXIA = Number(insertClass.run('sekolah', 'XI-A', 11, teacherIds[3], ayId).lastInsertRowid);
    const classXIIA = Number(insertClass.run('sekolah', 'XII-A', 12, teacherIds[4], ayId).lastInsertRowid);

    const pesUla = Number(insertClass.run('pesantren', 'Kelas Kitab Ula', 10, teacherIds[2], ayId).lastInsertRowid);
    const pesWustho = Number(insertClass.run('pesantren', 'Kelas Kitab Wustho', 11, teacherIds[3], ayId).lastInsertRowid);
    const pesUlya = Number(insertClass.run('pesantren', 'Kelas Kitab Ulya', 12, teacherIds[4], ayId).lastInsertRowid);
    const pesTahfidz1 = Number(insertClass.run('pesantren', 'Halaqah Tahfidz 1', 10, teacherIds[5], ayId).lastInsertRowid);

    // 7. Subjects (Akademik Pesantren)
    const insertSubject = db.prepare(
      'INSERT INTO subjects (code, name, category, group_name, grade_level, kkm, target_score, weight_daily, weight_exam) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const subjKeasalaman = Number(insertSubject.run('KSL-01', 'Keasalaman', 'Akademik Pesantren', 'Kepesantrenan Inti', 0, 75, 85, 40, 60).lastInsertRowid);
    const subjTahfidz = Number(insertSubject.run('THF-02', 'Tahfidz', 'Akademik Pesantren', 'Tahfidz Al-Qur\'an', 0, 78, 88, 40, 60).lastInsertRowid);
    const subjKitab = Number(insertSubject.run('KTB-03', 'Kitab', 'Akademik Pesantren', 'Kajian Kitab Kuning', 0, 75, 84, 40, 60).lastInsertRowid);
    const subjLughoh = Number(insertSubject.run('LGH-04', 'Lughoh', 'Akademik Pesantren', 'Bahasa Arab', 0, 75, 85, 40, 60).lastInsertRowid);

    // 8. Exact Pesantren Subjects per Grade Level (10, 11, 12)
    const pesantrenMatrix: Array<[10 | 11 | 12, 'KEASALAMAN' | 'TAHFIDZ' | 'KITAB' | 'KITAB UMUM' | 'LUGHOH', string[]]> = [
      // KELAS 12
      [12, 'KEASALAMAN', [
        'SHALAT', 'WUDHU', 'SHALAT IED', 'SHOLAT SUNNAH TAUBAT', 'TASRIFAN TSULASI MAJID',
        'SHALAT HADIYATUL UNSI', 'SHALAT BIRRUL WALIDAIN', '10 DOA KESEHARIAN', 'KIASAN', 'SURAH LUKMAN'
      ]],
      [12, 'TAHFIDZ', ['Hafalan Al-Qur\'an', 'Surat-Surat Pilihan (Luqman)', 'Tajwid', 'Yanbu\'a/Binnadzor']],
      [12, 'KITAB', ['Kitab Alfiyah', 'Kitab As Sulam', 'Kitab Fathul Mu\'in']],
      [12, 'KITAB UMUM', ['Kitab Ta\'limul Muta\'alim', 'Kitab Kifayatul \'Awam', 'Kitab Madarijus Suud']],
      [12, 'LUGHOH', ['BAB 1-10', 'BAB 11-20', 'BAB 21-30', 'BAB 31-40', 'BAB 41-50']],

      // KELAS 11
      [11, 'KEASALAMAN', [
        'SHOLAT', 'WUDHU', 'NADHOM AQIDAH SAM\'IYAT', 'MUROQI', 'KHUTBAH',
        'PEMULASARAAN JENAZAH', 'SHALAT HAJAT', 'SHALAT ISTIKHARAH', 'SHOLAT LISYUKRIL WUDU',
        'SHOLAWAT MUBROM', 'SHOLAWAT NAHDLIYAH', 'SURAT YASIN'
      ]],
      [11, 'TAHFIDZ', ['Hafalan Al-Qur\'an', 'Surat-Surat Pilihan (Yasin)', 'Tajwid', 'Yanbu\'a/Binnadzor']],
      [11, 'KITAB', ['Kitab Alfiyah', 'Kitab Nashoihul Ibad', 'Kitab Fathul Qorib']],
      [11, 'KITAB UMUM', ['Kitab Ta\'limul Muta\'alim', 'Kitab Kifayatul \'Awam', 'Kitab Madarijus Suud']],
      [11, 'LUGHOH', ['BAB 1-10', 'BAB 11-20', 'BAB 21-30', 'BAB 31-40', 'BAB 41-50']],

      // KELAS 10
      [10, 'KEASALAMAN', [
        'SHOLAT', 'WUDHU', 'AL IDRUS', 'AL HADDAD', 'TAHLIL', 'ASMAUL HUSNA',
        'SHALAT TAHAJUD', 'SHALAT DHUHA', 'SHOLAWAT FATIH', 'RUNDAYAN NABI DAN ROSUL',
        'DALIL SIFAT ALLAH', 'JUZ 30'
      ]],
      [10, 'TAHFIDZ', ['Hafalan Al-Qur\'an', 'Surat-Surat Pilihan (Juz 30)', 'Tajwid', 'Yanbu\'a/Binnadzor']],
      [10, 'KITAB', ['Kitab Jurumiyah', 'Tasrifan', 'Kitab Safinah', 'Kitab Tijan']],
      [10, 'KITAB UMUM', ['Kitab Ta\'limul Muta\'alim', 'Kitab Kifayatul \'Awam', 'Kitab Madarijus Suud']],
      [10, 'LUGHOH', ['BAB 1-10', 'BAB 11-20', 'BAB 21-30', 'BAB 31-40', 'BAB 41-50']],
    ];

    const insertPesSubj = db.prepare(
      'INSERT INTO pesantren_subjects (grade_level, category, name, sort_order, kkm) VALUES (?, ?, ?, ?, ?)'
    );
    for (const [lvl, cat, items] of pesantrenMatrix) {
      items.forEach((item, idx) => {
        insertPesSubj.run(lvl, cat, item, idx + 1, 75);
      });
    }

    // 9. Students (Santri)
    const studentSeed = [
      ['261001', '0084129001', '3204281203090001', 'Muhammad Faiz Al-Farizi', 'L', 'Bandung', '2009-03-12', 'H. Hendra Gunawan', '081221004401', 'Kp. Pinggirsari RT 02/04 Arjasari', classXA, pesUla, 2026, 'Aktif'],
      ['261002', '0084129002', '3204285506090002', 'Siti Aisyah Rahmawati', 'P', 'Bandung', '2009-06-15', 'Asep Saepudin', '081320118802', 'Desa Lebakwangi Arjasari', classXA, pesTahfidz1, 2026, 'Aktif'],
      ['261003', '0084129003', '3204281908090003', 'Zaki Mubarok Pratama', 'L', 'Garut', '2009-08-19', 'Dadan Ramdani', '085222901103', 'Kec. Banjaran Kab. Bandung', classXA, pesUla, 2026, 'Aktif'],
      ['261004', '0084129004', '3204284811090004', 'Nadia Husna Azzahra', 'P', 'Cimahi', '2009-11-08', 'Yusuf Maulana', '081224556604', 'Pameungpeuk Kab. Bandung', classXB, pesTahfidz1, 2026, 'Aktif'],
      ['261005', '0084129005', '3204282301100005', 'Rizky Ramadhan Hakim', 'L', 'Bandung', '2010-01-23', 'Ujang Supriatna', '081394007705', 'Desa Baros Arjasari', classXB, pesUla, 2026, 'Aktif'],
      ['251101', '0074128001', '3204280704080001', 'Ahmad Rifqi Murtadho', 'L', 'Bandung', '2008-04-07', 'H. Tatang Suhendar', '081220334406', 'Jl. Raya Banjaran No. 18', classXIA, pesWustho, 2025, 'Aktif'],
      ['251102', '0074128002', '3204286209080002', 'Fatimah Az-Zahra Putri', 'P', 'Sumedang', '2008-09-22', 'Kurnia Wijaya', '081321889907', 'Ciparay Kab. Bandung', classXIA, pesWustho, 2025, 'Aktif'],
      ['251103', '0074128003', '3204281412080003', 'Ilham Maulana Yusuf', 'L', 'Tasikmalaya', '2008-12-14', 'Cecep Hidayat', '085311223308', 'Baleendah Kab. Bandung', classXIA, pesWustho, 2025, 'Aktif'],
      ['251104', '0074128004', '3204285002080004', 'Salma Khairunnisa', 'P', 'Bandung', '2008-02-10', 'Imam Syafei', '081223445509', 'Arjasari Kab. Bandung', classXIA, pesWustho, 2025, 'Aktif'],
      ['241201', '0064127001', '3204280505070001', 'Abdullah Azzam Al-Hafidz', 'L', 'Bandung', '2007-05-05', 'KH. Maman Abdurahman', '081122334410', 'Pinggirsari Arjasari', classXIIA, pesUlya, 2024, 'Aktif'],
      ['241202', '0064127002', '3204284407070002', 'Hafshah Maulida Salsabila', 'P', 'Bandung', '2007-07-04', 'Drs. Agus Salim', '081220998811', 'Dayeuhkolot Kab. Bandung', classXIIA, pesUlya, 2024, 'Aktif'],
      ['241203', '0064127003', '3204282810070003', 'Fadhlan Nabil Akmal', 'L', 'Majalengka', '2007-10-28', 'Heri Kusuma', '081322776612', 'Soreang Kab. Bandung', classXIIA, pesUlya, 2024, 'Aktif'],
      ['241204', '0064127004', '3204285901070004', 'Zahra Kamila Nuraini', 'P', 'Bandung', '2007-01-19', 'Eman Sulaeman', '081224112213', 'Cimaung Kab. Bandung', classXIIA, pesUlya, 2024, 'Aktif'],
    ];

    const insertStudent = db.prepare(
      `INSERT INTO students (
        nis, nisn, nik, full_name, gender, birth_place, birth_date, parent_name, parent_phone,
        address, school_class_id, pesantren_class_id, entry_year, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const studentIds: Array<{ id: number; gradeLevel: number; classId: number }> = [];
    for (const s of studentSeed) {
      const r = insertStudent.run(...s);
      const classId = s[10] as number;
      const gradeLevel = classId === classXIIA ? 12 : classId === classXIA ? 11 : 10;
      studentIds.push({ id: Number(r.lastInsertRowid), gradeLevel, classId });
    }

    // 10. Users (Admin + Teachers + Wali Kelas + Pembimbing + Santri + Orang Tua)
    // Note: password_hash is NULL initially unless ADMIN_BOOTSTRAP_PASSCODE is set in env
    const roleMap = new Map(roleRows.map((r) => [r.name, r.id]));
    const envPass = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    const adminHash = envPass ? hashPassword(envPass) : null;

    const insertUser = db.prepare(
      `INSERT INTO users (username, email, full_name, password_hash, role_id, teacher_id, student_id, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
    );
    const now = new Date().toISOString();
    insertUser.run('admin', 'tatausahama@ma-assalaam.sch.id', 'Administrator MA-PPQ Assalaam', adminHash, roleMap.get('Super Admin')!, null, null, now);
    insertUser.run('kepala', 'kepala@ma-assalaam.sch.id', 'H. Ahmad Fauzi, S.Pd.I., M.Pd.', adminHash, roleMap.get('Kepala Madrasah')!, teacherIds[0], null, now);
    insertUser.run('pimpinan', 'pimpinan@ma-assalaam.sch.id', 'KH. Cecep Abdurrahman, Lc., M.Ag.', adminHash, roleMap.get('Pimpinan Pesantren')!, teacherIds[1], null, now);
    insertUser.run('walikelas_xa', 'ridwan@ma-assalaam.sch.id', 'Ust. Muhammad Ridwan, S.Pd.I.', adminHash, roleMap.get('Wali Kelas')!, teacherIds[2], null, now);
    insertUser.run('guru_syafii', 'syafii@ma-assalaam.sch.id', 'Ust. Ahmad Syafii, Lc.', adminHash, roleMap.get('Guru')!, teacherIds[3], null, now);
    insertUser.run('pembimbing_tahfidz', 'maryam@ma-assalaam.sch.id', 'Ustadzah Siti Maryam, S.Ag.', adminHash, roleMap.get('Pembimbing')!, teacherIds[5], null, now);
    insertUser.run('pembina_ekstra', 'hasan@ma-assalaam.sch.id', 'Ust. Hasan Basri, S.Pd.', adminHash, roleMap.get('Pembina Ekstrakurikuler')!, teacherIds[6], null, now);
    insertUser.run('santri_faiz', 'faiz@ma-assalaam.sch.id', 'Muhammad Faiz Al-Farizi', adminHash, roleMap.get('Santri')!, null, studentIds[0].id, now);
    insertUser.run('wali_faiz', 'ortu.faiz@ma-assalaam.sch.id', 'H. Hendra Gunawan (Wali Santri)', adminHash, roleMap.get('Orang Tua/Wali')!, null, studentIds[0].id, now);

    // 11. Extracurriculars & Cocurriculars
    const extra1 = Number(db.prepare('INSERT INTO extracurriculars (name, mandatory_all, instructor_id, schedule) VALUES (?, ?, ?, ?)').run('Muhadharah', 1, teacherIds[6], 'Kamis Malam, 20:00 WIB').lastInsertRowid);
    const extra2 = Number(db.prepare('INSERT INTO extracurriculars (name, mandatory_all, instructor_id, schedule) VALUES (?, ?, ?, ?)').run('Seni dan Budaya', 1, teacherIds[6], 'Sabtu, 15:30 WIB').lastInsertRowid);
    db.prepare('INSERT INTO extracurriculars (name, mandatory_all, instructor_id, schedule) VALUES (?, ?, ?, ?)').run('Kaligrafi Islam & Khat', 0, teacherIds[3], 'Ahad, 09:00 WIB');

    const coc1 = Number(
      db.prepare(
        'INSERT INTO cocurriculars (name, goal, instructor_id, school_class_id, pesantren_class_id, schedule) VALUES (?, ?, ?, ?, ?, ?)'
      ).run('Kajian Kitab Kuning Terbimbing', 'Memperdalam pemahaman Nahwu, Shorof, dan Fiqh secara sorogan', teacherIds[3], classXA, pesUla, 'Senin & Rabu, 16:00 WIB').lastInsertRowid
    );
    const coc2 = Number(
      db.prepare(
        'INSERT INTO cocurriculars (name, goal, instructor_id, school_class_id, pesantren_class_id, schedule) VALUES (?, ?, ?, ?, ?, ?)'
      ).run('Klinik Tahfidz & Tasmi Intensif', 'Meningkatkan kelancaran murajaah dan pencapaian target hafalan semester', teacherIds[5], classXIA, pesWustho, 'Selasa & Jumat, 05:30 WIB').lastInsertRowid
    );

    // 12. Tahfidz Targets
    db.prepare('INSERT INTO tahfidz_targets (grade_level, academic_year_id, semester_id, target_juz, notes) VALUES (?, ?, ?, ?, ?)').run(10, ayId, semId, 3, 'Target Juz 30 + Juz 1 & 2');
    db.prepare('INSERT INTO tahfidz_targets (grade_level, academic_year_id, semester_id, target_juz, notes) VALUES (?, ?, ?, ?, ?)').run(11, ayId, semId, 5, 'Target 5 Juz Mutqin + Surat Yasin');
    db.prepare('INSERT INTO tahfidz_targets (grade_level, academic_year_id, semester_id, target_juz, notes) VALUES (?, ?, ?, ?, ?)').run(12, ayId, semId, 8, 'Target 8 Juz + Surat Luqman');

    // 13. Teacher Assignments
    const insertAssign = db.prepare(
      `INSERT INTO teacher_assignments (teacher_id, subject_id, school_class_id, pesantren_class_id, academic_year_id, semester_id, status, last_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertAssign.run(teacherIds[2], subjKeasalaman, classXA, pesUla, ayId, semId, 'Selesai', now);
    insertAssign.run(teacherIds[5], subjTahfidz, classXA, pesTahfidz1, ayId, semId, 'Selesai', now);
    insertAssign.run(teacherIds[3], subjKitab, classXIA, pesWustho, ayId, semId, 'Selesai', now);
    insertAssign.run(teacherIds[3], subjLughoh, classXIA, pesWustho, ayId, semId, 'Dalam Proses', now);
    insertAssign.run(teacherIds[4], subjKitab, classXIIA, pesUlya, ayId, semId, 'Selesai', now);
    insertAssign.run(teacherIds[7], subjKeasalaman, classXB, pesUla, ayId, semId, 'Belum Mengisi', '');

    // 14. Seed realistic Pesantren Grades, Tahfidz, Worship, Character, Language, Discipline, Attendance, Homeroom Notes & Report Cards
    const allPesSubj = db.prepare('SELECT id, grade_level, category, name FROM pesantren_subjects').all() as Array<{
      id: number;
      grade_level: number;
      category: string;
      name: string;
    }>;

    const insertPesGrade = db.prepare(
      `INSERT INTO pesantren_grades (student_id, pesantren_subject_id, academic_year_id, semester_id, teacher_id, score, predicate, description, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertGrade = db.prepare(
      `INSERT INTO grades (student_id, subject_id, academic_year_id, semester_id, teacher_id, daily_score, exam_score, final_score, predicate, description, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const worshipKeys = [
      'Shalat berjamaah', 'Sholat Sunnah Rawatib', 'Melaksanakan qiyamul lail',
      'Sholat Dhuha', 'Dzikir dan wirid', 'Tadarus surat pilihan', 'Puasa Sunnah'
    ];
    const adabKeys = [
      'Adab kepada orang tua', 'Adab kepada guru', 'Adab kepada teman', 'Adab kepada orang lain',
      'Adab kepada lingkungan', 'Adab ketika wudhu', 'Adab ketika mendengar adzan', 'Adab ketika shalat',
      'Adab saat di masjid', 'Adab saat belajar', 'Adab memuliakan Al Quran', 'Adab makan dan minum',
      'Adab berbicara', 'Adab mengenakan pakaian', 'Adab bersin', 'Adab sendawa', 'Adab menguap'
    ];
    const disciplineKeys = [
      'Menata barang pribadi dengan baik', 'Dapat mengatur uang jajan dengan bijak',
      'Dapat mengatur waktu dengan baik', 'Menjaga barang pribadi dengan baik',
      'Berpenampilan rapi dan bersih', 'Memiliki rasa tanggung jawab yang tinggi',
      'Disiplin dalam melaksanakan tata tertib', 'Ketepatan waktu', 'Kepatuhan tata tertib',
      'Kebersihan kamar', 'Kerapihan', 'Tanggung jawab', 'Kehadiran kegiatan', 'Kemandirian'
    ];
    const envKeys = ['Menjaga kebersihan area sekitarnya', 'Menjaga barang dan fasilitas public'];
    const socialKeys = ['Peduli terhadap teman', 'Dapat berkomunikasi dengan santun', 'Dapat bekerjasama dengan baik', 'Menghormati dan menghargai orang lain'];

    const calcPred = (v: number) => (v >= 90 ? 'A' : v >= 80 ? 'B' : v >= 70 ? 'C' : 'D');
    const predText = (p: string, subject: string) =>
      p === 'A'
        ? `Menunjukkan penguasaan yang sangat baik dan konsisten pada materi ${subject}.`
        : p === 'B'
          ? `Menunjukkan penguasaan yang baik pada materi ${subject} dan terus berkembang.`
          : p === 'C'
            ? `Cukup memahami materi ${subject}, perlu penguatan praktik dan pendalaman.`
            : `Perlu bimbingan intensif pada materi ${subject}.`;

    studentIds.forEach((st, idx) => {
      // Leave the last student in classXB partially ungraded so "Belum Dinilai" / "Dalam Proses" has live data!
      const isIncompleteSample = idx === 4;
      const baseScore = 82 + ((idx * 3) % 14); // 82..95
      const lvlSubj = allPesSubj.filter((p) => p.grade_level === st.gradeLevel);

      const catSums: Record<string, { sum: number; count: number }> = {
        KEASALAMAN: { sum: 0, count: 0 },
        TAHFIDZ: { sum: 0, count: 0 },
        KITAB: { sum: 0, count: 0 },
        LUGHOH: { sum: 0, count: 0 },
      };

      lvlSubj.forEach((ps, pIdx) => {
        if (isIncompleteSample && pIdx > 4) return;
        const val = Math.min(98, Math.max(74, baseScore + ((pIdx % 5) - 2) * 2));
        const pred = calcPred(val);
        insertPesGrade.run(st.id, ps.id, ayId, semId, teacherIds[2], val, pred, predText(pred, ps.name), idx < 9 ? 'submitted' : 'locked', now);
        const catKey = ps.category === 'KITAB UMUM' ? 'KITAB' : ps.category;
        catSums[catKey].sum += val;
        catSums[catKey].count += 1;
      });

      const avgCat = (key: string) => (catSums[key].count > 0 ? Math.round((catSums[key].sum / catSums[key].count) * 10) / 10 : 0);
      const kslAvg = avgCat('KEASALAMAN');
      const thfAvg = avgCat('TAHFIDZ');
      const ktbAvg = avgCat('KITAB');
      const lghAvg = avgCat('LUGHOH');

      if (!isIncompleteSample) {
        [
          [subjKeasalaman, 'Keasalaman', kslAvg],
          [subjTahfidz, 'Tahfidz', thfAvg],
          [subjKitab, 'Kitab', ktbAvg],
          [subjLughoh, 'Lughoh', lghAvg],
        ].forEach(([sid, sname, val]) => {
          const scoreVal = Number(val);
          const pred = calcPred(scoreVal);
          insertGrade.run(st.id, sid, ayId, semId, teacherIds[2], scoreVal, scoreVal, scoreVal, pred, predText(pred, String(sname)), 'submitted', now);
        });
      }

      // Tahfidz record
      const targetJuz = st.gradeLevel === 12 ? 8 : st.gradeLevel === 11 ? 5 : 3;
      const initJuz = st.gradeLevel === 12 ? 5.5 : st.gradeLevel === 11 ? 3 : 1;
      const addJuz = isIncompleteSample ? 0.5 : Math.round((1.4 + (idx % 4) * 0.4) * 10) / 10;
      const finJuz = Math.round((initJuz + addJuz) * 10) / 10;
      const pct = Math.min(100, Math.round((finJuz / targetJuz) * 100));
      const history = [
        { bulan: 'Jul', juz: initJuz },
        { bulan: 'Agu', juz: Math.round((initJuz + addJuz * 0.25) * 10) / 10 },
        { bulan: 'Sep', juz: Math.round((initJuz + addJuz * 0.45) * 10) / 10 },
        { bulan: 'Okt', juz: Math.round((initJuz + addJuz * 0.7) * 10) / 10 },
        { bulan: 'Nov', juz: Math.round((initJuz + addJuz * 0.88) * 10) / 10 },
        { bulan: 'Des', juz: finJuz },
      ];
      db.prepare(
        `INSERT INTO tahfidz_records (
          student_id, academic_year_id, semester_id, initial_juz, added_juz, final_juz, target_juz,
          achievement_pct, tasmi_semaan, chosen_surah_score, tajwid_score, yanbua_score, final_score,
          supervisor_note, history_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        st.id, ayId, semId, initJuz, addJuz, finJuz, targetJuz, pct,
        pct >= 90 ? 'Lulus Tasmi Juz Pilihan (Mumtaz)' : 'Lulus Semaan Berkala (Jayyid Jiddan)',
        baseScore + 1, baseScore + 2, baseScore, Math.round((thfAvg || baseScore) * 10) / 10,
        pct >= 90
          ? 'Capaian hafalan melampaui target semester dengan makhraj dan tajwid yang sangat baik. Pertahankan murajaah harian.'
          : 'Perkembangan hafalan baik dan konsisten mengikuti halaqah. Tingkatkan intensitas murajaah untuk menuntaskan target.',
        JSON.stringify(history),
        now
      );

      // Worship & Adab (1..4)
      const worshipScores: Record<string, number> = {};
      worshipKeys.forEach((k, wi) => (worshipScores[k] = idx % 3 === 0 || wi % 2 === 0 ? 4 : 3));
      const wAvg = Math.round((Object.values(worshipScores).reduce((a, b) => a + b, 0) / worshipKeys.length) * 100) / 100;
      db.prepare(
        `INSERT INTO worship_assessments (student_id, academic_year_id, semester_id, scores_json, average_score, predicate, description, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        st.id, ayId, semId, JSON.stringify(worshipScores), wAvg,
        wAvg >= 3.5 ? 'Sangat Baik' : 'Baik',
        'Santri aktif melaksanakan shalat berjamaah lima waktu, rutin tadarus surat pilihan, serta membiasakan dzikir dan shalat sunnah.',
        now
      );

      const adabScores: Record<string, number> = {};
      adabKeys.forEach((k, ai) => (adabScores[k] = idx % 2 === 0 || ai % 3 !== 0 ? 4 : 3));
      const aAvg = Math.round((Object.values(adabScores).reduce((a, b) => a + b, 0) / adabKeys.length) * 100) / 100;
      db.prepare(
        `INSERT INTO character_assessments (student_id, academic_year_id, semester_id, scores_json, average_score, predicate, description, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        st.id, ayId, semId, JSON.stringify(adabScores), aAvg,
        aAvg >= 3.5 ? 'Sangat Baik' : 'Baik',
        'Menunjukkan akhlakul karimah yang terpuji terhadap guru, orang tua, dan sesama santri serta menjaga adab di masjid dan majelis ilmu.',
        now
      );

      // Language (auto from Lughoh)
      const muf = baseScore + 1;
      const comm = baseScore - 1;
      const langFinal = Math.round((((lghAvg || baseScore) + muf + comm) / 3) * 10) / 10;
      db.prepare(
        `INSERT INTO language_assessments (student_id, academic_year_id, semester_id, lughoh_avg_score, mufradat_score, daily_comm_score, final_score, predicate, description, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        st.id, ayId, semId, lghAvg || baseScore, muf, comm, langFinal, calcPred(langFinal),
        'Mampu menguasai mufradat lughoh sesuai bab yang dipelajari dan mempraktikkan percakapan bahasa Arab dalam aktivitas keseharian asrama.',
        now
      );

      // Discipline
      const discObj: Record<string, number> = {};
      disciplineKeys.forEach((k, di) => (discObj[k] = di % 4 === 0 ? 3 : 4));
      const envObj: Record<string, number> = {};
      envKeys.forEach((k) => (envObj[k] = 4));
      const socObj: Record<string, number> = {};
      socialKeys.forEach((k) => (socObj[k] = 4));
      const allD = [...Object.values(discObj), ...Object.values(envObj), ...Object.values(socObj)];
      const dAvg = Math.round((allD.reduce((a, b) => a + b, 0) / allD.length) * 100) / 100;
      db.prepare(
        `INSERT INTO discipline_records (student_id, academic_year_id, semester_id, discipline_json, environment_json, social_json, average_score, predicate, supervisor_note, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        st.id, ayId, semId, JSON.stringify(discObj), JSON.stringify(envObj), JSON.stringify(socObj), dAvg,
        dAvg >= 3.5 ? 'Sangat Baik' : 'Baik',
        'Disiplin mengikuti jadwal kegiatan pesantren, menjaga kerapihan kamar asrama, peduli kebersihan lingkungan, dan kooperatif bersama teman.',
        now
      );

      // Extracurricular scores & Cocurricular
      db.prepare('INSERT INTO extracurricular_scores (extracurricular_id, student_id, academic_year_id, semester_id, score, predicate, description) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        extra1, st.id, ayId, semId, baseScore + 2, calcPred(baseScore + 2), 'Aktif menyampaikan khitobah/pidato tiga bahasa dengan percaya diri pada kegiatan Muhadharah.'
      );
      db.prepare('INSERT INTO extracurricular_scores (extracurricular_id, student_id, academic_year_id, semester_id, score, predicate, description) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        extra2, st.id, ayId, semId, baseScore, calcPred(baseScore), 'Berpartisipasi aktif dalam kegiatan seni islami dan hadroh pesantren dengan kreativitas yang baik.'
      );
      db.prepare('INSERT INTO cocurricular_scores (cocurricular_id, student_id, academic_year_id, semester_id, score, predicate, description) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        st.gradeLevel === 10 ? coc1 : coc2, st.id, ayId, semId, baseScore + 1, calcPred(baseScore + 1),
        'Mengikuti pembinaan kokurikuler dengan tekun serta menunjukkan peningkatan pemahaman materi secara bertahap.'
      );

      // Attendance
      db.prepare('INSERT INTO attendance (student_id, academic_year_id, semester_id, sick, permission, absent) VALUES (?, ?, ?, ?, ?, ?)').run(
        st.id, ayId, semId, idx % 3, idx % 2, 0
      );

      // Homeroom Notes
      db.prepare(
        `INSERT INTO homeroom_notes (student_id, academic_year_id, semester_id, homeroom_note, development_note, promotion_decision, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        st.id, ayId, semId,
        'Ananda menunjukkan kesungguhan dalam belajar dan menghafal Al-Qur\'an serta berakhlak baik selama di asrama. Terus pertahankan semangat Nyantri, Nyakola, dan Nyantika.',
        'Perkembangan akademik madrasah, penguasaan kitab, dan kedisiplinan asrama berjalan seimbang dan positif.',
        'Naik / Lanjut ke Semester Berikutnya',
        now
      );

      // Report Card summary
      const avgAcad = isIncompleteSample ? 0 : Math.round(((kslAvg + thfAvg + ktbAvg + lghAvg) / 4) * 10) / 10;
      const status = isIncompleteSample ? 'Draft' : idx < 5 ? 'Diperiksa Wali Kelas' : idx < 9 ? 'Divalidasi Admin' : 'Final';
      db.prepare(
        `INSERT INTO report_cards (student_id, academic_year_id, semester_id, status, locked, average_academic, average_pesantren, overall_average, class_rank, approved_by, approved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        st.id, ayId, semId, status, status === 'Final' ? 1 : 0, avgAcad, avgAcad, avgAcad, (idx % 4) + 1,
        status === 'Final' ? 'H. Ahmad Fauzi, S.Pd.I., M.Pd.' : '',
        status === 'Final' ? now : ''
      );
    });

    db.prepare(
      `INSERT INTO audit_logs (user_id, username, action, module, detail, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(null, 'system', 'SEED_DATABASE', 'Sistem', 'Inisialisasi data awal MA-PPQ Assalaam selesai.', '127.0.0.1', now);
  });

  insertTransaction();
}

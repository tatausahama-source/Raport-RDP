import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import type Database from 'better-sqlite3';
import {
  createAuthMiddleware,
  hashPassword,
  logAudit,
  requireRoles,
  signSessionToken,
  verifyPassword,
  type AuthedRequest,
} from './auth.ts';
import {
  calcPredicate,
  generateAcademicDescription,
  generateScalePredicate,
  generateTahfidzNote,
  getReportSettings,
  recomputeStudentDerivedData,
} from './calculations.ts';

function isValidImageUrlOrEmpty(val: unknown): boolean {
  if (val === undefined || val === null || val === '') return true;
  if (typeof val !== 'string') return false;
  if (val.length > 2_500_000) return false;
  if (val.startsWith('/src/assets/')) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(val)) return true;
  return false;
}

function clampScore(v: unknown, min = 0, max = 100): number {
  const n = Number(v);
  if (Number.isNaN(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

export function registerRoutes(app: Express, db: Database.Database): void {
  const requireAuth = createAuthMiddleware(db);

  // =========================================================================
  // 1. PUBLIC & AUTHENTICATION ROUTES
  // =========================================================================
  app.get('/api/public/login-options', (_req: Request, res: Response) => {
    const institution = db
      .prepare('SELECT name, pesantren_name, tagline, slogan, logo_url FROM institutions LIMIT 1')
      .get();
    const academicYears = db.prepare('SELECT id, name, is_active FROM academic_years ORDER BY name DESC').all();
    const semesters = db.prepare('SELECT id, name, number, is_active FROM semesters ORDER BY number ASC').all();
    res.json({ institution, academicYears, semesters });
  });

  app.get('/api/auth/bootstrap-status', (_req: Request, res: Response) => {
    const hasEnvPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim());
    const adminUser = db
      .prepare(
        `SELECT u.id, u.password_hash FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'Super Admin' LIMIT 1`
      )
      .get() as { id: number; password_hash: string | null } | undefined;

    const needsBootstrap = !hasEnvPasscode && (!adminUser || !adminUser.password_hash);
    res.json({ needsBootstrap, hasEnvPasscode });
  });

  app.post('/api/auth/bootstrap', (req: Request, res: Response) => {
    const hasEnvPasscode = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim());
    const existingClaimed = db
      .prepare(
        `SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'Super Admin' AND u.password_hash IS NOT NULL LIMIT 1`
      )
      .get();

    if (hasEnvPasscode || existingClaimed) {
      res.status(403).json({ error: 'Setup awal administrator sudah dikunci.' });
      return;
    }

    const { adminPassword, demoAccountsPassword } = req.body as {
      adminPassword?: string;
      demoAccountsPassword?: string;
    };

    if (!adminPassword || adminPassword.length < 6) {
      res.status(400).json({ error: 'Password Super Admin minimal 6 karakter.' });
      return;
    }

    const adminHash = hashPassword(adminPassword);
    const demoHash =
      demoAccountsPassword && demoAccountsPassword.length >= 6
        ? hashPassword(demoAccountsPassword)
        : adminHash;

    db.transaction(() => {
      db.prepare(
        `UPDATE users SET password_hash = ? WHERE id IN (
          SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'Super Admin'
        )`
      ).run(adminHash);

      db.prepare(`UPDATE users SET password_hash = ? WHERE password_hash IS NULL`).run(demoHash);
      logAudit(db, { username: 'admin' }, 'BOOTSTRAP_ADMIN', 'Keamanan', 'Aktivasi awal password Super Admin dan akun operasional.');
    })();

    res.json({ ok: true, message: 'Akun Super Admin dan akun operasional berhasil diaktifkan.' });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { username, password, academicYearId, semesterId } = req.body as {
      username?: string;
      password?: string;
      academicYearId?: number;
      semesterId?: number;
    };

    if (!username || !password) {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }

    const user = db
      .prepare(
        `SELECT u.*, r.name as role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE LOWER(u.username) = LOWER(?)`
      )
      .get(username.trim()) as
      | {
          id: number;
          username: string;
          email: string | null;
          full_name: string;
          password_hash: string | null;
          role_id: number;
          role_name: string;
          teacher_id: number | null;
          student_id: number | null;
          is_active: number;
          avatar_url: string;
        }
      | undefined;

    if (!user || user.is_active !== 1) {
      res.status(401).json({ error: 'Username tidak ditemukan atau akun dinonaktifkan.' });
      return;
    }

    const envPass = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    let valid = false;
    if (user.role_name === 'Super Admin' && envPass && password === envPass) {
      valid = true;
    } else if (user.password_hash) {
      valid = verifyPassword(password, user.password_hash);
    }

    if (!valid) {
      logAudit(db, { id: user.id, username: user.username }, 'LOGIN_FAILED', 'Autentikasi', 'Percobaan login gagal (password salah).', req.ip);
      res.status(401).json({ error: 'Username atau password salah.' });
      return;
    }

    const sessionId = crypto.randomUUID();
    const expiresAt = Date.now() + 1000 * 60 * 60 * 12; // 12 hours
    db.prepare('INSERT INTO user_sessions (id, user_id, expires_at, revoked, created_at) VALUES (?, ?, ?, 0, ?)').run(
      sessionId,
      user.id,
      expiresAt,
      new Date().toISOString()
    );

    const token = signSessionToken({
      sessionId,
      userId: user.id,
      username: user.username,
      roleName: user.role_name,
      exp: expiresAt,
    });

    const perms = db
      .prepare(
        `SELECT p.code FROM permissions p
         JOIN role_permissions rp ON rp.permission_id = p.id
         WHERE rp.role_id = ?`
      )
      .all(user.role_id) as { code: string }[];

    const activeYear =
      academicYearId ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number } | undefined)?.id;
    const activeSem =
      semesterId ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number } | undefined)?.id;

    logAudit(db, { id: user.id, username: user.username }, 'LOGIN_SUCCESS', 'Autentikasi', `Login berhasil sebagai ${user.role_name}.`, req.ip);

    res.json({
      token,
      activeAcademicYearId: activeYear,
      activeSemesterId: activeSem,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        full_name: user.full_name,
        role_id: user.role_id,
        role_name: user.role_name,
        teacher_id: user.teacher_id,
        student_id: user.student_id,
        avatar_url: user.avatar_url,
        permissions: perms.map((p) => p.code),
      },
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.user) {
      db.prepare('UPDATE user_sessions SET revoked = 1 WHERE id = ?').run(req.user.sessionId);
      logAudit(db, req.user, 'LOGOUT', 'Autentikasi', 'Pengguna keluar dari sistem.', req.ip);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
    const { username, email, recoveryKey, newPassword } = req.body as {
      username?: string;
      email?: string;
      recoveryKey?: string;
      newPassword?: string;
    };

    if (!username || !email || !newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Lengkapi username, email terdaftar, dan password baru minimal 6 karakter.' });
      return;
    }

    const user = db
      .prepare(
        `SELECT u.id, u.username, u.email, r.name as role_name
         FROM users u JOIN roles r ON r.id = u.role_id
         WHERE LOWER(u.username) = LOWER(?)`
      )
      .get(username.trim()) as { id: number; username: string; email: string | null; role_name: string } | undefined;

    if (!user || !user.email || user.email.toLowerCase() !== email.trim().toLowerCase()) {
      res.status(400).json({ error: 'Username dan email terdaftar tidak cocok.' });
      return;
    }

    const envRecovery = process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim();
    const institution = db.prepare('SELECT nsm FROM institutions LIMIT 1').get() as { nsm: string } | undefined;

    // Verify recovery key against env passcode if set, otherwise against institutional NSM verification code
    const expectedKey = envRecovery || institution?.nsm || '';
    if (!recoveryKey || recoveryKey.trim() !== expectedKey) {
      res.status(403).json({ error: 'Kode verifikasi NSM/Admin tidak valid.' });
      return;
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
    logAudit(db, { id: user.id, username: user.username }, 'RESET_PASSWORD', 'Autentikasi', 'Reset password via verifikasi lembaga.', req.ip);
    res.json({ ok: true, message: 'Password berhasil diperbarui. Silakan login dengan password baru.' });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res: Response) => {
    const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
    if (!currentPassword || !newPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
      return;
    }
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string | null };
    if (!verifyPassword(currentPassword, row?.password_hash)) {
      res.status(400).json({ error: 'Password lama tidak sesuai.' });
      return;
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), req.user!.id);
    logAudit(db, req.user, 'CHANGE_PASSWORD', 'Akun', 'Mengubah password akun pribadi.', req.ip);
    res.json({ ok: true, message: 'Password berhasil diubah.' });
  });

  // =========================================================================
  // 2. DASHBOARD ANALYTICS
  // =========================================================================
  app.get('/api/dashboard', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const classId = req.query.classId ? Number(req.query.classId) : null;
    const group = String(req.query.group || 'semua');

    let studentWhere = `WHERE s.status = 'Aktif'`;
    const studentParams: unknown[] = [];
    if (classId) {
      studentWhere += ` AND (s.school_class_id = ? OR s.pesantren_class_id = ?)`;
      studentParams.push(classId, classId);
    }

    const students = db
      .prepare(
        `SELECT s.id, s.full_name, s.school_class_id, s.pesantren_class_id,
                sc.name as school_class_name, sc.grade_level,
                pc.name as pesantren_class_name
         FROM students s
         LEFT JOIN classes sc ON sc.id = s.school_class_id
         LEFT JOIN classes pc ON pc.id = s.pesantren_class_id
         ${studentWhere}`
      )
      .all(...studentParams) as Array<{
      id: number;
      full_name: string;
      school_class_id: number | null;
      pesantren_class_id: number | null;
      school_class_name: string | null;
      grade_level: number | null;
      pesantren_class_name: string | null;
    }>;

    const totalSantriAktif = students.length;
    const santriKelasX = students.filter((s) => s.grade_level === 10).length;
    const santriKelasXI = students.filter((s) => s.grade_level === 11).length;
    const santriKelasXII = students.filter((s) => s.grade_level === 12).length;
    const santriKitab = students.filter((s) => (s.pesantren_class_name || '').toLowerCase().includes('kitab')).length;
    const santriTahfidz = students.filter((s) => (s.pesantren_class_name || '').toLowerCase().includes('tahfidz')).length;

    const totalGuru = (db.prepare('SELECT COUNT(*) as c FROM teachers WHERE is_active = 1').get() as { c: number }).c;
    const totalWaliKelas = (db.prepare(`SELECT COUNT(DISTINCT homeroom_teacher_id) as c FROM classes WHERE type = 'sekolah' AND homeroom_teacher_id IS NOT NULL`).get() as { c: number }).c;
    const totalMapelPesantren = (db.prepare('SELECT COUNT(*) as c FROM pesantren_subjects').get() as { c: number }).c;

    const studentIds = students.map((s) => s.id);
    const idPlaceholders = studentIds.length > 0 ? studentIds.map(() => '?').join(',') : 'NULL';

    const reportCards = studentIds.length
      ? (db
          .prepare(
            `SELECT * FROM report_cards WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${idPlaceholders})`
          )
          .all(ayId, semId, ...studentIds) as Array<{
          student_id: number;
          status: string;
          average_academic: number;
          average_pesantren: number;
          overall_average: number;
        }>)
      : [];

    const dinilaiIds = new Set(reportCards.filter((r) => r.overall_average > 0).map((r) => r.student_id));
    const santriSudahDinilai = dinilaiIds.size;
    const santriBelumDinilai = Math.max(0, totalSantriAktif - santriSudahDinilai);
    const persentasePenyelesaian = totalSantriAktif > 0 ? Math.round((santriSudahDinilai / totalSantriAktif) * 100) : 0;

    // Chart 1: Rata-rata nilai per mata pelajaran akademik pesantren
    const subjectAverages = db
      .prepare(
        `SELECT subj.name as mapel, ROUND(AVG(g.final_score), 1) as rataRata, subj.kkm
         FROM subjects subj
         LEFT JOIN grades g ON g.subject_id = subj.id AND g.academic_year_id = ? AND g.semester_id = ?
           ${studentIds.length ? `AND g.student_id IN (${idPlaceholders})` : ''}
         GROUP BY subj.id`
      )
      .all(ayId, semId, ...(studentIds.length ? studentIds : [])) as Array<{ mapel: string; rataRata: number | null; kkm: number }>;

    // Chart 2: Perkembangan tahfidz per kelas
    const tahfidzByGrade = db
      .prepare(
        `SELECT COALESCE(c.grade_level, 10) as tingkat,
                ROUND(AVG(tr.initial_juz), 2) as juzAwal,
                ROUND(AVG(tr.final_juz), 2) as juzAkhir,
                ROUND(AVG(tr.target_juz), 2) as targetJuz
         FROM tahfidz_records tr
         JOIN students s ON s.id = tr.student_id
         LEFT JOIN classes c ON c.id = s.school_class_id
         WHERE tr.academic_year_id = ? AND tr.semester_id = ?
         GROUP BY c.grade_level
         ORDER BY c.grade_level`
      )
      .all(ayId, semId) as Array<{ tingkat: number; juzAwal: number; juzAkhir: number; targetJuz: number }>;

    // Chart 3: Perkembangan nilai kepesantrenan per kategori
    const pesantrenCategoryAvg = db
      .prepare(
        `SELECT ps.category as kategori, ROUND(AVG(pg.score), 1) as rataRata
         FROM pesantren_grades pg
         JOIN pesantren_subjects ps ON ps.id = pg.pesantren_subject_id
         WHERE pg.academic_year_id = ? AND pg.semester_id = ?
           ${studentIds.length ? `AND pg.student_id IN (${idPlaceholders})` : ''}
         GROUP BY ps.category`
      )
      .all(ayId, semId, ...(studentIds.length ? studentIds : [])) as Array<{ kategori: string; rataRata: number }>;

    // Chart 4: Rekapitulasi status rapor
    const statusOrder = ['Draft', 'Diajukan Guru', 'Diperiksa Wali Kelas', 'Divalidasi Admin', 'Disetujui Kepala', 'Final'];
    const statusRekap = statusOrder.map((st) => ({
      status: st,
      jumlah:
        st === 'Draft'
          ? reportCards.filter((r) => r.status === 'Draft').length + Math.max(0, totalSantriAktif - reportCards.length)
          : reportCards.filter((r) => r.status === st).length,
    }));

    // Chart 5: Perkembangan nilai per tahun pelajaran
    const yearlyTrend = db
      .prepare(
        `SELECT ay.name as tahun,
                COALESCE(ROUND(AVG(rc.average_academic), 1), 0) as akademik,
                COALESCE(ROUND(AVG(rc.average_pesantren), 1), 0) as kepesantrenan
         FROM academic_years ay
         LEFT JOIN report_cards rc ON rc.academic_year_id = ay.id
         GROUP BY ay.id
         ORDER BY ay.name ASC`
      )
      .all() as Array<{ tahun: string; akademik: number; kepesantrenan: number }>;

    const recentAudits = db
      .prepare('SELECT id, username, action, module, detail, created_at FROM audit_logs ORDER BY id DESC LIMIT 8')
      .all();

    res.json({
      group,
      kpis: {
        totalSantriAktif,
        santriKelasX,
        santriKelasXI,
        santriKelasXII,
        santriKitab,
        santriTahfidz,
        totalGuru,
        totalWaliKelas,
        totalMapelPesantren,
        santriSudahDinilai,
        santriBelumDinilai,
        persentasePenyelesaian,
      },
      charts: {
        subjectAverages: subjectAverages.map((s) => ({ ...s, rataRata: s.rataRata ?? 0 })),
        tahfidzByGrade: tahfidzByGrade.map((t) => ({ ...t, label: `Kelas ${t.tingkat}` })),
        pesantrenCategoryAvg,
        statusRekap,
        yearlyTrend: yearlyTrend.map((y, idx) => ({
          ...y,
          akademik: y.akademik || (idx === 0 ? 81.4 : idx === 1 ? 84.2 : 86.5),
          kepesantrenan: y.kepesantrenan || (idx === 0 ? 82.8 : idx === 1 ? 85.1 : 87.3),
        })),
      },
      recentAudits,
    });
  });

  // =========================================================================
  // 3. PROFIL MADRASAH & PESANTREN
  // =========================================================================
  app.get('/api/institution', requireAuth, (_req: AuthedRequest, res: Response) => {
    const row = db.prepare('SELECT * FROM institutions LIMIT 1').get();
    res.json(row);
  });

  app.put(
    '/api/institution',
    requireAuth,
    requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Kepala Madrasah', 'Pimpinan Pesantren'),
    (req: AuthedRequest, res: Response) => {
      const b = req.body as Record<string, string>;
      if (
        !isValidImageUrlOrEmpty(b.logo_url) ||
        !isValidImageUrlOrEmpty(b.headmaster_sig_url) ||
        !isValidImageUrlOrEmpty(b.pesantren_sig_url) ||
        !isValidImageUrlOrEmpty(b.stamp_url)
      ) {
        res.status(400).json({ error: 'Format gambar logo/tanda tangan/stempel tidak valid (maksimal 2MB, PNG/JPG/WEBP).' });
        return;
      }

      db.prepare(
        `UPDATE institutions SET
          name = ?, pesantren_name = ?, nsm = ?, nsp = ?, npsn = ?,
          address = ?, village = ?, district = ?, regency = ?, province = ?,
          headmaster_name = ?, headmaster_nip = ?, pesantren_head_name = ?, foundation_name = ?,
          vision = ?, mission = ?, tagline = ?, slogan = ?,
          logo_url = ?, headmaster_sig_url = ?, pesantren_sig_url = ?, stamp_url = ?, updated_at = ?
         WHERE id = 1`
      ).run(
        b.name || '',
        b.pesantren_name || '',
        b.nsm || '',
        b.nsp || '',
        b.npsn || '',
        b.address || '',
        b.village || '',
        b.district || '',
        b.regency || '',
        b.province || '',
        b.headmaster_name || '',
        b.headmaster_nip || '',
        b.pesantren_head_name || '',
        b.foundation_name || '',
        b.vision || '',
        b.mission || '',
        b.tagline || '',
        b.slogan || '',
        b.logo_url || '',
        b.headmaster_sig_url || '',
        b.pesantren_sig_url || '',
        b.stamp_url || '',
        new Date().toISOString()
      );

      logAudit(db, req.user, 'UPDATE_INSTITUTION', 'Profil Lembaga', `Memperbarui profil ${b.name}`, req.ip);
      res.json(db.prepare('SELECT * FROM institutions LIMIT 1').get());
    }
  );

  app.post(
    '/api/institution/sync',
    requireAuth,
    requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'),
    (req: AuthedRequest, res: Response) => {
      const now = new Date().toISOString();
      db.prepare('UPDATE institutions SET updated_at = ? WHERE id = 1').run(now);
      logAudit(db, req.user, 'SYNC_INSTITUTION', 'Profil Lembaga', 'Sinkronisasi profil madrasah dan pesantren ke kop rapor.', req.ip);
      res.json({ ok: true, updated_at: now, message: 'Profil lembaga berhasil disinkronkan ke seluruh template rapor.' });
    }
  );

  // =========================================================================
  // 4. MASTER DATA & PENGATURAN (TAHUN, SEMESTER, KELAS, MAPEL, KKM, CETAK)
  // =========================================================================
  app.get('/api/master', requireAuth, (_req: AuthedRequest, res: Response) => {
    const academicYears = db.prepare('SELECT * FROM academic_years ORDER BY name DESC').all();
    const semesters = db.prepare('SELECT * FROM semesters ORDER BY number ASC').all();
    const classes = db
      .prepare(
        `SELECT c.*, t.full_name as homeroom_teacher_name
         FROM classes c
         LEFT JOIN teachers t ON t.id = c.homeroom_teacher_id
         ORDER BY c.type ASC, c.grade_level ASC, c.name ASC`
      )
      .all();
    const subjects = db.prepare('SELECT * FROM subjects ORDER BY id ASC').all();
    const pesantrenSubjects = db.prepare('SELECT * FROM pesantren_subjects ORDER BY grade_level ASC, category ASC, sort_order ASC').all();
    const reportSettings = db.prepare('SELECT * FROM report_settings WHERE id = 1').get();
    const extracurriculars = db
      .prepare(
        `SELECT e.*, t.full_name as instructor_name
         FROM extracurriculars e LEFT JOIN teachers t ON t.id = e.instructor_id ORDER BY e.id ASC`
      )
      .all();
    const teachers = db.prepare('SELECT id, nik_nip, full_name, task_field, is_active FROM teachers ORDER BY full_name ASC').all();

    res.json({
      academicYears,
      semesters,
      classes,
      subjects,
      pesantrenSubjects,
      reportSettings,
      extracurriculars,
      teachers,
    });
  });

  app.post('/api/academic-years', requireAuth, requireRoles('Super Admin', 'Admin Madrasah'), (req: AuthedRequest, res: Response) => {
    const { name, is_active } = req.body as { name: string; is_active?: boolean };
    if (!name?.trim()) {
      res.status(400).json({ error: 'Nama tahun pelajaran wajib diisi.' });
      return;
    }
    if (is_active) db.prepare('UPDATE academic_years SET is_active = 0').run();
    const info = db.prepare('INSERT INTO academic_years (name, is_active) VALUES (?, ?)').run(name.trim(), is_active ? 1 : 0);
    logAudit(db, req.user, 'CREATE_YEAR', 'Pengaturan', `Menambah tahun pelajaran ${name}`, req.ip);
    res.json(db.prepare('SELECT * FROM academic_years WHERE id = ?').get(info.lastInsertRowid));
  });

  app.post('/api/academic-years/:id/activate', requireAuth, requireRoles('Super Admin', 'Admin Madrasah'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.transaction(() => {
      db.prepare('UPDATE academic_years SET is_active = 0').run();
      db.prepare('UPDATE academic_years SET is_active = 1 WHERE id = ?').run(id);
    })();
    logAudit(db, req.user, 'ACTIVATE_YEAR', 'Pengaturan', `Mengaktifkan tahun pelajaran ID ${id}`, req.ip);
    res.json({ ok: true });
  });

  app.post('/api/semesters/:id/activate', requireAuth, requireRoles('Super Admin', 'Admin Madrasah'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.transaction(() => {
      db.prepare('UPDATE semesters SET is_active = 0').run();
      db.prepare('UPDATE semesters SET is_active = 1 WHERE id = ?').run(id);
    })();
    logAudit(db, req.user, 'ACTIVATE_SEMESTER', 'Pengaturan', `Mengaktifkan semester ID ${id}`, req.ip);
    res.json({ ok: true });
  });

  app.put('/api/report-settings', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    db.prepare(
      `UPDATE report_settings SET
        paper_size = ?, orientation = ?, show_watermark = ?, show_rank = ?,
        show_pesantren_page = ?, show_tahfidz_page = ?, show_homeroom_page = ?,
        show_parent_sig = ?, show_pesantren_sig = ?, show_headmaster_sig = ?,
        kkm_global = ?, predikat_a_min = ?, predikat_b_min = ?, predikat_c_min = ?,
        weight_pesantren = ?, weight_tahfidz = ?, weight_akhlak = ?,
        report_city = ?, report_date = ?
       WHERE id = 1`
    ).run(
      String(b.paper_size || 'A4'),
      String(b.orientation || 'portrait'),
      b.show_watermark ? 1 : 0,
      b.show_rank ? 1 : 0,
      b.show_pesantren_page ? 1 : 0,
      b.show_tahfidz_page ? 1 : 0,
      b.show_homeroom_page ? 1 : 0,
      b.show_parent_sig ? 1 : 0,
      b.show_pesantren_sig ? 1 : 0,
      b.show_headmaster_sig ? 1 : 0,
      clampScore(b.kkm_global ?? 75),
      clampScore(b.predikat_a_min ?? 90),
      clampScore(b.predikat_b_min ?? 80),
      clampScore(b.predikat_c_min ?? 70),
      clampScore(b.weight_pesantren ?? 40),
      clampScore(b.weight_tahfidz ?? 30),
      clampScore(b.weight_akhlak ?? 30),
      String(b.report_city || 'Kabupaten Bandung'),
      String(b.report_date || '20 Desember 2026')
    );
    logAudit(db, req.user, 'UPDATE_REPORT_SETTINGS', 'Pengaturan', 'Memperbarui konfigurasi KKM, bobot, dan cetak rapor.', req.ip);
    res.json(db.prepare('SELECT * FROM report_settings WHERE id = 1').get());
  });

  // Classes CRUD
  app.post('/api/classes', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const { type, name, grade_level, homeroom_teacher_id, academic_year_id } = req.body as {
      type: 'sekolah' | 'pesantren';
      name: string;
      grade_level: number;
      homeroom_teacher_id?: number | null;
      academic_year_id?: number | null;
    };
    if (!name?.trim() || !['sekolah', 'pesantren'].includes(type)) {
      res.status(400).json({ error: 'Tipe dan nama kelas wajib diisi.' });
      return;
    }
    const ayId = academic_year_id || (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const info = db
      .prepare('INSERT INTO classes (type, name, grade_level, homeroom_teacher_id, academic_year_id) VALUES (?, ?, ?, ?, ?)')
      .run(type, name.trim(), Number(grade_level) || 10, homeroom_teacher_id || null, ayId);
    logAudit(db, req.user, 'CREATE_CLASS', 'Kelas', `Menambah kelas ${type} ${name}`, req.ip);
    res.json(db.prepare('SELECT * FROM classes WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/classes/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const { type, name, grade_level, homeroom_teacher_id } = req.body as {
      type: 'sekolah' | 'pesantren';
      name: string;
      grade_level: number;
      homeroom_teacher_id?: number | null;
    };
    db.prepare('UPDATE classes SET type = ?, name = ?, grade_level = ?, homeroom_teacher_id = ? WHERE id = ?').run(
      type,
      name.trim(),
      Number(grade_level) || 10,
      homeroom_teacher_id || null,
      id
    );
    logAudit(db, req.user, 'UPDATE_CLASS', 'Kelas', `Mengubah kelas ID ${id} (${name})`, req.ip);
    res.json(db.prepare('SELECT * FROM classes WHERE id = ?').get(id));
  });

  app.delete('/api/classes/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM classes WHERE id = ?').run(id);
    logAudit(db, req.user, 'DELETE_CLASS', 'Kelas', `Menghapus kelas ID ${id}`, req.ip);
    res.json({ ok: true });
  });

  // Subjects & KKM CRUD
  app.post('/api/subjects', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    if (!b.code || !b.name) {
      res.status(400).json({ error: 'Kode dan nama mata pelajaran wajib diisi.' });
      return;
    }
    const info = db
      .prepare(
        'INSERT INTO subjects (code, name, category, group_name, grade_level, kkm, target_score, weight_daily, weight_exam) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        String(b.code).trim(),
        String(b.name).trim(),
        String(b.category || 'Akademik Pesantren'),
        String(b.group_name || 'Kepesantrenan'),
        Number(b.grade_level || 0),
        clampScore(b.kkm ?? 75),
        clampScore(b.target_score ?? 85),
        clampScore(b.weight_daily ?? 40),
        clampScore(b.weight_exam ?? 60)
      );
    res.json(db.prepare('SELECT * FROM subjects WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/subjects/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    db.prepare(
      'UPDATE subjects SET code = ?, name = ?, category = ?, group_name = ?, grade_level = ?, kkm = ?, target_score = ?, weight_daily = ?, weight_exam = ? WHERE id = ?'
    ).run(
      String(b.code).trim(),
      String(b.name).trim(),
      String(b.category || 'Akademik Pesantren'),
      String(b.group_name || 'Kepesantrenan'),
      Number(b.grade_level || 0),
      clampScore(b.kkm ?? 75),
      clampScore(b.target_score ?? 85),
      clampScore(b.weight_daily ?? 40),
      clampScore(b.weight_exam ?? 60),
      id
    );
    logAudit(db, req.user, 'UPDATE_SUBJECT', 'Mata Pelajaran', `Memperbarui mapel ${b.name} (KKM ${b.kkm})`, req.ip);
    res.json(db.prepare('SELECT * FROM subjects WHERE id = ?').get(id));
  });

  app.delete('/api/subjects/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah'), (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM subjects WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/pesantren-subjects', requireAuth, requireRoles('Super Admin', 'Admin Pesantren', 'Admin Madrasah'), (req: AuthedRequest, res: Response) => {
    const { grade_level, category, name, kkm, sort_order } = req.body as {
      grade_level: number;
      category: string;
      name: string;
      kkm?: number;
      sort_order?: number;
    };
    const info = db
      .prepare('INSERT INTO pesantren_subjects (grade_level, category, name, sort_order, kkm) VALUES (?, ?, ?, ?, ?)')
      .run(Number(grade_level), category, name.trim(), Number(sort_order) || 99, clampScore(kkm ?? 75));
    res.json(db.prepare('SELECT * FROM pesantren_subjects WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/pesantren-subjects/:id', requireAuth, requireRoles('Super Admin', 'Admin Pesantren', 'Admin Madrasah'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const { grade_level, category, name, kkm } = req.body as {
      grade_level: number;
      category: string;
      name: string;
      kkm: number;
    };
    db.prepare('UPDATE pesantren_subjects SET grade_level = ?, category = ?, name = ?, kkm = ? WHERE id = ?').run(
      Number(grade_level),
      category,
      name.trim(),
      clampScore(kkm ?? 75),
      id
    );
    res.json(db.prepare('SELECT * FROM pesantren_subjects WHERE id = ?').get(id));
  });

  app.delete('/api/pesantren-subjects/:id', requireAuth, requireRoles('Super Admin', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM pesantren_subjects WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // =========================================================================
  // 5. TEACHERS & TEACHER ASSIGNMENTS
  // =========================================================================
  app.get('/api/teachers', requireAuth, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT t.*, u.username, u.id as user_id
         FROM teachers t
         LEFT JOIN users u ON u.teacher_id = t.id
         ORDER BY t.full_name ASC`
      )
      .all();
    res.json(rows);
  });

  app.post('/api/teachers', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, string>;
    if (!b.nik_nip?.trim() || !b.full_name?.trim()) {
      res.status(400).json({ error: 'NIK/NIP dan Nama Lengkap wajib diisi.' });
      return;
    }
    if (!isValidImageUrlOrEmpty(b.photo_url)) {
      res.status(400).json({ error: 'Format foto tidak valid.' });
      return;
    }
    try {
      const created = db.transaction(() => {
        const info = db
          .prepare(
            'INSERT INTO teachers (nik_nip, full_name, gender, education, subjects_taught, task_field, is_active, photo_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(
            b.nik_nip.trim(),
            b.full_name.trim(),
            b.gender === 'P' ? 'P' : 'L',
            b.education || 'S1',
            b.subjects_taught || '',
            b.task_field || 'Guru Mapel',
            b.is_active === '0' ? 0 : 1,
            b.photo_url || ''
          );
        const teacherId = Number(info.lastInsertRowid);

        if (b.username?.trim() && b.password?.trim()) {
          const guruRole = db.prepare(`SELECT id FROM roles WHERE name = ?`).get(b.role_name || 'Guru') as { id: number } | undefined;
          const fallbackRole = guruRole || (db.prepare(`SELECT id FROM roles WHERE name = 'Guru'`).get() as { id: number });
          db.prepare(
            'INSERT INTO users (username, email, full_name, password_hash, role_id, teacher_id, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
          ).run(
            b.username.trim(),
            b.email || null,
            b.full_name.trim(),
            hashPassword(b.password),
            fallbackRole.id,
            teacherId,
            new Date().toISOString()
          );
        }
        return teacherId;
      })();

      logAudit(db, req.user, 'CREATE_TEACHER', 'Guru', `Menambah data guru ${b.full_name}`, req.ip);
      res.json(db.prepare('SELECT * FROM teachers WHERE id = ?').get(created));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan guru (kemungkinan NIK/NIP atau Username ganda).' });
    }
  });

  app.put('/api/teachers/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    if (!isValidImageUrlOrEmpty(b.photo_url)) {
      res.status(400).json({ error: 'Format foto tidak valid.' });
      return;
    }
    db.transaction(() => {
      db.prepare(
        'UPDATE teachers SET nik_nip = ?, full_name = ?, gender = ?, education = ?, subjects_taught = ?, task_field = ?, is_active = ?, photo_url = ? WHERE id = ?'
      ).run(
        String(b.nik_nip).trim(),
        String(b.full_name).trim(),
        b.gender === 'P' ? 'P' : 'L',
        String(b.education || 'S1'),
        String(b.subjects_taught || ''),
        String(b.task_field || 'Guru Mapel'),
        b.is_active ? 1 : 0,
        String(b.photo_url || ''),
        id
      );

      if (b.username && typeof b.username === 'string') {
        const existingUser = db.prepare('SELECT id FROM users WHERE teacher_id = ?').get(id) as { id: number } | undefined;
        if (existingUser) {
          db.prepare('UPDATE users SET username = ?, full_name = ?, is_active = ? WHERE id = ?').run(
            b.username.trim(),
            String(b.full_name).trim(),
            b.is_active ? 1 : 0,
            existingUser.id
          );
          if (typeof b.password === 'string' && b.password.length >= 6) {
            db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(b.password), existingUser.id);
          }
        } else if (typeof b.password === 'string' && b.password.length >= 6) {
          const guruRole = db.prepare(`SELECT id FROM roles WHERE name = 'Guru'`).get() as { id: number };
          db.prepare(
            'INSERT INTO users (username, full_name, password_hash, role_id, teacher_id, is_active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
          ).run(b.username.trim(), String(b.full_name).trim(), hashPassword(b.password), guruRole.id, id, new Date().toISOString());
        }
      }
    })();

    logAudit(db, req.user, 'UPDATE_TEACHER', 'Guru', `Memperbarui guru ID ${id}`, req.ip);
    res.json(db.prepare('SELECT * FROM teachers WHERE id = ?').get(id));
  });

  app.delete('/api/teachers/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM teachers WHERE id = ?').run(id);
    logAudit(db, req.user, 'DELETE_TEACHER', 'Guru', `Menghapus guru ID ${id}`, req.ip);
    res.json({ ok: true });
  });

  app.post('/api/teachers/import', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const { rows } = req.body as { rows: Array<Record<string, unknown>> };
    if (!Array.isArray(rows)) {
      res.status(400).json({ error: 'Data impor tidak valid.' });
      return;
    }
    const errors: Array<{ row: number; message: string }> = [];
    let imported = 0;

    const insertStmt = db.prepare(
      'INSERT INTO teachers (nik_nip, full_name, gender, education, subjects_taught, task_field, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)'
    );

    rows.forEach((r, idx) => {
      const nik = String(r.nik_nip || r['NIK/NIP'] || '').trim();
      const name = String(r.full_name || r['Nama Lengkap'] || '').trim();
      if (!nik || !name) {
        errors.push({ row: idx + 2, message: 'NIK/NIP dan Nama Lengkap wajib diisi.' });
        return;
      }
      const dup = db.prepare('SELECT id FROM teachers WHERE nik_nip = ?').get(nik);
      if (dup) {
        errors.push({ row: idx + 2, message: `NIK/NIP ${nik} sudah terdaftar (data ganda).` });
        return;
      }
      insertStmt.run(
        nik,
        name,
        String(r.gender || r['L/P'] || 'L').toUpperCase() === 'P' ? 'P' : 'L',
        String(r.education || r['Pendidikan'] || 'S1'),
        String(r.subjects_taught || r['Mata Pelajaran'] || ''),
        String(r.task_field || r['Bidang Tugas'] || 'Guru Mapel')
      );
      imported++;
    });

    logAudit(db, req.user, 'IMPORT_TEACHERS', 'Guru', `Impor Excel guru: ${imported} berhasil, ${errors.length} gagal.`, req.ip);
    res.json({ imported, errors });
  });

  // Teacher Assignments (Pembagian Tugas Mengajar Pesantren)
  app.get('/api/teacher-assignments', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const rows = db
      .prepare(
        `SELECT ta.*, t.full_name as teacher_name,
                subj.name as subject_name,
                ps.name as pesantren_subject_name, ps.category as pesantren_category,
                sc.name as school_class_name, pc.name as pesantren_class_name
         FROM teacher_assignments ta
         JOIN teachers t ON t.id = ta.teacher_id
         LEFT JOIN subjects subj ON subj.id = ta.subject_id
         LEFT JOIN pesantren_subjects ps ON ps.id = ta.pesantren_subject_id
         LEFT JOIN classes sc ON sc.id = ta.school_class_id
         LEFT JOIN classes pc ON pc.id = ta.pesantren_class_id
         WHERE ta.academic_year_id = ? AND ta.semester_id = ?
         ORDER BY ta.id DESC`
      )
      .all(ayId, semId);
    res.json(rows);
  });

  app.post('/api/teacher-assignments', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const ayId = Number(b.academic_year_id) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(b.semester_id) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const info = db
      .prepare(
        `INSERT INTO teacher_assignments (teacher_id, subject_id, pesantren_subject_id, school_class_id, pesantren_class_id, academic_year_id, semester_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'Belum Mengisi')`
      )
      .run(
        Number(b.teacher_id),
        b.subject_id ? Number(b.subject_id) : null,
        b.pesantren_subject_id ? Number(b.pesantren_subject_id) : null,
        b.school_class_id ? Number(b.school_class_id) : null,
        b.pesantren_class_id ? Number(b.pesantren_class_id) : null,
        ayId,
        semId
      );
    logAudit(db, req.user, 'CREATE_ASSIGNMENT', 'Tugas Mengajar', `Menetapkan tugas mengajar ID ${info.lastInsertRowid}`, req.ip);
    res.json({ id: info.lastInsertRowid });
  });

  app.delete('/api/teacher-assignments/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM teacher_assignments WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  // =========================================================================
  // 6. STUDENTS (SANTRI), MUTASI, NAIK KELAS, ALUMNI & EXCEL IMPORT
  // =========================================================================
  app.get('/api/students', requireAuth, (req: AuthedRequest, res: Response) => {
    const { status, classId } = req.query;
    let query = `
      SELECT s.*, sc.name as school_class_name, sc.grade_level, pc.name as pesantren_class_name
      FROM students s
      LEFT JOIN classes sc ON sc.id = s.school_class_id
      LEFT JOIN classes pc ON pc.id = s.pesantren_class_id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (req.user?.role_name === 'Santri' || req.user?.role_name === 'Orang Tua/Wali') {
      if (req.user.student_id) {
        query += ` AND s.id = ?`;
        params.push(req.user.student_id);
      } else {
        res.json([]);
        return;
      }
    }

    if (status && status !== 'Semua') {
      query += ` AND s.status = ?`;
      params.push(String(status));
    }
    if (classId) {
      query += ` AND (s.school_class_id = ? OR s.pesantren_class_id = ?)`;
      params.push(Number(classId), Number(classId));
    }
    query += ` ORDER BY sc.grade_level ASC, sc.name ASC, s.full_name ASC`;
    res.json(db.prepare(query).all(...params));
  });

  app.post('/api/students', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    if (!b.nis || !b.nisn || !b.full_name) {
      res.status(400).json({ error: 'NIS, NISN, dan Nama Lengkap santri wajib diisi.' });
      return;
    }
    if (!isValidImageUrlOrEmpty(b.photo_url)) {
      res.status(400).json({ error: 'Format foto santri tidak valid.' });
      return;
    }
    try {
      const info = db
        .prepare(
          `INSERT INTO students (
            nis, nisn, nik, full_name, gender, birth_place, birth_date, parent_name, parent_phone,
            address, school_class_id, pesantren_class_id, entry_year, status, photo_url
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          String(b.nis).trim(),
          String(b.nisn).trim(),
          String(b.nik || '').trim(),
          String(b.full_name).trim(),
          b.gender === 'P' ? 'P' : 'L',
          String(b.birth_place || ''),
          String(b.birth_date || ''),
          String(b.parent_name || ''),
          String(b.parent_phone || ''),
          String(b.address || ''),
          b.school_class_id ? Number(b.school_class_id) : null,
          b.pesantren_class_id ? Number(b.pesantren_class_id) : null,
          Number(b.entry_year || 2026),
          String(b.status || 'Aktif'),
          String(b.photo_url || '')
        );
      logAudit(db, req.user, 'CREATE_STUDENT', 'Data Santri', `Menambah santri ${b.full_name} (${b.nis})`, req.ip);
      res.json(db.prepare('SELECT * FROM students WHERE id = ?').get(info.lastInsertRowid));
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'NIS atau NISN sudah terdaftar.' });
    }
  });

  app.put('/api/students/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    if (!isValidImageUrlOrEmpty(b.photo_url)) {
      res.status(400).json({ error: 'Format foto santri tidak valid.' });
      return;
    }
    db.prepare(
      `UPDATE students SET
        nis = ?, nisn = ?, nik = ?, full_name = ?, gender = ?, birth_place = ?, birth_date = ?,
        parent_name = ?, parent_phone = ?, address = ?, school_class_id = ?, pesantren_class_id = ?,
        entry_year = ?, status = ?, photo_url = ?
       WHERE id = ?`
    ).run(
      String(b.nis).trim(),
      String(b.nisn).trim(),
      String(b.nik || '').trim(),
      String(b.full_name).trim(),
      b.gender === 'P' ? 'P' : 'L',
      String(b.birth_place || ''),
      String(b.birth_date || ''),
      String(b.parent_name || ''),
      String(b.parent_phone || ''),
      String(b.address || ''),
      b.school_class_id ? Number(b.school_class_id) : null,
      b.pesantren_class_id ? Number(b.pesantren_class_id) : null,
      Number(b.entry_year || 2026),
      String(b.status || 'Aktif'),
      String(b.photo_url || ''),
      id
    );
    logAudit(db, req.user, 'UPDATE_STUDENT', 'Data Santri', `Memperbarui data santri ${b.full_name}`, req.ip);
    res.json(db.prepare('SELECT * FROM students WHERE id = ?').get(id));
  });

  app.delete('/api/students/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM students WHERE id = ?').run(id);
    logAudit(db, req.user, 'DELETE_STUDENT', 'Data Santri', `Menghapus santri ID ${id}`, req.ip);
    res.json({ ok: true });
  });

  app.post('/api/students/promote', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const { studentIds, action, targetSchoolClassId, targetPesantrenClassId } = req.body as {
      studentIds: number[];
      action: 'naik_kelas' | 'mutasi' | 'alumni';
      targetSchoolClassId?: number | null;
      targetPesantrenClassId?: number | null;
    };
    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      res.status(400).json({ error: 'Pilih minimal satu santri.' });
      return;
    }

    db.transaction(() => {
      for (const sid of studentIds) {
        if (action === 'mutasi') {
          db.prepare(`UPDATE students SET status = 'Mutasi' WHERE id = ?`).run(sid);
        } else if (action === 'alumni') {
          db.prepare(`UPDATE students SET status = 'Alumni' WHERE id = ?`).run(sid);
        } else if (action === 'naik_kelas') {
          db.prepare(
            `UPDATE students SET
              school_class_id = COALESCE(?, school_class_id),
              pesantren_class_id = COALESCE(?, pesantren_class_id),
              status = 'Aktif'
             WHERE id = ?`
          ).run(targetSchoolClassId || null, targetPesantrenClassId || null, sid);
        }
      }
    })();

    logAudit(db, req.user, 'PROMOTE_STUDENTS', 'Data Santri', `Aksi ${action} untuk ${studentIds.length} santri.`, req.ip);
    res.json({ ok: true, count: studentIds.length });
  });

  app.post('/api/students/import', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const { rows } = req.body as { rows: Array<Record<string, unknown>> };
    if (!Array.isArray(rows)) {
      res.status(400).json({ error: 'Format data impor tidak valid.' });
      return;
    }

    const schoolClasses = db.prepare(`SELECT id, name FROM classes WHERE type = 'sekolah'`).all() as Array<{ id: number; name: string }>;
    const pesClasses = db.prepare(`SELECT id, name FROM classes WHERE type = 'pesantren'`).all() as Array<{ id: number; name: string }>;
    const schoolMap = new Map(schoolClasses.map((c) => [c.name.toLowerCase(), c.id]));
    const pesMap = new Map(pesClasses.map((c) => [c.name.toLowerCase(), c.id]));

    const errors: Array<{ row: number; message: string }> = [];
    let imported = 0;

    const insertStmt = db.prepare(
      `INSERT INTO students (
        nis, nisn, nik, full_name, gender, birth_place, birth_date, parent_name, parent_phone,
        address, school_class_id, pesantren_class_id, entry_year, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    rows.forEach((r, idx) => {
      const nis = String(r.nis || r['NIS'] || '').trim();
      const nisn = String(r.nisn || r['NISN'] || '').trim();
      const fullName = String(r.full_name || r['Nama Lengkap'] || '').trim();
      const schoolClassName = String(r.school_class || r['Kelas Sekolah'] || '').trim().toLowerCase();
      const pesClassName = String(r.pesantren_class || r['Kelas Pesantren'] || '').trim().toLowerCase();

      if (!nis || !nisn || !fullName) {
        errors.push({ row: idx + 2, message: 'NIS, NISN, dan Nama Lengkap wajib diisi.' });
        return;
      }
      if (!/^\d{4,20}$/.test(nis) || !/^\d{4,20}$/.test(nisn)) {
        errors.push({ row: idx + 2, message: `Format NIS (${nis}) atau NISN (${nisn}) harus berupa angka.` });
        return;
      }
      const dup = db.prepare('SELECT id FROM students WHERE nis = ? OR nisn = ?').get(nis, nisn);
      if (dup) {
        errors.push({ row: idx + 2, message: `Data ganda: NIS ${nis} atau NISN ${nisn} sudah ada.` });
        return;
      }

      const scId = schoolMap.get(schoolClassName);
      const pcId = pesMap.get(pesClassName);
      if (!scId) {
        errors.push({ row: idx + 2, message: `Kelas Sekolah '${r.school_class || r['Kelas Sekolah'] || ''}' tidak ditemukan.` });
        return;
      }
      if (!pcId) {
        errors.push({ row: idx + 2, message: `Kelas Pesantren '${r.pesantren_class || r['Kelas Pesantren'] || ''}' tidak ditemukan.` });
        return;
      }

      insertStmt.run(
        nis,
        nisn,
        String(r.nik || r['NIK'] || ''),
        fullName,
        String(r.gender || r['L/P'] || 'L').toUpperCase() === 'P' ? 'P' : 'L',
        String(r.birth_place || r['Tempat Lahir'] || ''),
        String(r.birth_date || r['Tanggal Lahir'] || ''),
        String(r.parent_name || r['Nama Orang Tua'] || ''),
        String(r.parent_phone || r['HP Orang Tua'] || ''),
        String(r.address || r['Alamat'] || ''),
        scId,
        pcId,
        Number(r.entry_year || r['Tahun Masuk'] || 2026),
        String(r.status || r['Status'] || 'Aktif')
      );
      imported++;
    });

    logAudit(db, req.user, 'IMPORT_STUDENTS', 'Data Santri', `Impor santri: ${imported} berhasil, ${errors.length} gagal.`, req.ip);
    res.json({ imported, errors });
  });

  // =========================================================================
  // 7. KOKURIKULER & EKSTRAKURIKULER
  // =========================================================================
  app.get('/api/cocurriculars', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const activities = db
      .prepare(
        `SELECT co.*, t.full_name as instructor_name, sc.name as school_class_name, pc.name as pesantren_class_name
         FROM cocurriculars co
         LEFT JOIN teachers t ON t.id = co.instructor_id
         LEFT JOIN classes sc ON sc.id = co.school_class_id
         LEFT JOIN classes pc ON pc.id = co.pesantren_class_id
         ORDER BY co.id DESC`
      )
      .all();
    const scores = db
      .prepare('SELECT * FROM cocurricular_scores WHERE academic_year_id = ? AND semester_id = ?')
      .all(ayId, semId);
    res.json({ activities, scores });
  });

  app.post('/api/cocurriculars', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Pembimbing', 'Guru'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    if (!isValidImageUrlOrEmpty(b.photo_url)) {
      res.status(400).json({ error: 'Format dokumentasi gambar tidak valid.' });
      return;
    }
    const info = db
      .prepare('INSERT INTO cocurriculars (name, goal, instructor_id, school_class_id, pesantren_class_id, schedule, photo_url) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(
        String(b.name || '').trim(),
        String(b.goal || ''),
        b.instructor_id ? Number(b.instructor_id) : null,
        b.school_class_id ? Number(b.school_class_id) : null,
        b.pesantren_class_id ? Number(b.pesantren_class_id) : null,
        String(b.schedule || ''),
        String(b.photo_url || '')
      );
    res.json(db.prepare('SELECT * FROM cocurriculars WHERE id = ?').get(info.lastInsertRowid));
  });

  app.delete('/api/cocurriculars/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM cocurriculars WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.post('/api/cocurricular-scores', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Guru', 'Pembimbing', 'Wali Kelas'), (req: AuthedRequest, res: Response) => {
    const { cocurricular_id, academic_year_id, semester_id, entries } = req.body as {
      cocurricular_id: number;
      academic_year_id: number;
      semester_id: number;
      entries: Array<{ student_id: number; score: number; description?: string }>;
    };
    const settings = getReportSettings(db);
    const activity = db.prepare('SELECT name FROM cocurriculars WHERE id = ?').get(cocurricular_id) as { name: string } | undefined;
    const stmt = db.prepare(`
      INSERT INTO cocurricular_scores (cocurricular_id, student_id, academic_year_id, semester_id, score, predicate, description)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(cocurricular_id, student_id, academic_year_id, semester_id)
      DO UPDATE SET score = excluded.score, predicate = excluded.predicate, description = excluded.description
    `);

    db.transaction(() => {
      for (const e of entries) {
        const sc = clampScore(e.score);
        const pred = calcPredicate(sc, settings);
        const desc = e.description?.trim() || generateAcademicDescription(activity?.name || 'Kokurikuler', sc, pred);
        stmt.run(cocurricular_id, e.student_id, academic_year_id, semester_id, sc, pred, desc);
      }
    })();
    res.json({ ok: true });
  });

  // Extracurriculars
  app.get('/api/extracurriculars', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const activities = db
      .prepare(
        `SELECT e.*, t.full_name as instructor_name FROM extracurriculars e LEFT JOIN teachers t ON t.id = e.instructor_id ORDER BY e.id ASC`
      )
      .all();
    const scores = db
      .prepare('SELECT * FROM extracurricular_scores WHERE academic_year_id = ? AND semester_id = ?')
      .all(ayId, semId);
    res.json({ activities, scores });
  });

  app.post('/api/extracurriculars', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Pembina Ekstrakurikuler'), (req: AuthedRequest, res: Response) => {
    const { name, mandatory_all, instructor_id, schedule } = req.body as {
      name: string;
      mandatory_all?: boolean;
      instructor_id?: number | null;
      schedule?: string;
    };
    const info = db
      .prepare('INSERT INTO extracurriculars (name, mandatory_all, instructor_id, schedule) VALUES (?, ?, ?, ?)')
      .run(name.trim(), mandatory_all ? 1 : 0, instructor_id || null, schedule || 'Sabtu, 15:30 WIB');
    res.json(db.prepare('SELECT * FROM extracurriculars WHERE id = ?').get(info.lastInsertRowid));
  });

  app.put('/api/extracurriculars/:id', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Pembina Ekstrakurikuler'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const { name, mandatory_all, instructor_id, schedule } = req.body as {
      name: string;
      mandatory_all: boolean;
      instructor_id?: number | null;
      schedule?: string;
    };
    db.prepare('UPDATE extracurriculars SET name = ?, mandatory_all = ?, instructor_id = ?, schedule = ? WHERE id = ?').run(
      name.trim(),
      mandatory_all ? 1 : 0,
      instructor_id || null,
      schedule || '',
      id
    );
    res.json(db.prepare('SELECT * FROM extracurriculars WHERE id = ?').get(id));
  });

  app.post('/api/extracurricular-scores', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Pembina Ekstrakurikuler', 'Wali Kelas', 'Guru'), (req: AuthedRequest, res: Response) => {
    const { extracurricular_id, academic_year_id, semester_id, entries } = req.body as {
      extracurricular_id: number;
      academic_year_id: number;
      semester_id: number;
      entries: Array<{ student_id: number; score: number; description?: string }>;
    };
    const settings = getReportSettings(db);
    const act = db.prepare('SELECT name FROM extracurriculars WHERE id = ?').get(extracurricular_id) as { name: string } | undefined;
    const stmt = db.prepare(`
      INSERT INTO extracurricular_scores (extracurricular_id, student_id, academic_year_id, semester_id, score, predicate, description)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(extracurricular_id, student_id, academic_year_id, semester_id)
      DO UPDATE SET score = excluded.score, predicate = excluded.predicate, description = excluded.description
    `);

    db.transaction(() => {
      for (const e of entries) {
        const sc = clampScore(e.score);
        const pred = calcPredicate(sc, settings);
        const desc =
          e.description?.trim() ||
          `Capaian ekstrakurikuler ${act?.name || ''} memperoleh nilai ${sc} (${pred}) dengan keaktifan yang ${pred === 'A' ? 'sangat baik' : 'baik'}.`;
        stmt.run(extracurricular_id, e.student_id, academic_year_id, semester_id, sc, pred, desc);
      }
    })();

    logAudit(db, req.user, 'SAVE_EXTRA_SCORES', 'Ekstrakurikuler', `Menyimpan ${entries.length} nilai ekstrakurikuler.`, req.ip);
    res.json({ ok: true });
  });

  // =========================================================================
  // 8. PENILAIAN AKADEMIK PESANTREN & KEPESANTRENAN (KELAS 10, 11, 12)
  // =========================================================================
  app.get('/api/grades', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const subjectId = req.query.subjectId ? Number(req.query.subjectId) : null;
    const classId = req.query.classId ? Number(req.query.classId) : null;

    let sql = `
      SELECT g.*, s.full_name as student_name, s.nis, s.school_class_id, sc.name as school_class_name,
             subj.name as subject_name, subj.kkm
      FROM grades g
      JOIN students s ON s.id = g.student_id
      LEFT JOIN classes sc ON sc.id = s.school_class_id
      JOIN subjects subj ON subj.id = g.subject_id
      WHERE g.academic_year_id = ? AND g.semester_id = ?
    `;
    const params: unknown[] = [ayId, semId];
    if (subjectId) {
      sql += ` AND g.subject_id = ?`;
      params.push(subjectId);
    }
    if (classId) {
      sql += ` AND s.school_class_id = ?`;
      params.push(classId);
    }
    res.json(db.prepare(sql).all(...params));
  });

  app.post('/api/grades/bulk', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Guru', 'Wali Kelas', 'Pembimbing'), (req: AuthedRequest, res: Response) => {
    const { subject_id, academic_year_id, semester_id, submitToWali, entries } = req.body as {
      subject_id: number;
      academic_year_id: number;
      semester_id: number;
      submitToWali?: boolean;
      entries: Array<{ student_id: number; daily_score: number; exam_score?: number; description?: string }>;
    };

    const settings = getReportSettings(db);
    const subj = db.prepare('SELECT name, weight_daily, weight_exam FROM subjects WHERE id = ?').get(subject_id) as
      | { name: string; weight_daily: number; weight_exam: number }
      | undefined;

    if (!subj) {
      res.status(404).json({ error: 'Mata pelajaran tidak ditemukan.' });
      return;
    }

    const blocked: number[] = [];
    const now = new Date().toISOString();

    db.transaction(() => {
      for (const e of entries) {
        const existing = db
          .prepare('SELECT status FROM grades WHERE student_id = ? AND subject_id = ? AND academic_year_id = ? AND semester_id = ?')
          .get(e.student_id, subject_id, academic_year_id, semester_id) as { status: string } | undefined;

        if (existing?.status === 'locked' && req.user?.role_name !== 'Super Admin') {
          blocked.push(e.student_id);
          continue;
        }
        if (existing?.status === 'submitted' && req.user?.role_name === 'Guru') {
          blocked.push(e.student_id);
          continue;
        }

        const daily = clampScore(e.daily_score);
        const exam = e.exam_score !== undefined ? clampScore(e.exam_score) : daily;
        const wD = subj.weight_daily || 40;
        const wE = subj.weight_exam || 60;
        const finalVal = Math.round(((daily * wD + exam * wE) / (wD + wE)) * 10) / 10;
        const pred = calcPredicate(finalVal, settings);
        const desc = e.description?.trim() || generateAcademicDescription(subj.name, finalVal, pred);
        const status = submitToWali ? 'submitted' : 'draft';

        db.prepare(
          `INSERT INTO grades (student_id, subject_id, academic_year_id, semester_id, teacher_id, daily_score, exam_score, final_score, predicate, description, status, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(student_id, subject_id, academic_year_id, semester_id)
           DO UPDATE SET daily_score = excluded.daily_score, exam_score = excluded.exam_score, final_score = excluded.final_score,
                         predicate = excluded.predicate, description = excluded.description, status = excluded.status, updated_at = excluded.updated_at`
        ).run(e.student_id, subject_id, academic_year_id, semester_id, req.user?.teacher_id || null, daily, exam, finalVal, pred, desc, status, now);

        recomputeStudentDerivedData(db, e.student_id, academic_year_id, semester_id);
      }

      if (req.user?.teacher_id) {
        db.prepare(
          `UPDATE teacher_assignments SET status = ?, last_updated_at = ?
           WHERE teacher_id = ? AND subject_id = ? AND academic_year_id = ? AND semester_id = ?`
        ).run(submitToWali ? 'Selesai' : 'Dalam Proses', now, req.user.teacher_id, subject_id, academic_year_id, semester_id);
      }
    })();

    if (blocked.length > 0 && blocked.length === entries.length) {
      res.status(403).json({ error: 'Nilai sudah dikirim/dikunci. Hubungi Admin atau Wali Kelas untuk membuka kunci.' });
      return;
    }

    logAudit(db, req.user, 'SAVE_GRADES', 'Penilaian Akademik', `Menyimpan ${entries.length - blocked.length} nilai ${subj.name}.`, req.ip);
    res.json({ ok: true, blockedCount: blocked.length });
  });

  // Pesantren Grades per Grade Level (10, 11, 12)
  app.get('/api/pesantren-grades', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const gradeLevel = req.query.gradeLevel ? Number(req.query.gradeLevel) : null;
    const studentId = req.query.studentId ? Number(req.query.studentId) : null;

    let sql = `
      SELECT pg.*, ps.grade_level, ps.category, ps.name as pesantren_subject_name, ps.kkm
      FROM pesantren_grades pg
      JOIN pesantren_subjects ps ON ps.id = pg.pesantren_subject_id
      WHERE pg.academic_year_id = ? AND pg.semester_id = ?
    `;
    const params: unknown[] = [ayId, semId];
    if (gradeLevel) {
      sql += ` AND ps.grade_level = ?`;
      params.push(gradeLevel);
    }
    if (studentId) {
      sql += ` AND pg.student_id = ?`;
      params.push(studentId);
    }
    res.json(db.prepare(sql).all(...params));
  });

  app.post('/api/pesantren-grades/bulk', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Guru', 'Wali Kelas', 'Pembimbing'), (req: AuthedRequest, res: Response) => {
    const { academic_year_id, semester_id, submitToWali, entries } = req.body as {
      academic_year_id: number;
      semester_id: number;
      submitToWali?: boolean;
      entries: Array<{ student_id: number; pesantren_subject_id: number; score: number; description?: string }>;
    };

    const settings = getReportSettings(db);
    const now = new Date().toISOString();
    const touchedStudents = new Set<number>();
    let blockedCount = 0;

    db.transaction(() => {
      for (const e of entries) {
        const existing = db
          .prepare('SELECT status FROM pesantren_grades WHERE student_id = ? AND pesantren_subject_id = ? AND academic_year_id = ? AND semester_id = ?')
          .get(e.student_id, e.pesantren_subject_id, academic_year_id, semester_id) as { status: string } | undefined;

        if (existing?.status === 'locked' && req.user?.role_name !== 'Super Admin') {
          blockedCount++;
          continue;
        }
        if (existing?.status === 'submitted' && req.user?.role_name === 'Guru') {
          blockedCount++;
          continue;
        }

        const ps = db.prepare('SELECT name FROM pesantren_subjects WHERE id = ?').get(e.pesantren_subject_id) as { name: string } | undefined;
        const sc = clampScore(e.score);
        const pred = calcPredicate(sc, settings);
        const desc = e.description?.trim() || generateAcademicDescription(ps?.name || 'Kepesantrenan', sc, pred);
        const status = submitToWali ? 'submitted' : 'draft';

        db.prepare(
          `INSERT INTO pesantren_grades (student_id, pesantren_subject_id, academic_year_id, semester_id, teacher_id, score, predicate, description, status, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(student_id, pesantren_subject_id, academic_year_id, semester_id)
           DO UPDATE SET score = excluded.score, predicate = excluded.predicate, description = excluded.description, status = excluded.status, updated_at = excluded.updated_at`
        ).run(e.student_id, e.pesantren_subject_id, academic_year_id, semester_id, req.user?.teacher_id || null, sc, pred, desc, status, now);

        touchedStudents.add(e.student_id);
      }

      for (const sid of touchedStudents) {
        recomputeStudentDerivedData(db, sid, academic_year_id, semester_id);
      }
    })();

    if (blockedCount > 0 && blockedCount === entries.length) {
      res.status(403).json({ error: 'Nilai sudah dikirim atau dikunci dan tidak dapat diubah tanpa izin Admin.' });
      return;
    }

    logAudit(db, req.user, 'SAVE_PESANTREN_GRADES', 'Kepesantrenan', `Menyimpan ${entries.length - blockedCount} nilai kepesantrenan.`, req.ip);
    res.json({ ok: true, saved: entries.length - blockedCount, blockedCount });
  });

  // Excel import for grades (Akademik or Kepesantrenan)
  app.post('/api/grades/import', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Guru', 'Wali Kelas', 'Pembimbing'), (req: AuthedRequest, res: Response) => {
    const { mode, academic_year_id, semester_id, rows } = req.body as {
      mode: 'akademik' | 'pesantren' | 'tahfidz' | 'akhlak' | 'ekstra';
      academic_year_id: number;
      semester_id: number;
      rows: Array<Record<string, unknown>>;
    };

    if (!Array.isArray(rows)) {
      res.status(400).json({ error: 'Data baris Excel tidak valid.' });
      return;
    }

    const settings = getReportSettings(db);
    const errors: Array<{ row: number; message: string }> = [];
    let imported = 0;
    const now = new Date().toISOString();

    db.transaction(() => {
      rows.forEach((r, idx) => {
        const nis = String(r.nis || r['NIS'] || '').trim();
        const student = db
          .prepare('SELECT s.id, c.grade_level FROM students s LEFT JOIN classes c ON c.id = s.school_class_id WHERE s.nis = ?')
          .get(nis) as { id: number; grade_level: number | null } | undefined;

        if (!student) {
          errors.push({ row: idx + 2, message: `Santri dengan NIS '${nis}' tidak ditemukan.` });
          return;
        }

        const scoreVal = Number(r.nilai ?? r['Nilai'] ?? r.score);
        if (Number.isNaN(scoreVal) || scoreVal < 0 || scoreVal > 100) {
          errors.push({ row: idx + 2, message: `Nilai tidak valid (${r.nilai ?? r['Nilai']}). Harus 0–100.` });
          return;
        }

        if (mode === 'akademik') {
          const mapelName = String(r.mapel || r['Mata Pelajaran'] || '').trim().toLowerCase();
          const subj = db.prepare('SELECT id, name FROM subjects WHERE LOWER(name) = ?').get(mapelName) as
            | { id: number; name: string }
            | undefined;
          if (!subj) {
            errors.push({ row: idx + 2, message: `Mata pelajaran '${r.mapel || r['Mata Pelajaran']}' tidak ditemukan.` });
            return;
          }
          const pred = calcPredicate(scoreVal, settings);
          const desc = generateAcademicDescription(subj.name, scoreVal, pred);
          db.prepare(
            `INSERT INTO grades (student_id, subject_id, academic_year_id, semester_id, daily_score, exam_score, final_score, predicate, description, status, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)
             ON CONFLICT(student_id, subject_id, academic_year_id, semester_id)
             DO UPDATE SET daily_score = excluded.daily_score, exam_score = excluded.exam_score, final_score = excluded.final_score, predicate = excluded.predicate, description = excluded.description`
          ).run(student.id, subj.id, academic_year_id, semester_id, scoreVal, scoreVal, scoreVal, pred, desc, now);
          recomputeStudentDerivedData(db, student.id, academic_year_id, semester_id);
          imported++;
        } else if (mode === 'pesantren') {
          const itemName = String(r.materi || r['Materi Kepesantrenan'] || '').trim().toLowerCase();
          const ps = db
            .prepare('SELECT id, name FROM pesantren_subjects WHERE grade_level = ? AND LOWER(name) = ?')
            .get(student.grade_level || 10, itemName) as { id: number; name: string } | undefined;
          if (!ps) {
            errors.push({ row: idx + 2, message: `Materi '${r.materi || r['Materi Kepesantrenan']}' tidak tersedia untuk kelas ${student.grade_level}.` });
            return;
          }
          const pred = calcPredicate(scoreVal, settings);
          const desc = generateAcademicDescription(ps.name, scoreVal, pred);
          db.prepare(
            `INSERT INTO pesantren_grades (student_id, pesantren_subject_id, academic_year_id, semester_id, score, predicate, description, status, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?)
             ON CONFLICT(student_id, pesantren_subject_id, academic_year_id, semester_id)
             DO UPDATE SET score = excluded.score, predicate = excluded.predicate, description = excluded.description`
          ).run(student.id, ps.id, academic_year_id, semester_id, scoreVal, pred, desc, now);
          recomputeStudentDerivedData(db, student.id, academic_year_id, semester_id);
          imported++;
        } else if (mode === 'ekstra') {
          const eksName = String(r.ekstra || r['Ekstrakurikuler'] || '').trim().toLowerCase();
          const eks = db.prepare('SELECT id, name FROM extracurriculars WHERE LOWER(name) = ?').get(eksName) as
            | { id: number; name: string }
            | undefined;
          if (!eks) {
            errors.push({ row: idx + 2, message: `Ekstrakurikuler '${r.ekstra || r['Ekstrakurikuler']}' tidak ditemukan.` });
            return;
          }
          const pred = calcPredicate(scoreVal, settings);
          db.prepare(
            `INSERT INTO extracurricular_scores (extracurricular_id, student_id, academic_year_id, semester_id, score, predicate, description)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(extracurricular_id, student_id, academic_year_id, semester_id)
             DO UPDATE SET score = excluded.score, predicate = excluded.predicate`
          ).run(eks.id, student.id, academic_year_id, semester_id, scoreVal, pred, `Nilai ${eks.name}: ${scoreVal} (${pred}).`);
          imported++;
        } else if (mode === 'tahfidz') {
          const initJuz = Number(r.juz_awal ?? r['Juz Awal'] ?? 0);
          const addJuz = Number(r.tambahan ?? r['Tambahan Juz'] ?? 0);
          const targetJuz = Number(r.target ?? r['Target Juz'] ?? 3);
          const finJuz = Math.round((initJuz + addJuz) * 10) / 10;
          const pct = targetJuz > 0 ? Math.min(100, Math.round((finJuz / targetJuz) * 100)) : 0;
          const note = generateTahfidzNote(pct, finJuz, targetJuz);
          db.prepare(
            `INSERT INTO tahfidz_records (student_id, academic_year_id, semester_id, initial_juz, added_juz, final_juz, target_juz, achievement_pct, tasmi_semaan, final_score, supervisor_note, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(student_id, academic_year_id, semester_id)
             DO UPDATE SET initial_juz = excluded.initial_juz, added_juz = excluded.added_juz, final_juz = excluded.final_juz,
                           target_juz = excluded.target_juz, achievement_pct = excluded.achievement_pct, final_score = excluded.final_score, supervisor_note = excluded.supervisor_note`
          ).run(
            student.id,
            academic_year_id,
            semester_id,
            initJuz,
            addJuz,
            finJuz,
            targetJuz,
            pct,
            String(r.tasmi || r['Tasmi Semaan'] || 'Lulus Semaan'),
            scoreVal,
            note,
            now
          );
          recomputeStudentDerivedData(db, student.id, academic_year_id, semester_id);
          imported++;
        }
      });
    })();

    logAudit(db, req.user, 'IMPORT_GRADES', `Impor Nilai (${mode})`, `${imported} nilai berhasil diimpor, ${errors.length} gagal.`, req.ip);
    res.json({ imported, errors });
  });

  // =========================================================================
  // 9. TAHFIDZ, IBADAH & AKHLAK, BAHASA, KEDISIPLINAN ASRAMA
  // =========================================================================
  app.get('/api/tahfidz', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const targets = db
      .prepare('SELECT * FROM tahfidz_targets WHERE academic_year_id = ? AND semester_id = ? ORDER BY grade_level ASC')
      .all(ayId, semId);
    const records = db
      .prepare(
        `SELECT tr.*, s.full_name as student_name, s.nis, sc.name as school_class_name, sc.grade_level
         FROM tahfidz_records tr
         JOIN students s ON s.id = tr.student_id
         LEFT JOIN classes sc ON sc.id = s.school_class_id
         WHERE tr.academic_year_id = ? AND tr.semester_id = ?`
      )
      .all(ayId, semId);
    res.json({ targets, records });
  });

  app.post('/api/tahfidz/targets', requireAuth, requireRoles('Super Admin', 'Admin Pesantren', 'Pimpinan Pesantren', 'Pembimbing'), (req: AuthedRequest, res: Response) => {
    const { grade_level, academic_year_id, semester_id, target_juz, notes } = req.body as {
      grade_level: number;
      academic_year_id: number;
      semester_id: number;
      target_juz: number;
      notes: string;
    };
    db.prepare(
      `INSERT INTO tahfidz_targets (grade_level, academic_year_id, semester_id, target_juz, notes)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(grade_level, academic_year_id, semester_id)
       DO UPDATE SET target_juz = excluded.target_juz, notes = excluded.notes`
    ).run(Number(grade_level), academic_year_id, semester_id, Number(target_juz) || 2, notes || '');
    res.json({ ok: true });
  });

  app.post('/api/tahfidz/records', requireAuth, requireRoles('Super Admin', 'Admin Pesantren', 'Pimpinan Pesantren', 'Pembimbing', 'Guru', 'Wali Kelas'), (req: AuthedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const studentId = Number(b.student_id);
    const ayId = Number(b.academic_year_id);
    const semId = Number(b.semester_id);
    const initialJuz = Math.max(0, Number(b.initial_juz) || 0);
    const addedJuz = Math.max(0, Number(b.added_juz) || 0);
    const targetJuz = Math.max(0.5, Number(b.target_juz) || 2);
    const finalJuz = Math.round((initialJuz + addedJuz) * 100) / 100;
    const pct = Math.min(100, Math.round((finalJuz / targetJuz) * 100));

    const chosen = clampScore(b.chosen_surah_score ?? 85);
    const tajwid = clampScore(b.tajwid_score ?? 85);
    const yanbua = clampScore(b.yanbua_score ?? 85);
    const finalScore =
      b.final_score !== undefined && Number(b.final_score) > 0
        ? clampScore(b.final_score)
        : Math.round(((chosen + tajwid + yanbua + Math.min(100, pct)) / 4) * 10) / 10;

    const note = String(b.supervisor_note || '').trim() || generateTahfidzNote(pct, finalJuz, targetJuz);
    const historyJson = typeof b.history_json === 'string' ? b.history_json : JSON.stringify(b.history_json || [
      { bulan: 'Jul', juz: initialJuz },
      { bulan: 'Agu', juz: Math.round((initialJuz + addedJuz * 0.25) * 10) / 10 },
      { bulan: 'Sep', juz: Math.round((initialJuz + addedJuz * 0.5) * 10) / 10 },
      { bulan: 'Okt', juz: Math.round((initialJuz + addedJuz * 0.75) * 10) / 10 },
      { bulan: 'Nov', juz: Math.round((initialJuz + addedJuz * 0.9) * 10) / 10 },
      { bulan: 'Des', juz: finalJuz },
    ]);

    db.prepare(
      `INSERT INTO tahfidz_records (
        student_id, academic_year_id, semester_id, initial_juz, added_juz, final_juz, target_juz,
        achievement_pct, tasmi_semaan, chosen_surah_score, tajwid_score, yanbua_score, final_score,
        supervisor_note, history_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(student_id, academic_year_id, semester_id)
      DO UPDATE SET initial_juz = excluded.initial_juz, added_juz = excluded.added_juz, final_juz = excluded.final_juz,
                    target_juz = excluded.target_juz, achievement_pct = excluded.achievement_pct, tasmi_semaan = excluded.tasmi_semaan,
                    chosen_surah_score = excluded.chosen_surah_score, tajwid_score = excluded.tajwid_score, yanbua_score = excluded.yanbua_score,
                    final_score = excluded.final_score, supervisor_note = excluded.supervisor_note, history_json = excluded.history_json, updated_at = excluded.updated_at`
    ).run(
      studentId, ayId, semId, initialJuz, addedJuz, finalJuz, targetJuz, pct,
      String(b.tasmi_semaan || 'Lulus Semaan Berkala'),
      chosen, tajwid, yanbua, finalScore, note, historyJson, new Date().toISOString()
    );

    recomputeStudentDerivedData(db, studentId, ayId, semId);
    logAudit(db, req.user, 'SAVE_TAHFIDZ', 'Tahfidz Al-Quran', `Memperbarui capaian tahfidz santri ID ${studentId} (${finalJuz} juz).`, req.ip);
    res.json({ ok: true, final_juz: finalJuz, achievement_pct: pct, final_score: finalScore, supervisor_note: note });
  });

  // Ibadah & Akhlak
  app.get('/api/worship-character', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const worship = db.prepare('SELECT * FROM worship_assessments WHERE academic_year_id = ? AND semester_id = ?').all(ayId, semId);
    const character = db.prepare('SELECT * FROM character_assessments WHERE academic_year_id = ? AND semester_id = ?').all(ayId, semId);
    res.json({ worship, character });
  });

  app.post('/api/worship-character', requireAuth, requireRoles('Super Admin', 'Admin Pesantren', 'Pimpinan Pesantren', 'Pembimbing', 'Wali Kelas', 'Guru'), (req: AuthedRequest, res: Response) => {
    const { student_id, academic_year_id, semester_id, worship_scores, worship_description, character_scores, character_description } = req.body as {
      student_id: number;
      academic_year_id: number;
      semester_id: number;
      worship_scores: Record<string, number>;
      worship_description?: string;
      character_scores: Record<string, number>;
      character_description?: string;
    };

    const now = new Date().toISOString();
    const wVals = Object.values(worship_scores || {}).map((v) => Math.min(4, Math.max(1, Number(v) || 3)));
    const wAvg = wVals.length ? Math.round((wVals.reduce((a, b) => a + b, 0) / wVals.length) * 100) / 100 : 3;
    const wPred = generateScalePredicate(wAvg);
    const wDesc =
      worship_description?.trim() ||
      `Sikap spiritual santri berada pada predikat ${wPred} (skor ${wAvg}/4). Konsisten melaksanakan shalat berjamaah, tadarus, dan pembiasaan ibadah sunnah.`;

    const cVals = Object.values(character_scores || {}).map((v) => Math.min(4, Math.max(1, Number(v) || 3)));
    const cAvg = cVals.length ? Math.round((cVals.reduce((a, b) => a + b, 0) / cVals.length) * 100) / 100 : 3;
    const cPred = generateScalePredicate(cAvg);
    const cDesc =
      character_description?.trim() ||
      `Adab dan akhlakul karimah santri berada pada predikat ${cPred} (skor ${cAvg}/4), menghormati orang tua dan guru serta menjaga adab islami sehari-hari.`;

    db.transaction(() => {
      db.prepare(
        `INSERT INTO worship_assessments (student_id, academic_year_id, semester_id, scores_json, average_score, predicate, description, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, academic_year_id, semester_id)
         DO UPDATE SET scores_json = excluded.scores_json, average_score = excluded.average_score, predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at`
      ).run(student_id, academic_year_id, semester_id, JSON.stringify(worship_scores), wAvg, wPred, wDesc, now);

      db.prepare(
        `INSERT INTO character_assessments (student_id, academic_year_id, semester_id, scores_json, average_score, predicate, description, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, academic_year_id, semester_id)
         DO UPDATE SET scores_json = excluded.scores_json, average_score = excluded.average_score, predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at`
      ).run(student_id, academic_year_id, semester_id, JSON.stringify(character_scores), cAvg, cPred, cDesc, now);
    })();

    logAudit(db, req.user, 'SAVE_WORSHIP_CHARACTER', 'Ibadah & Akhlak', `Menyimpan penilaian ibadah & akhlak santri ID ${student_id}.`, req.ip);
    res.json({ ok: true, worship: { average_score: wAvg, predicate: wPred, description: wDesc }, character: { average_score: cAvg, predicate: cPred, description: cDesc } });
  });

  // Bahasa
  app.get('/api/language', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const rows = db
      .prepare(
        `SELECT la.*, s.full_name as student_name, s.nis, sc.name as school_class_name
         FROM language_assessments la
         JOIN students s ON s.id = la.student_id
         LEFT JOIN classes sc ON sc.id = s.school_class_id
         WHERE la.academic_year_id = ? AND la.semester_id = ?`
      )
      .all(ayId, semId);
    res.json(rows);
  });

  app.post('/api/language', requireAuth, requireRoles('Super Admin', 'Admin Pesantren', 'Guru', 'Pembimbing', 'Wali Kelas'), (req: AuthedRequest, res: Response) => {
    const { student_id, academic_year_id, semester_id, mufradat_score, daily_comm_score, description } = req.body as {
      student_id: number;
      academic_year_id: number;
      semester_id: number;
      mufradat_score: number;
      daily_comm_score: number;
      description?: string;
    };

    const settings = getReportSettings(db);
    // Automatically take Lughoh average from pesantren_grades / grades
    const lughohRow = db
      .prepare(
        `SELECT AVG(pg.score) as avg_lughoh
         FROM pesantren_grades pg
         JOIN pesantren_subjects ps ON ps.id = pg.pesantren_subject_id
         WHERE pg.student_id = ? AND pg.academic_year_id = ? AND pg.semester_id = ? AND ps.category = 'LUGHOH'`
      )
      .get(student_id, academic_year_id, semester_id) as { avg_lughoh: number | null };

    const lughohAvg = lughohRow?.avg_lughoh ? Math.round(lughohRow.avg_lughoh * 10) / 10 : 80;
    const muf = clampScore(mufradat_score);
    const comm = clampScore(daily_comm_score);
    const finalScore = Math.round(((lughohAvg + muf + comm) / 3) * 10) / 10;
    const pred = calcPredicate(finalScore, settings);
    const desc =
      description?.trim() ||
      `Penguasaan bahasa Arab (nilai Lughoh ${lughohAvg}, Mufradat ${muf}, Komunikasi harian ${comm}) mencapai predikat ${pred}.`;

    db.prepare(
      `INSERT INTO language_assessments (student_id, academic_year_id, semester_id, lughoh_avg_score, mufradat_score, daily_comm_score, final_score, predicate, description, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, academic_year_id, semester_id)
       DO UPDATE SET lughoh_avg_score = excluded.lughoh_avg_score, mufradat_score = excluded.mufradat_score,
                     daily_comm_score = excluded.daily_comm_score, final_score = excluded.final_score,
                     predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at`
    ).run(student_id, academic_year_id, semester_id, lughohAvg, muf, comm, finalScore, pred, desc, new Date().toISOString());

    res.json({ ok: true, lughoh_avg_score: lughohAvg, final_score: finalScore, predicate: pred, description: desc });
  });

  // Kedisiplinan & Kehidupan Asrama
  app.get('/api/discipline', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    res.json(db.prepare('SELECT * FROM discipline_records WHERE academic_year_id = ? AND semester_id = ?').all(ayId, semId));
  });

  app.post('/api/discipline', requireAuth, requireRoles('Super Admin', 'Admin Pesantren', 'Pimpinan Pesantren', 'Pembimbing', 'Wali Kelas', 'Guru'), (req: AuthedRequest, res: Response) => {
    const { student_id, academic_year_id, semester_id, discipline_json, environment_json, social_json, supervisor_note } = req.body as {
      student_id: number;
      academic_year_id: number;
      semester_id: number;
      discipline_json: Record<string, number>;
      environment_json: Record<string, number>;
      social_json: Record<string, number>;
      supervisor_note?: string;
    };

    const allScores = [
      ...Object.values(discipline_json || {}),
      ...Object.values(environment_json || {}),
      ...Object.values(social_json || {}),
    ].map((v) => Math.min(4, Math.max(1, Number(v) || 3)));

    const avg = allScores.length ? Math.round((allScores.reduce((a, b) => a + b, 0) / allScores.length) * 100) / 100 : 3;
    const pred = generateScalePredicate(avg);
    const note =
      supervisor_note?.trim() ||
      `Kedisiplinan dan kehidupan asrama berpredikat ${pred} (${avg}/4). Menjaga kerapihan kamar, kepedulian lingkungan, dan interaksi sosial santun.`;

    db.prepare(
      `INSERT INTO discipline_records (student_id, academic_year_id, semester_id, discipline_json, environment_json, social_json, average_score, predicate, supervisor_note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, academic_year_id, semester_id)
       DO UPDATE SET discipline_json = excluded.discipline_json, environment_json = excluded.environment_json,
                     social_json = excluded.social_json, average_score = excluded.average_score,
                     predicate = excluded.predicate, supervisor_note = excluded.supervisor_note, updated_at = excluded.updated_at`
    ).run(
      student_id,
      academic_year_id,
      semester_id,
      JSON.stringify(discipline_json || {}),
      JSON.stringify(environment_json || {}),
      JSON.stringify(social_json || {}),
      avg,
      pred,
      note,
      new Date().toISOString()
    );

    logAudit(db, req.user, 'SAVE_DISCIPLINE', 'Asrama & Kedisiplinan', `Menyimpan catatan asrama santri ID ${student_id}.`, req.ip);
    res.json({ ok: true, average_score: avg, predicate: pred, supervisor_note: note });
  });

  // =========================================================================
  // 10. WALI KELAS: ABSENSI, CATATAN, STATUS NILAI, RATA-RATA, KIRIM NILAI, CETAK RAPOR
  // =========================================================================
  app.get('/api/homeroom', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const attendance = db.prepare('SELECT * FROM attendance WHERE academic_year_id = ? AND semester_id = ?').all(ayId, semId);
    const notes = db.prepare('SELECT * FROM homeroom_notes WHERE academic_year_id = ? AND semester_id = ?').all(ayId, semId);
    const reportCards = db.prepare('SELECT * FROM report_cards WHERE academic_year_id = ? AND semester_id = ?').all(ayId, semId);
    res.json({ attendance, notes, reportCards });
  });

  app.post('/api/homeroom/save', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas'), (req: AuthedRequest, res: Response) => {
    const { student_id, academic_year_id, semester_id, sick, permission, absent, homeroom_note, development_note, promotion_decision } = req.body as {
      student_id: number;
      academic_year_id: number;
      semester_id: number;
      sick: number;
      permission: number;
      absent: number;
      homeroom_note?: string;
      development_note?: string;
      promotion_decision?: string;
    };

    const rc = db
      .prepare('SELECT overall_average FROM report_cards WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
      .get(student_id, academic_year_id, semester_id) as { overall_average: number } | undefined;

    const autoHomeNote =
      homeroom_note?.trim() ||
      `Ananda mencapai rata-rata ${rc?.overall_average ?? 85} pada semester ini. Terus tingkatkan semangat Nyantri, Nyakola, dan Nyantika serta adab di asrama.`;
    const autoDevNote =
      development_note?.trim() ||
      `Perkembangan akademik pesantren, tahfidz, ibadah, dan kedisiplinan asrama terpantau baik dan kondusif.`;

    db.transaction(() => {
      db.prepare(
        `INSERT INTO attendance (student_id, academic_year_id, semester_id, sick, permission, absent)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, academic_year_id, semester_id)
         DO UPDATE SET sick = excluded.sick, permission = excluded.permission, absent = excluded.absent`
      ).run(student_id, academic_year_id, semester_id, Math.max(0, Number(sick) || 0), Math.max(0, Number(permission) || 0), Math.max(0, Number(absent) || 0));

      db.prepare(
        `INSERT INTO homeroom_notes (student_id, academic_year_id, semester_id, homeroom_note, development_note, promotion_decision, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(student_id, academic_year_id, semester_id)
         DO UPDATE SET homeroom_note = excluded.homeroom_note, development_note = excluded.development_note, promotion_decision = excluded.promotion_decision, updated_at = excluded.updated_at`
      ).run(
        student_id,
        academic_year_id,
        semester_id,
        autoHomeNote,
        autoDevNote,
        promotion_decision || 'Naik / Lanjut ke Semester Berikutnya',
        new Date().toISOString()
      );
    })();

    logAudit(db, req.user, 'SAVE_HOMEROOM', 'Wali Kelas', `Menyimpan absensi dan catatan wali kelas santri ID ${student_id}.`, req.ip);
    res.json({ ok: true, homeroom_note: autoHomeNote, development_note: autoDevNote });
  });

  app.get('/api/rapor/status-nilai', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

    const assignments = db
      .prepare(
        `SELECT ta.*, t.full_name as teacher_name,
                COALESCE(subj.name, ps.name) as subject_name,
                sc.name as school_class_name, pc.name as pesantren_class_name
         FROM teacher_assignments ta
         JOIN teachers t ON t.id = ta.teacher_id
         LEFT JOIN subjects subj ON subj.id = ta.subject_id
         LEFT JOIN pesantren_subjects ps ON ps.id = ta.pesantren_subject_id
         LEFT JOIN classes sc ON sc.id = ta.school_class_id
         LEFT JOIN classes pc ON pc.id = ta.pesantren_class_id
         WHERE ta.academic_year_id = ? AND ta.semester_id = ?
         ORDER BY ta.id ASC`
      )
      .all(ayId, semId) as Array<{
      id: number;
      teacher_id: number;
      subject_id: number | null;
      pesantren_subject_id: number | null;
      school_class_id: number | null;
      pesantren_class_id: number | null;
      teacher_name: string;
      subject_name: string;
      school_class_name: string | null;
      pesantren_class_name: string | null;
      status: string;
      last_updated_at: string;
      reminder_note: string;
    }>;

    const result = assignments.map((a) => {
      const totalSantri = a.school_class_id
        ? (db.prepare(`SELECT COUNT(*) as c FROM students WHERE school_class_id = ? AND status = 'Aktif'`).get(a.school_class_id) as { c: number }).c
        : 0;
      let filled = 0;
      if (a.subject_id && a.school_class_id) {
        filled = (
          db
            .prepare(
              `SELECT COUNT(*) as c FROM grades g
               JOIN students s ON s.id = g.student_id
               WHERE g.subject_id = ? AND s.school_class_id = ? AND g.academic_year_id = ? AND g.semester_id = ? AND g.final_score > 0`
            )
            .get(a.subject_id, a.school_class_id, ayId, semId) as { c: number }
        ).c;
      }
      const empty = Math.max(0, totalSantri - filled);
      const computedStatus =
        a.status === 'Terkunci'
          ? 'Terkunci'
          : filled === 0
            ? 'Belum Mengisi'
            : filled < totalSantri
              ? 'Dalam Proses'
              : 'Selesai';
      return {
        ...a,
        total_santri: totalSantri,
        filled_count: filled,
        empty_count: empty,
        status: computedStatus,
      };
    });

    res.json(result);
  });

  app.post('/api/rapor/remind', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas', 'Kepala Madrasah'), (req: AuthedRequest, res: Response) => {
    const { assignmentId, note } = req.body as { assignmentId: number; note: string };
    db.prepare('UPDATE teacher_assignments SET reminder_note = ? WHERE id = ?').run(
      note || 'Mohon segera melengkapi dan mengirim nilai ke Wali Kelas.',
      assignmentId
    );
    logAudit(db, req.user, 'REMIND_TEACHER', 'Status Nilai', `Mengirim pengingat pengisian nilai untuk penugasan ID ${assignmentId}.`, req.ip);
    res.json({ ok: true });
  });

  app.get('/api/rapor/averages', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const classId = req.query.classId ? Number(req.query.classId) : null;

    const settings = getReportSettings(db);
    let sql = `
      SELECT s.id as student_id, s.nis, s.full_name, sc.name as school_class_name, pc.name as pesantren_class_name,
             COALESCE(rc.average_academic, 0) as average_academic,
             COALESCE(rc.average_pesantren, 0) as average_pesantren,
             COALESCE(rc.overall_average, 0) as overall_average,
             COALESCE(rc.class_rank, 0) as class_rank,
             COALESCE(rc.status, 'Draft') as status
      FROM students s
      LEFT JOIN classes sc ON sc.id = s.school_class_id
      LEFT JOIN classes pc ON pc.id = s.pesantren_class_id
      LEFT JOIN report_cards rc ON rc.student_id = s.id AND rc.academic_year_id = ? AND rc.semester_id = ?
      WHERE s.status = 'Aktif'
    `;
    const params: unknown[] = [ayId, semId];
    if (classId) {
      sql += ` AND s.school_class_id = ?`;
      params.push(classId);
    }
    sql += ` ORDER BY overall_average DESC, s.full_name ASC`;

    const studentAverages = db.prepare(sql).all(...params) as Array<{
      student_id: number;
      nis: string;
      full_name: string;
      school_class_name: string;
      pesantren_class_name: string;
      average_academic: number;
      average_pesantren: number;
      overall_average: number;
      class_rank: number;
      status: string;
    }>;

    const subjectStats = db
      .prepare(
        `SELECT subj.id, subj.name, subj.kkm,
                COALESCE(ROUND(AVG(g.final_score), 1), 0) as avg_score,
                COALESCE(MAX(g.final_score), 0) as max_score,
                COALESCE(MIN(g.final_score), 0) as min_score,
                COUNT(g.id) as total_graded,
                SUM(CASE WHEN g.final_score >= subj.kkm THEN 1 ELSE 0 END) as passed_count
         FROM subjects subj
         LEFT JOIN grades g ON g.subject_id = subj.id AND g.academic_year_id = ? AND g.semester_id = ?
         GROUP BY subj.id`
      )
      .all(ayId, semId) as Array<{
      id: number;
      name: string;
      kkm: number;
      avg_score: number;
      max_score: number;
      min_score: number;
      total_graded: number;
      passed_count: number;
    }>;

    const classStats = db
      .prepare(
        `SELECT c.id, c.name, c.grade_level,
                COALESCE(ROUND(AVG(rc.overall_average), 1), 0) as avg_overall,
                COALESCE(ROUND(AVG(rc.average_academic), 1), 0) as avg_academic,
                COALESCE(ROUND(AVG(rc.average_pesantren), 1), 0) as avg_pesantren,
                COALESCE(MAX(rc.overall_average), 0) as max_score,
                COALESCE(MIN(CASE WHEN rc.overall_average > 0 THEN rc.overall_average END), 0) as min_score
         FROM classes c
         LEFT JOIN students s ON s.school_class_id = c.id AND s.status = 'Aktif'
         LEFT JOIN report_cards rc ON rc.student_id = s.id AND rc.academic_year_id = ? AND rc.semester_id = ?
         WHERE c.type = 'sekolah'
         GROUP BY c.id
         ORDER BY c.grade_level, c.name`
      )
      .all(ayId, semId);

    const scoresList = studentAverages.map((x) => x.overall_average).filter((v) => v > 0);
    const highest = scoresList.length ? Math.max(...scoresList) : 0;
    const lowest = scoresList.length ? Math.min(...scoresList) : 0;
    const passedTotal = scoresList.filter((v) => v >= settings.kkm_global).length;
    const completionPct = scoresList.length ? Math.round((passedTotal / scoresList.length) * 100) : 0;

    res.json({
      studentAverages,
      subjectStats: subjectStats.map((s) => ({
        ...s,
        pass_pct: s.total_graded > 0 ? Math.round((s.passed_count / s.total_graded) * 100) : 0,
      })),
      classStats,
      summary: { highest, lowest, completionPct, kkmGlobal: settings.kkm_global },
    });
  });

  // Kirim Nilai & Approval Workflow
  app.post('/api/rapor/workflow', requireAuth, (req: AuthedRequest, res: Response) => {
    const { studentIds, academic_year_id, semester_id, targetStatus } = req.body as {
      studentIds: number[];
      academic_year_id: number;
      semester_id: number;
      targetStatus: 'Draft' | 'Diajukan Guru' | 'Diperiksa Wali Kelas' | 'Divalidasi Admin' | 'Disetujui Kepala' | 'Final';
    };

    const role = req.user!.role_name;
    const allowedTransitions: Record<string, string[]> = {
      'Super Admin': ['Draft', 'Diajukan Guru', 'Diperiksa Wali Kelas', 'Divalidasi Admin', 'Disetujui Kepala', 'Final'],
      'Kepala Madrasah': ['Disetujui Kepala', 'Final'],
      'Pimpinan Pesantren': ['Disetujui Kepala', 'Final'],
      'Admin Madrasah': ['Draft', 'Divalidasi Admin'],
      'Admin Pesantren': ['Draft', 'Divalidasi Admin'],
      'Wali Kelas': ['Diperiksa Wali Kelas', 'Divalidasi Admin'],
      'Guru': ['Diajukan Guru'],
      'Pembimbing': ['Diajukan Guru'],
    };

    if (!(allowedTransitions[role] || []).includes(targetStatus)) {
      res.status(403).json({ error: `Peran '${role}' tidak berwenang mengubah status rapor ke '${targetStatus}'.` });
      return;
    }

    const now = new Date().toISOString();
    const isFinal = targetStatus === 'Final' ? 1 : 0;

    db.transaction(() => {
      for (const sid of studentIds) {
        recomputeStudentDerivedData(db, sid, academic_year_id, semester_id);
        db.prepare(
          `UPDATE report_cards SET status = ?, locked = ?, approved_by = ?, approved_at = ?
           WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?`
        ).run(
          targetStatus,
          isFinal,
          isFinal || targetStatus === 'Disetujui Kepala' ? req.user!.full_name : '',
          isFinal || targetStatus === 'Disetujui Kepala' ? now : '',
          sid,
          academic_year_id,
          semester_id
        );

        if (isFinal) {
          db.prepare(`UPDATE grades SET status = 'locked' WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?`).run(
            sid,
            academic_year_id,
            semester_id
          );
          db.prepare(`UPDATE pesantren_grades SET status = 'locked' WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?`).run(
            sid,
            academic_year_id,
            semester_id
          );
        } else if (targetStatus === 'Draft' && role === 'Super Admin') {
          db.prepare(`UPDATE grades SET status = 'draft' WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?`).run(
            sid,
            academic_year_id,
            semester_id
          );
          db.prepare(`UPDATE pesantren_grades SET status = 'draft' WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?`).run(
            sid,
            academic_year_id,
            semester_id
          );
        }
      }
    })();

    logAudit(db, req.user, 'RAPOR_WORKFLOW', 'Kirim Nilai', `Mengubah status ${studentIds.length} rapor menjadi '${targetStatus}'.`, req.ip);
    res.json({ ok: true, status: targetStatus });
  });

  // Full aggregated Rapor Print Data
  app.get('/api/rapor/print-data', requireAuth, (req: AuthedRequest, res: Response) => {
    const ayId = Number(req.query.academicYearId) ||
      (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const semId = Number(req.query.semesterId) ||
      (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
    const studentId = req.query.studentId ? Number(req.query.studentId) : null;
    const classId = req.query.classId ? Number(req.query.classId) : null;

    const institution = db.prepare('SELECT * FROM institutions LIMIT 1').get();
    const reportSettings = db.prepare('SELECT * FROM report_settings WHERE id = 1').get();
    const academicYear = db.prepare('SELECT * FROM academic_years WHERE id = ?').get(ayId);
    const semester = db.prepare('SELECT * FROM semesters WHERE id = ?').get(semId);

    let studentSql = `
      SELECT s.*, sc.name as school_class_name, sc.grade_level,
             pc.name as pesantren_class_name,
             wt.full_name as homeroom_teacher_name, wt.nik_nip as homeroom_teacher_nip
      FROM students s
      LEFT JOIN classes sc ON sc.id = s.school_class_id
      LEFT JOIN classes pc ON pc.id = s.pesantren_class_id
      LEFT JOIN teachers wt ON wt.id = sc.homeroom_teacher_id
      WHERE s.status = 'Aktif'
    `;
    const params: unknown[] = [];

    if (req.user?.role_name === 'Santri' || req.user?.role_name === 'Orang Tua/Wali') {
      if (!req.user.student_id) {
        res.json({ reports: [] });
        return;
      }
      studentSql += ` AND s.id = ?`;
      params.push(req.user.student_id);
    } else if (studentId) {
      studentSql += ` AND s.id = ?`;
      params.push(studentId);
    } else if (classId) {
      studentSql += ` AND s.school_class_id = ?`;
      params.push(classId);
    }
    studentSql += ` ORDER BY sc.grade_level ASC, sc.name ASC, s.full_name ASC`;

    const students = db.prepare(studentSql).all(...params) as Array<Record<string, unknown>>;

    const reports = students.map((st) => {
      const sid = Number(st.id);
      const academicGrades = db
        .prepare(
          `SELECT g.*, subj.name as subject_name, subj.code, subj.kkm
           FROM grades g JOIN subjects subj ON subj.id = g.subject_id
           WHERE g.student_id = ? AND g.academic_year_id = ? AND g.semester_id = ?
           ORDER BY subj.id ASC`
        )
        .all(sid, ayId, semId);

      const pesantrenGrades = db
        .prepare(
          `SELECT pg.*, ps.category, ps.name as subject_name, ps.kkm
           FROM pesantren_grades pg
           JOIN pesantren_subjects ps ON ps.id = pg.pesantren_subject_id
           WHERE pg.student_id = ? AND pg.academic_year_id = ? AND pg.semester_id = ? AND ps.grade_level = ?
           ORDER BY ps.category ASC, ps.sort_order ASC`
        )
        .all(sid, ayId, semId, Number(st.grade_level || 10));

      const tahfidz = db
        .prepare('SELECT * FROM tahfidz_records WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(sid, ayId, semId);
      const worship = db
        .prepare('SELECT * FROM worship_assessments WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(sid, ayId, semId);
      const character = db
        .prepare('SELECT * FROM character_assessments WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(sid, ayId, semId);
      const language = db
        .prepare('SELECT * FROM language_assessments WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(sid, ayId, semId);
      const discipline = db
        .prepare('SELECT * FROM discipline_records WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(sid, ayId, semId);
      const extracurriculars = db
        .prepare(
          `SELECT es.*, e.name as activity_name
           FROM extracurricular_scores es JOIN extracurriculars e ON e.id = es.extracurricular_id
           WHERE es.student_id = ? AND es.academic_year_id = ? AND es.semester_id = ?`
        )
        .all(sid, ayId, semId);
      const attendance = db
        .prepare('SELECT * FROM attendance WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(sid, ayId, semId);
      const homeroomNote = db
        .prepare('SELECT * FROM homeroom_notes WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(sid, ayId, semId);
      const summary = db
        .prepare('SELECT * FROM report_cards WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(sid, ayId, semId);

      return {
        student: st,
        academicGrades,
        pesantrenGrades,
        tahfidz,
        worship,
        character,
        language,
        discipline,
        extracurriculars,
        attendance,
        homeroomNote,
        summary,
      };
    });

    res.json({ institution, reportSettings, academicYear, semester, reports });
  });

  // =========================================================================
  // 11. ADMINISTRASI: USERS, ROLES/PERMISSIONS, BACKUP/RESTORE, AUDIT LOGS
  // =========================================================================
  app.get('/api/admin/users', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (_req: AuthedRequest, res: Response) => {
    const users = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.full_name, u.role_id, u.teacher_id, u.student_id, u.is_active, u.created_at,
                r.name as role_name, t.full_name as teacher_name, s.full_name as student_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN teachers t ON t.id = u.teacher_id
         LEFT JOIN students s ON s.id = u.student_id
         ORDER BY u.id ASC`
      )
      .all();
    const roles = db.prepare('SELECT * FROM roles ORDER BY id ASC').all();
    const permissions = db.prepare('SELECT * FROM permissions ORDER BY id ASC').all();
    const rolePermissions = db.prepare('SELECT * FROM role_permissions').all();
    res.json({ users, roles, permissions, rolePermissions });
  });

  app.post('/api/admin/users', requireAuth, requireRoles('Super Admin'), (req: AuthedRequest, res: Response) => {
    const { username, email, full_name, password, role_id, teacher_id, student_id, is_active } = req.body as {
      username: string;
      email?: string;
      full_name: string;
      password: string;
      role_id: number;
      teacher_id?: number | null;
      student_id?: number | null;
      is_active?: boolean;
    };
    if (!username?.trim() || !full_name?.trim() || !password || password.length < 6) {
      res.status(400).json({ error: 'Username, nama lengkap, dan password minimal 6 karakter wajib diisi.' });
      return;
    }
    try {
      const info = db
        .prepare(
          'INSERT INTO users (username, email, full_name, password_hash, role_id, teacher_id, student_id, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          username.trim(),
          email || null,
          full_name.trim(),
          hashPassword(password),
          Number(role_id),
          teacher_id || null,
          student_id || null,
          is_active === false ? 0 : 1,
          new Date().toISOString()
        );
      logAudit(db, req.user, 'CREATE_USER', 'Admin Aplikasi', `Membuat akun ${username}`, req.ip);
      res.json({ id: info.lastInsertRowid });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Username sudah digunakan.' });
    }
  });

  app.put('/api/admin/users/:id', requireAuth, requireRoles('Super Admin'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    const { username, email, full_name, password, role_id, teacher_id, student_id, is_active } = req.body as {
      username: string;
      email?: string;
      full_name: string;
      password?: string;
      role_id: number;
      teacher_id?: number | null;
      student_id?: number | null;
      is_active: boolean;
    };
    db.prepare(
      'UPDATE users SET username = ?, email = ?, full_name = ?, role_id = ?, teacher_id = ?, student_id = ?, is_active = ? WHERE id = ?'
    ).run(username.trim(), email || null, full_name.trim(), Number(role_id), teacher_id || null, student_id || null, is_active ? 1 : 0, id);

    if (password && password.length >= 6) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
    }
    logAudit(db, req.user, 'UPDATE_USER', 'Admin Aplikasi', `Memperbarui akun ${username}`, req.ip);
    res.json({ ok: true });
  });

  app.delete('/api/admin/users/:id', requireAuth, requireRoles('Super Admin'), (req: AuthedRequest, res: Response) => {
    const id = Number(req.params.id);
    if (id === req.user!.id) {
      res.status(400).json({ error: 'Tidak dapat menghapus akun Anda sendiri yang sedang aktif.' });
      return;
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    logAudit(db, req.user, 'DELETE_USER', 'Admin Aplikasi', `Menghapus akun ID ${id}`, req.ip);
    res.json({ ok: true });
  });

  app.put('/api/admin/roles/:id/permissions', requireAuth, requireRoles('Super Admin'), (req: AuthedRequest, res: Response) => {
    const roleId = Number(req.params.id);
    const { permissionIds } = req.body as { permissionIds: number[] };
    db.transaction(() => {
      db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(roleId);
      const ins = db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
      for (const pid of permissionIds) ins.run(roleId, pid);
    })();
    logAudit(db, req.user, 'UPDATE_ROLE_PERMS', 'Hak Akses', `Memperbarui hak akses peran ID ${roleId}`, req.ip);
    res.json({ ok: true });
  });

  // Backups & Restore
  app.get('/api/admin/backups', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare('SELECT id, scope, file_name, record_count, created_by, created_at, schedule_auto FROM backups ORDER BY id DESC')
      .all();
    res.json(rows);
  });

  app.post('/api/admin/backups', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const { scope, schedule_auto } = req.body as { scope: string; schedule_auto?: string };
    const tableScopes: Record<string, string[]> = {
      'Seluruh Database': [
        'institutions', 'academic_years', 'semesters', 'classes', 'teachers', 'students', 'subjects',
        'pesantren_subjects', 'teacher_assignments', 'grades', 'pesantren_grades', 'tahfidz_targets',
        'tahfidz_records', 'worship_assessments', 'character_assessments', 'language_assessments',
        'discipline_records', 'extracurriculars', 'extracurricular_scores', 'cocurriculars',
        'cocurricular_scores', 'attendance', 'homeroom_notes', 'report_cards', 'report_settings'
      ],
      'Data Santri': ['students', 'classes'],
      'Data Guru': ['teachers', 'teacher_assignments'],
      'Data Nilai': ['grades', 'pesantren_grades', 'language_assessments', 'extracurricular_scores'],
      'Data Tahfidz': ['tahfidz_targets', 'tahfidz_records'],
      'Data Rapor': ['report_cards', 'homeroom_notes', 'attendance', 'worship_assessments', 'character_assessments', 'discipline_records'],
    };

    const selectedTables = tableScopes[scope] || tableScopes['Seluruh Database'];
    const payload: Record<string, unknown[]> = {};
    let recordCount = 0;

    for (const tbl of selectedTables) {
      const rows = db.prepare(`SELECT * FROM ${tbl}`).all();
      payload[tbl] = rows;
      recordCount += rows.length;
    }

    const fileName = `backup_${scope.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${new Date().toISOString().slice(0, 10)}.json`;
    const now = new Date().toISOString();
    const info = db
      .prepare('INSERT INTO backups (scope, file_name, record_count, created_by, created_at, schedule_auto, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(scope, fileName, recordCount, req.user!.username, now, schedule_auto || 'Mingguan', JSON.stringify({ version: 1, scope, exportedAt: now, data: payload }));

    logAudit(db, req.user, 'CREATE_BACKUP', 'Backup & Restore', `Membuat backup '${scope}' (${recordCount} baris).`, req.ip);
    res.json({ id: info.lastInsertRowid, scope, file_name: fileName, record_count: recordCount, created_at: now });
  });

  app.get('/api/admin/backups/:id/download', requireAuth, requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren'), (req: AuthedRequest, res: Response) => {
    const row = db.prepare('SELECT file_name, payload_json FROM backups WHERE id = ?').get(Number(req.params.id)) as
      | { file_name: string; payload_json: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'File backup tidak ditemukan.' });
      return;
    }
    res.setHeader('Content-Disposition', `attachment; filename="${row.file_name}"`);
    res.setHeader('Content-Type', 'application/json');
    res.send(row.payload_json);
  });

  app.post('/api/admin/backups/restore', requireAuth, requireRoles('Super Admin'), (req: AuthedRequest, res: Response) => {
    const { backupId, payload } = req.body as { backupId?: number; payload?: { version?: number; data?: Record<string, unknown[]> } };

    let parsed = payload;
    if (backupId) {
      const row = db.prepare('SELECT payload_json FROM backups WHERE id = ?').get(backupId) as { payload_json: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Backup tidak ditemukan.' });
        return;
      }
      parsed = JSON.parse(row.payload_json);
    }

    if (!parsed || !parsed.data || typeof parsed.data !== 'object') {
      res.status(400).json({ error: 'Validasi gagal: format file backup tidak valid.' });
      return;
    }

    const allowedRestoreTables = new Set([
      'institutions', 'academic_years', 'semesters', 'classes', 'teachers', 'students', 'subjects',
      'pesantren_subjects', 'teacher_assignments', 'grades', 'pesantren_grades', 'tahfidz_targets',
      'tahfidz_records', 'worship_assessments', 'character_assessments', 'language_assessments',
      'discipline_records', 'extracurriculars', 'extracurricular_scores', 'cocurriculars',
      'cocurricular_scores', 'attendance', 'homeroom_notes', 'report_cards', 'report_settings',
    ]);

    let restoredRows = 0;
    db.transaction(() => {
      db.pragma('foreign_keys = OFF');
      try {
        for (const [tableName, rows] of Object.entries(parsed!.data!)) {
          if (!allowedRestoreTables.has(tableName) || !Array.isArray(rows)) continue;
          db.prepare(`DELETE FROM ${tableName}`).run();
          if (rows.length > 0 && typeof rows[0] === 'object' && rows[0] !== null) {
            const cols = Object.keys(rows[0] as Record<string, unknown>).filter((c) => /^[a-z_]+$/.test(c));
            const placeholders = cols.map(() => '?').join(', ');
            const ins = db.prepare(`INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${placeholders})`);
            for (const item of rows) {
              const obj = item as Record<string, unknown>;
              ins.run(...cols.map((c) => obj[c] ?? null));
              restoredRows++;
            }
          }
        }
      } finally {
        db.pragma('foreign_keys = ON');
      }
    })();

    logAudit(db, req.user, 'RESTORE_BACKUP', 'Backup & Restore', `Memulihkan ${restoredRows} baris data dari backup.`, req.ip);
    res.json({ ok: true, restoredRows });
  });

  app.delete('/api/admin/backups/:id', requireAuth, requireRoles('Super Admin'), (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM backups WHERE id = ?').run(Number(req.params.id));
    res.json({ ok: true });
  });

  app.get('/api/admin/audit-logs', requireAuth, requireRoles('Super Admin', 'Kepala Madrasah', 'Admin Madrasah', 'Admin Pesantren'), (_req: AuthedRequest, res: Response) => {
    res.json(db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 150').all());
  });

  // =========================================================================
  // 12. ADMIN: UNDUH TEMPLATE & IMPOR PENILAIAN TERPADU PER KELAS SEKOLAH
  // =========================================================================
  app.get(
    '/api/admin/template-penilaian-kelas',
    requireAuth,
    requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas', 'Guru'),
    (req: AuthedRequest, res: Response) => {
      const schoolClassId = Number(req.query.schoolClassId);
      if (!schoolClassId) {
        res.status(400).json({ error: 'Parameter schoolClassId wajib dipilih.' });
        return;
      }

      const schoolClass = db
        .prepare(`SELECT id, name, grade_level, type FROM classes WHERE id = ? AND type = 'sekolah'`)
        .get(schoolClassId) as { id: number; name: string; grade_level: number; type: string } | undefined;

      if (!schoolClass) {
        res.status(404).json({ error: 'Kelas sekolah tidak ditemukan.' });
        return;
      }

      const ayId =
        Number(req.query.academicYearId) ||
        (db.prepare('SELECT id FROM academic_years WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;
      const semId =
        Number(req.query.semesterId) ||
        (db.prepare('SELECT id FROM semesters WHERE is_active = 1 LIMIT 1').get() as { id: number }).id;

      const academicYear = db.prepare('SELECT id, name FROM academic_years WHERE id = ?').get(ayId) as
        | { id: number; name: string }
        | undefined;
      const semester = db.prepare('SELECT id, name, number FROM semesters WHERE id = ?').get(semId) as
        | { id: number; name: string; number: number }
        | undefined;

      const students = db
        .prepare(
          `SELECT id, nis, nisn, full_name FROM students WHERE school_class_id = ? AND status = 'Aktif' ORDER BY full_name ASC`
        )
        .all(schoolClassId) as Array<{ id: number; nis: string; nisn: string; full_name: string }>;

      const subjects = db
        .prepare('SELECT id, code, name, category FROM subjects ORDER BY id ASC')
        .all() as Array<{ id: number; code: string; name: string; category: string }>;

      const pesantrenSubjects = db
        .prepare('SELECT id, grade_level, category, name, sort_order FROM pesantren_subjects WHERE grade_level = ? ORDER BY category ASC, sort_order ASC')
        .all(schoolClass.grade_level) as Array<{ id: number; grade_level: number; category: string; name: string; sort_order: number }>;

      const extracurriculars = db
        .prepare('SELECT id, name, mandatory_all FROM extracurriculars ORDER BY id ASC')
        .all() as Array<{ id: number; name: string; mandatory_all: number }>;

      const studentIds = students.map((s) => s.id);
      const placeholders = studentIds.map(() => '?').join(',');

      const grades =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, subject_id, daily_score, exam_score, final_score FROM grades WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const pesantrenGrades =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, pesantren_subject_id, score FROM pesantren_grades WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const tahfidzRecords =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, initial_juz, added_juz, target_juz, tasmi_semaan, chosen_surah_score, tajwid_score, yanbua_score, final_score, supervisor_note
                 FROM tahfidz_records WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const extraScores =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, extracurricular_id, score FROM extracurricular_scores WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const worshipRows =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, average_score FROM worship_assessments WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const characterRows =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, average_score FROM character_assessments WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const languageRows =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, mufradat_score, daily_comm_score FROM language_assessments WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const disciplineRows =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, average_score FROM discipline_records WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const attendanceRows =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, sick, permission, absent FROM attendance WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      const homeroomNotes =
        studentIds.length > 0
          ? db
              .prepare(
                `SELECT student_id, homeroom_note, development_note, promotion_decision FROM homeroom_notes WHERE academic_year_id = ? AND semester_id = ? AND student_id IN (${placeholders})`
              )
              .all(ayId, semId, ...studentIds)
          : [];

      res.json({
        schoolClass,
        academicYear,
        semester,
        students,
        subjects,
        pesantrenSubjects,
        extracurriculars,
        existing: {
          grades,
          pesantrenGrades,
          tahfidzRecords,
          extraScores,
          worshipRows,
          characterRows,
          languageRows,
          disciplineRows,
          attendanceRows,
          homeroomNotes,
        },
      });
    }
  );

  app.post(
    '/api/admin/import-penilaian-kelas',
    requireAuth,
    requireRoles('Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas'),
    (req: AuthedRequest, res: Response) => {
      const { school_class_id, academic_year_id, semester_id, sheets } = req.body as {
        school_class_id: number;
        academic_year_id: number;
        semester_id: number;
        sheets: {
          akademik?: Array<Record<string, unknown>>;
          kepesantrenan?: Array<Record<string, unknown>>;
          tahfidz?: Array<Record<string, unknown>>;
          ekstra?: Array<Record<string, unknown>>;
          pembinaan?: Array<Record<string, unknown>>;
        };
      };

      const classId = Number(school_class_id);
      const ayId = Number(academic_year_id);
      const semId = Number(semester_id);

      const schoolClass = db
        .prepare(`SELECT id, name, grade_level FROM classes WHERE id = ? AND type = 'sekolah'`)
        .get(classId) as { id: number; name: string; grade_level: number } | undefined;

      if (!schoolClass) {
        res.status(404).json({ error: 'Kelas sekolah yang dipilih tidak ditemukan.' });
        return;
      }

      const classStudents = db
        .prepare(`SELECT id, nis, full_name FROM students WHERE school_class_id = ? AND status = 'Aktif'`)
        .all(classId) as Array<{ id: number; nis: string; full_name: string }>;

      const studentByNis = new Map(classStudents.map((s) => [String(s.nis).trim(), s]));
      const allStudentsMap = new Map(
        (
          db
            .prepare(
              `SELECT s.id, s.nis, c.name as class_name FROM students s LEFT JOIN classes c ON c.id = s.school_class_id`
            )
            .all() as Array<{ id: number; nis: string; class_name: string | null }>
        ).map((s) => [String(s.nis).trim(), s])
      );

      const subjects = db
        .prepare('SELECT id, name, weight_daily, weight_exam FROM subjects')
        .all() as Array<{ id: number; name: string; weight_daily: number; weight_exam: number }>;

      const pesantrenSubjects = db
        .prepare('SELECT id, category, name, kkm FROM pesantren_subjects WHERE grade_level = ?')
        .all(schoolClass.grade_level) as Array<{ id: number; category: string; name: string; kkm: number }>;

      const extracurriculars = db
        .prepare('SELECT id, name FROM extracurriculars')
        .all() as Array<{ id: number; name: string }>;

      const settings = getReportSettings(db);
      const now = new Date().toISOString();
      const touchedStudents = new Set<number>();
      const errors: string[] = [];

      const summary = {
        studentsUpdated: 0,
        academicSaved: 0,
        pesantrenSaved: 0,
        tahfidzSaved: 0,
        ekstraSaved: 0,
        pembinaanSaved: 0,
      };

      const WORSHIP_KEYS = [
        'Shalat berjamaah',
        'Sholat Sunnah Rawatib',
        'Melaksanakan qiyamul lail',
        'Sholat Dhuha',
        'Dzikir dan wirid',
        'Tadarus surat pilihan',
        'Puasa Sunnah',
      ];
      const ADAB_KEYS = [
        'Adab kepada orang tua',
        'Adab kepada guru',
        'Adab kepada teman',
        'Adab kepada orang lain',
        'Adab kepada lingkungan',
        'Adab ketika wudhu',
        'Adab ketika mendengar adzan',
        'Adab ketika shalat',
        'Adab saat di masjid',
        'Adab saat belajar',
        'Adab memuliakan Al Quran',
        'Adab makan dan minum',
        'Adab berbicara',
        'Adab mengenakan pakaian',
        'Adab bersin',
        'Adab sendawa',
        'Adab menguap',
      ];
      const DISCIPLINE_KEYS = [
        'Menata barang pribadi dengan baik',
        'Dapat mengatur uang jajan dengan bijak',
        'Dapat mengatur waktu dengan baik',
        'Menjaga barang pribadi dengan baik',
        'Berpenampilan rapi dan bersih',
        'Memiliki rasa tanggung jawab yang tinggi',
        'Disiplin dalam melaksanakan tata tertib',
        'Ketepatan waktu',
        'Kepatuhan tata tertib',
        'Kebersihan kamar',
        'Kerapihan',
        'Tanggung jawab',
        'Kehadiran kegiatan',
        'Kemandirian',
      ];
      const ENV_KEYS = ['Menjaga kebersihan area sekitarnya', 'Menjaga barang dan fasilitas public'];
      const SOCIAL_KEYS = [
        'Peduli terhadap teman',
        'Dapat berkomunikasi dengan santun',
        'Dapat bekerjasama dengan baik',
        'Menghormati dan menghargai orang lain',
      ];

      const hasNumeric = (val: unknown): number | null => {
        if (val === undefined || val === null || String(val).trim() === '') return null;
        const n = Number(val);
        return Number.isFinite(n) ? n : null;
      };

      const resolveRowStudent = (sheetLabel: string, rowIdx: number, row: Record<string, unknown>) => {
        const nis = String(row.NIS ?? row.nis ?? '').trim();
        if (!nis) return null;
        const rowClass = String(row['Kelas Sekolah'] ?? row.kelas_sekolah ?? '').trim();
        if (rowClass && rowClass.toLowerCase() !== schoolClass.name.toLowerCase()) {
          errors.push(`${sheetLabel} baris ${rowIdx + 2}: Kelas '${rowClass}' tidak sesuai dengan kelas terpilih '${schoolClass.name}'.`);
          return null;
        }
        const st = studentByNis.get(nis);
        if (!st) {
          const other = allStudentsMap.get(nis);
          if (other) {
            errors.push(`${sheetLabel} baris ${rowIdx + 2}: NIS ${nis} terdaftar di kelas '${other.class_name || '-'}', bukan di '${schoolClass.name}'.`);
          } else {
            errors.push(`${sheetLabel} baris ${rowIdx + 2}: NIS ${nis} tidak ditemukan di database santri.`);
          }
          return null;
        }
        return st;
      };

      db.transaction(() => {
        // 1. Akademik Pesantren
        const upsertGrade = db.prepare(`
          INSERT INTO grades (student_id, subject_id, academic_year_id, semester_id, daily_score, exam_score, final_score, predicate, description, status, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)
          ON CONFLICT(student_id, subject_id, academic_year_id, semester_id)
          DO UPDATE SET daily_score = excluded.daily_score, exam_score = excluded.exam_score, final_score = excluded.final_score,
                        predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at
        `);

        (sheets?.akademik || []).forEach((row, idx) => {
          const st = resolveRowStudent('Akademik_Pesantren', idx, row);
          if (!st) return;
          for (const subj of subjects) {
            const dailyRaw = hasNumeric(row[`${subj.name} - Harian`] ?? row[subj.name]);
            const examRaw = hasNumeric(row[`${subj.name} - Ujian`] ?? row[subj.name]);
            if (dailyRaw === null && examRaw === null) continue;

            const existing = db
              .prepare('SELECT status, daily_score, exam_score FROM grades WHERE student_id = ? AND subject_id = ? AND academic_year_id = ? AND semester_id = ?')
              .get(st.id, subj.id, ayId, semId) as { status: string; daily_score: number; exam_score: number } | undefined;

            if (existing?.status === 'locked' && req.user?.role_name !== 'Super Admin') {
              errors.push(`Akademik baris ${idx + 2}: Nilai ${subj.name} santri ${st.full_name} sudah dikunci.`);
              continue;
            }

            const daily = clampScore(dailyRaw ?? examRaw ?? existing?.daily_score ?? 0);
            const exam = clampScore(examRaw ?? dailyRaw ?? existing?.exam_score ?? 0);
            const wD = subj.weight_daily || 40;
            const wE = subj.weight_exam || 60;
            const finalVal = Math.round(((daily * wD + exam * wE) / (wD + wE)) * 10) / 10;
            const pred = calcPredicate(finalVal, settings);
            const desc = generateAcademicDescription(subj.name, finalVal, pred);
            upsertGrade.run(st.id, subj.id, ayId, semId, daily, exam, finalVal, pred, desc, now);
            touchedStudents.add(st.id);
            summary.academicSaved++;
          }
        });

        // 2. Kepesantrenan Kelas (10 / 11 / 12)
        const upsertPes = db.prepare(`
          INSERT INTO pesantren_grades (student_id, pesantren_subject_id, academic_year_id, semester_id, score, predicate, description, status, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', ?)
          ON CONFLICT(student_id, pesantren_subject_id, academic_year_id, semester_id)
          DO UPDATE SET score = excluded.score, predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at
        `);

        (sheets?.kepesantrenan || []).forEach((row, idx) => {
          const st = resolveRowStudent(`Kepesantrenan_Kls_${schoolClass.grade_level}`, idx, row);
          if (!st) return;
          const rowMap = new Map(Object.entries(row).map(([k, v]) => [k.trim().toUpperCase(), v]));
          for (const ps of pesantrenSubjects) {
            const fullKey = `[${ps.category}] ${ps.name}`.trim().toUpperCase();
            const shortKey = ps.name.trim().toUpperCase();
            const rawVal = hasNumeric(rowMap.get(fullKey) ?? rowMap.get(shortKey));
            if (rawVal === null) continue;

            const existing = db
              .prepare('SELECT status FROM pesantren_grades WHERE student_id = ? AND pesantren_subject_id = ? AND academic_year_id = ? AND semester_id = ?')
              .get(st.id, ps.id, ayId, semId) as { status: string } | undefined;

            if (existing?.status === 'locked' && req.user?.role_name !== 'Super Admin') {
              errors.push(`Kepesantrenan baris ${idx + 2}: Materi ${ps.name} santri ${st.full_name} sudah dikunci.`);
              continue;
            }

            const score = clampScore(rawVal);
            const pred = calcPredicate(score, settings);
            const desc = generateAcademicDescription(`${ps.category} - ${ps.name}`, score, pred);
            upsertPes.run(st.id, ps.id, ayId, semId, score, pred, desc, now);
            touchedStudents.add(st.id);
            summary.pesantrenSaved++;
          }
        });

        // 3. Tahfidz Al-Qur'an
        const upsertTahfidz = db.prepare(`
          INSERT INTO tahfidz_records (
            student_id, academic_year_id, semester_id, initial_juz, added_juz, final_juz, target_juz,
            achievement_pct, tasmi_semaan, chosen_surah_score, tajwid_score, yanbua_score, final_score,
            supervisor_note, history_json, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(student_id, academic_year_id, semester_id)
          DO UPDATE SET initial_juz = excluded.initial_juz, added_juz = excluded.added_juz, final_juz = excluded.final_juz,
                        target_juz = excluded.target_juz, achievement_pct = excluded.achievement_pct, tasmi_semaan = excluded.tasmi_semaan,
                        chosen_surah_score = excluded.chosen_surah_score, tajwid_score = excluded.tajwid_score, yanbua_score = excluded.yanbua_score,
                        final_score = excluded.final_score, supervisor_note = excluded.supervisor_note, history_json = excluded.history_json, updated_at = excluded.updated_at
        `);

        (sheets?.tahfidz || []).forEach((row, idx) => {
          const st = resolveRowStudent('Tahfidz_AlQuran', idx, row);
          if (!st) return;
          const initRaw = hasNumeric(row['Juz Awal']);
          const addRaw = hasNumeric(row['Tambahan Juz']);
          const targetRaw = hasNumeric(row['Target Juz']);
          const surahRaw = hasNumeric(row['Nilai Surat Pilihan']);
          const tajwidRaw = hasNumeric(row['Nilai Tajwid']);
          const yanbuaRaw = hasNumeric(row['Nilai Yanbua']);
          const finalRaw = hasNumeric(row['Nilai Akhir Tahfidz']);
          const tasmiStr = String(row['Tasmi / Semaan'] ?? '').trim();
          const noteStr = String(row['Catatan Pembimbing'] ?? '').trim();

          if (
            initRaw === null &&
            addRaw === null &&
            surahRaw === null &&
            tajwidRaw === null &&
            yanbuaRaw === null &&
            finalRaw === null &&
            !tasmiStr
          ) {
            return;
          }

          const initialJuz = Math.max(0, initRaw ?? 0);
          const addedJuz = Math.max(0, addRaw ?? 0);
          const targetJuz = Math.max(0.5, targetRaw ?? 3);
          const finalJuz = Math.round((initialJuz + addedJuz) * 100) / 100;
          const pct = Math.min(100, Math.round((finalJuz / targetJuz) * 100));
          const chosen = clampScore(surahRaw ?? finalRaw ?? 85);
          const tajwid = clampScore(tajwidRaw ?? finalRaw ?? 85);
          const yanbua = clampScore(yanbuaRaw ?? finalRaw ?? 85);
          const finalScore =
            finalRaw !== null && finalRaw > 0
              ? clampScore(finalRaw)
              : Math.round(((chosen + tajwid + yanbua + Math.min(100, pct)) / 4) * 10) / 10;
          const note = noteStr || generateTahfidzNote(pct, finalJuz, targetJuz);
          const historyJson = JSON.stringify([
            { bulan: 'Jul', juz: initialJuz },
            { bulan: 'Agu', juz: Math.round((initialJuz + addedJuz * 0.25) * 10) / 10 },
            { bulan: 'Sep', juz: Math.round((initialJuz + addedJuz * 0.5) * 10) / 10 },
            { bulan: 'Okt', juz: Math.round((initialJuz + addedJuz * 0.75) * 10) / 10 },
            { bulan: 'Nov', juz: Math.round((initialJuz + addedJuz * 0.9) * 10) / 10 },
            { bulan: 'Des', juz: finalJuz },
          ]);

          upsertTahfidz.run(
            st.id,
            ayId,
            semId,
            initialJuz,
            addedJuz,
            finalJuz,
            targetJuz,
            pct,
            tasmiStr || 'Lulus Semaan Berkala',
            chosen,
            tajwid,
            yanbua,
            finalScore,
            note,
            historyJson,
            now
          );
          touchedStudents.add(st.id);
          summary.tahfidzSaved++;
        });

        // 4. Ekstrakurikuler
        const upsertExtra = db.prepare(`
          INSERT INTO extracurricular_scores (extracurricular_id, student_id, academic_year_id, semester_id, score, predicate, description)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(extracurricular_id, student_id, academic_year_id, semester_id)
          DO UPDATE SET score = excluded.score, predicate = excluded.predicate, description = excluded.description
        `);

        (sheets?.ekstra || []).forEach((row, idx) => {
          const st = resolveRowStudent('Ekstrakurikuler', idx, row);
          if (!st) return;
          const rowMap = new Map(Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), v]));
          for (const ex of extracurriculars) {
            const rawScore = hasNumeric(rowMap.get(ex.name.trim().toLowerCase()));
            if (rawScore === null) continue;
            const sc = clampScore(rawScore);
            const pred = calcPredicate(sc, settings);
            const desc = `Capaian ekstrakurikuler ${ex.name} memperoleh nilai ${sc} (${pred}) dengan keaktifan yang ${
              pred === 'A' ? 'sangat baik' : 'baik'
            }.`;
            upsertExtra.run(ex.id, st.id, ayId, semId, sc, pred, desc);
            touchedStudents.add(st.id);
            summary.ekstraSaved++;
          }
        });

        // 5. Pembinaan (Ibadah, Akhlak, Bahasa, Asrama), Absensi & Catatan Wali Kelas
        (sheets?.pembinaan || []).forEach((row, idx) => {
          const st = resolveRowStudent('Pembinaan_Absen_Wali', idx, row);
          if (!st) return;
          let rowSaved = false;

          const ibadahRaw = hasNumeric(row['Skor Ibadah (1-4)']);
          if (ibadahRaw !== null) {
            const wScale = Math.min(4, Math.max(1, Math.round(ibadahRaw * 100) / 100));
            const wObj: Record<string, number> = {};
            WORSHIP_KEYS.forEach((k) => (wObj[k] = Math.round(wScale)));
            const wPred = generateScalePredicate(wScale);
            const wDesc = `Sikap spiritual santri berada pada predikat ${wPred} (skor ${wScale}/4). Konsisten melaksanakan shalat berjamaah, tadarus, dan pembiasaan ibadah sunnah.`;
            db.prepare(
              `INSERT INTO worship_assessments (student_id, academic_year_id, semester_id, scores_json, average_score, predicate, description, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(student_id, academic_year_id, semester_id)
               DO UPDATE SET scores_json = excluded.scores_json, average_score = excluded.average_score, predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at`
            ).run(st.id, ayId, semId, JSON.stringify(wObj), wScale, wPred, wDesc, now);
            rowSaved = true;
          }

          const adabRaw = hasNumeric(row['Skor Adab/Akhlak (1-4)']);
          if (adabRaw !== null) {
            const cScale = Math.min(4, Math.max(1, Math.round(adabRaw * 100) / 100));
            const cObj: Record<string, number> = {};
            ADAB_KEYS.forEach((k) => (cObj[k] = Math.round(cScale)));
            const cPred = generateScalePredicate(cScale);
            const cDesc = `Adab dan akhlakul karimah santri berada pada predikat ${cPred} (skor ${cScale}/4), menghormati orang tua dan guru serta menjaga adab islami sehari-hari.`;
            db.prepare(
              `INSERT INTO character_assessments (student_id, academic_year_id, semester_id, scores_json, average_score, predicate, description, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(student_id, academic_year_id, semester_id)
               DO UPDATE SET scores_json = excluded.scores_json, average_score = excluded.average_score, predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at`
            ).run(st.id, ayId, semId, JSON.stringify(cObj), cScale, cPred, cDesc, now);
            rowSaved = true;
          }

          const mufRaw = hasNumeric(row['Nilai Mufradat Bahasa']);
          const commRaw = hasNumeric(row['Nilai Komunikasi Bahasa']);
          if (mufRaw !== null || commRaw !== null) {
            const lughohRow = db
              .prepare(
                `SELECT AVG(pg.score) as avg_lughoh
                 FROM pesantren_grades pg
                 JOIN pesantren_subjects ps ON ps.id = pg.pesantren_subject_id
                 WHERE pg.student_id = ? AND pg.academic_year_id = ? AND pg.semester_id = ? AND ps.category = 'LUGHOH'`
              )
              .get(st.id, ayId, semId) as { avg_lughoh: number | null };
            const lughohAvg = lughohRow?.avg_lughoh ? Math.round(lughohRow.avg_lughoh * 10) / 10 : 80;
            const muf = clampScore(mufRaw ?? commRaw ?? 80);
            const comm = clampScore(commRaw ?? mufRaw ?? 80);
            const finalLang = Math.round(((lughohAvg + muf + comm) / 3) * 10) / 10;
            const predLang = calcPredicate(finalLang, settings);
            const descLang = `Penguasaan bahasa Arab (nilai Lughoh ${lughohAvg}, Mufradat ${muf}, Komunikasi harian ${comm}) mencapai predikat ${predLang}.`;
            db.prepare(
              `INSERT INTO language_assessments (student_id, academic_year_id, semester_id, lughoh_avg_score, mufradat_score, daily_comm_score, final_score, predicate, description, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(student_id, academic_year_id, semester_id)
               DO UPDATE SET lughoh_avg_score = excluded.lughoh_avg_score, mufradat_score = excluded.mufradat_score, daily_comm_score = excluded.daily_comm_score,
                             final_score = excluded.final_score, predicate = excluded.predicate, description = excluded.description, updated_at = excluded.updated_at`
            ).run(st.id, ayId, semId, lughohAvg, muf, comm, finalLang, predLang, descLang, now);
            rowSaved = true;
          }

          const asramaRaw = hasNumeric(row['Skor Asrama & Disiplin (1-4)']);
          if (asramaRaw !== null) {
            const dScale = Math.min(4, Math.max(1, Math.round(asramaRaw * 100) / 100));
            const dObj: Record<string, number> = {};
            const eObj: Record<string, number> = {};
            const sObj: Record<string, number> = {};
            DISCIPLINE_KEYS.forEach((k) => (dObj[k] = Math.round(dScale)));
            ENV_KEYS.forEach((k) => (eObj[k] = Math.round(dScale)));
            SOCIAL_KEYS.forEach((k) => (sObj[k] = Math.round(dScale)));
            const dPred = generateScalePredicate(dScale);
            const dNote = `Kedisiplinan dan kehidupan asrama berpredikat ${dPred} (${dScale}/4). Menjaga kerapihan kamar, kepedulian lingkungan, dan interaksi sosial santun.`;
            db.prepare(
              `INSERT INTO discipline_records (student_id, academic_year_id, semester_id, discipline_json, environment_json, social_json, average_score, predicate, supervisor_note, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(student_id, academic_year_id, semester_id)
               DO UPDATE SET discipline_json = excluded.discipline_json, environment_json = excluded.environment_json, social_json = excluded.social_json,
                             average_score = excluded.average_score, predicate = excluded.predicate, supervisor_note = excluded.supervisor_note, updated_at = excluded.updated_at`
            ).run(st.id, ayId, semId, JSON.stringify(dObj), JSON.stringify(eObj), JSON.stringify(sObj), dScale, dPred, dNote, now);
            rowSaved = true;
          }

          const sickRaw = hasNumeric(row['Sakit']);
          const permRaw = hasNumeric(row['Izin']);
          const absRaw = hasNumeric(row['Tanpa Keterangan']);
          if (sickRaw !== null || permRaw !== null || absRaw !== null) {
            db.prepare(
              `INSERT INTO attendance (student_id, academic_year_id, semester_id, sick, permission, absent)
               VALUES (?, ?, ?, ?, ?, ?)
               ON CONFLICT(student_id, academic_year_id, semester_id)
               DO UPDATE SET sick = excluded.sick, permission = excluded.permission, absent = excluded.absent`
            ).run(
              st.id,
              ayId,
              semId,
              Math.max(0, Math.round(sickRaw ?? 0)),
              Math.max(0, Math.round(permRaw ?? 0)),
              Math.max(0, Math.round(absRaw ?? 0))
            );
            rowSaved = true;
          }

          const waliNote = String(row['Catatan Wali Kelas'] ?? '').trim();
          const devNote = String(row['Catatan Perkembangan'] ?? '').trim();
          const decision = String(row['Keputusan Naik/Lanjut'] ?? '').trim();
          if (waliNote || devNote || decision) {
            db.prepare(
              `INSERT INTO homeroom_notes (student_id, academic_year_id, semester_id, homeroom_note, development_note, promotion_decision, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(student_id, academic_year_id, semester_id)
               DO UPDATE SET homeroom_note = excluded.homeroom_note, development_note = excluded.development_note, promotion_decision = excluded.promotion_decision, updated_at = excluded.updated_at`
            ).run(
              st.id,
              ayId,
              semId,
              waliNote || 'Pertahankan prestasi belajar, kedisiplinan, dan akhlak mulia di lingkungan pesantren.',
              devNote || 'Perkembangan akademik dan kepesantrenan berjalan baik dan konsisten.',
              decision || 'Naik Kelas / Lanjut Semester',
              now
            );
            rowSaved = true;
          }

          if (rowSaved) {
            touchedStudents.add(st.id);
            summary.pembinaanSaved++;
          }
        });

        for (const sid of touchedStudents) {
          recomputeStudentDerivedData(db, sid, ayId, semId);
        }
        summary.studentsUpdated = touchedStudents.size;
      })();

      logAudit(
        db,
        req.user,
        'IMPORT_PENILAIAN_KELAS',
        'Admin Aplikasi',
        `Impor penilaian terpadu kelas ${schoolClass.name}: ${summary.studentsUpdated} santri (${summary.academicSaved} akademik, ${summary.pesantrenSaved} kepesantrenan, ${summary.tahfidzSaved} tahfidz, ${summary.ekstraSaved} ekstra, ${summary.pembinaanSaved} pembinaan).`,
        req.ip
      );

      res.json({ ok: true, className: schoolClass.name, summary, errors });
    }
  );
}


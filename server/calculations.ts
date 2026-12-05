import type Database from 'better-sqlite3';

export interface ReportSettingsRow {
  predikat_a_min: number;
  predikat_b_min: number;
  predikat_c_min: number;
  kkm_global: number;
  weight_pesantren: number;
  weight_tahfidz: number;
  weight_akhlak: number;
}

export function getReportSettings(db: Database.Database): ReportSettingsRow {
  const row = db.prepare('SELECT * FROM report_settings WHERE id = 1').get() as ReportSettingsRow | undefined;
  return (
    row || {
      predikat_a_min: 90,
      predikat_b_min: 80,
      predikat_c_min: 70,
      kkm_global: 75,
      weight_pesantren: 40,
      weight_tahfidz: 30,
      weight_akhlak: 30,
    }
  );
}

export function calcPredicate(score: number, settings: ReportSettingsRow): string {
  if (score >= settings.predikat_a_min) return 'A';
  if (score >= settings.predikat_b_min) return 'B';
  if (score >= settings.predikat_c_min) return 'C';
  return 'D';
}

export function generateAcademicDescription(subjectName: string, score: number, predicate: string): string {
  if (predicate === 'A') {
    return `Menunjukkan penguasaan materi ${subjectName} yang sangat baik, tuntas melampaui KKM dengan nilai ${score}, serta mampu mempraktikkan dengan konsisten.`;
  }
  if (predicate === 'B') {
    return `Menunjukkan penguasaan materi ${subjectName} dengan baik (nilai ${score}) dan memahami konsep serta praktik pokok secara terarah.`;
  }
  if (predicate === 'C') {
    return `Cukup memahami materi dasar ${subjectName} (nilai ${score}), namun perlu pendalaman dan pembiasaan praktik agar lebih optimal.`;
  }
  return `Memerlukan bimbingan intensif pada materi ${subjectName} (nilai ${score}) untuk mencapai ketuntasan belajar minimal.`;
}

export function generateTahfidzNote(pct: number, finalJuz: number, targetJuz: number): string {
  if (pct >= 100) {
    return `Alhamdulillah, capaian hafalan ${finalJuz} juz telah melampaui target ${targetJuz} juz (Mumtaz). Pertahankan murajaah rutin setiap hari.`;
  }
  if (pct >= 75) {
    return `Perkembangan hafalan baik (${finalJuz} dari ${targetJuz} juz). Perkuat tajwid dan kelancaran setoran untuk menuntaskan target semester.`;
  }
  if (pct >= 50) {
    return `Hafalan mencapai ${finalJuz} juz (${pct}%). Perlu penambahan jam murajaah dan pendampingan halaqah lebih intensif.`;
  }
  return `Capaian hafalan baru ${finalJuz} juz. Diperlukan bimbingan khusus pembimbing tahfidz dan kedisiplinan setoran harian.`;
}

export function generateScalePredicate(avg: number): string {
  if (avg >= 3.5) return 'Sangat Baik';
  if (avg >= 2.75) return 'Baik';
  if (avg >= 1.75) return 'Berkembang';
  return 'Perlu Pembinaan';
}

export function recomputeStudentDerivedData(
  db: Database.Database,
  studentId: number,
  academicYearId: number,
  semesterId: number
): void {
  const settings = getReportSettings(db);
  const now = new Date().toISOString();

  const student = db
    .prepare(
      `SELECT s.id, s.school_class_id, c.grade_level
       FROM students s
       LEFT JOIN classes c ON c.id = s.school_class_id
       WHERE s.id = ?`
    )
    .get(studentId) as { id: number; school_class_id: number | null; grade_level: number | null } | undefined;

  if (!student) return;
  const gradeLevel = student.grade_level || 10;

  // 1. Aggregate pesantren_grades per category for student
  const pesRows = db
    .prepare(
      `SELECT ps.category, pg.score, pg.status
       FROM pesantren_grades pg
       JOIN pesantren_subjects ps ON ps.id = pg.pesantren_subject_id
       WHERE pg.student_id = ? AND pg.academic_year_id = ? AND pg.semester_id = ? AND ps.grade_level = ?`
    )
    .all(studentId, academicYearId, semesterId, gradeLevel) as Array<{
    category: string;
    score: number;
    status: string;
  }>;

  const catBuckets: Record<string, number[]> = {
    KEASALAMAN: [],
    TAHFIDZ: [],
    KITAB: [],
    LUGHOH: [],
  };
  for (const r of pesRows) {
    const key = r.category === 'KITAB UMUM' ? 'KITAB' : r.category;
    if (catBuckets[key]) catBuckets[key].push(Number(r.score) || 0);
  }

  const avgOf = (arr: number[]) =>
    arr.length > 0 ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  // Check tahfidz record too
  const tahfidzRec = db
    .prepare('SELECT final_score FROM tahfidz_records WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
    .get(studentId, academicYearId, semesterId) as { final_score: number } | undefined;

  const academicSubjects = db
    .prepare(`SELECT id, name, weight_daily, weight_exam FROM subjects WHERE category = 'Akademik Pesantren'`)
    .all() as Array<{ id: number; name: string; weight_daily: number; weight_exam: number }>;

  const upsertGrade = db.prepare(`
    INSERT INTO grades (student_id, subject_id, academic_year_id, semester_id, daily_score, exam_score, final_score, predicate, description, status, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(student_id, subject_id, academic_year_id, semester_id)
    DO UPDATE SET
      exam_score = excluded.exam_score,
      final_score = CASE WHEN grades.status = 'locked' THEN grades.final_score ELSE excluded.final_score END,
      predicate = CASE WHEN grades.status = 'locked' THEN grades.predicate ELSE excluded.predicate END,
      description = CASE WHEN grades.status = 'locked' THEN grades.description ELSE excluded.description END,
      updated_at = excluded.updated_at
  `);

  for (const subj of academicSubjects) {
    const upper = subj.name.toUpperCase();
    let derived: number | null = null;
    if (upper.includes('KEASALAMAN')) derived = avgOf(catBuckets.KEASALAMAN);
    else if (upper.includes('TAHFIDZ')) derived = avgOf(catBuckets.TAHFIDZ) ?? (tahfidzRec ? tahfidzRec.final_score : null);
    else if (upper.includes('KITAB')) derived = avgOf(catBuckets.KITAB);
    else if (upper.includes('LUGHOH')) derived = avgOf(catBuckets.LUGHOH);

    if (derived !== null) {
      const existing = db
        .prepare('SELECT daily_score, status FROM grades WHERE student_id = ? AND subject_id = ? AND academic_year_id = ? AND semester_id = ?')
        .get(studentId, subj.id, academicYearId, semesterId) as { daily_score: number; status: string } | undefined;

      if (!existing || existing.status !== 'locked') {
        const daily = existing && existing.daily_score > 0 ? existing.daily_score : derived;
        const wD = subj.weight_daily || 40;
        const wE = subj.weight_exam || 60;
        const finalVal = Math.round(((daily * wD + derived * wE) / (wD + wE)) * 10) / 10;
        const pred = calcPredicate(finalVal, settings);
        const desc = generateAcademicDescription(subj.name, finalVal, pred);
        upsertGrade.run(studentId, subj.id, academicYearId, semesterId, daily, derived, finalVal, pred, desc, existing?.status || 'draft', now);
      }
    }
  }

  // 2. Sync Language assessment (Bahasa Arab auto takes Lughoh average)
  const lughohAvg = avgOf(catBuckets.LUGHOH);
  if (lughohAvg !== null) {
    const existingLang = db
      .prepare('SELECT mufradat_score, daily_comm_score, description FROM language_assessments WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
      .get(studentId, academicYearId, semesterId) as
      | { mufradat_score: number; daily_comm_score: number; description: string }
      | undefined;

    const muf = existingLang && existingLang.mufradat_score > 0 ? existingLang.mufradat_score : lughohAvg;
    const comm = existingLang && existingLang.daily_comm_score > 0 ? existingLang.daily_comm_score : lughohAvg;
    const langFinal = Math.round(((lughohAvg + muf + comm) / 3) * 10) / 10;
    const langPred = calcPredicate(langFinal, settings);
    const langDesc =
      existingLang?.description ||
      `Penguasaan bahasa Arab (Lughoh ${lughohAvg}) dengan capaian mufradat ${muf} dan praktik komunikasi ${comm} berada pada predikat ${langPred}.`;

    db.prepare(
      `INSERT INTO language_assessments (student_id, academic_year_id, semester_id, lughoh_avg_score, mufradat_score, daily_comm_score, final_score, predicate, description, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, academic_year_id, semester_id)
       DO UPDATE SET lughoh_avg_score = excluded.lughoh_avg_score, final_score = excluded.final_score, predicate = excluded.predicate, updated_at = excluded.updated_at`
    ).run(studentId, academicYearId, semesterId, lughohAvg, muf, comm, langFinal, langPred, langDesc, now);
  }

  // 3. Recompute report card averages for this student
  const gradeRows = db
    .prepare('SELECT final_score FROM grades WHERE student_id = ? AND academic_year_id = ? AND semester_id = ?')
    .all(studentId, academicYearId, semesterId) as Array<{ final_score: number }>;

  const avgAcademic =
    gradeRows.length > 0
      ? Math.round((gradeRows.reduce((a, b) => a + Number(b.final_score), 0) / gradeRows.length) * 10) / 10
      : 0;

  const avgPesantren =
    pesRows.length > 0
      ? Math.round((pesRows.reduce((a, b) => a + Number(b.score), 0) / pesRows.length) * 10) / 10
      : avgAcademic;

  const tScore = tahfidzRec ? Number(tahfidzRec.final_score) : avgPesantren;
  const wP = settings.weight_pesantren || 40;
  const wT = settings.weight_tahfidz || 30;
  const wA = settings.weight_akhlak || 30;
  const overall = Math.round(((avgPesantren * wP + tScore * wT + avgAcademic * wA) / (wP + wT + wA)) * 10) / 10;

  db.prepare(
    `INSERT INTO report_cards (student_id, academic_year_id, semester_id, status, locked, average_academic, average_pesantren, overall_average, class_rank)
     VALUES (?, ?, ?, 'Draft', 0, ?, ?, ?, 0)
     ON CONFLICT(student_id, academic_year_id, semester_id)
     DO UPDATE SET average_academic = excluded.average_academic, average_pesantren = excluded.average_pesantren, overall_average = excluded.overall_average`
  ).run(studentId, academicYearId, semesterId, avgAcademic, avgPesantren, overall);

  // 4. Recompute class rankings for student's school_class_id
  if (student.school_class_id) {
    const classRanks = db
      .prepare(
        `SELECT rc.id, rc.overall_average
         FROM report_cards rc
         JOIN students s ON s.id = rc.student_id
         WHERE s.school_class_id = ? AND rc.academic_year_id = ? AND rc.semester_id = ? AND s.status = 'Aktif'
         ORDER BY rc.overall_average DESC`
      )
      .all(student.school_class_id, academicYearId, semesterId) as Array<{ id: number; overall_average: number }>;

    const updRank = db.prepare('UPDATE report_cards SET class_rank = ? WHERE id = ?');
    classRanks.forEach((row, idx) => updRank.run(idx + 1, row.id));
  }
}

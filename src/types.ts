export interface UserProfile {
  id: number;
  username: string;
  email: string | null;
  full_name: string;
  role_id: number;
  role_name: string;
  teacher_id: number | null;
  student_id: number | null;
  avatar_url?: string;
  permissions: string[];
}

export interface Institution {
  id: number;
  name: string;
  pesantren_name: string;
  nsm: string;
  nsp: string;
  npsn: string;
  address: string;
  village: string;
  district: string;
  regency: string;
  province: string;
  headmaster_name: string;
  headmaster_nip: string;
  pesantren_head_name: string;
  foundation_name: string;
  vision: string;
  mission: string;
  tagline: string;
  slogan: string;
  logo_url: string;
  headmaster_sig_url: string;
  pesantren_sig_url: string;
  stamp_url: string;
  updated_at: string;
}

export interface AcademicYear {
  id: number;
  name: string;
  is_active: number;
}

export interface Semester {
  id: number;
  name: string;
  number: number;
  is_active: number;
}

export interface ClassRoom {
  id: number;
  type: 'sekolah' | 'pesantren';
  name: string;
  grade_level: number;
  homeroom_teacher_id: number | null;
  homeroom_teacher_name?: string | null;
  academic_year_id: number | null;
}

export interface Teacher {
  id: number;
  nik_nip: string;
  full_name: string;
  gender: 'L' | 'P';
  education: string;
  subjects_taught: string;
  task_field: string;
  is_active: number;
  photo_url: string;
  username?: string;
  user_id?: number;
}

export interface Student {
  id: number;
  nis: string;
  nisn: string;
  nik: string;
  full_name: string;
  gender: 'L' | 'P';
  birth_place: string;
  birth_date: string;
  parent_name: string;
  parent_phone: string;
  address: string;
  school_class_id: number | null;
  pesantren_class_id: number | null;
  school_class_name?: string | null;
  pesantren_class_name?: string | null;
  grade_level?: number | null;
  entry_year: number;
  status: 'Aktif' | 'Mutasi' | 'Alumni';
  photo_url: string;
}

export interface Subject {
  id: number;
  code: string;
  name: string;
  category: string;
  group_name: string;
  grade_level: number;
  kkm: number;
  target_score: number;
  weight_daily: number;
  weight_exam: number;
}

export interface PesantrenSubject {
  id: number;
  grade_level: 10 | 11 | 12;
  category: 'KEASALAMAN' | 'TAHFIDZ' | 'KITAB' | 'KITAB UMUM' | 'LUGHOH';
  name: string;
  sort_order: number;
  kkm: number;
}

export interface ReportSettings {
  id: number;
  paper_size: string;
  orientation: string;
  show_watermark: number;
  show_rank: number;
  show_pesantren_page: number;
  show_tahfidz_page: number;
  show_homeroom_page: number;
  show_parent_sig: number;
  show_pesantren_sig: number;
  show_headmaster_sig: number;
  kkm_global: number;
  predikat_a_min: number;
  predikat_b_min: number;
  predikat_c_min: number;
  weight_pesantren: number;
  weight_tahfidz: number;
  weight_akhlak: number;
  report_city: string;
  report_date: string;
}

export interface MasterDataBundle {
  academicYears: AcademicYear[];
  semesters: Semester[];
  classes: ClassRoom[];
  subjects: Subject[];
  pesantrenSubjects: PesantrenSubject[];
  reportSettings: ReportSettings;
  extracurriculars: Array<{
    id: number;
    name: string;
    mandatory_all: number;
    instructor_id: number | null;
    instructor_name?: string | null;
    schedule: string;
  }>;
  teachers: Array<{
    id: number;
    nik_nip: string;
    full_name: string;
    task_field: string;
    is_active: number;
  }>;
}

export type ToastMessage = {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
};

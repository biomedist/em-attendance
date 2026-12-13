import { getGroupStyle } from "./group-styles";
import { getSupabase, isSupabaseConfigured } from "./supabase/client";
import type {
  AttendanceRecord,
  AttendanceStatus,
  Group,
  GroupId,
  Notice,
  Student,
  WeeklyOffering,
} from "./types";

export type MonthlyStat = {
  month: string;
  attendance: number;
  offering: number;
};

type DbGroup = {
  id: string;
  name: string;
  teacher: string | null;
  sort_order: number;
};

type DbStudent = {
  id: string;
  group_id: string;
  name: string;
  grade: string | null;
  dob: string | null;
  contact_info: string | null;
  sort_order: number;
};

type DbNotice = {
  id: string;
  date: string;
  title: string;
  description: string | null;
  type: "event" | "announcement" | "holiday";
};

type DbOffering = {
  group_id: string;
  amount: number;
  note: string | null;
};

type DbAttendance = {
  student_id: string;
  status: AttendanceStatus;
};

function toGroup(row: DbGroup, studentCount: number, teacherCount = 0): Group {
  const style = getGroupStyle(row.id);
  const isTeacherGroup = row.id === "TEACHER";
  return {
    id: row.id as GroupId,
    name: row.name,
    teacher: row.teacher,
    studentCount,
    teacherCount,
    badgeLabel: isTeacherGroup ? "T" : row.id,
    memberLabel: isTeacherGroup ? "teachers" : "students",
    ...style,
  };
}

function toStudent(row: DbStudent): Student {
  return {
    id: row.id,
    groupId: row.group_id as GroupId,
    name: row.name,
    grade: row.grade,
    dob: row.dob,
    contactInfo: row.contact_info,
  };
}

function toNotice(row: DbNotice): Notice {
  return {
    id: row.id,
    date: row.date,
    title: row.title,
    description: row.description,
    type: row.type,
  };
}

async function fetchGroupsOnce(): Promise<Group[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabase();

export async function fetchGroups(): Promise<Group[]> {
  return withRetry(fetchGroupsOnce);
}
  
  const [{ data: groups, error: groupsError }, { data: students, error: studentsError }] =
    await Promise.all([
      supabase.from("groups").select("*").order("sort_order"),
      supabase.from("students").select("group_id").eq("active", true),
    ]);

  if (groupsError) throw groupsError;
  if (studentsError) throw studentsError;

  const counts = (students ?? []).reduce<Record<string, number>>((acc, s) => {
    acc[s.group_id] = (acc[s.group_id] ?? 0) + 1;
    return acc;
  }, {});

  // TEACHER 그룹의 인원 수
  const teacherCount = counts["TEACHER"] ?? 0;

  return (groups as DbGroup[]).map((g) =>
    toGroup(g, counts[g.id] ?? 0, g.id === "TEACHER" ? teacherCount : 0)
  );
}

export async function fetchGroupById(groupId: string): Promise<Group | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabase();

  const [{ data: groupRow, error: groupError }, { data: students, error: studentsError }] =
    await Promise.all([
      supabase.from("groups").select("*").eq("id", groupId).single(),
      supabase.from("students").select("group_id").eq("group_id", groupId).eq("active", true),
    ]);

  if (groupError || !groupRow) return null;
  if (studentsError) throw studentsError;

  return toGroup(groupRow as DbGroup, (students ?? []).length);
}



export async function fetchStudentsByGroup(groupId: string): Promise<Student[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("students")
    .select("*")
    .eq("group_id", groupId)
    .eq("active", true)
    .order("sort_order");

  if (error) throw error;
  return (data as DbStudent[]).map(toStudent);
}

export async function fetchAttendanceForWeek(
  weekDate: string,
  studentIds: string[]
): Promise<AttendanceRecord[]> {
  if (!isSupabaseConfigured() || studentIds.length === 0) return [];

  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("attendance_records")
    .select("student_id, status")
    .eq("week_date", weekDate)
    .in("student_id", studentIds);

  if (error) throw error;

  return (data as DbAttendance[]).map((r) => ({
    studentId: r.student_id,
    status: r.status,
  }));
}

export async function fetchOfferingForWeek(
  weekDate: string
): Promise<{ amount: number; note: string | null } | null> {
  if (!isSupabaseConfigured()) return null;
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("offerings")
    .select("amount, note")
    .eq("week_date", weekDate)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function fetchNotices(): Promise<Notice[]> {
  if (!isSupabaseConfigured()) return [];

  const supabase = getSupabase();
  const thisYear = new Date().getFullYear();
  const startDate = `${thisYear}-01-01`;

  const { data, error } = await supabase
    .from("notices")
    .select("*")
    .gte("date", startDate)
    .order("date", { ascending: false });

  if (error) throw error;
  return (data as DbNotice[]).map(toNotice);
}

export async function fetchAttendanceSummaryForWeek(weekDate: string): Promise<{
  studentPresent: number;
  studentTotal: number;
  teacherPresent: number;
  teacherTotal: number;
}> {
  if (!isSupabaseConfigured()) {
    return { studentPresent: 0, studentTotal: 0, teacherPresent: 0, teacherTotal: 0 };
  }
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("attendance_records")
    .select("member_type, status")
    .eq("week_date", weekDate);
  if (error) throw error;

  let studentPresent = 0, studentTotal = 0, teacherPresent = 0, teacherTotal = 0;
  (data ?? []).forEach((r) => {
    if (r.member_type === "teacher") {
      teacherTotal++;
      if (r.status === "present") teacherPresent++;
    } else {
      studentTotal++;
      if (r.status === "present") studentPresent++;
    }
  });
  return { studentPresent, studentTotal, teacherPresent, teacherTotal };
}

export async function fetchMonthlyStats(): Promise<MonthlyStat[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabase();

  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth() - 11, 1);
  const startStr = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-01`;
  const endStr = `${today.getFullYear()}-12-31`;

  const [records, { data: offerings, error: offError }] = await Promise.all([
    fetchAllAttendanceRows(startStr, endStr),
    supabase.from("offerings").select("week_date, amount").gte("week_date", startStr),
  ]);

  if (offError) throw offError;

  const months: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }

  // 주별 출석 인원, 월별 주차 목록
  const presentByWeek: Record<string, number> = {};
  const weeksByMonth: Record<string, Set<string>> = {};
  records.forEach((r) => {
    const month = r.week_date.slice(0, 7);
    if (!weeksByMonth[month]) weeksByMonth[month] = new Set();
    weeksByMonth[month].add(r.week_date);
    if (r.status === "present") {
      presentByWeek[r.week_date] = (presentByWeek[r.week_date] ?? 0) + 1;
    }
  });

  // 월별 주간 평균 출석
  const attendanceByMonth: Record<string, number> = {};
  Object.entries(weeksByMonth).forEach(([month, weeks]) => {
    const total = Array.from(weeks).reduce((sum, w) => sum + (presentByWeek[w] ?? 0), 0);
    attendanceByMonth[month] = weeks.size > 0 ? Math.round(total / weeks.size) : 0;
  });

  // 월별 헌금 합계
  const offeringByMonth: Record<string, number> = {};
  (offerings ?? []).forEach((o) => {
    const key = o.week_date.slice(0, 7);
    offeringByMonth[key] = (offeringByMonth[key] ?? 0) + o.amount;
  });

  return months.map((m) => ({
    month: m,
    attendance: attendanceByMonth[m] ?? 0,
    offering: offeringByMonth[m] ?? 0,
  }));
}

export type AttendanceDayRecord = {
  date: string;
  status: "present" | "absent" | null; // null = 기록 없음
};

export type StudentAttendanceStat = {
  studentId: string;
  name: string;
  groupId: string;
  presentCount: number;
  totalWeeks: number;
  percentage: number;
  history: AttendanceDayRecord[];
};

export type GroupAttendanceStat = {
  groupId: string;
  groupName: string;
  students: StudentAttendanceStat[];
};

async function fetchAllAttendanceRows(startDate: string, endDate: string) {
  const supabase = getSupabase();
  const pageSize = 1000;
  const rows: { student_id: string; week_date: string; status: string }[] = [];

  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("attendance_records")
      .select("student_id, week_date, status")
      .gte("week_date", startDate)
      .lte("week_date", endDate)
      .order("week_date")
      .order("student_id")
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}


export async function fetchYearlyAttendanceStats(
  year: number
): Promise<GroupAttendanceStat[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabase();

  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;

  const [
    { data: groups, error: groupsError },
    { data: students, error: studentsError },
    records,
  ] = await Promise.all([
    supabase.from("groups").select("id, name").order("sort_order"),
    supabase.from("students").select("id, name, group_id").eq("active", true).order("sort_order"),
    fetchAllAttendanceRows(startDate, endDate),
  ]);

  if (groupsError) throw groupsError;
  if (studentsError) throw studentsError;

  // 올해 기록이 있는 모든 주 (최근 날짜가 먼저)
  const allWeeks = Array.from(new Set(records.map((r) => r.week_date))).sort((a, b) =>
    b.localeCompare(a)
  );
  const totalWeeks = allWeeks.length;

  // 학생별 · 주별 상태
  const statusMap: Record<string, Record<string, "present" | "absent">> = {};
  records.forEach((r) => {
    if (!statusMap[r.student_id]) statusMap[r.student_id] = {};
    statusMap[r.student_id][r.week_date] = r.status as "present" | "absent";
  });

  return (groups ?? [])
    .filter((g) => g.id !== "TEACHER")
    .map((g) => {
      const groupStudents = (students ?? [])
        .filter((s) => s.group_id === g.id)
        .map((s) => {
          const history: AttendanceDayRecord[] = allWeeks.map((date) => ({
            date,
            status: statusMap[s.id]?.[date] ?? null,
          }));
          const presentCount = history.filter((h) => h.status === "present").length;
          const percentage =
            totalWeeks > 0 ? Math.round((presentCount / totalWeeks) * 100) : 0;
          return {
            studentId: s.id,
            name: s.name,
            groupId: g.id,
            presentCount,
            totalWeeks,
            percentage,
            history,
          };
        })
        .sort((a, b) => b.percentage - a.percentage);

      return {
        groupId: g.id,
        groupName: g.name,
        students: groupStudents,
      };
    });
}

export async function updateStudentSortOrder(
  updates: { id: string; sort_order: number }[]
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: "Not configured" };
  const supabase = getSupabase();
  const results = await Promise.all(
    updates.map((u) =>
      supabase.from("students").update({ sort_order: u.sort_order }).eq("id", u.id)
    )
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return { ok: false, error: failed.error.message };
  return { ok: true };
}


export async function fetchGroupIds(): Promise<{ id: string; name: string }[]> {
  if (!isSupabaseConfigured()) return [];
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("groups")
    .select("id, name")
    .order("sort_order");
  if (error) throw error;
  return (data ?? []) as { id: string; name: string }[];
}


export async function fetchAttendanceCompletedGroups(
  weekDate: string
): Promise<Set<string>> {
  if (!isSupabaseConfigured()) return new Set();
  const supabase = getSupabase();

  const { data, error } = await supabase
    .from("attendance_records")
    .select("group_id")
    .eq("week_date", weekDate);

  if (error) throw error;

  return new Set((data ?? []).map((r) => r.group_id).filter(Boolean));
}


async function withRetry<T>(fn: () => Promise<T>, retries = 2, delayMs = 800): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      if (i < retries) await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastError;
}


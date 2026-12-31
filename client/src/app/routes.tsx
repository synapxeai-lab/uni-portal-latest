import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";

import { UserRole } from "@portal/shared/enums";

import { AdminLayout, AppLayout, RoleRoute } from "./layouts";
import { NavigationBridge } from "@/lib/navigate";

import { NotFoundPage } from "./not-found-page";

// Every page is its own chunk, loaded when the route is first opened (never on
// hover). The shell, router and data layer are in the main bundle.
const LoginPage = lazy(() => import("@/pages/auth/login-page"));
const ChangePasswordPage = lazy(() => import("@/pages/account/change-password-page"));
const DashboardPage = lazy(() => import("@/pages/home/dashboard-page"));
const NotificationsPage = lazy(() => import("@/pages/home/notifications-page"));
const TodoPage = lazy(() => import("@/pages/home/todo-page"));
const ReviewPage = lazy(() => import("@/pages/home/review-page"));
const CalendarPage = lazy(() => import("@/pages/schedule/calendar-page"));
const TimetablePage = lazy(() => import("@/pages/schedule/timetable-page"));
const AdminTimetablePage = lazy(() => import("@/pages/admin/timetable-clashes-page"));
const AdminRoomsPage = lazy(() => import("@/pages/admin/rooms-page"));
const SearchPage = lazy(() => import("@/pages/account/search-page"));
const ProfilePage = lazy(() => import("@/pages/account/profile-page"));
const SettingsPage = lazy(() => import("@/pages/account/settings-page"));
const AdminUsersPage = lazy(() => import("@/pages/admin/users-page"));
const AdminAuditLogsPage = lazy(() => import("@/pages/admin/audit-logs-page"));
const ClassesPage = lazy(() => import("@/pages/classes/classes-page"));
const ArchivedClassesPage = lazy(() => import("@/pages/classes/archived-page"));
const ClassroomLayout = lazy(() => import("@/pages/classes/classroom-layout"));
const PeoplePage = lazy(() => import("@/pages/classes/people-page"));
const StreamPage = lazy(() => import("@/pages/classes/stream-page"));
const ClassworkPage = lazy(() => import("@/pages/classes/classwork-page"));
const AssignmentPage = lazy(() => import("@/pages/classes/assignment-page"));
const SubmissionsPage = lazy(() => import("@/pages/classes/submissions-page"));
const SubmissionReviewPage = lazy(() => import("@/pages/classes/submission-review-page"));
const ProgrammesPage = lazy(() => import("@/pages/university/programmes-page"));
const ProgrammePage = lazy(() => import("@/pages/university/programme-page"));
const DiplomaPage = lazy(() => import("@/pages/university/diploma-page"));
const DiplomaSectionsPage = lazy(() => import("@/pages/university/diploma-sections-page"));
const DiplomaCoursesPage = lazy(() => import("@/pages/university/diploma-courses-page"));
const CoursesPage = lazy(() => import("@/pages/university/courses-page"));
const CoursePage = lazy(() => import("@/pages/university/course-page"));
const BatchesPage = lazy(() => import("@/pages/university/batches-page"));
const BatchPage = lazy(() => import("@/pages/university/batch-page"));
const SectionPage = lazy(() => import("@/pages/university/section-page"));
const TeachersPage = lazy(() => import("@/pages/university/teachers-page"));
const TeacherPage = lazy(() => import("@/pages/university/teacher-page"));
const StudentsPage = lazy(() => import("@/pages/university/students-page"));
const StudentPage = lazy(() => import("@/pages/university/student-page"));
const StudentDocumentsPage = lazy(() => import("@/pages/university/student-documents-page"));
const OfferingsPage = lazy(() => import("@/pages/university/offerings-page"));
const BatchOfferingsPage = lazy(() => import("@/pages/university/batch-offerings-page"));
const AssignTeachersPage = lazy(() => import("@/pages/university/assign-teachers-page"));
const RegistrationsPage = lazy(() => import("@/pages/university/registrations-page"));
const StudentRegistrationPage = lazy(() => import("@/pages/university/student-registration-page"));
const MyCoursesPage = lazy(() => import("@/pages/university/my-courses-page"));
const ClassroomOfferingRedirect = lazy(() => import("@/pages/classes/offering-redirect"));
const TeachingAttendancePage = lazy(() => import("@/pages/teaching/attendance-page"));
const AttendanceOverviewPage = lazy(() => import("@/pages/university/attendance-overview-page"));
const EditAttendancePage = lazy(() => import("@/pages/university/edit-attendance-page"));
const MyAttendancePage = lazy(() => import("@/pages/university/my-attendance-page"));
const TeachingMarksPage = lazy(() => import("@/pages/teaching/marks-page"));
const GradesPage = lazy(() => import("@/pages/university/grades-page"));
const MyMarksPage = lazy(() => import("@/pages/university/my-marks-page"));
const TranscriptPage = lazy(() => import("@/pages/university/transcript-page"));
const FeesPage = lazy(() => import("@/pages/university/fees-page"));
const SalesDashboardPage = lazy(() => import("@/pages/sales/sales-dashboard-page"));
const LeadsPage = lazy(() => import("@/pages/sales/leads-page"));
const LeadPage = lazy(() => import("@/pages/sales/lead-page"));
const AdmissionsPage = lazy(() => import("@/pages/sales/admissions-page"));
const AdmissionReviewPage = lazy(() => import("@/pages/sales/admission-review-page"));
const AdmissionFormPage = lazy(() => import("@/pages/sales/admission-form-page"));
const MyChallansPage = lazy(() => import("@/pages/university/my-challans-page"));

export function AppRoutes() {
  return (
    <Suspense fallback={null}>
      <NavigationBridge />
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/login" element={<LoginPage />} />
        {/* Opened by parents from a private link, without signing in. */}
        <Route path="/admission" element={<AdmissionFormPage />} />

        <Route element={<AppLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/timetable" element={<TimetablePage />} />
          <Route path="/todo" element={<TodoPage />} />
          <Route element={<RoleRoute roles={[UserRole.STUDENT]} denied="student" />}>
            <Route path="/my-courses" element={<MyCoursesPage />} />
            <Route path="/registration" element={<StudentRegistrationPage />} />
            <Route path="/my-attendance" element={<MyAttendancePage />} />
            <Route path="/my-attendance/:enrollmentId" element={<MyAttendancePage />} />
            <Route path="/my-marks" element={<MyMarksPage />} />
            <Route path="/transcript" element={<TranscriptPage />} />
            <Route path="/fee-challan" element={<MyChallansPage />} />
          </Route>
          {/* Grading submissions is the teachers' job, so the review queue is theirs alone. */}
          <Route element={<RoleRoute roles={[UserRole.TEACHER]} denied="review" />}>
            <Route path="/review" element={<ReviewPage />} />
          </Route>
          <Route element={<RoleRoute roles={[UserRole.TEACHER, UserRole.ADMIN]} denied="review" />}>
            <Route path="/grades" element={<GradesPage />} />
            <Route path="/marks" element={<TeachingMarksPage />} />
            <Route path="/marks/:sectionId/:courseId" element={<TeachingMarksPage />} />
            <Route path="/marks/:sectionId/:courseId/:enrollmentId" element={<TeachingMarksPage />} />
            <Route path="/attendance" element={<TeachingAttendancePage />} />
            <Route path="/attendance/:sectionId/:courseId" element={<TeachingAttendancePage />} />
          </Route>
          <Route element={<RoleRoute roles={[UserRole.ADMIN, UserRole.SALES, UserRole.SALES_LEAD]} denied="sales" />}>
            <Route path="/sales" element={<SalesDashboardPage />} />
            <Route path="/sales/leads" element={<LeadsPage />} />
            <Route path="/sales/leads/:id" element={<LeadPage />} />
          </Route>
          <Route element={<RoleRoute roles={[UserRole.ADMIN]} denied="admin" />}>
            <Route path="/sales/admissions" element={<AdmissionsPage />} />
            <Route path="/sales/admissions/:id" element={<AdmissionReviewPage />} />
          </Route>
          <Route path="/classes" element={<ClassesPage />} />
          <Route path="/classes/:classroomId" element={<ClassroomLayout />}>
            <Route index element={<Navigate to="stream" replace />} />
            <Route path="stream" element={<StreamPage />} />
            <Route path="classwork" element={<ClassworkPage />} />
            <Route path="classwork/:assignmentId" element={<AssignmentPage />} />
            <Route path="classwork/:assignmentId/submissions" element={<SubmissionsPage />} />
            <Route
              path="classwork/:assignmentId/submissions/:studentId"
              element={<SubmissionReviewPage />}
            />
            <Route path="people" element={<PeoplePage />} />
            <Route path="attendance" element={<ClassroomOfferingRedirect to="attendance" />} />
            <Route path="marks" element={<ClassroomOfferingRedirect to="marks" />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route path="/archived" element={<ArchivedClassesPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        <Route path="/admin" element={<AdminLayout />}>
          {/* The admin dashboard was merged into Home, which shows admins the platform-wide view. */}
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="timetable" element={<AdminTimetablePage />} />
          <Route path="rooms" element={<AdminRoomsPage />} />
          <Route path="audit-logs" element={<AdminAuditLogsPage />} />
          <Route path="programmes" element={<ProgrammesPage />} />
          <Route path="programmes/:slug" element={<ProgrammePage />} />
          <Route path="diplomas/:id" element={<DiplomaPage />} />
          <Route path="diplomas/:id/sections" element={<DiplomaSectionsPage />} />
          <Route path="diplomas/:id/courses" element={<DiplomaCoursesPage />} />
          <Route path="courses" element={<CoursesPage />} />
          <Route path="courses/:id" element={<CoursePage />} />
          <Route path="batches" element={<BatchesPage />} />
          <Route path="batches/:batch" element={<BatchPage />} />
          <Route path="sections/:id" element={<SectionPage />} />
          <Route path="teachers" element={<TeachersPage />} />
          <Route path="teachers/:id" element={<TeacherPage />} />
          <Route path="students" element={<StudentsPage />} />
          <Route path="students/:id" element={<StudentPage />} />
          <Route path="students/:id/documents" element={<StudentDocumentsPage />} />
          <Route path="offerings" element={<OfferingsPage />} />
          <Route path="offerings/:departmentId/:batch" element={<BatchOfferingsPage />} />
          <Route path="assign-teachers" element={<AssignTeachersPage />} />
          <Route path="registration" element={<RegistrationsPage />} />
          <Route path="attendance" element={<AttendanceOverviewPage />} />
          <Route path="attendance/edit" element={<EditAttendancePage />} />
          <Route path="grades" element={<GradesPage />} />
          <Route path="fees" element={<FeesPage />} />
          <Route path="settings" element={<Navigate to="/settings#platform" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

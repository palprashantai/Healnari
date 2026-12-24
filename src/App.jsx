import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { IosInstallPrompt } from './components/IosInstallPrompt.jsx';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { PageSkeleton } from './components/ui/Skeletons.jsx';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) => {
        // Never retry client/auth/validation errors (4xx)
        if (error?.status >= 400 && error?.status < 500) return false;
        return failureCount < 2;
      },
      refetchOnWindowFocus: false,
      staleTime: 1000 * 60 * 2, // 2 minutes safe client-side caching
    },
    mutations: {
      // NEVER auto-retry clinical mutations, consultations, payments or prescriptions
      retry: false,
    },
  },
});

import { lazyWithRetry } from './lib/lazyWithRetry.js';

const LandingPage = lazyWithRetry(() => import('./landing/pages/LandingPage.jsx'), 'LandingPage');
const DoctorLandingPage = lazyWithRetry(() => import('./landing/pages/DoctorLandingPage.jsx'), 'DoctorLandingPage');
const DoctorPublicProfile = lazyWithRetry(() => import('./landing/pages/DoctorPublicProfile.jsx'), 'DoctorPublicProfile');
const ConditionPage = lazyWithRetry(() => import('./landing/pages/ConditionPage.jsx'), 'ConditionPage');
const CheckSymptomsPage = lazyWithRetry(() => import('./landing/pages/CheckSymptomsPage.jsx'), 'CheckSymptomsPage');
const ResetPasswordPage = lazyWithRetry(() => import('./landing/pages/ResetPasswordPage.jsx'), 'ResetPasswordPage');
const GlossaryArticle = lazyWithRetry(() => import('./landing/pages/GlossaryArticle.jsx'), 'GlossaryArticle');
const GuidePage = lazyWithRetry(() => import('./landing/pages/GuidePage.jsx'), 'GuidePage');
const LegalPage = lazyWithRetry(() => import('./landing/pages/LegalPage.jsx'), 'LegalPage');
const PatientInfoPage = lazyWithRetry(() => import('./landing/pages/InternalInfoPage.jsx').then((m) => ({ default: m.PatientInfoPage })), 'PatientInfoPage');
const DoctorInfoPage = lazyWithRetry(() => import('./landing/pages/InternalInfoPage.jsx').then((m) => ({ default: m.DoctorInfoPage })), 'DoctorInfoPage');
const PatientLayout = lazyWithRetry(() => import('./patient/layouts/PatientLayout.jsx'), 'PatientLayout');
const DoctorLayout = lazyWithRetry(() => import('./doctor/layouts/DoctorLayout.jsx'), 'DoctorLayout');
const AdminLayout = lazyWithRetry(() => import('./admin/layouts/AdminLayout.jsx'), 'AdminLayout');
const AuthenticatedLayout = lazyWithRetry(() => import('./layouts/AuthenticatedLayout.jsx'), 'AuthenticatedLayout');

// Patient Pages
const PatientDashboard = lazy(() => import('./patient/pages/Dashboard.jsx'));
const PatientDiscovery = lazy(() => import('./patient/pages/Discovery.jsx'));
const PatientTracking = lazy(() => import('./patient/pages/Tracking.jsx'));
const PatientFertility = lazy(() => import('./patient/pages/Fertility.jsx'));
const PatientAppointments = lazy(() => import('./patient/pages/Appointments.jsx'));
const PatientPrescriptions = lazy(() => import('./patient/pages/Prescriptions.jsx'));
const PatientRecords = lazy(() => import('./patient/pages/Records.jsx'));
const PatientFamily = lazy(() => import('./patient/pages/Family.jsx'));
const PatientBilling = lazy(() => import('./patient/pages/Billing.jsx'));
const PatientProfile = lazy(() => import('./patient/pages/Profile.jsx'));
const PatientAiProduct = lazy(() => import('./patient/pages/AiProduct.jsx'));
const PatientLifestyle = lazy(() => import('./patient/pages/Lifestyle.jsx'));
const AIUsageUpgradePage = lazy(() => import('./components/ai/AIUsageUpgradePage.jsx'));

// Doctor Pages
const DoctorDashboard = lazy(() => import('./doctor/pages/Dashboard.jsx'));
const DoctorAnalytics = lazy(() => import('./doctor/pages/Analytics.jsx'));
const DoctorAppointments = lazy(() => import('./doctor/pages/Appointments.jsx'));
const DoctorPatientRequests = lazy(() => import('./doctor/pages/PatientRequests.jsx'));
const DoctorPatients = lazy(() => import('./doctor/pages/Patients.jsx'));
const DoctorPrescriptions = lazy(() => import('./doctor/pages/Prescriptions.jsx'));
const DoctorTelemedicine = lazy(() => import('./doctor/pages/Telemedicine.jsx'));
const DoctorReports = lazy(() => import('./doctor/pages/Reports.jsx'));
const DoctorBilling = lazy(() => import('./doctor/pages/Billing.jsx'));
const DoctorStaff = lazy(() => import('./doctor/pages/Staff.jsx'));
const DoctorStaffDetail = lazy(() => import('./doctor/pages/StaffDetail.jsx'));
const StaffInvitation = lazy(() => import('./doctor/pages/StaffInvitation.jsx'));
const StaffLayout = lazyWithRetry(() => import('./staff/layouts/StaffLayout.jsx'), 'StaffLayout');
const StaffDashboard = lazy(() => import('./staff/pages/StaffDashboard.jsx'));
const StaffQueuePage = lazy(() => import('./staff/pages/StaffQueuePage.jsx'));
const StaffAppointmentsPage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffAppointmentsPage })));
const StaffPatientsPage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffPatientsPage })));
const StaffPatientDetailPage = lazy(() => import('./staff/pages/StaffPatientDetailPage.jsx'));
const StaffBillingPage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffBillingPage })));
const StaffManagerOpsPage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffManagerOpsPage })));
const StaffAttendancePage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffAttendancePage })));
const StaffLeavesPage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffLeavesPage })));
const StaffTasksPage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffTasksPage })));
const StaffPayslipsPage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffPayslipsPage })));
const StaffClinicalPage = lazy(() => import('./staff/pages/StaffSubPages.jsx').then((m) => ({ default: m.StaffClinicalPage })));
const StaffUnauthorized = lazy(() => import('./staff/layouts/StaffLayout.jsx').then((m) => ({ default: m.StaffUnauthorized })));
const DoctorProfile = lazy(() => import('./doctor/pages/Profile.jsx'));
const DoctorCommunications = lazy(() => import('./doctor/pages/Communications.jsx'));
const DoctorSchedule = lazy(() => import('./doctor/pages/Schedule.jsx'));
const DoctorConsultationSummary = lazy(() => import('./doctor/pages/ConsultationSummary.jsx'));
const DoctorAiProduct = lazy(() => import('./doctor/pages/AiProduct.jsx'));
const NotFound = lazy(() => import('./NotFound.jsx'));

// Admin Pages
const AdminDashboard = lazy(() => import('./admin/pages/Dashboard.jsx'));
const AdminAnalytics = lazy(() => import('./admin/pages/Analytics.jsx'));
const AdminUsers = lazy(() => import('./admin/pages/Users.jsx'));
const AdminPatientDetails = lazy(() => import('./admin/pages/PatientDetails.jsx'));
const AdminPatientConsultations = lazy(() => import('./admin/pages/AdminPatientConsultations.jsx'));
const AdminPatientConsultationDetail = lazy(() => import('./admin/pages/AdminPatientConsultationDetail.jsx'));
const AdminVerification = lazy(() => import('./admin/pages/Verification.jsx'));
const AdminRevenue = lazy(() => import('./admin/pages/Revenue.jsx'));
const AdminCMS = lazy(() => import('./admin/pages/CMS.jsx'));
const AdminReports = lazy(() => import('./admin/pages/Reports.jsx'));
const AdminCommunications = lazy(() => import('./admin/pages/Communications.jsx'));
const AdminLandingManager = lazy(() => import('./admin/pages/LandingManager.jsx'));
const AdminDoctorManager = lazy(() => import('./admin/pages/DoctorManager.jsx'));
const AdminDoctorDetails = lazy(() => import('./admin/pages/DoctorDetails.jsx'));
const AdminTemplates = lazy(() => import('./admin/pages/TemplatesManager.jsx'));
const AdminLeads = lazy(() => import('./admin/pages/Leads.jsx'));
const AdminCronManager = lazy(() => import('./admin/pages/CronManager.jsx'));
const AdminAuditLogs = lazy(() => import('./admin/pages/AuditLogs.jsx'));
const AdminSpecialties = lazy(() => import('./admin/pages/Specialties.jsx'));
const AdminDoctorLedger = lazy(() => import('./admin/pages/AdminDoctorLedger.jsx'));
const AdminDoctorPayouts = lazy(() => import('./admin/pages/AdminDoctorPayouts.jsx'));
const AdminLedgerDetail = lazy(() => import('./admin/pages/AdminLedgerDetail.jsx'));
const AdminPayoutDetail = lazy(() => import('./admin/pages/AdminPayoutDetail.jsx'));
const AdminAIControl = lazy(() => import('./admin/pages/AIControl.jsx'));
const AdminAppointments = lazy(() => import('./admin/pages/Appointments.jsx'));
const AdminSupportDesk = lazy(() => import('./admin/pages/SupportDesk.jsx'));
const AdminStaffOversight = lazy(() => import('./admin/pages/StaffOversight.jsx'));
const AdminPlatformSettings = lazy(() => import('./admin/pages/PlatformSettings.jsx'));
const AdminTeamRoles = lazy(() => import('./admin/pages/AdminTeamRoles.jsx'));


function dashboardPathFor(role) {
  if (role === 'doctor') return '/doctor-dashboard';
  if (role === 'admin') return '/admin-dashboard';
  if (role === 'staff') return '/staff-dashboard';
  return '/patient-dashboard';
}

const AuthLoadingScreen = () => (
  <div className="min-h-screen flex items-center justify-center bg-[#F6F4EC]">
    <div className="text-center">
      <div className="w-10 h-10 border-4 border-[#C8D9CE] border-t-[#244C40] rounded-full animate-spin mx-auto mb-3"></div>
      <p className="text-sm text-[#58685F] font-medium">Loading HealNari...</p>
    </div>
  </div>
);

// Protected Route Wrapper — demo mode: always allow access
function ProtectedRoute({ children, allowedRole }) {
  const { user, loading } = useAuth();

  if (loading) return <AuthLoadingScreen />;

  if (!user) return <Navigate to="/" replace />;

  // Enforce role-based access control
  if (allowedRole && user.role !== allowedRole) {
    return <Navigate to="/" replace />;
  }

  return children;
}

// AuthContext restores a valid session from localStorage on every load (see
// AuthContext.loadMe) — but the "/" route rendered the marketing landing
// page unconditionally, with no check of that restored session at all. That
// meant a returning, still-logged-in user launching the installed PWA (whose
// start_url is "/") always landed back on the landing page and had to log
// in again, even though their token was still valid. Wait out the same
// `loading` window ProtectedRoute does (avoids a landing-page flash before
// the redirect) and send an already-authenticated visitor straight to their
// dashboard instead.
function RootRoute() {
  const { user, loading } = useAuth();

  if (loading) return <AuthLoadingScreen />;
  if (user) return <Navigate to={dashboardPathFor(user.role)} replace />;

  return <LandingPage />;
}

import CookieBanner from './landing/components/CookieBanner.jsx';
import PWASplashScreen from './components/PWASplashScreen.jsx';
import { NetworkStatusIndicator } from './components/NetworkStatusIndicator.jsx';

function DoubleConditionsRedirect() {
  const { slug } = useParams();
  return <Navigate to={`/conditions/${slug || ''}`} replace />;
}

function App() {
  React.useEffect(() => {
    // Remove the LCP shell to reveal the hydrated React app.
    // This must happen at the root level because deep links (e.g., /admin-dashboard)
    // do not mount the LandingPage component where this was previously handled.
    document.getElementById('lcp-shell')?.remove();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
      <ToastProvider>
        <Router>
          <PWASplashScreen />
          <NetworkStatusIndicator />
          <IosInstallPrompt />
          <ErrorBoundary>
            <Suspense fallback={<PageSkeleton />}>
              <Routes>
                <Route path="/" element={<RootRoute />} />
                <Route path="/check-symptoms" element={<CheckSymptomsPage />} />
                <Route path="/symptoms" element={<Navigate to="/check-symptoms" replace />} />
                <Route path="/for-doctors" element={<DoctorLandingPage />} />
                <Route path="/for-doctors/benefits" element={<DoctorInfoPage page="benefits" />} />
                <Route path="/for-doctors/commission" element={<DoctorInfoPage page="commission" />} />
                <Route path="/for-doctors/how-it-works" element={<DoctorInfoPage page="how-it-works" />} />
                <Route path="/for-doctors/verification" element={<DoctorInfoPage page="how-it-works" />} />
                <Route path="/for-doctors/faq" element={<DoctorInfoPage page="faq" />} />
                <Route path="/health-concerns" element={<PatientInfoPage page="health-concerns" />} />
                <Route path="/how-it-works" element={<PatientInfoPage page="how-it-works" />} />
                <Route path="/about" element={<PatientInfoPage page="about" />} />
                <Route path="/faq" element={<PatientInfoPage page="faq" />} />
                <Route path="/doctors" element={<Navigate to="/#doctors" replace />} />
                <Route path="/login" element={<Navigate to="/?auth=login" replace />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/admin" element={<Navigate to="/admin-dashboard" replace />} />
                <Route path="/dr/:doctorId" element={<DoctorPublicProfile />} />
                <Route path="/book/:doctorId" element={<DoctorPublicProfile />} />
                <Route path="/doctor/:doctorId" element={<DoctorPublicProfile />} />
                <Route path="/conditions/:slug" element={<ConditionPage />} />
                <Route path="/conditions" element={<Navigate to="/#conditions" replace />} />
                <Route path="/conditions/conditions/:slug" element={<DoubleConditionsRedirect />} />
                {/* Direct aliases for condition routes without /conditions/ prefix */}
                <Route path="/general-medicine-primary-care" element={<Navigate to="/conditions/general-medicine-primary-care" replace />} />
                <Route path="/pcos-treatment-online" element={<Navigate to="/conditions/pcos-treatment-online" replace />} />
                <Route path="/gynecology-womens-health" element={<Navigate to="/conditions/gynecology-womens-health" replace />} />
                <Route path="/thyroid-consultation" element={<Navigate to="/conditions/thyroid-consultation" replace />} />
                <Route path="/hormonal-dermatology-acne" element={<Navigate to="/conditions/hormonal-dermatology-acne" replace />} />
                <Route path="/hair-loss-trichology" element={<Navigate to="/conditions/hair-loss-trichology" replace />} />
                <Route path="/clinical-nutrition-dietetics" element={<Navigate to="/conditions/clinical-nutrition-dietetics" replace />} />
                <Route path="/yoga-movement-therapy" element={<Navigate to="/conditions/yoga-movement-therapy" replace />} />
                <Route path="/fertility-preconception-care" element={<Navigate to="/conditions/fertility-preconception-care" replace />} />
                <Route path="/hormonal-weight-loss" element={<Navigate to="/conditions/hormonal-weight-loss" replace />} />
                <Route path="/learn/:slug" element={<GlossaryArticle />} />
                <Route path="/glossary/:slug" element={<GlossaryArticle />} />
                <Route path="/guides/:slug" element={<GuidePage />} />
                <Route path="/guide/:slug" element={<GuidePage />} />
                <Route path="/legal/:slug" element={<LegalPage />} />
                <Route path="/staff-invitation" element={<StaffInvitation />} />

                <Route element={<AuthenticatedLayout />}>
                  <Route
                    path="/staff-dashboard"
                    element={
                      <ProtectedRoute allowedRole="staff">
                        <StaffLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<StaffDashboard />} />
                    <Route path="queue" element={<StaffQueuePage />} />
                    <Route path="appointments" element={<StaffAppointmentsPage />} />
                    <Route path="clinical" element={<StaffClinicalPage />} />
                    <Route path="patients" element={<StaffPatientsPage />} />
                    <Route path="patients/:patientId" element={<StaffPatientDetailPage />} />
                    <Route path="billing" element={<StaffBillingPage />} />
                    <Route path="team" element={<StaffManagerOpsPage />} />
                    <Route path="attendance" element={<StaffAttendancePage />} />
                    <Route path="leaves" element={<StaffLeavesPage />} />
                    <Route path="tasks" element={<StaffTasksPage />} />
                    <Route path="payslips" element={<StaffPayslipsPage />} />
                    <Route path="*" element={<StaffUnauthorized moduleName="this section" />} />
                  </Route>
                  <Route
                    path="/patient-dashboard"
                    element={
                    <ProtectedRoute allowedRole="patient">
                      <PatientLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<PatientDashboard />} />
                  <Route path="find-doctor" element={<PatientDiscovery />} />
                  <Route path="tracking" element={<PatientTracking />} />
                  <Route path="fertility" element={<PatientFertility />} />
                  <Route path="appointments" element={<PatientAppointments />} />
                  <Route path="prescriptions" element={<PatientPrescriptions />} />
                  <Route path="lifestyle" element={<PatientLifestyle />} />
                  <Route path="records" element={<PatientRecords />} />
                  <Route path="family" element={<PatientFamily />} />
                  <Route path="billing" element={<PatientBilling />} />
                  <Route path="profile" element={<PatientProfile />} />
                  <Route path="ai" element={<PatientAiProduct />} />
                  <Route path="ai-billing" element={<AIUsageUpgradePage role="patient" />} />
                </Route>

                <Route
                  path="/doctor-dashboard"
                  element={
                    <ProtectedRoute allowedRole="doctor">
                      <DoctorLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<DoctorDashboard />} />
                  <Route path="analytics" element={<DoctorAnalytics />} />
                  <Route path="appointments" element={<DoctorAppointments />} />
                  <Route path="appointments/summary/:appointmentId" element={<DoctorConsultationSummary />} />
                  <Route path="schedule" element={<DoctorSchedule />} />
                  <Route path="requests" element={<DoctorPatientRequests />} />
                  <Route path="patients" element={<DoctorPatients />} />
                  <Route path="prescriptions" element={<DoctorPrescriptions />} />
                  <Route path="telemedicine" element={<DoctorTelemedicine />} />
                  <Route path="reports" element={<DoctorReports />} />
                  <Route path="billing" element={<DoctorBilling />} />
                  <Route path="revenue" element={<Navigate to="/doctor-dashboard/billing" replace />} />
                  <Route path="staff" element={<DoctorStaff />} />
                  <Route path="staff/:staffId" element={<DoctorStaffDetail />} />
                  <Route path="profile" element={<DoctorProfile />} />
                  <Route path="communications" element={<DoctorCommunications />} />
                  <Route path="ai" element={<DoctorAiProduct />} />
                  <Route path="ai-billing" element={<AIUsageUpgradePage role="doctor" />} />
                </Route>

                <Route
                  path="/admin-dashboard"
                  element={
                    <ProtectedRoute allowedRole="admin">
                      <AdminLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<AdminDashboard />} />
                  <Route path="analytics" element={<AdminAnalytics />} />
                  <Route path="landing" element={<AdminLandingManager />} />
                  <Route path="doctors" element={<AdminDoctorManager />} />
                  <Route path="doctors/:id" element={<AdminDoctorDetails />} />
                  <Route path="doctors/:id/ledger" element={<AdminDoctorLedger />} />
                  <Route path="doctors/:id/ledger/:ledgerId" element={<AdminLedgerDetail />} />
                  <Route path="doctors/:id/payouts" element={<AdminDoctorPayouts />} />
                  <Route path="doctors/:id/payouts/:payoutId" element={<AdminPayoutDetail />} />
                  <Route path="users" element={<AdminUsers />} />
                  <Route path="users/:id" element={<AdminPatientDetails />} />
                  <Route path="users/:id/consultations" element={<AdminPatientConsultations />} />
                  <Route path="users/:id/consultations/:consultationId" element={<AdminPatientConsultationDetail />} />
                  <Route path="verification" element={<AdminVerification />} />
                  <Route path="revenue" element={<AdminRevenue />} />
                  <Route path="cms" element={<AdminCMS />} />
                  <Route path="reports" element={<AdminReports />} />
                  <Route path="audit-logs" element={<AdminAuditLogs />} />
                  <Route path="communications" element={<AdminCommunications />} />
                  <Route path="templates" element={<AdminTemplates />} />
                  <Route path="leads" element={<AdminLeads />} />
                  <Route path="crons" element={<AdminCronManager />} />
                  <Route path="specialties" element={<AdminSpecialties />} />
                  <Route path="ai" element={<AdminAIControl />} />
                  <Route path="appointments" element={<AdminAppointments />} />
                  <Route path="support" element={<AdminSupportDesk />} />
                  <Route path="staff-oversight" element={<AdminStaffOversight />} />
                  <Route path="settings" element={<AdminPlatformSettings />} />
                  <Route path="admins" element={<AdminTeamRoles />} />
                </Route>
                </Route>
                <Route path="*" element={<NotFound />} />
              </Routes>
              <CookieBanner />
            </Suspense>
          </ErrorBoundary>
        </Router>
      </ToastProvider>
    </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;

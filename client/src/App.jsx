import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { lazy, Suspense } from "react";
import LoadingState from "./components/ui/LoadingState.jsx";
import { AuthProvider } from "./auth/AuthProvider.jsx";
import ProtectedRoute from "./auth/ProtectedRoute.jsx";
import PermissionRoute from "./auth/PermissionRoute.jsx";
import AppLayout from "./layouts/AppLayout.jsx";
import LoginPage from "./features/auth/LoginPage.jsx";
import ProductsPage from "./features/products/ProductsPage.jsx";
import UsersPage from "./features/users/UsersPage.jsx";
import ProfilePage from "./features/profile/ProfilePage.jsx";
import AccessDeniedPage from "./features/auth/AccessDeniedPage.jsx";
import RolesPage from "./features/roles/RolesPage.jsx";
import DashboardPage from "./features/dashboard/DashboardPage.jsx";
import MembersPage from "./features/members/MembersPage.jsx";
import PeoplePage from "./features/people/PeoplePage.jsx";
import PlansPage from "./features/membership-plans/PlansPage.jsx";
import AttendancePage from "./features/attendance/AttendancePage.jsx";
import AdmissionsPage from "./features/admissions/AdmissionsPage.jsx";
import CustomerLedgersPage from "./features/accounting/CustomerLedgersPage.jsx";
import VouchersPage from "./features/accounting/VouchersPage.jsx";
import AccountingReportsPage from "./features/accounting/AccountingReportsPage.jsx";
import AccountingWorkspacePage from "./features/accounting/AccountingWorkspacePage.jsx";
import DepartmentsPage from "./features/hr/departments/DepartmentsPage.jsx";
import HrOperationsPage from "./features/hr/HrOperationsPage.jsx";
import TrainersPage from "./features/trainers/TrainersPage.jsx";
import CommercePage from "./features/commerce/CommercePage.jsx";
import FileManagerPage from "./features/files/FileManagerPage.jsx";
import ReportsPage from "./features/reports/ReportsPage.jsx";
import MessagesPage from "./features/messages/MessagesPage.jsx";
import GamesPage from "./features/games/GamesPage.jsx";
import ReactionGamePage from "./features/games/reaction/ReactionGamePage.jsx";
import MemoryGamePage from "./features/games/memory/MemoryGamePage.jsx";
import TargetTrainerPage from "./features/games/target-trainer/TargetTrainerPage.jsx";
import SnakeGamePage from "./features/games/snake/SnakeGamePage.jsx";
import EmojiBounceGamePage from "./features/games/emoji-bounce/EmojiBounceGamePage.jsx";
import { useAuth } from "./auth/AuthContext.js";
import { getRoleHomePath } from "./auth/roleHome.js";
import PersonalAiPage from "./features/ai/PersonalAiPage.jsx";
import { ToastProvider } from "./components/ui/Toast.jsx";
import { AppearanceProvider } from "./appearance/AppearanceProvider.jsx";
import AppearanceSettingsPage from "./features/settings/AppearanceSettingsPage.jsx";
import GlobalLoader from "./components/ui/GlobalLoader.jsx";
import SignupPage from "./features/saas/SignupPage.jsx";
import GymOpsHubPage from "./features/saas/GymOpsHubPage.jsx";
import PosPage from "./features/saas/PosPage.jsx";
import CleanerPage from "./features/saas/CleanerPage.jsx";
import TrainerHubPage from "./features/saas/TrainerHubPage.jsx";
import MemberPortalPage from "./features/saas/MemberPortalPage.jsx";
import SuperAdminLoginPage from "./features/super-admin/SuperAdminLoginPage.jsx";
import SuperAdminDashboardPage from "./features/super-admin/SuperAdminDashboardPage.jsx";
import "./App.css";

function lazyWithRetry(importer) {
  return lazy(async () => {
    try {
      const mod = await importer();
      sessionStorage.removeItem("gf_chunk_retry");
      return mod;
    } catch (err) {
      if (!sessionStorage.getItem("gf_chunk_retry")) {
        sessionStorage.setItem("gf_chunk_retry", "1");
        window.location.reload();
        return new Promise(() => {});
      }
      throw err;
    }
  });
}

const ChessGamePage = lazyWithRetry(() => import("./features/games/chess/ChessGamePage.jsx"));
const LudoGamePage = lazyWithRetry(() => import("./features/games/ludo/LudoGamePage.jsx"));
const RunnerGamePage = lazyWithRetry(() => import("./features/games/runner/RunnerGamePage.jsx"));
const PowerlifterGamePage = lazyWithRetry(() => import("./features/games/powerlifter/PowerlifterGamePage.jsx"));
const BoxingGamePage = lazyWithRetry(() => import("./features/games/boxing/BoxingGamePage.jsx"));
const HoopGamePage = lazyWithRetry(() => import("./features/games/hoop/HoopGamePage.jsx"));
const FitnessQuizPage = lazyWithRetry(() => import("./features/games/quiz/FitnessQuizPage.jsx"));
const SkyStrikeGamePage = lazy(() => import("./features/games/sky-strike/SkyStrikeGamePage.jsx"));

function RoleHomeRedirect() {
  const { activeOrganization } = useAuth();
  return <Navigate to={getRoleHomePath(activeOrganization)} replace />;
}

function App() {
  return (
    <BrowserRouter>
      <GlobalLoader />
      <ToastProvider>
        <AuthProvider>
          <AppearanceProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/super-admin/login" element={<SuperAdminLoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route index element={<RoleHomeRedirect />} />
                <Route path="/super-admin" element={<SuperAdminDashboardPage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/gym-hub" element={<GymOpsHubPage />} />
                <Route path="/pos" element={<PosPage />} />
                <Route path="/cleaner" element={<CleanerPage />} />
                <Route path="/trainer-hub" element={<TrainerHubPage />} />
                <Route path="/member-portal" element={<MemberPortalPage />} />
                <Route path="/ai" element={<PersonalAiPage />} />
                <Route path="/messages" element={<MessagesPage />} />
                <Route path="/games" element={<GamesPage />} />
                <Route path="/games/chess" element={<Suspense fallback={<LoadingState label="Loading Chess..." />}><ChessGamePage /></Suspense>} />
                <Route path="/games/ludo" element={<Suspense fallback={<LoadingState label="Loading Ludo..." />}><LudoGamePage /></Suspense>} />
                <Route path="/games/reaction" element={<ReactionGamePage />} />
                <Route path="/games/memory" element={<MemoryGamePage />} />
                <Route path="/games/target-trainer" element={<TargetTrainerPage />} />
                <Route path="/games/snake" element={<SnakeGamePage />} />
                <Route path="/games/runner" element={<Suspense fallback={<LoadingState label="Loading 3D Runner..." />}><RunnerGamePage /></Suspense>} />
                <Route path="/games/emoji-bounce" element={<EmojiBounceGamePage />} />
                <Route path="/games/powerlifter" element={<Suspense fallback={<LoadingState label="Loading Powerlifter 3D..." />}><PowerlifterGamePage /></Suspense>} />
                <Route path="/games/boxing" element={<Suspense fallback={<LoadingState label="Loading Gym Boxing 3D..." />}><BoxingGamePage /></Suspense>} />
                <Route path="/games/hoop" element={<Suspense fallback={<LoadingState label="Loading Gym Hoop 3D..." />}><HoopGamePage /></Suspense>} />
                <Route path="/games/quiz" element={<Suspense fallback={<LoadingState label="Loading Fitness Quiz..." />}><FitnessQuizPage /></Suspense>} />
                <Route path="/games/sky-strike" element={<Suspense fallback={<LoadingState label="Loading Sky Strike 3D..." />}><SkyStrikeGamePage /></Suspense>} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/access-denied" element={<AccessDeniedPage />} />
                <Route element={<PermissionRoute permission="members.read" />}>
                  <Route path="/members" element={<MembersPage />} />
                </Route>
                <Route element={<PermissionRoute permission="people.read" />}>
                  <Route path="/people" element={<PeoplePage />} />
                </Route>
                <Route element={<PermissionRoute permission="membership_plans.read" />}>
                  <Route path="/membership-plans" element={<PlansPage />} />
                </Route>
                <Route element={<PermissionRoute permission="attendance.read" />}>
                  <Route path="/attendance" element={<AttendancePage />} />
                </Route>
                <Route element={<PermissionRoute permission="admissions.view" />}>
                  <Route path="/admissions" element={<AdmissionsPage />} />
                </Route>
                <Route element={<PermissionRoute permission="hr.departments.read" />}>
                  <Route path="/hr/departments" element={<DepartmentsPage />} />
                </Route>
                <Route element={<PermissionRoute permission="employees.read" />}><Route path="/hr" element={<HrOperationsPage />} /></Route>
                <Route element={<PermissionRoute permission="trainers.read" />}><Route path="/trainers" element={<TrainersPage />} /></Route>
                <Route element={<PermissionRoute permission="inventory.read" />}><Route path="/commerce" element={<CommercePage />} /></Route>
                <Route element={<PermissionRoute permission="files.read" />}><Route path="/files" element={<FileManagerPage />} /></Route>
                <Route element={<PermissionRoute permission="reports.view" />}><Route path="/reports" element={<ReportsPage />} /></Route>
                <Route element={<PermissionRoute permission="customers.ledger.view" />}>
                  <Route path="/accounting/customer-ledgers" element={<CustomerLedgersPage />} />
                </Route>
                <Route element={<PermissionRoute permission="vouchers.view" />}>
                  <Route path="/accounting/vouchers" element={<VouchersPage />} />
                </Route>
                <Route element={<PermissionRoute permission="accounting.reports.view" />}>
                  <Route path="/accounting/reports" element={<AccountingReportsPage />} />
                </Route>
                <Route element={<PermissionRoute permission="accounting.ledger.view" />}>
                  <Route path="/accounting" element={<AccountingWorkspacePage />} />
                </Route>
                <Route element={<PermissionRoute permission="products.read" />}>
                  <Route path="/products" element={<ProductsPage />} />
                </Route>
                <Route element={<PermissionRoute permission="users.read" />}>
                  <Route path="/users" element={<UsersPage />} />
                </Route>
                <Route element={<PermissionRoute permission="roles.read" />}>
                  <Route path="/roles" element={<RolesPage />} />
                </Route>
                <Route element={<PermissionRoute permission="settings.appearance.manage" />}>
                  <Route path="/settings/appearance" element={<AppearanceSettingsPage />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
          </AppearanceProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;

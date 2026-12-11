import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth, isStaff } from './lib/auth';
import { Spinner } from './components/ui';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Projects from './pages/Projects';
import ProjectDetail from './pages/ProjectDetail';
import ItemDetail from './pages/ItemDetail';
import Contracts from './pages/Contracts';
import FeedbackPage from './pages/Feedback';
import Users from './pages/Users';
import Settings from './pages/Settings';
import Distributions from './pages/Distributions';
import Accounts from './pages/accounts/Accounts';

function Protected({ admin, staff }: { admin?: boolean; staff?: boolean }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner className="h-screen" />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'tenant') return <TenantNotice />;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace />;
  if (staff && !isStaff(user)) return <Navigate to="/" replace />;
  return <Outlet />;
}

/** Tenants use the phone app; the website is for shareholders and staff. */
function TenantNotice() {
  const { logout } = useAuth();
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="max-w-sm text-center">
        <h1 className="text-xl font-semibold">Please use the Rahazone app</h1>
        <p className="mt-2 text-sm text-ink-2">Your rent, payments and lease papers are in the Rahazone app on your phone. Sign in there with this same email and password.</p>
        <button className="btn-secondary mt-5" onClick={logout}>Sign out</button>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Protected />}>
            <Route element={<Layout />}>
              <Route index element={<Dashboard />} />
              <Route path="projects" element={<Projects />} />
              <Route path="projects/:id" element={<ProjectDetail />} />
              <Route path="items/:id" element={<ItemDetail />} />
              <Route path="feedback" element={<FeedbackPage />} />
              <Route path="distributions" element={<Distributions />} />
              <Route path="settings" element={<Settings />} />
              <Route element={<Protected staff />}>
                <Route path="accounts/:tab?" element={<Accounts />} />
              </Route>
              <Route element={<Protected admin />}>
                <Route path="contracts" element={<Contracts />} />
                <Route path="users" element={<Users />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

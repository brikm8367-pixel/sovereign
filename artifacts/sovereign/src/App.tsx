import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { LanguageProvider } from "./i18n/LanguageContext";
import { AuthProvider } from "./hooks/useAuth";
import { RoleProvider } from "./hooks/useRole.tsx";
import { ThemeProvider } from "./hooks/useTheme";
import { SplashScreen } from "./components/SplashScreen";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PWAInstallPrompt } from "./components/PWAInstallPrompt";
import { useAuth } from "./hooks/useAuth";
import { registerPushNotifications } from "@/utils/pushNotifications";

const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Install = lazy(() => import("./pages/Install"));
const Profile = lazy(() => import("./pages/Profile"));
const Notifications = lazy(() => import("./pages/Notifications"));
const AdminStats = lazy(() => import("./pages/AdminStats"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));
const NotFound = lazy(() => import("./pages/NotFound"));
const PublicProfile = lazy(() => import("./pages/PublicProfile"));
const Launch = lazy(() => import("./pages/Launch"));
const Security = lazy(() => import("./pages/Security"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Subscribe = lazy(() => import("./pages/Subscribe"));
const BugBounty = lazy(() => import("./pages/BugBounty"));
const ComposePage = lazy(() => import("./pages/ComposePage").then(m => ({ default: m.ComposePage })));
const SearchPage = lazy(() => import("./pages/SearchPage"));

const RedeemManagerInvite = lazy(() => import("./pages/RedeemManagerInvite"));
const SlugRedirect = lazy(() => import("./pages/SlugRedirect"));
const Offers = lazy(() => import("./pages/Offers"));
const ChatPage = lazy(() => import("./pages/ChatPage"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      gcTime: 5 * 60 * 1000,
    },
  },
});

const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
  </div>
);

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <PageLoader />;

  if (!user) {
    const dest = location.pathname + location.search;
    sessionStorage.setItem('redirectAfterAuth', dest);
    return <Navigate to="/auth" replace />;
  }

  return <>{children}</>;
};

const AppRoutes = () => {
  const { loading, user } = useAuth();

  useEffect(() => {
    if (!loading && user) {
      registerPushNotifications();
    }
  }, [loading, user]);

  if (loading) {
    return <PageLoader />;
  }

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/" element={<Navigate to="/home" replace />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/home" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
        <Route path="/welcome" element={<Navigate to="/home" replace />} />
        <Route path="/install" element={<Install />} />
        <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
        <Route path="/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute><AdminStats /></ProtectedRoute>} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsOfService />} />
        <Route path="/launch" element={<Launch />} />
        <Route path="/security" element={<Security />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/subscribe" element={<ProtectedRoute><Subscribe /></ProtectedRoute>} />
        <Route path="/security/bounty" element={<BugBounty />} />
        <Route path="/compose" element={<ProtectedRoute><ComposePage /></ProtectedRoute>} />
        <Route path="/search" element={<ProtectedRoute><SearchPage /></ProtectedRoute>} />
        <Route path="/offers" element={<ProtectedRoute><Offers /></ProtectedRoute>} />
        <Route path="/join-manager/:celebrityId" element={<Navigate to="/home" replace />} />
        <Route path="/m/:token" element={<RedeemManagerInvite />} />
        <Route path="/s/:slug" element={<SlugRedirect />} />
        <Route path="/chat/:userId" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
        <Route path="/:username" element={<PublicProfile />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};

const App = () => {
  const [showSplash, setShowSplash] = useState(true);
  const [isFirstVisit, setIsFirstVisit] = useState(false);

  useEffect(() => {
    const visited = sessionStorage.getItem('directly_visited');
    if (!visited) {
      setIsFirstVisit(true);
      sessionStorage.setItem('directly_visited', 'true');
    } else {
      setShowSplash(false);
    }
  }, []);

  const currentVersionRef = useRef<string | null>(null);
  useEffect(() => {
    const checkForUpdates = async () => {
      try {
        const response = await fetch('/index.html', { cache: 'no-store' });
        const html = await response.text();
        const match = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
        if (match) {
          const newVersion = match[0];
          if (currentVersionRef.current !== null && currentVersionRef.current !== newVersion) {
            window.location.reload();
            return;
          }
          currentVersionRef.current = newVersion;
        }
      } catch { /* ignore offline */ }
    };
    checkForUpdates();
    const intervalId = setInterval(checkForUpdates, 60000);
    return () => clearInterval(intervalId);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
      <ThemeProvider>
        <LanguageProvider>
          <AuthProvider>
            <RoleProvider>
              <TooltipProvider>
                <Toaster />
                <Sonner />
                <PWAInstallPrompt />
                
                {showSplash && isFirstVisit && (
                  <SplashScreen onComplete={() => setShowSplash(false)} />
                )}
                
                <BrowserRouter>
                  <AppRoutes />
                </BrowserRouter>
              </TooltipProvider>
            </RoleProvider>
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
      </ErrorBoundary>
    </QueryClientProvider>
  );
};

export default App;

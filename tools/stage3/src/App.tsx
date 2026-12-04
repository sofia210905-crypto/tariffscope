import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { SkeletonBlock } from './components/States';
import { HomePage } from './pages/HomePage';

/** Маршруты приложения (11 страниц, 2 динамических пути, 404).
 *  Этап 3 (оптимизация): главная загружается сразу, остальные страницы — отдельными чанками через React.lazy,
 *  поэтому при первом открытии сайта браузер скачивает и разбирает меньше JavaScript. */
const CatalogPage = lazy(() => import('./pages/CatalogPage').then((m) => ({ default: m.CatalogPage })));
const TariffPage = lazy(() => import('./pages/TariffPage').then((m) => ({ default: m.TariffPage })));
const OperatorsPage = lazy(() => import('./pages/OperatorsPage').then((m) => ({ default: m.OperatorsPage })));
const OperatorPage = lazy(() => import('./pages/OperatorPage').then((m) => ({ default: m.OperatorPage })));
const ComparePage = lazy(() => import('./pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const WizardPage = lazy(() => import('./pages/WizardPage').then((m) => ({ default: m.WizardPage })));
const FavoritesPage = lazy(() => import('./pages/FavoritesPage').then((m) => ({ default: m.FavoritesPage })));
const LoginPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/AuthPages').then((m) => ({ default: m.RegisterPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

export function App() {
  return (
    <Suspense fallback={<SkeletonBlock lines={5} />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="tariffs" element={<CatalogPage />} />
          <Route path="tariffs/:id" element={<TariffPage />} />
          <Route path="operators" element={<OperatorsPage />} />
          <Route path="operators/:slug" element={<OperatorPage />} />
          <Route path="compare" element={<ComparePage />} />
          <Route path="wizard" element={<WizardPage />} />
          <Route
            path="favorites"
            element={
              <ProtectedRoute>
                <FavoritesPage />
              </ProtectedRoute>
            }
          />
          <Route path="login" element={<LoginPage />} />
          <Route path="register" element={<RegisterPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

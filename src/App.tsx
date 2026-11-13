import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { HealthShieldProvider } from './context/HealthShieldContext';
import { Layout } from './components/Layout';
import { OverviewPage } from './pages/OverviewPage';
import { MapPage } from './pages/MapPage';
import { ReportsPage } from './pages/ReportsPage';
import { RiskIntelligencePage } from './pages/RiskIntelligencePage';
import { EnvironmentalPage } from './pages/EnvironmentalPage';
import { AlertsPage } from './pages/AlertsPage';
import { PreventionPage } from './pages/PreventionPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

export default function App() {
  return (
    <HealthShieldProvider>
      <BrowserRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/risk-intelligence" element={<RiskIntelligencePage />} />
            <Route path="/environmental" element={<EnvironmentalPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/prevention" element={<PreventionPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </BrowserRouter>
    </HealthShieldProvider>
  );
}

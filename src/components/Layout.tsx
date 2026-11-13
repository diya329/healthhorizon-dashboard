import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  ClipboardList,
  CloudRain,
  Compass,
  FilePlus2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import { useHealthShield } from '../context/HealthShieldContext';
import { HealthShieldAiAssistant } from './HealthShieldAiAssistant';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/map', label: 'Live Health Map', icon: MapIcon },
  { to: '/reports', label: 'Community Reports', icon: FilePlus2 },
  { to: '/risk-intelligence', label: 'Risk Intelligence', icon: Activity },
  { to: '/environmental', label: 'Environmental Monitoring', icon: CloudRain },
  { to: '/alerts', label: 'Alerts & Investigations', icon: AlertTriangle },
  { to: '/prevention', label: 'Prevention Actions', icon: ClipboardList },
  { to: '/analytics', label: 'Analytics & Trends', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Sliders },
];

const DEMO_STEPS = [
  { step: 1, label: 'Overview Dashboard', route: '/', detail: 'Inspect Indore command summary & active alert counters.' },
  { step: 2, label: 'Live Indore Map', route: '/map', detail: 'Verify OpenStreetMap tiles, pan, and zoom Indore wards.' },
  { step: 3, label: 'Community Signals', route: '/map', detail: 'Inspect colour-coded community symptom markers.' },
  { step: 4, label: 'Environmental Layers', route: '/map', detail: 'Toggle waterlogging & weather telemetry layers.' },
  { step: 5, label: 'Historical Baseline', route: '/map', detail: 'Click Khajrana or Banganga to compare vs ward baseline.' },
  { step: 6, label: 'Symptom Surge', route: '/reports', detail: 'Submit a new report or trigger a simulated spike.' },
  { step: 7, label: 'Anomaly Engine', route: '/risk-intelligence', detail: 'Inspect 4-signal transparent scoring (0–100).' },
  { step: 8, label: 'Generated Alert', route: '/alerts', detail: 'Open the flagged alert & inspect triggering signals.' },
  { step: 9, label: 'Assign Investigation', route: '/alerts', detail: 'Assign an officer & log field investigation notes.' },
  { step: 10, label: 'Record Outcome', route: '/alerts', detail: 'Resolve or verify alert and observe Overview updates.' },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    currentUser,
    userProfile,
    backendMode,
    alerts,
    signInWithGoogle,
    signOutUser,
    mlStatus,
    colabDemoActive,
  } = useHealthShield();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const openAlertsCount = alerts.filter(
    (a) => a.status === 'New' || a.status === 'Under Review' || a.status === 'Investigation Started'
  ).length;

  const activeNav = NAV_ITEMS.find((item) =>
    item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
  );

  return (
    <div className="min-h-screen flex bg-[#F5F6F3] text-[#252D2A]">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#173C35] text-[#E6EEEA] border-r border-[#12312B] z-30">
        <div className="px-5 py-4 border-b border-[#234F46] flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[4px] bg-[#267A70] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-white truncate">HEALTH HORIZON</div>
            <div className="text-[11px] text-[#A8C2BA] truncate">Early-Warning Network</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center justify-between px-3 py-2.5 rounded-[4px] text-[13px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#267A70] text-white'
                      : 'text-[#C7DAD3] hover:bg-[#1E4A41] hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.to === '/alerts' && openAlertsCount > 0 && (
                  <span className="font-mono text-[11px] px-1.5 py-0.2 bg-[#C94B45] text-white rounded-[2px]">
                    {openAlertsCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#234F46] space-y-2.5 text-xs">
          <div className="text-[11px] text-[#A8C2BA] leading-relaxed">
            <div className="font-medium text-[#E6EEEA]">Surveillance Region</div>
            <div>Indore Municipal Area · MP</div>
          </div>
          <div className="pt-2 border-t border-[#234F46]">
            {currentUser ? (
              <div className="space-y-2">
                <div className="text-[11px] text-[#D7E6DF] truncate">
                  {userProfile?.displayName || currentUser.displayName || 'Officer'}
                </div>
                <div className="text-[10px] font-mono text-[#9AB8AE] uppercase">
                  {userProfile?.role === 'administrator' ? 'Administrator' : 'Health Officer'} · Firestore
                </div>
                <button
                  onClick={signOutUser}
                  className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-[#1E4A41] hover:bg-[#255A4F] text-[#E6EEEA] rounded-[3px] transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            ) : (
              <button
                onClick={signInWithGoogle}
                className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium bg-[#267A70] hover:bg-[#2E8E83] text-white rounded-[3px] transition-colors cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Officer Sign-In (Firestore)
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#173C35] text-[#E6EEEA] flex flex-col z-10">
            <div className="px-4 py-3.5 border-b border-[#234F46] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#67C2B6]" />
                <span className="text-sm font-bold text-white">HEALTH HORIZON</span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-[#C7DAD3] hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-3 py-2.5 rounded-[4px] text-sm font-medium ${
                        isActive
                          ? 'bg-[#267A70] text-white'
                          : 'text-[#C7DAD3] hover:bg-[#1E4A41] hover:text-white'
                      }`
                    }
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {item.to === '/alerts' && openAlertsCount > 0 && (
                      <span className="font-mono text-[11px] px-1.5 bg-[#C94B45] text-white rounded-[2px]">
                        {openAlertsCount}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#234F46]">
              {currentUser ? (
                <button
                  onClick={() => {
                    signOutUser();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#1E4A41] text-white rounded-[3px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out ({userProfile?.displayName || 'Officer'})
                </button>
              ) : (
                <button
                  onClick={() => {
                    signInWithGoogle();
                    setMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#267A70] text-white rounded-[3px]"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  Officer Sign-In
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-20 bg-white border-b border-[#DDE2DC] px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-[#252D2A] hover:bg-[#F5F6F3] rounded-[3px]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#5A6560]">HEALTH HORIZON</span>
              <span className="hidden sm:inline text-[#C2C8C0]">/</span>
              <h1 className="font-semibold text-[#252D2A] truncate">
                {activeNav?.label ?? 'Surveillance Workspace'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {colabDemoActive && (
              <span className="hidden xl:inline-flex items-center px-2 py-0.5 text-[11px] font-mono bg-[#FBF4E7] text-[#8F6118] border border-[#E6CF9F] rounded-[2px] whitespace-nowrap">
                SYNTHETIC COLAB DEMO DATA
              </span>
            )}
            <button
              type="button"
              onClick={() => navigate('/settings')}
              title="Inspect or configure FastAPI ML Backend URL"
              className={`hidden md:inline-flex items-center px-2 py-0.5 text-[11px] font-mono border rounded-[2px] whitespace-nowrap cursor-pointer ${
                mlStatus === 'connected'
                  ? 'bg-[#EEF4F2] text-[#1F635B] border-[#BED9D3]'
                  : mlStatus === 'unavailable'
                    ? 'bg-[#FBECEB] text-[#A23530] border-[#E8BFBC]'
                    : 'bg-[#F5F6F3] text-[#4A5550] border-[#DDE2DC]'
              }`}
            >
              {mlStatus === 'connected'
                ? 'ML API: CONNECTED'
                : mlStatus === 'connecting'
                  ? 'ML API: CONNECTING...'
                  : mlStatus === 'unavailable'
                    ? 'ML API: UNAVAILABLE'
                    : 'ML API: NOT CONFIGURED'}
            </button>
            <span className="hidden lg:inline-flex items-center px-2 py-0.5 text-[11px] font-mono bg-[#F5F6F3] text-[#4A5550] border border-[#DDE2DC] rounded-[2px] whitespace-nowrap">
              {backendMode === 'firestore'
                ? 'FIRESTORE SYNC · SIMULATED DATASET'
                : 'SIMULATED DATA · LOCAL PERSISTENCE'}
            </span>
            <button
              onClick={() => setGuideOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-[3px] transition-colors whitespace-nowrap cursor-pointer ${
                guideOpen
                  ? 'bg-[#173C35] text-white border-[#173C35]'
                  : 'bg-white text-[#252D2A] border-[#CED4CC] hover:bg-[#F5F6F3]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              Demo Walkthrough
            </button>
          </div>
        </header>

        {/* Optional Collapsible Presentation Walkthrough Strip */}
        {guideOpen && (
          <div className="bg-[#EEF3F1] border-b border-[#C8D7D1] px-4 sm:px-6 py-3">
            <div className="flex items-center justify-between gap-4 mb-2">
              <div className="text-xs font-semibold text-[#173C35]">
                10-Step Presentation Sequence (Click any step to navigate)
              </div>
              <button
                onClick={() => setGuideOpen(false)}
                className="text-xs text-[#4A5550] hover:text-[#252D2A] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {DEMO_STEPS.map((s) => (
                <button
                  key={s.step}
                  onClick={() => navigate(s.route)}
                  className="text-left p-2 bg-white border border-[#D4DFDA] hover:border-[#267A70] rounded-[3px] transition-colors cursor-pointer"
                >
                  <div className="text-[11px] font-mono font-semibold text-[#267A70]">
                    Step {s.step} · {s.label}
                  </div>
                  <div className="text-[11px] text-[#5A6560] line-clamp-2 mt-0.5">{s.detail}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
      <HealthShieldAiAssistant />
    </div>
  );
};

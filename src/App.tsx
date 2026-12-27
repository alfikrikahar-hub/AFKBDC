import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  BarChart3,
  BellRing,
  Bike,
  CreditCard,
  Droplets,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ParkingSquare,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import {
  checkUserIsAdminDoc,
  DEFAULT_SETTINGS,
  fetchAllData,
  seedSampleFacilityData,
} from './lib/storageService';
import {
  OWNER_ADMIN_EMAIL,
  type AdminUser,
  type Customer,
  type FacilitySettings,
  type Motorcycle,
  type NavSection,
  type Payment,
  type StorageBay,
  type Subscription,
  type WashRecord,
} from './types/storage';
import { classifySubscriptionAlert } from './lib/utils';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/views/DashboardView';
import { CustomersView } from './components/views/CustomersView';
import { MotorcyclesView } from './components/views/MotorcyclesView';
import { StorageBaysView } from './components/views/StorageBaysView';
import { SubscriptionsView } from './components/views/SubscriptionsView';
import { PaymentsView } from './components/views/PaymentsView';
import { WashRecordsView } from './components/views/WashRecordsView';
import { RenewalAlertsView } from './components/views/RenewalAlertsView';
import { ReportsView } from './components/views/ReportsView';
import { SettingsView } from './components/views/SettingsView';

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'customers', label: 'Customer Management', icon: Users },
  { id: 'motorcycles', label: 'Motorcycle Registration', icon: Bike },
  { id: 'storage', label: 'Storage Allocation', icon: ParkingSquare },
  { id: 'subscriptions', label: 'Subscription & Packages', icon: Package },
  { id: 'payments', label: 'Payment Records', icon: CreditCard },
  { id: 'washes', label: 'Bike Wash Records', icon: Droplets },
  { id: 'alerts', label: 'Renewal Alerts', icon: BellRing },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'System Settings', icon: Settings },
];

const VIEW_TITLES: Record<NavSection, { title: string; subtitle: string }> = {
  dashboard: { title: 'Dashboard', subtitle: 'Overview of garage bays, revenue, and rider renewals' },
  customers: { title: 'Customer Management', subtitle: 'Rider profiles, IDs, and emergency contacts' },
  motorcycles: { title: 'Motorcycle Registration', subtitle: 'Bikes, chassis numbers, and 3-angle inspection photos' },
  storage: { title: 'Storage Allocation', subtitle: 'Pit bay availability, assignments, and check-in/out logs' },
  subscriptions: { title: 'Subscription & Packages', subtitle: 'Monthly, Quarterly, Half-Yearly, Yearly, and Staff 50% Off plans' },
  payments: { title: 'Payment Records', subtitle: 'Immutable transaction ledger and receipt verification' },
  washes: { title: 'Bike Wash Records', subtitle: '2x free normal bike wash allowance per month of package taken' },
  alerts: { title: 'Renewal Alerts', subtitle: 'Expiring plans, expired storage, and overdue balances' },
  reports: { title: 'Reports', subtitle: 'Revenue analytics and Excel/PDF exports' },
  settings: { title: 'System Settings', subtitle: 'Garage details, alert windows, and administrator access' },
};

function Workspace() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'neutral' | 'error' } | null>(null);

  // Global cross-entity search
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  // Quick-action signals
  const [custCreateSig, setCustCreateSig] = useState(0);
  const [motoCreateSig, setMotoCreateSig] = useState(0);
  const [payCreateSig, setPayCreateSig] = useState(0);

  // Live Firestore collections
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [motorcycles, setMotorcycles] = useState<Motorcycle[]>([]);
  const [storageBays, setStorageBays] = useState<StorageBay[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [washRecords, setWashRecords] = useState<WashRecord[]>([]);
  const [settings, setSettings] = useState<FacilitySettings>(DEFAULT_SETTINGS);
  const [admins, setAdmins] = useState<AdminUser[]>([]);

  const showToast = useCallback((msg: string, tone: 'neutral' | 'error' = 'neutral') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3400);
  }, []);

  const refreshData = useCallback(async () => {
    setLoadingData(true);
    try {
      const data = await fetchAllData();
      setCustomers(data.customers);
      setMotorcycles(data.motorcycles);
      setStorageBays(data.storageBays);
      setSubscriptions(data.subscriptions);
      setPayments(data.payments);
      setWashRecords(data.washRecords);
      setSettings(data.settings);
      setAdmins(data.admins);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setIsAuthorized(false);
        setAuthReady(true);
        return;
      }
      const isOwner =
        nextUser.emailVerified &&
        nextUser.email?.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();
      if (isOwner) {
        setIsAuthorized(true);
      } else if (nextUser.emailVerified) {
        const docExists = await checkUserIsAdminDoc(nextUser.uid);
        setIsAuthorized(docExists);
      } else {
        setIsAuthorized(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (authReady && user && isAuthorized) {
      refreshData();
    }
  }, [authReady, user, isAuthorized, refreshData]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete Google Sign-In.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setCustomers([]);
    setMotorcycles([]);
    setStorageBays([]);
    setSubscriptions([]);
    setPayments([]);
    setWashRecords([]);
  };

  const handleSeed = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      await seedSampleFacilityData(user.uid);
      await refreshData();
      showToast('Sample Malaysian garage dataset loaded.');
    } finally {
      setSeeding(false);
    }
  };

  const handleQuickAction = (action: 'customer' | 'motorcycle' | 'payment') => {
    if (action === 'customer') {
      setActiveNav('customers');
      setCustCreateSig((n) => n + 1);
    } else if (action === 'motorcycle') {
      setActiveNav('motorcycles');
      setMotoCreateSig((n) => n + 1);
    } else {
      setActiveNav('payments');
      setPayCreateSig((n) => n + 1);
    }
  };

  const alertCount = useMemo(() => {
    return subscriptions.filter((s) => {
      if (s.status === 'completed') return false;
      const a = classifySubscriptionAlert(s, settings.reminderDays, settings.urgentReminderDays);
      return a.isExpired || a.isExpiring7 || a.isExpiring30 || a.isOverduePayment;
    }).length;
  }, [subscriptions, settings.reminderDays, settings.urgentReminderDays]);

  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (q.length < 1) return { customers: [], motorcycles: [] };
    return {
      customers: customers
        .filter(
          (c) =>
            c.fullName.toLowerCase().includes(q) ||
            c.customerId.toLowerCase().includes(q) ||
            c.contactNumber.toLowerCase().includes(q),
        )
        .slice(0, 5),
      motorcycles: motorcycles
        .filter(
          (m) =>
            m.registrationNumber.toLowerCase().includes(q) ||
            m.plateKey.toLowerCase().includes(q) ||
            m.customerName.toLowerCase().includes(q) ||
            m.brand.toLowerCase().includes(q),
        )
        .slice(0, 5),
    };
  }, [globalQuery, customers, motorcycles]);

  if (!authReady) {
    return (
      <div className="min-h-screen garage-canvas flex items-center justify-center">
        <div className="text-xs font-mono tracking-wider text-[#9CA3AF]">
          Loading AFK Brothers Garage &amp; Coffee...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        mode="signed_out"
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        authError={authError}
      />
    );
  }

  if (!isAuthorized) {
    return (
      <AuthGate
        mode="unauthorized"
        userEmail={user.email}
        userUid={user.uid}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
      />
    );
  }

  const currentMeta = VIEW_TITLES[activeNav];
  const isEmptyData =
    customers.length === 0 && motorcycles.length === 0 && storageBays.length === 0;

  return (
    <div className="min-h-screen garage-canvas flex text-[#F3F4F6]">
      {/* Desktop Garage Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#15181C] border-r border-[#2A3038] z-30">
        <div className="h-16 px-5 flex items-center border-b border-[#2A3038] shrink-0">
          <span className="font-display text-xl font-bold tracking-wide text-[#F3F4F6] truncate">
            {settings.facilityName}
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeNav === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveNav(id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#E07A2B] text-[#111315] font-semibold'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#1F242A]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {id === 'alerts' && alertCount > 0 && (
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      active ? 'text-[#111315]' : 'text-[#F87171]'
                    }`}
                  >
                    {alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#2A3038] shrink-0">
          <div className="text-xs font-medium text-[#F3F4F6] truncate">
            {user.displayName || 'Garage Admin'}
          </div>
          <div className="text-[11px] text-[#6B7280] truncate mb-3">{user.email}</div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full h-9 inline-flex items-center justify-center gap-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#2A3038] rounded-md hover:bg-[#2A3038] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#15181C] h-full flex flex-col border-r border-[#2A3038]">
            <div className="h-14 px-5 flex items-center justify-between border-b border-[#2A3038]">
              <span className="font-display text-lg font-bold tracking-wide text-[#F3F4F6] truncate">
                {settings.facilityName}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation"
                className="p-1.5 text-[#9CA3AF] hover:text-[#F3F4F6]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = activeNav === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveNav(id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-md text-sm font-medium ${
                      active
                        ? 'bg-[#E07A2B] text-[#111315] font-semibold'
                        : 'text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#1F242A]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {label}
                    </span>
                    {id === 'alerts' && alertCount > 0 && (
                      <span className={`font-mono text-xs ${active ? 'text-[#111315]' : 'text-[#F87171]'}`}>
                        {alertCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#2A3038]">
              <div className="text-xs text-[#9CA3AF] truncate mb-2">{user.email}</div>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-medium text-[#D1D5DB] border border-[#2A3038] bg-[#1F242A] rounded-md"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 h-16 bg-[#15181C]/95 backdrop-blur border-b border-[#2A3038] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 rounded-md text-[#D1D5DB] hover:bg-[#1F242A]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-xl font-bold tracking-wide text-[#F3F4F6] truncate">
                {currentMeta.title}
              </h1>
              <p className="hidden sm:block text-[11px] text-[#9CA3AF] truncate">
                {currentMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div ref={searchWrapRef} className="relative hidden md:block w-64 xl:w-80">
              <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search rider, plate, phone, ID..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-[#111315] border border-[#2A3038] rounded-md text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#E07A2B] focus:outline-none focus:ring-1 focus:ring-[#E07A2B]"
              />
              {searchFocused && globalQuery.trim().length > 0 && (
                <div className="absolute right-0 mt-1.5 w-80 bg-[#181B1F] border border-[#2A3038] rounded-md shadow-2xl overflow-hidden z-40">
                  {searchResults.customers.length === 0 && searchResults.motorcycles.length === 0 ? (
                    <div className="p-4 text-xs text-[#9CA3AF]">No matching riders or motorcycles.</div>
                  ) : (
                    <div className="divide-y divide-[#232830]">
                      {searchResults.customers.map((c) => (
                        <button
                          key={c.customerId}
                          type="button"
                          onClick={() => {
                            setActiveNav('customers');
                            setSearchFocused(false);
                            setGlobalQuery('');
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-[#1F242A]"
                        >
                          <div className="text-xs font-medium text-[#F3F4F6]">{c.fullName}</div>
                          <div className="text-[11px] font-mono text-[#9CA3AF]">
                            {c.customerId} · {c.contactNumber}
                          </div>
                        </button>
                      ))}
                      {searchResults.motorcycles.map((m) => (
                        <button
                          key={m.plateKey}
                          type="button"
                          onClick={() => {
                            setActiveNav('motorcycles');
                            setSearchFocused(false);
                            setGlobalQuery('');
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-[#1F242A]"
                        >
                          <div className="text-xs font-mono font-semibold text-[#F3F4F6]">
                            {m.registrationNumber} · {m.brand} {m.model}
                          </div>
                          <div className="text-[11px] text-[#9CA3AF]">{m.customerName}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleQuickAction('payment')}
              className="h-9 px-3.5 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] transition-colors whitespace-nowrap shrink-0"
            >
              Record Payment
            </button>
          </div>
        </header>

        {/* Viewport Body */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadingData && isEmptyData ? (
            <div className="space-y-4">
              <div className="h-24 rounded-lg bg-[#181B1F] border border-[#2A3038] animate-pulse" />
              <div className="h-64 rounded-lg bg-[#181B1F] border border-[#2A3038] animate-pulse" />
            </div>
          ) : (
            <>
              {activeNav === 'dashboard' && (
                <DashboardView
                  customers={customers}
                  motorcycles={motorcycles}
                  storageBays={storageBays}
                  subscriptions={subscriptions}
                  payments={payments}
                  reminderDays={settings.reminderDays}
                  urgentReminderDays={settings.urgentReminderDays}
                  seeding={seeding}
                  onSeedSampleData={handleSeed}
                  onNavigate={setActiveNav}
                  onQuickAction={handleQuickAction}
                />
              )}
              {activeNav === 'customers' && (
                <CustomersView
                  customers={customers}
                  motorcycles={motorcycles}
                  subscriptions={subscriptions}
                  facilityName={settings.facilityName}
                  uid={user.uid}
                  onRefresh={refreshData}
                  onToast={showToast}
                  openCreateSignal={custCreateSig}
                />
              )}
              {activeNav === 'motorcycles' && (
                <MotorcyclesView
                  motorcycles={motorcycles}
                  customers={customers}
                  storageBays={storageBays}
                  facilityName={settings.facilityName}
                  uid={user.uid}
                  onRefresh={refreshData}
                  onToast={showToast}
                  openCreateSignal={motoCreateSig}
                />
              )}
              {activeNav === 'storage' && (
                <StorageBaysView
                  storageBays={storageBays}
                  motorcycles={motorcycles}
                  onRefresh={refreshData}
                  onToast={showToast}
                />
              )}
              {activeNav === 'subscriptions' && (
                <SubscriptionsView
                  subscriptions={subscriptions}
                  motorcycles={motorcycles}
                  storageBays={storageBays}
                  payments={payments}
                  facilityName={settings.facilityName}
                  reminderDays={settings.reminderDays}
                  urgentReminderDays={settings.urgentReminderDays}
                  uid={user.uid}
                  onRefresh={refreshData}
                  onToast={showToast}
                />
              )}
              {activeNav === 'payments' && (
                <PaymentsView
                  payments={payments}
                  subscriptions={subscriptions}
                  facilityName={settings.facilityName}
                  uid={user.uid}
                  onRefresh={refreshData}
                  onToast={showToast}
                  openCreateSignal={payCreateSig}
                />
              )}
              {activeNav === 'washes' && (
                <WashRecordsView
                  washRecords={washRecords}
                  subscriptions={subscriptions}
                  facilityName={settings.facilityName}
                  uid={user.uid}
                  onRefresh={refreshData}
                  onToast={showToast}
                />
              )}
              {activeNav === 'alerts' && (
                <RenewalAlertsView
                  subscriptions={subscriptions}
                  facilityName={settings.facilityName}
                  reminderDays={settings.reminderDays}
                  urgentReminderDays={settings.urgentReminderDays}
                  onNavigate={setActiveNav}
                  onToast={showToast}
                />
              )}
              {activeNav === 'reports' && (
                <ReportsView
                  customers={customers}
                  motorcycles={motorcycles}
                  storageBays={storageBays}
                  subscriptions={subscriptions}
                  payments={payments}
                  facilityName={settings.facilityName}
                />
              )}
              {activeNav === 'settings' && (
                <SettingsView
                  settings={settings}
                  admins={admins}
                  currentEmail={user.email || ''}
                  currentUid={user.uid}
                  isEmptyData={isEmptyData}
                  seeding={seeding}
                  onSeedSampleData={handleSeed}
                  onRefresh={refreshData}
                  onToast={showToast}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Subtle Garage Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-md text-xs font-medium shadow-2xl border ${
            toast.tone === 'error'
              ? 'bg-[#2C1618] text-[#FCA5A5] border-[#7F1D1D]'
              : 'bg-[#1F242A] text-[#F3F4F6] border-[#E07A2B]/60'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Workspace />
    </ErrorBoundary>
  );
}

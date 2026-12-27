import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, Database, Plus } from 'lucide-react';
import type {
  Customer,
  Motorcycle,
  NavSection,
  Payment,
  StorageBay,
  Subscription,
} from '../../types/storage';
import {
  classifySubscriptionAlert,
  formatDateShort,
  formatRM,
  parseLocalDate,
} from '../../lib/utils';

interface DashboardViewProps {
  customers: Customer[];
  motorcycles: Motorcycle[];
  storageBays: StorageBay[];
  subscriptions: Subscription[];
  payments: Payment[];
  reminderDays: number;
  urgentReminderDays: number;
  seeding: boolean;
  onSeedSampleData: () => Promise<void>;
  onNavigate: (section: NavSection) => void;
  onQuickAction: (action: 'customer' | 'motorcycle' | 'payment') => void;
}

const OCCUPANCY_COLORS = {
  occupied: '#60A5FA',
  available: '#4ADE80',
  maintenance: '#FBBF24',
};

export function DashboardView({
  customers,
  motorcycles,
  storageBays,
  subscriptions,
  payments,
  reminderDays,
  urgentReminderDays,
  seeding,
  onSeedSampleData,
  onNavigate,
  onQuickAction,
}: DashboardViewProps) {
  const isEmpty =
    customers.length === 0 && motorcycles.length === 0 && storageBays.length === 0;

  const metrics = useMemo(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth();
    const curQuarter = Math.floor(curMonth / 3);

    let monthlyRevenue = 0;
    let quarterlyRevenue = 0;
    let yearlyRevenue = 0;

    for (const p of payments) {
      const d = parseLocalDate(p.paymentDate);
      if (d.getFullYear() === curYear) {
        yearlyRevenue += p.amountPaid;
        if (Math.floor(d.getMonth() / 3) === curQuarter) {
          quarterlyRevenue += p.amountPaid;
        }
        if (d.getMonth() === curMonth) {
          monthlyRevenue += p.amountPaid;
        }
      }
    }

    const activeSubs = subscriptions.filter(
      (s) => s.status === 'active' && !classifySubscriptionAlert(s, reminderDays, urgentReminderDays).isExpired,
    ).length;
    const expiredSubs = subscriptions.filter(
      (s) =>
        s.status === 'expired' ||
        (s.status !== 'completed' && classifySubscriptionAlert(s, reminderDays, urgentReminderDays).isExpired),
    ).length;
    const outstandingTotal = subscriptions.reduce((acc, s) => acc + s.outstandingBalance, 0);

    return {
      totalCustomers: customers.length,
      storedMotorcycles: motorcycles.filter((m) => m.status === 'stored').length,
      availableBays: storageBays.filter((b) => b.status === 'available').length,
      occupiedBays: storageBays.filter((b) => b.status === 'occupied').length,
      maintenanceBays: storageBays.filter((b) => b.status === 'maintenance').length,
      activeSubs,
      expiredSubs,
      monthlyRevenue,
      quarterlyRevenue,
      yearlyRevenue,
      outstandingTotal,
    };
  }, [customers, motorcycles, storageBays, subscriptions, payments, reminderDays, urgentReminderDays]);

  const revenueSeries = useMemo(() => {
    const now = new Date();
    const buckets: { key: string; label: string; amount: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-MY', { month: 'short', year: '2-digit' });
      buckets.push({ key, label, amount: 0 });
    }
    for (const p of payments) {
      const key = p.paymentDate.slice(0, 7);
      const b = buckets.find((x) => x.key === key);
      if (b) b.amount += p.amountPaid;
    }
    return buckets;
  }, [payments]);

  const occupancySeries = useMemo(
    () =>
      [
        { name: 'Occupied', value: metrics.occupiedBays, color: OCCUPANCY_COLORS.occupied },
        { name: 'Available', value: metrics.availableBays, color: OCCUPANCY_COLORS.available },
        { name: 'Maintenance', value: metrics.maintenanceBays, color: OCCUPANCY_COLORS.maintenance },
      ].filter((d) => d.value > 0),
    [metrics],
  );

  const urgentAlerts = useMemo(() => {
    return subscriptions
      .map((sub) => ({ sub, alert: classifySubscriptionAlert(sub, reminderDays, urgentReminderDays) }))
      .filter(
        ({ sub, alert }) =>
          sub.status !== 'completed' &&
          (alert.isExpired || alert.isExpiring7 || alert.isExpiring30 || alert.isOverduePayment),
      )
      .sort((a, b) => a.alert.daysRemaining - b.alert.daysRemaining)
      .slice(0, 6);
  }, [subscriptions, reminderDays, urgentReminderDays]);

  const recentPayments = useMemo(() => payments.slice(0, 5), [payments]);

  if (isEmpty) {
    return (
      <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-10 sm:p-14 text-center max-w-2xl mx-auto my-8">
        <div className="w-12 h-12 rounded-lg bg-[#232830] border border-[#353C45] flex items-center justify-center mx-auto mb-5">
          <Database className="w-5 h-5 text-[#E07A2B]" />
        </div>
        <h2 className="font-display text-3xl font-bold tracking-wide text-[#F3F4F6] mb-2">
          Your Garage Is Ready to Roll
        </h2>
        <p className="text-sm text-[#9CA3AF] leading-relaxed mb-8 max-w-md mx-auto">
          Start fresh by registering your first rider and pit bay, or load a sample dataset with Malaysian riders, motorcycles, 16 bays, active/expiring plans, and payment history.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedSampleData}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] disabled:opacity-60 transition-colors"
          >
            <Database className="w-4 h-4" />
            {seeding ? 'Loading sample records...' : 'Load Sample Data'}
          </button>
          <button
            type="button"
            onClick={() => onQuickAction('customer')}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-[#F3F4F6] bg-[#1F242A] border border-[#353C45] rounded-md hover:bg-[#2A3038] transition-colors"
          >
            <Plus className="w-4 h-4" />
            Register First Rider
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Row 1: Garage Operations Gauge Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 bg-[#181B1F] border border-[#2A3038] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#2A3038] overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Riders</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-0.5">
            {metrics.totalCustomers}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('motorcycles')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Parked Bikes</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-0.5">
            {metrics.storedMotorcycles}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('storage')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Open Bays</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#4ADE80] mt-0.5">
            {metrics.availableBays}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('storage')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Occupied Bays</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#60A5FA] mt-0.5">
            {metrics.occupiedBays}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('subscriptions')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Active Plans</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#E07A2B] mt-0.5">
            {metrics.activeSubs}
          </div>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('alerts')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Expired Plans</div>
          <div
            className={`font-display text-3xl font-bold tabular-nums mt-0.5 ${
              metrics.expiredSubs > 0 ? 'text-[#F87171]' : 'text-[#F3F4F6]'
            }`}
          >
            {metrics.expiredSubs}
          </div>
        </button>
      </div>

      {/* Row 2: Revenue KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#181B1F] border border-[#2A3038] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#2A3038] overflow-hidden">
        <div className="p-5">
          <div className="text-xs text-[#9CA3AF]">Monthly Revenue</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-1">
            {formatRM(metrics.monthlyRevenue)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Current month</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#9CA3AF]">Quarterly Revenue</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-1">
            {formatRM(metrics.quarterlyRevenue)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Current quarter</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#9CA3AF]">Yearly Revenue</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#E07A2B] mt-1">
            {formatRM(metrics.yearlyRevenue)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Year to date</div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#9CA3AF]">Outstanding Balance</div>
          <div
            className={`font-display text-3xl font-bold tabular-nums mt-1 ${
              metrics.outstandingTotal > 0 ? 'text-[#F87171]' : 'text-[#4ADE80]'
            }`}
          >
            {formatRM(metrics.outstandingTotal)}
          </div>
          <div className="text-[11px] text-[#6B7280] mt-0.5">Across active &amp; expired plans</div>
        </div>
      </div>

      {/* Row 3: Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-[#181B1F] border border-[#2A3038] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6]">
                Revenue Trend · Last 6 Months
              </h3>
              <p className="text-xs text-[#9CA3AF]">Garage storage collections in Malaysian Ringgit (RM)</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#E07A2B] hover:text-[#F08C3E] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Reports
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revenueSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#2A3038" />
                <XAxis
                  dataKey="label"
                  tick={{ fill: '#9CA3AF', fontSize: 11 }}
                  axisLine={{ stroke: '#2A3038' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#9CA3AF', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `RM${v}`}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatRM(Number(value), true), 'Collected']}
                  cursor={{ fill: 'rgba(224,122,43,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#111315',
                    borderRadius: '6px',
                    border: '1px solid #2A3038',
                    color: '#F3F4F6',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#E07A2B' }}
                />
                <Bar dataKey="amount" fill="#E07A2B" radius={[3, 3, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-[#181B1F] border border-[#2A3038] rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6]">
                Bay Occupancy
              </h3>
              <p className="text-xs text-[#9CA3AF] tabular-nums">
                {storageBays.length > 0
                  ? `${Math.round((metrics.occupiedBays / storageBays.length) * 100)}% utilized`
                  : 'No bays configured'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('storage')}
              className="text-xs font-medium text-[#E07A2B] hover:text-[#F08C3E] inline-flex items-center gap-1 whitespace-nowrap"
            >
              Bay Map
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {occupancySeries.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#6B7280]">
              Add storage bays to view utilization.
            </div>
          ) : (
            <div className="flex-1 flex flex-col justify-between">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={occupancySeries}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {occupancySeries.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#111315',
                        borderRadius: '6px',
                        border: '1px solid #2A3038',
                        color: '#F3F4F6',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-[#2A3038] text-xs">
                <div>
                  <div className="text-[#9CA3AF]">Occupied</div>
                  <div className="font-mono font-semibold text-[#60A5FA] tabular-nums mt-0.5">
                    {metrics.occupiedBays}
                  </div>
                </div>
                <div>
                  <div className="text-[#9CA3AF]">Open</div>
                  <div className="font-mono font-semibold text-[#4ADE80] tabular-nums mt-0.5">
                    {metrics.availableBays}
                  </div>
                </div>
                <div>
                  <div className="text-[#9CA3AF]">Maint.</div>
                  <div className="font-mono font-semibold text-[#FBBF24] tabular-nums mt-0.5">
                    {metrics.maintenanceBays}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 4: Alerts & Recent Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#2A3038]">
            <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6]">
              Renewal &amp; Payment Alerts
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="text-xs font-medium text-[#E07A2B] hover:text-[#F08C3E]"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-[#232830]">
            {urgentAlerts.length === 0 ? (
              <p className="py-8 px-5 text-xs text-[#9CA3AF] text-center">
                All active storage plans are up to date with no overdue balances.
              </p>
            ) : (
              urgentAlerts.map(({ sub, alert }) => (
                <div key={sub.subId} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#1F242A]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="plate-tag px-1.5 py-0.5 rounded text-[11px] font-semibold">
                        {sub.registrationNumber}
                      </span>
                      <span className="text-[#E5E7EB] truncate">{sub.customerName}</span>
                    </div>
                    <div className="text-[11px] text-[#9CA3AF] mt-1 tabular-nums">
                      Bay {sub.bayCode || '—'} · Exp {formatDateShort(sub.expiryDate)}
                      {sub.outstandingBalance > 0 && ` · Due ${formatRM(sub.outstandingBalance)}`}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                      alert.isExpired
                        ? 'text-[#F87171]'
                        : alert.isExpiring7
                        ? 'text-[#FBBF24]'
                        : alert.isOverduePayment
                        ? 'text-[#F87171]'
                        : 'text-[#D1D5DB]'
                    }`}
                  >
                    {alert.isExpired
                      ? `Expired ${Math.abs(alert.daysRemaining)}d`
                      : alert.isExpiring7
                      ? `Due in ${alert.daysRemaining}d`
                      : alert.isOverduePayment
                      ? 'Balance due'
                      : `${alert.daysRemaining}d left`}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-6 bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#2A3038]">
            <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6]">
              Recent Payments
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="text-xs font-medium text-[#E07A2B] hover:text-[#F08C3E]"
            >
              Ledger
            </button>
          </div>
          <div className="divide-y divide-[#232830]">
            {recentPayments.length === 0 ? (
              <p className="py-8 px-5 text-xs text-[#9CA3AF] text-center">
                No payment transactions recorded yet.
              </p>
            ) : (
              recentPayments.map((p) => (
                <div key={p.paymentId} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#1F242A]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-[#F3F4F6] truncate">{p.customerName}</span>
                      <span className="text-[#4B5563]">·</span>
                      <span className="font-mono text-[#9CA3AF]">{p.registrationNumber}</span>
                    </div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5 tabular-nums">
                      {p.referenceNo} · {p.paymentMethod} · {formatDateShort(p.paymentDate)}
                    </div>
                  </div>
                  <span className="text-xs font-mono font-semibold tabular-nums text-[#4ADE80] whitespace-nowrap shrink-0">
                    +{formatRM(p.amountPaid)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

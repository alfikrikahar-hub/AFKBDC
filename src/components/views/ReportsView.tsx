import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { Download, FileSpreadsheet } from 'lucide-react';
import type {
  Customer,
  Motorcycle,
  Payment,
  StorageBay,
  Subscription,
} from '../../types/storage';
import { formatRM } from '../../lib/utils';
import {
  exportBaysExcel,
  exportCustomersExcel,
  exportCustomersPDF,
  exportMotorcyclesExcel,
  exportMotorcyclesPDF,
  exportPaymentsExcel,
  exportPaymentsPDF,
  exportSubscriptionsExcel,
  exportSubscriptionsPDF,
} from '../../lib/exportUtils';

interface ReportsViewProps {
  customers: Customer[];
  motorcycles: Motorcycle[];
  storageBays: StorageBay[];
  subscriptions: Subscription[];
  payments: Payment[];
  facilityName: string;
}

export function ReportsView({
  customers,
  motorcycles,
  storageBays,
  subscriptions,
  payments,
  facilityName,
}: ReportsViewProps) {
  const byPackage = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of payments) {
      map.set(p.packageLabel, (map.get(p.packageLabel) || 0) + p.amountPaid);
    }
    return Array.from(map.entries()).map(([name, amount]) => ({ name, amount }));
  }, [payments]);

  const byMethod = useMemo(() => {
    const map = new Map<string, number>([
      ['DuitNow', 0],
      ['Bank Transfer', 0],
      ['Cash', 0],
    ]);
    for (const p of payments) {
      map.set(p.paymentMethod, (map.get(p.paymentMethod) || 0) + p.amountPaid);
    }
    return Array.from(map.entries()).map(([name, amount]) => ({ name, amount }));
  }, [payments]);

  const totalCollected = payments.reduce((s, p) => s + p.amountPaid, 0);
  const totalOutstanding = subscriptions.reduce((s, x) => s + x.outstandingBalance, 0);

  const exportRows = [
    {
      title: 'Rider Directory',
      meta: `${customers.length} records · Full contact, IC/Passport, emergency contact`,
      onExcel: () => exportCustomersExcel(customers),
      onPdf: () => exportCustomersPDF(customers, facilityName),
    },
    {
      title: 'Motorcycle Registry',
      meta: `${motorcycles.length} records · Plates, chassis numbers, CC, arrival status`,
      onExcel: () => exportMotorcyclesExcel(motorcycles),
      onPdf: () => exportMotorcyclesPDF(motorcycles, facilityName),
    },
    {
      title: 'Storage Subscriptions & Renewals',
      meta: `${subscriptions.length} records · Packages, staff discounts, expiry dates, balances`,
      onExcel: () => exportSubscriptionsExcel(subscriptions),
      onPdf: () => exportSubscriptionsPDF(subscriptions, facilityName),
    },
    {
      title: 'Payment Transaction Ledger',
      meta: `${payments.length} records · Total ${formatRM(totalCollected, true)} collected`,
      onExcel: () => exportPaymentsExcel(payments),
      onPdf: () => exportPaymentsPDF(payments, facilityName),
    },
    {
      title: 'Pit Bay Allocation Map',
      meta: `${storageBays.length} bays · Occupancy & check-in/out schedule`,
      onExcel: () => exportBaysExcel(storageBays),
      onPdf: null,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Financial Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-[#181B1F] border border-[#2A3038] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#2A3038] overflow-hidden">
        <div className="p-5">
          <div className="text-xs text-[#9CA3AF]">All-Time Revenue Collected</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#E07A2B] mt-1">
            {formatRM(totalCollected, true)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#9CA3AF]">Total Outstanding Receivables</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F87171] mt-1">
            {formatRM(totalOutstanding, true)}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs text-[#9CA3AF]">Average Payment Size</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-1">
            {payments.length > 0 ? formatRM(totalCollected / payments.length, true) : 'RM 0.00'}
          </div>
        </div>
      </div>

      {/* Breakdown Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-5">
          <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6] mb-1">
            Revenue by Package
          </h3>
          <p className="text-xs text-[#9CA3AF] mb-4">Cumulative RM collected per plan type</p>
          <div className="h-60 w-full">
            {byPackage.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#6B7280]">
                No payment data yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byPackage} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#2A3038" />
                  <XAxis type="number" tick={{ fill: '#9CA3AF', fontSize: 11 }} tickFormatter={(v) => `RM${v}`} />
                  <YAxis type="category" dataKey="name" width={135} tick={{ fill: '#D1D5DB', fontSize: 11 }} />
                  <Tooltip
                    formatter={(v: unknown) => [formatRM(Number(v), true), 'Collected']}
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
                  <Bar dataKey="amount" fill="#E07A2B" radius={[0, 3, 3, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-5">
          <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6] mb-1">
            Revenue by Payment Method
          </h3>
          <p className="text-xs text-[#9CA3AF] mb-4">DuitNow, Bank Transfer, and Cash totals</p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byMethod} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#2A3038" />
                <XAxis dataKey="name" tick={{ fill: '#D1D5DB', fontSize: 11 }} axisLine={{ stroke: '#2A3038' }} tickLine={false} />
                <YAxis tick={{ fill: '#9CA3AF', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={(v) => `RM${v}`} />
                <Tooltip
                  formatter={(v: unknown) => [formatRM(Number(v), true), 'Collected']}
                  cursor={{ fill: 'rgba(96,165,250,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#111315',
                    borderRadius: '6px',
                    border: '1px solid #2A3038',
                    color: '#F3F4F6',
                    fontSize: '12px',
                  }}
                  itemStyle={{ color: '#60A5FA' }}
                />
                <Bar dataKey="amount" fill="#60A5FA" radius={[3, 3, 0, 0]} maxBarSize={52} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Export Center */}
      <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#2A3038]">
          <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6]">
            Export Reports · Excel &amp; PDF
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Download formatted spreadsheets or printable PDF summaries instantly.
          </p>
        </div>
        <div className="divide-y divide-[#232830]">
          {exportRows.map((row) => (
            <div
              key={row.title}
              className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#1F242A]/60"
            >
              <div>
                <div className="text-sm font-medium text-[#F3F4F6]">{row.title}</div>
                <div className="text-xs text-[#9CA3AF] mt-0.5">{row.meta}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={row.onExcel}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#111315] border border-[#353C45] rounded-md hover:bg-[#232830]"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Excel (.xlsx)
                </button>
                {row.onPdf && (
                  <button
                    type="button"
                    onClick={row.onPdf}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF (.pdf)
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

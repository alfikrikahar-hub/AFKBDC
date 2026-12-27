import React, { useMemo, useState } from 'react';
import { Copy, Check, CreditCard, RefreshCw } from 'lucide-react';
import type { NavSection, Subscription } from '../../types/storage';
import {
  buildRenewalReminderText,
  classifySubscriptionAlert,
  formatDateShort,
  formatRM,
} from '../../lib/utils';

interface RenewalAlertsViewProps {
  subscriptions: Subscription[];
  facilityName: string;
  reminderDays: number;
  urgentReminderDays: number;
  onNavigate: (section: NavSection) => void;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

type AlertFilter = 'all' | 'expired' | 'expiring_7' | 'expiring_30' | 'overdue' | 'active';

export function RenewalAlertsView({
  subscriptions,
  facilityName,
  reminderDays,
  urgentReminderDays,
  onNavigate,
  onToast,
}: RenewalAlertsViewProps) {
  const [filter, setFilter] = useState<AlertFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return subscriptions
      .filter((s) => s.status !== 'completed')
      .map((sub) => ({
        sub,
        alert: classifySubscriptionAlert(sub, reminderDays, urgentReminderDays),
      }))
      .sort((a, b) => a.alert.daysRemaining - b.alert.daysRemaining);
  }, [subscriptions, reminderDays, urgentReminderDays]);

  const counts = useMemo(
    () => ({
      active: enriched.filter((x) => !x.alert.isExpired).length,
      expiring30: enriched.filter((x) => x.alert.isExpiring30).length,
      expiring7: enriched.filter((x) => x.alert.isExpiring7).length,
      expired: enriched.filter((x) => x.alert.isExpired).length,
      overdue: enriched.filter((x) => x.alert.isOverduePayment).length,
    }),
    [enriched],
  );

  const filtered = useMemo(() => {
    return enriched.filter(({ alert }) => {
      if (filter === 'all') {
        return alert.isExpired || alert.isExpiring7 || alert.isExpiring30 || alert.isOverduePayment;
      }
      if (filter === 'expired') return alert.isExpired;
      if (filter === 'expiring_7') return alert.isExpiring7;
      if (filter === 'expiring_30') return alert.isExpiring30;
      if (filter === 'overdue') return alert.isOverduePayment;
      return !alert.isExpired;
    });
  }, [enriched, filter]);

  const handleCopyReminder = async (sub: Subscription, daysRemaining: number) => {
    const text = buildRenewalReminderText(sub, facilityName, daysRemaining);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(sub.subId);
      onToast(`Copied renewal reminder for ${sub.customerName}.`);
      setTimeout(() => setCopiedId((prev) => (prev === sub.subId ? null : prev)), 2500);
    } catch {
      onToast('Clipboard access unavailable in this browser.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Alert Buckets Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-[#181B1F] border border-[#2A3038] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#2A3038] overflow-hidden">
        <button
          type="button"
          onClick={() => setFilter('active')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Active</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#4ADE80] mt-0.5">{counts.active}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilter('expiring_30')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Expiring &le; {reminderDays}d</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-0.5">{counts.expiring30}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilter('expiring_7')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Expiring &le; {urgentReminderDays}d</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#FBBF24] mt-0.5">{counts.expiring7}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilter('expired')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors"
        >
          <div className="text-xs text-[#9CA3AF]">Expired</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F87171] mt-0.5">{counts.expired}</div>
        </button>
        <button
          type="button"
          onClick={() => setFilter('overdue')}
          className="p-4 text-left hover:bg-[#1F242A] transition-colors col-span-2 lg:col-span-1"
        >
          <div className="text-xs text-[#9CA3AF]">Overdue Payments</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F87171] mt-0.5">{counts.overdue}</div>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#181B1F] border border-[#2A3038] rounded-md">
        {(
          [
            { id: 'all', label: 'All Alerts' },
            { id: 'expired', label: 'Expired' },
            { id: 'expiring_7', label: `Within ${urgentReminderDays} Days` },
            { id: 'expiring_30', label: `Within ${reminderDays} Days` },
            { id: 'overdue', label: 'Overdue Payments' },
            { id: 'active', label: 'All Active' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              filter === tab.id ? 'bg-[#E07A2B] text-[#111315] font-semibold' : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Alert List */}
      <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg divide-y divide-[#232830]">
        {filtered.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <p className="text-sm font-medium text-[#F3F4F6] mb-1">No alerts in this category</p>
            <p className="text-xs text-[#9CA3AF]">
              Upcoming renewals and overdue storage balances will appear here automatically.
            </p>
          </div>
        ) : (
          filtered.map(({ sub, alert }) => {
            const isCopied = copiedId === sub.subId;
            return (
              <div
                key={sub.subId}
                className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#1F242A]/60 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#F3F4F6]">{sub.customerName}</span>
                    <span className="plate-tag px-1.5 py-0.5 rounded text-[11px] font-semibold">
                      {sub.registrationNumber}
                    </span>
                    <span className="text-xs font-mono text-[#E07A2B]">Bay {sub.bayCode || 'Unassigned'}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] tabular-nums">
                    <span>{sub.packageLabel}</span>
                    <span aria-hidden="true" className="text-[#4B5563]">·</span>
                    <span>Expiry {formatDateShort(sub.expiryDate)}</span>
                    <span aria-hidden="true" className="text-[#4B5563]">·</span>
                    <span
                      className={`font-medium ${
                        alert.isExpired
                          ? 'text-[#F87171]'
                          : alert.isExpiring7
                          ? 'text-[#FBBF24]'
                          : 'text-[#4ADE80]'
                      }`}
                    >
                      {alert.isExpired
                        ? `Expired ${Math.abs(alert.daysRemaining)} day(s) ago`
                        : alert.daysRemaining === 0
                        ? 'Expires today'
                        : `${alert.daysRemaining} day(s) remaining`}
                    </span>
                    {sub.outstandingBalance > 0 && (
                      <>
                        <span aria-hidden="true" className="text-[#4B5563]">·</span>
                        <span className="text-[#F87171] font-mono font-medium">
                          {formatRM(sub.outstandingBalance, true)} overdue
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyReminder(sub, alert.daysRemaining)}
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#D1D5DB] bg-[#111315] border border-[#353C45] rounded-md hover:bg-[#232830] transition-colors whitespace-nowrap"
                  >
                    {isCopied ? <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
                    {isCopied ? 'Copied' : 'Copy Reminder'}
                  </button>
                  {sub.outstandingBalance > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigate('payments')}
                      className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-[#F3F4F6] bg-[#1F242A] border border-[#353C45] rounded-md hover:bg-[#2A3038] whitespace-nowrap"
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      Settle
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('subscriptions')}
                    className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Renew Plan
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

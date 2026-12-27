import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Droplets,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  FIELD_LIMITS,
  FREE_WASHES_PER_MONTH,
  getFreeWashAllowance,
  isStaffPackage,
  type Subscription,
  type WashRecord,
  type WashType,
} from '../../types/storage';
import { formatDateShort, formatFriendlyError, todayISO } from '../../lib/utils';
import {
  createWashRecord,
  deleteWashRecord,
  updateWashRecord,
} from '../../lib/storageService';
import { exportWashRecordsExcel, exportWashRecordsPDF } from '../../lib/exportUtils';
import { Modal } from '../Modal';

interface WashRecordsViewProps {
  washRecords: WashRecord[];
  subscriptions: Subscription[];
  facilityName: string;
  uid: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

interface SubscriptionQuota {
  sub: Subscription;
  allowance: number;
  used: number;
  remaining: number;
}

export function WashRecordsView({
  washRecords,
  subscriptions,
  facilityName,
  uid,
  onRefresh,
  onToast,
}: WashRecordsViewProps) {
  const [search, setSearch] = useState('');
  const [quotaFilter, setQuotaFilter] = useState<'all' | 'available' | 'exhausted'>('all');
  const [logOpen, setLogOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<WashRecord | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [editError, setEditError] = useState('');

  const [form, setForm] = useState({
    subscriptionId: '',
    washDate: todayISO(),
    washType: 'Normal Wash' as WashType,
    handledBy: '',
    notes: '',
  });

  const [editForm, setEditForm] = useState({
    washDate: todayISO(),
    washType: 'Normal Wash' as WashType,
    handledBy: '',
    notes: '',
  });

  const usedBySubId = useMemo(() => {
    const map = new Map<string, number>();
    for (const w of washRecords) {
      map.set(w.subscriptionId, (map.get(w.subscriptionId) || 0) + 1);
    }
    return map;
  }, [washRecords]);

  const quotas: SubscriptionQuota[] = useMemo(() => {
    return subscriptions
      .map((sub) => {
        const allowance = getFreeWashAllowance(sub.durationMonths);
        const used = usedBySubId.get(sub.subId) || 0;
        const remaining = Math.max(0, allowance - used);
        return { sub, allowance, used, remaining };
      })
      .sort((a, b) => {
        if (a.sub.status === 'active' && b.sub.status !== 'active') return -1;
        if (a.sub.status !== 'active' && b.sub.status === 'active') return 1;
        if (b.remaining !== a.remaining) return b.remaining - a.remaining;
        return b.sub.startDate.localeCompare(a.sub.startDate);
      });
  }, [subscriptions, usedBySubId]);

  const summary = useMemo(() => {
    let totalAllowance = 0;
    let totalUsed = 0;
    let totalRemaining = 0;
    let plansWithQuota = 0;
    for (const q of quotas) {
      totalAllowance += q.allowance;
      totalUsed += q.used;
      totalRemaining += q.remaining;
      if (q.remaining > 0 && q.sub.status !== 'completed') {
        plansWithQuota += 1;
      }
    }
    return { totalAllowance, totalUsed, totalRemaining, plansWithQuota };
  }, [quotas]);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredQuotas = useMemo(() => {
    return quotas.filter((q) => {
      if (quotaFilter === 'available' && q.remaining <= 0) return false;
      if (quotaFilter === 'exhausted' && q.remaining > 0) return false;
      if (!normalizedSearch) return true;
      return (
        q.sub.registrationNumber.toLowerCase().includes(normalizedSearch) ||
        q.sub.plateKey.toLowerCase().includes(normalizedSearch) ||
        q.sub.customerName.toLowerCase().includes(normalizedSearch) ||
        q.sub.packageLabel.toLowerCase().includes(normalizedSearch) ||
        q.sub.subId.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [quotas, quotaFilter, normalizedSearch]);

  const filteredHistory = useMemo(() => {
    if (!normalizedSearch) return washRecords;
    return washRecords.filter(
      (w) =>
        w.washId.toLowerCase().includes(normalizedSearch) ||
        w.registrationNumber.toLowerCase().includes(normalizedSearch) ||
        w.plateKey.toLowerCase().includes(normalizedSearch) ||
        w.customerName.toLowerCase().includes(normalizedSearch) ||
        w.packageLabel.toLowerCase().includes(normalizedSearch) ||
        w.handledBy.toLowerCase().includes(normalizedSearch) ||
        w.notes.toLowerCase().includes(normalizedSearch),
    );
  }, [washRecords, normalizedSearch]);

  const selectedQuota = useMemo(
    () => quotas.find((q) => q.sub.subId === form.subscriptionId) || null,
    [quotas, form.subscriptionId],
  );

  const openLogModal = (subId?: string) => {
    if (subscriptions.length === 0) {
      onToast('Create a storage subscription first before logging a free wash.', 'error');
      return;
    }
    const defaultTarget =
      subId ||
      quotas.find((q) => q.remaining > 0 && q.sub.status === 'active')?.sub.subId ||
      quotas.find((q) => q.remaining > 0)?.sub.subId ||
      quotas[0]?.sub.subId ||
      '';
    setForm({
      subscriptionId: defaultTarget,
      washDate: todayISO(),
      washType: 'Normal Wash',
      handledBy: '',
      notes: '',
    });
    setFormError('');
    setLogOpen(true);
  };

  const openEditModal = (record: WashRecord) => {
    setEditTarget(record);
    setConfirmDelete(false);
    setEditError('');
    setEditForm({
      washDate: record.washDate,
      washType: record.washType,
      handledBy: record.handledBy,
      notes: record.notes,
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = quotas.find((q) => q.sub.subId === form.subscriptionId);
    if (!target) {
      setFormError('Please select a valid storage subscription.');
      return;
    }
    if (target.remaining <= 0) {
      setFormError(
        `No free normal washes remaining for ${target.sub.registrationNumber} (${target.used}/${target.allowance} used).`,
      );
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      await createWashRecord({
        subscription: target.sub,
        washDate: form.washDate,
        washType: form.washType,
        handledBy: form.handledBy.trim(),
        notes: form.notes.trim(),
        uid,
      });
      await onRefresh();
      setLogOpen(false);
      onToast(`Logged free normal wash for ${target.sub.registrationNumber}.`);
    } catch (err) {
      setFormError(formatFriendlyError(err, 'Unable to save wash record.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setEditError('');
    try {
      await updateWashRecord({
        washId: editTarget.washId,
        washDate: editForm.washDate,
        washType: editForm.washType,
        handledBy: editForm.handledBy.trim(),
        notes: editForm.notes.trim(),
      });
      await onRefresh();
      setEditTarget(null);
      onToast(`Updated wash record ${editTarget.washId}.`);
    } catch (err) {
      setEditError(formatFriendlyError(err, 'Unable to update wash record.'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!editTarget) return;
    setBusy(true);
    try {
      const id = editTarget.washId;
      const plate = editTarget.registrationNumber;
      await deleteWashRecord(id);
      await onRefresh();
      setConfirmDelete(false);
      setEditTarget(null);
      onToast(`Deleted wash record ${id} for ${plate}.`);
    } catch (err) {
      setConfirmDelete(false);
      setEditError(formatFriendlyError(err, 'Unable to delete wash record.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-4">
          <div className="text-xs text-[#9CA3AF]">Total Entitlement</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-1">
            {summary.totalAllowance}
          </div>
          <div className="text-[11px] font-mono text-[#6B7280] mt-1">
            {FREE_WASHES_PER_MONTH}x free wash / month taken
          </div>
        </div>
        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-4">
          <div className="text-xs text-[#9CA3AF]">Washes Redeemed</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#60A5FA] mt-1">
            {summary.totalUsed}
          </div>
          <div className="text-[11px] font-mono text-[#6B7280] mt-1">
            Normal bike wash records
          </div>
        </div>
        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-4">
          <div className="text-xs text-[#9CA3AF]">Remaining Free Washes</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#E07A2B] mt-1">
            {summary.totalRemaining}
          </div>
          <div className="text-[11px] font-mono text-[#6B7280] mt-1">
            Available across all plans
          </div>
        </div>
        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-4">
          <div className="text-xs text-[#9CA3AF]">Plans With Balance</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#4ADE80] mt-1">
            {summary.plansWithQuota}
          </div>
          <div className="text-[11px] font-mono text-[#6B7280] mt-1">
            Eligible for redemption
          </div>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 min-w-0 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search plate, rider, package, staff..."
              className="w-full h-10 pl-9 pr-3 text-xs bg-[#181B1F] border border-[#2A3038] rounded-md text-[#F3F4F6] placeholder:text-[#6B7280] focus:border-[#E07A2B] focus:outline-none focus:ring-1 focus:ring-[#E07A2B]"
            />
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-[#181B1F] border border-[#2A3038] rounded-md w-fit">
            {(
              [
                { id: 'all', label: 'All Plans' },
                { id: 'available', label: 'Available Balance' },
                { id: 'exhausted', label: 'Fully Used' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQuotaFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  quotaFilter === tab.id
                    ? 'bg-[#E07A2B] text-[#111315] font-semibold'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportWashRecordsExcel(filteredHistory)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportWashRecordsPDF(filteredHistory, facilityName)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => openLogModal()}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
          >
            <Plus className="w-3.5 h-3.5" />
            Log Free Wash
          </button>
        </div>
      </div>

      {/* Package Wash Allowances */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold tracking-wide text-[#F3F4F6]">
            Package Wash Allowances
          </h2>
          <span className="text-xs font-mono text-[#9CA3AF]">
            1M: 2 · 3M: 6 · 6M: 12 · 12M: 24 free normal washes
          </span>
        </div>

        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#2A3038] bg-[#1F242A]">
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Motorcycle / Rider
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Package Taken
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Plan Period
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap min-w-[180px]">
                    Wash Usage
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">
                    Remaining
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Plan Status
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232830]">
                {filteredQuotas.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-xs text-[#9CA3AF]">
                      No subscription wash quotas match this filter.
                    </td>
                  </tr>
                ) : (
                  filteredQuotas.map(({ sub, allowance, used, remaining }) => {
                    const pct = allowance > 0 ? Math.min(100, Math.round((used / allowance) * 100)) : 0;
                    const isFull = remaining === 0;
                    return (
                      <tr key={sub.subId} className="hover:bg-[#1F242A]/60 transition-colors">
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="plate-tag inline-block px-1.5 py-0.5 rounded text-[11px] font-semibold">
                            {sub.registrationNumber}
                          </span>
                          <div className="text-xs text-[#9CA3AF] mt-1">{sub.customerName}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div
                            className={`text-xs font-medium ${
                              isStaffPackage(sub.packageType) ? 'text-[#E07A2B]' : 'text-[#F3F4F6]'
                            }`}
                          >
                            {sub.packageLabel}
                          </div>
                          <div className="text-[11px] font-mono text-[#6B7280] mt-0.5">
                            {sub.durationMonths} mo · {allowance}x free
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums text-[#9CA3AF] whitespace-nowrap">
                          {formatDateShort(sub.startDate)} · {formatDateShort(sub.expiryDate)}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                            <span className="text-[#D1D5DB]">
                              {used} / {allowance} used
                            </span>
                            <span className="text-[#6B7280]">{pct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-[#111315] overflow-hidden border border-[#2A3038]">
                            <div
                              className={`h-full transition-all ${
                                isFull ? 'bg-[#F87171]' : pct >= 75 ? 'bg-[#FBBF24]' : 'bg-[#E07A2B]'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              isFull ? 'text-[#F87171]' : 'text-[#4ADE80]'
                            }`}
                          >
                            {remaining}
                          </span>
                          <span className="text-[11px] text-[#6B7280] ml-1">left</span>
                        </td>
                        <td className="py-3 px-4 text-xs whitespace-nowrap">
                          <div
                            className={`font-medium capitalize ${
                              sub.status === 'active'
                                ? 'text-[#4ADE80]'
                                : sub.status === 'expired'
                                ? 'text-[#F87171]'
                                : 'text-[#6B7280]'
                            }`}
                          >
                            {sub.status}
                          </div>
                          <div className="text-[11px] text-[#6B7280]">
                            {isFull ? 'Quota used' : 'Eligible'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isFull}
                            onClick={() => openLogModal(sub.subId)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                              isFull
                                ? 'text-[#6B7280] bg-[#1F242A] border border-[#2A3038] cursor-not-allowed'
                                : 'text-[#111315] bg-[#E07A2B] hover:bg-[#F08C3E]'
                            }`}
                          >
                            <Droplets className="w-3.5 h-3.5" />
                            {isFull ? 'Full' : 'Log Wash'}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Free Wash Redemption History */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold tracking-wide text-[#F3F4F6]">
            Free Wash History
          </h2>
          <span className="text-xs font-mono text-[#9CA3AF]">
            {filteredHistory.length} record{filteredHistory.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#2A3038] bg-[#1F242A]">
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Wash ID · Date
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Motorcycle / Rider
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Package
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Service
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">
                    Handled By
                  </th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Notes</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232830]">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-xs text-[#9CA3AF]">
                      No free normal bike washes logged yet.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map((w) => (
                    <tr key={w.washId} className="hover:bg-[#1F242A]/60 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-xs font-mono font-semibold text-[#F3F4F6]">
                          {w.washId}
                        </div>
                        <div className="text-[11px] font-mono text-[#9CA3AF] mt-0.5 tabular-nums">
                          {formatDateShort(w.washDate)}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="plate-tag inline-block px-1.5 py-0.5 rounded text-[11px] font-semibold">
                          {w.registrationNumber}
                        </span>
                        <div className="text-xs text-[#9CA3AF] mt-1">{w.customerName}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#D1D5DB] whitespace-nowrap">
                        {w.packageLabel}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#60A5FA] font-medium whitespace-nowrap">
                        {w.washType}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#D1D5DB] whitespace-nowrap">
                        {w.handledBy || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#9CA3AF] max-w-[260px] truncate">
                        {w.notes || '—'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(w)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#D1D5DB] hover:text-[#E07A2B]"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Log Free Wash Modal */}
      <Modal
        open={logOpen}
        onClose={() => setLogOpen(false)}
        title="Log Free Normal Bike Wash"
        subtitle="Deducts 1 complimentary normal wash from the selected package allowance."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5] break-words whitespace-normal">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
              Subscription &amp; Motorcycle
            </label>
            <select
              required
              value={form.subscriptionId}
              onChange={(e) => {
                setForm({ ...form, subscriptionId: e.target.value });
                setFormError('');
              }}
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
            >
              {quotas.map(({ sub, allowance, remaining }) => (
                <option key={sub.subId} value={sub.subId}>
                  {sub.registrationNumber} — {sub.customerName} · {sub.packageLabel} ({remaining}/{allowance} left)
                </option>
              ))}
            </select>
          </div>

          {selectedQuota && (
            <div className="grid grid-cols-3 gap-3 p-3.5 rounded-md bg-[#111315] border border-[#2A3038]">
              <div>
                <div className="text-[11px] text-[#9CA3AF]">Package Quota</div>
                <div className="text-sm font-mono font-semibold text-[#F3F4F6] mt-0.5 tabular-nums">
                  {selectedQuota.allowance} free
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9CA3AF]">Used So Far</div>
                <div className="text-sm font-mono font-semibold text-[#60A5FA] mt-0.5 tabular-nums">
                  {selectedQuota.used}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9CA3AF]">After This Wash</div>
                <div
                  className={`text-sm font-mono font-semibold mt-0.5 tabular-nums ${
                    selectedQuota.remaining <= 0 ? 'text-[#F87171]' : 'text-[#4ADE80]'
                  }`}
                >
                  {selectedQuota.remaining <= 0
                    ? '0 left (Full)'
                    : `${selectedQuota.remaining - 1} left`}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Wash Date</label>
              <input
                type="date"
                required
                value={form.washDate}
                onChange={(e) => setForm({ ...form, washDate: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Wash Service</label>
              <select
                value={form.washType}
                onChange={(e) => setForm({ ...form, washType: e.target.value as WashType })}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                <option value="Normal Wash">Normal Wash (Free)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
              Handled By (optional)
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.handledBy}
              placeholder="Staff name who completed the wash"
              value={form.handledBy}
              onChange={(e) => setForm({ ...form, handledBy: e.target.value })}
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Notes (optional)</label>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.notes}
              placeholder="e.g. Monthly check-in wash, chain lubed requested separately"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
            <button
              type="button"
              onClick={() => setLogOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !selectedQuota || selectedQuota.remaining <= 0}
              className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy ? 'Saving...' : 'Save Wash Record'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Wash Record Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => {
          setConfirmDelete(false);
          setEditTarget(null);
        }}
        title={`Edit Wash Record · ${editTarget?.washId || ''}`}
        subtitle={
          editTarget
            ? `${editTarget.registrationNumber} · ${editTarget.customerName}`
            : ''
        }
        maxWidth="max-w-lg"
      >
        {editTarget && (
          <form onSubmit={handleSaveEdit} className="space-y-4">
            {editError && (
              <div className="p-3 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5] break-words whitespace-normal">
                {editError}
              </div>
            )}

            <div className="p-3.5 rounded-md bg-[#111315] border border-[#2A3038] flex items-center justify-between text-xs">
              <div>
                <div className="text-[#9CA3AF]">Package</div>
                <div className="font-medium text-[#F3F4F6] mt-0.5">{editTarget.packageLabel}</div>
              </div>
              <div className="text-right">
                <div className="text-[#9CA3AF]">Subscription ID</div>
                <div className="font-mono text-[#D1D5DB] mt-0.5">{editTarget.subscriptionId}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Wash Date</label>
                <input
                  type="date"
                  required
                  value={editForm.washDate}
                  onChange={(e) => setEditForm({ ...editForm, washDate: e.target.value })}
                  className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Wash Service</label>
                <select
                  value={editForm.washType}
                  onChange={(e) => setEditForm({ ...editForm, washType: e.target.value as WashType })}
                  className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                >
                  <option value="Normal Wash">Normal Wash (Free)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Handled By</label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.handledBy}
                value={editForm.handledBy}
                onChange={(e) => setEditForm({ ...editForm, handledBy: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Notes</label>
              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.notes}
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#2A3038]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F87171] bg-[#2C1618]/60 border border-[#7F1D1D]/70 rounded-md hover:bg-[#3A1B1E] hover:text-[#FCA5A5]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Wash
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
                >
                  {busy ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Confirm Delete Wash Record Modal */}
      <Modal
        open={confirmDelete && Boolean(editTarget)}
        onClose={() => {
          if (!busy) setConfirmDelete(false);
        }}
        title="Confirm Deletion"
        subtitle="Remove this bike wash record and restore 1 free wash credit."
        maxWidth="max-w-md"
      >
        {editTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
              <p className="leading-relaxed">
                Are you sure you want to delete wash record{' '}
                <strong className="font-mono text-[#FEE2E2]">{editTarget.washId}</strong> for{' '}
                <strong className="font-mono text-[#FEE2E2]">{editTarget.registrationNumber}</strong>?
                This will restore 1 free normal wash to subscription{' '}
                <strong className="font-mono text-[#FEE2E2]">{editTarget.subscriptionId}</strong>.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
                className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] rounded-md hover:bg-[#EF4444]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {busy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

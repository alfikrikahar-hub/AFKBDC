import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Droplets,
  FileSpreadsheet,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  getFreeWashAllowance,
  isStaffPackage,
  STORAGE_PACKAGES,
  type Motorcycle,
  type PackageType,
  type Payment,
  type PaymentMethod,
  type StorageBay,
  type Subscription,
  type SubscriptionStatus,
} from '../../types/storage';
import {
  calculatePackageDates,
  classifySubscriptionAlert,
  compressImageToDataUrl,
  derivePaymentStatus,
  formatDateShort,
  formatRM,
  generateReferenceNo,
  todayISO,
} from '../../lib/utils';
import {
  createSubscriptionWithInitialPayment,
  deleteSubscription,
  renewSubscription,
  updateSubscriptionDetails,
} from '../../lib/storageService';
import { exportSubscriptionsExcel, exportSubscriptionsPDF } from '../../lib/exportUtils';
import { Modal } from '../Modal';

interface SubscriptionsViewProps {
  subscriptions: Subscription[];
  motorcycles: Motorcycle[];
  storageBays: StorageBay[];
  payments: Payment[];
  facilityName: string;
  reminderDays: number;
  urgentReminderDays: number;
  uid: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

export function SubscriptionsView({
  subscriptions,
  motorcycles,
  storageBays,
  payments,
  facilityName,
  reminderDays,
  urgentReminderDays,
  uid,
  onRefresh,
  onToast,
}: SubscriptionsViewProps) {
  const [filter, setFilter] = useState<'all' | 'active' | 'expired' | 'unpaid'>('all');
  const [staffTab, setStaffTab] = useState<PackageType>('staff_monthly');
  const [createOpen, setCreateOpen] = useState(false);
  const [renewTarget, setRenewTarget] = useState<Subscription | null>(null);
  const [editTarget, setEditTarget] = useState<Subscription | null>(null);
  const [confirmDeleteSub, setConfirmDeleteSub] = useState(false);
  const [editSubForm, setEditSubForm] = useState({
    packageType: 'monthly' as PackageType,
    startDate: todayISO(),
    bayCode: '',
    status: 'active' as SubscriptionStatus,
  });
  const [editSubError, setEditSubError] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    plateKey: '',
    bayCode: '',
    packageType: 'monthly' as PackageType,
    startDate: todayISO(),
    initialPaid: '150',
    paymentMethod: 'DuitNow' as PaymentMethod,
    notes: '',
  });
  const [receipt, setReceipt] = useState<{ fileName: string; mimeType: string; dataUrl: string } | null>(null);

  const [renewForm, setRenewForm] = useState({
    packageType: 'monthly' as PackageType,
    startDate: todayISO(),
    initialPaid: '150',
    paymentMethod: 'DuitNow' as PaymentMethod,
  });

  const standardPackages = useMemo(
    () => STORAGE_PACKAGES.filter((p) => !isStaffPackage(p.type)),
    [],
  );

  const staffPackages = useMemo(
    () => STORAGE_PACKAGES.filter((p) => isStaffPackage(p.type)),
    [],
  );

  const activeStaffPkg = useMemo(
    () => staffPackages.find((p) => p.type === staffTab) || staffPackages[0],
    [staffPackages, staffTab],
  );

  const availableBays = useMemo(
    () => storageBays.filter((b) => b.status === 'available'),
    [storageBays],
  );

  const liveCalc = useMemo(
    () => calculatePackageDates(form.startDate, form.packageType),
    [form.startDate, form.packageType],
  );

  const liveRenewCalc = useMemo(
    () => calculatePackageDates(renewForm.startDate, renewForm.packageType),
    [renewForm.startDate, renewForm.packageType],
  );

  const liveEditCalc = useMemo(
    () => calculatePackageDates(editSubForm.startDate, editSubForm.packageType),
    [editSubForm.startDate, editSubForm.packageType],
  );

  const editLinkedPayments = useMemo(
    () =>
      editTarget
        ? payments.filter((p) => p.subscriptionId === editTarget.subId)
        : [],
    [payments, editTarget],
  );

  const editPaidSum = useMemo(() => {
    if (!editTarget) return 0;
    const raw =
      editLinkedPayments.length > 0
        ? editLinkedPayments.reduce((acc, p) => acc + p.amountPaid, 0)
        : editTarget.amountPaid;
    return Math.min(liveEditCalc.feeAmount, Math.max(0, raw));
  }, [editTarget, editLinkedPayments, liveEditCalc.feeAmount]);

  const filtered = useMemo(() => {
    return subscriptions.filter((s) => {
      const a = classifySubscriptionAlert(s, reminderDays, urgentReminderDays);
      if (filter === 'active') return s.status === 'active' && !a.isExpired;
      if (filter === 'expired') return a.isExpired || s.status === 'expired';
      if (filter === 'unpaid') return s.outstandingBalance > 0;
      return true;
    });
  }, [subscriptions, filter, reminderDays, urgentReminderDays]);

  const openCreate = (presetPkg: PackageType = 'monthly') => {
    if (motorcycles.length === 0) {
      onToast('Register a motorcycle first before creating a subscription.', 'error');
      return;
    }
    const spec = STORAGE_PACKAGES.find((p) => p.type === presetPkg) || STORAGE_PACKAGES[0];
    setForm({
      plateKey: motorcycles[0]?.plateKey || '',
      bayCode: availableBays[0]?.bayCode || '',
      packageType: presetPkg,
      startDate: todayISO(),
      initialPaid: String(spec.fee),
      paymentMethod: 'DuitNow',
      notes: '',
    });
    setReceipt(null);
    setFormError('');
    setCreateOpen(true);
  };

  const openRenew = (sub: Subscription) => {
    setRenewTarget(sub);
    const nextStart = classifySubscriptionAlert(sub, reminderDays, urgentReminderDays).isExpired
      ? todayISO()
      : sub.renewalDate;
    const spec = STORAGE_PACKAGES.find((p) => p.type === sub.packageType) || STORAGE_PACKAGES[0];
    setRenewForm({
      packageType: sub.packageType,
      startDate: nextStart,
      initialPaid: String(spec.fee),
      paymentMethod: 'DuitNow',
    });
  };

  const handleReceiptChange = async (file: File | null) => {
    if (!file) {
      setReceipt(null);
      return;
    }
    try {
      const processed = await compressImageToDataUrl(file, 900, 0.72);
      setReceipt(processed);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to attach receipt.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const moto = motorcycles.find((m) => m.plateKey === form.plateKey);
    if (!moto) {
      setFormError('Please select a motorcycle.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      const refNo = generateReferenceNo(payments);
      await createSubscriptionWithInitialPayment({
        moto,
        bayCode: form.bayCode,
        packageType: form.packageType,
        startDate: form.startDate,
        initialPaid: Number(form.initialPaid) || 0,
        paymentMethod: form.paymentMethod,
        referenceNo: refNo,
        notes: form.notes,
        receipt,
        uid,
      });
      await onRefresh();
      setCreateOpen(false);
      onToast(`Subscription created for ${moto.registrationNumber}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create subscription.');
    } finally {
      setBusy(false);
    }
  };

  const handleRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    setBusy(true);
    try {
      await renewSubscription(
        renewTarget,
        renewForm.packageType,
        renewForm.startDate,
        Number(renewForm.initialPaid) || 0,
        renewForm.paymentMethod,
        generateReferenceNo(payments),
        uid,
      );
      await onRefresh();
      setRenewTarget(null);
      onToast(`Renewed storage plan for ${renewTarget.registrationNumber}.`);
    } finally {
      setBusy(false);
    }
  };

  const openEditSub = (sub: Subscription) => {
    setEditTarget(sub);
    setConfirmDeleteSub(false);
    setEditSubError('');
    setEditSubForm({
      packageType: sub.packageType,
      startDate: sub.startDate,
      bayCode: sub.bayCode || '',
      status: sub.status,
    });
  };

  const handleSaveEditSub = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setBusy(true);
    setEditSubError('');
    try {
      await updateSubscriptionDetails({
        sub: editTarget,
        packageType: editSubForm.packageType,
        startDate: editSubForm.startDate,
        bayCode: editSubForm.bayCode,
        status: editSubForm.status,
        storageBays,
        allPayments: payments,
      });
      await onRefresh();
      setEditTarget(null);
      onToast(`Updated subscription for ${editTarget.registrationNumber}.`);
    } catch (err) {
      setEditSubError(err instanceof Error ? err.message : 'Unable to update subscription.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteSub = async () => {
    if (!editTarget) return;
    setBusy(true);
    try {
      await deleteSubscription(editTarget.subId);
      const plate = editTarget.registrationNumber;
      await onRefresh();
      setConfirmDeleteSub(false);
      setEditTarget(null);
      onToast(`Deleted subscription for ${plate}.`);
    } catch (err) {
      setConfirmDeleteSub(false);
      setEditSubError(err instanceof Error ? err.message : 'Unable to delete subscription.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Storage Packages Catalog */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-xl font-bold tracking-wide text-[#F3F4F6]">
            Garage Storage Packages
          </h2>
          <span className="text-xs text-[#9CA3AF]">Standard plans &amp; 50% staff rate</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {standardPackages.map((pkg) => (
            <div
              key={pkg.type}
              className="border rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors bg-[#181B1F] border-[#2A3038] hover:border-[#4B5563]"
            >
              <div>
                <div className="text-xs font-mono text-[#9CA3AF]">{pkg.shortLabel}</div>
                <div className="text-sm font-semibold text-[#F3F4F6] mt-1">{pkg.label}</div>
                <div className="flex items-baseline gap-2 mt-3">
                  <span className="font-display text-4xl font-bold tabular-nums leading-none text-[#F3F4F6]">
                    {formatRM(pkg.fee)}
                  </span>
                </div>
                <div className="text-[11px] text-[#9CA3AF] font-mono tabular-nums mt-1.5">
                  ~{formatRM(pkg.monthlyEquivalent)} / month
                </div>
                <p className="text-xs text-[#9CA3AF] leading-relaxed mt-3">{pkg.description}</p>
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#60A5FA] mt-2.5">
                  <Droplets className="w-3 h-3 shrink-0" />
                  <span>Includes {getFreeWashAllowance(pkg.durationMonths)}x free normal wash</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openCreate(pkg.type)}
                className="w-full h-9 text-xs font-semibold rounded-md transition-colors bg-[#1F242A] text-[#F3F4F6] border border-[#353C45] hover:bg-[#E07A2B] hover:text-[#111315] hover:border-[#E07A2B]"
              >
                Assign {pkg.shortLabel} Plan
              </button>
            </div>
          ))}

          {activeStaffPkg && (
            <div className="border rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors bg-[#1D1916] border-[#E07A2B]/55 hover:border-[#E07A2B]">
              <div>
                <div
                  role="tablist"
                  aria-label="Staff discount duration"
                  className="grid grid-cols-4 gap-0.5 p-0.5 rounded bg-[#14110F] border border-[#E07A2B]/30 mb-3"
                >
                  {staffPackages.map((sp) => {
                    const active = sp.type === activeStaffPkg.type;
                    return (
                      <button
                        key={sp.type}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        title={sp.label}
                        onClick={() => setStaffTab(sp.type)}
                        className={`py-1 text-[10px] font-mono font-semibold rounded transition-colors whitespace-nowrap text-center ${
                          active
                            ? 'bg-[#E07A2B] text-[#111315]'
                            : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                        }`}
                      >
                        {sp.tabLabel || `${sp.durationMonths}M`}
                      </button>
                    );
                  })}
                </div>
                <div className="text-xs font-mono text-[#E07A2B] whitespace-nowrap">
                  {activeStaffPkg.shortLabel}
                </div>
                <div className="text-sm font-semibold text-[#F3F4F6] mt-1">
                  {activeStaffPkg.label}
                </div>
                <div className="flex items-baseline gap-2 mt-3">
                  <span className="font-display text-4xl font-bold tabular-nums leading-none text-[#E07A2B]">
                    {formatRM(activeStaffPkg.fee)}
                  </span>
                  {activeStaffPkg.originalFee && (
                    <span className="text-xs font-mono tabular-nums text-[#6B7280] line-through">
                      {formatRM(activeStaffPkg.originalFee)}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#9CA3AF] font-mono tabular-nums mt-1.5">
                  {activeStaffPkg.durationMonths === 1
                    ? '50% off / month'
                    : `50% off · ${formatRM(activeStaffPkg.monthlyEquivalent)} / mo`}
                </div>
                <p className="text-xs text-[#9CA3AF] leading-relaxed mt-3">
                  {activeStaffPkg.description}
                </p>
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#60A5FA] mt-2.5">
                  <Droplets className="w-3 h-3 shrink-0" />
                  <span>Includes {getFreeWashAllowance(activeStaffPkg.durationMonths)}x free normal wash</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openCreate(activeStaffPkg.type)}
                className="w-full h-9 text-xs font-semibold rounded-md transition-colors bg-[#E07A2B] text-[#111315] hover:bg-[#F08C3E]"
              >
                Assign Staff Plan
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        <div className="inline-flex items-center gap-1 p-1 bg-[#181B1F] border border-[#2A3038] rounded-md w-fit">
          {(
            [
              { id: 'all', label: 'All Plans' },
              { id: 'active', label: 'Active' },
              { id: 'expired', label: 'Expired' },
              { id: 'unpaid', label: 'Balance Due' },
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

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportSubscriptionsExcel(filtered)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportSubscriptionsPDF(filtered, facilityName)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => openCreate('monthly')}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
          >
            <Plus className="w-3.5 h-3.5" />
            New Subscription
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#2A3038] bg-[#1F242A]">
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Motorcycle / Rider</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Bay</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Package</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Start · Expiry</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Renewal Date</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">Total Fee</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">Balance</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232830]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 px-4 text-center text-xs text-[#9CA3AF]">
                    No subscriptions match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const a = classifySubscriptionAlert(s, reminderDays, urgentReminderDays);
                  const paymentLabel =
                    s.paymentStatus === 'paid' ? 'Paid' : s.paymentStatus === 'partial' ? 'Partial' : 'Unpaid';
                  return (
                    <tr key={s.subId} className="hover:bg-[#1F242A]/60 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="plate-tag inline-block px-1.5 py-0.5 rounded text-[11px] font-semibold">
                          {s.registrationNumber}
                        </span>
                        <div className="text-xs text-[#9CA3AF] mt-1">{s.customerName}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#D1D5DB] whitespace-nowrap">
                        {s.bayCode || '—'}
                      </td>
                      <td className={`py-3 px-4 text-xs whitespace-nowrap ${isStaffPackage(s.packageType) ? 'text-[#E07A2B] font-medium' : 'text-[#F3F4F6]'}`}>
                        {s.packageLabel}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-[#9CA3AF] whitespace-nowrap">
                        {formatDateShort(s.startDate)} · {formatDateShort(s.expiryDate)}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-[#9CA3AF] whitespace-nowrap">
                        {formatDateShort(s.renewalDate)}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#F3F4F6] text-right whitespace-nowrap">
                        {formatRM(s.feeAmount)}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-right whitespace-nowrap">
                        <span className={s.outstandingBalance > 0 ? 'text-[#F87171] font-medium' : 'text-[#6B7280]'}>
                          {formatRM(s.outstandingBalance)}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs whitespace-nowrap">
                        <div
                          className={`font-medium ${
                            s.status === 'completed'
                              ? 'text-[#6B7280]'
                              : a.isExpired
                              ? 'text-[#F87171]'
                              : a.isExpiring7
                              ? 'text-[#FBBF24]'
                              : 'text-[#4ADE80]'
                          }`}
                        >
                          {s.status === 'completed'
                            ? 'Completed'
                            : a.isExpired
                            ? 'Expired'
                            : a.isExpiring7
                            ? `Due in ${a.daysRemaining}d`
                            : 'Active'}
                        </div>
                        <div className="text-[11px] text-[#6B7280]">{paymentLabel}</div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => openEditSub(s)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-[#D1D5DB] hover:text-[#E07A2B]"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </button>
                          {s.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => openRenew(s)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[#E07A2B] hover:text-[#F08C3E]"
                            >
                              <RefreshCw className="w-3 h-3" />
                              Renew
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Subscription Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New Storage Subscription"
        subtitle="Dates, fees, balance, and payment status are calculated automatically."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Motorcycle</label>
              <select
                required
                value={form.plateKey}
                onChange={(e) => setForm({ ...form, plateKey: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                {motorcycles.map((m) => (
                  <option key={m.plateKey} value={m.plateKey}>
                    {m.registrationNumber} — {m.brand} {m.model} ({m.customerName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Storage Bay (optional)</label>
              <select
                value={form.bayCode}
                onChange={(e) => setForm({ ...form, bayCode: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                <option value="">Assign later</option>
                {availableBays.map((b) => (
                  <option key={b.bayCode} value={b.bayCode}>
                    {b.bayCode} — {b.zone}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Storage Package</label>
              <select
                value={form.packageType}
                onChange={(e) => {
                  const pt = e.target.value as PackageType;
                  const spec = STORAGE_PACKAGES.find((p) => p.type === pt) || STORAGE_PACKAGES[0];
                  setForm({ ...form, packageType: pt, initialPaid: String(spec.fee) });
                }}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                <optgroup label="Standard Packages">
                  {standardPackages.map((p) => (
                    <option key={p.type} value={p.type}>
                      {p.label} — {formatRM(p.fee)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Staff Discount (50% Off)">
                  {staffPackages.map((p) => (
                    <option key={p.type} value={p.type}>
                      {p.label} — {formatRM(p.fee)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Package Start Date</label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-md bg-[#111315] border border-[#2A3038]">
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Expiry Date</div>
              <div className="text-xs font-mono font-semibold text-[#F3F4F6] mt-0.5 tabular-nums">
                {formatDateShort(liveCalc.expiryDate)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Renewal Date</div>
              <div className="text-xs font-mono font-semibold text-[#F3F4F6] mt-0.5 tabular-nums">
                {formatDateShort(liveCalc.renewalDate)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Total Amount Due</div>
              <div className="text-xs font-mono font-semibold text-[#E07A2B] mt-0.5 tabular-nums">
                {formatRM(liveCalc.feeAmount, true)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#9CA3AF]">Status</div>
              <div className="text-xs font-semibold text-[#F3F4F6] mt-0.5 capitalize">
                {derivePaymentStatus(liveCalc.feeAmount, Number(form.initialPaid) || 0)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Initial Amount Paid (RM)
              </label>
              <input
                type="number"
                min={0}
                max={liveCalc.feeAmount}
                step="1"
                value={form.initialPaid}
                onChange={(e) => setForm({ ...form, initialPaid: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Payment Method</label>
              <select
                value={form.paymentMethod}
                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value as PaymentMethod })}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                <option value="DuitNow">DuitNow</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
              Payment Receipt (optional image or PDF &le; 200 KB)
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => handleReceiptChange(e.target.files?.[0] || null)}
              className="block w-full text-xs text-[#9CA3AF] file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-[#353C45] file:text-xs file:font-medium file:bg-[#1F242A] file:text-[#F3F4F6] hover:file:bg-[#2A3038]"
            />
            {receipt && <p className="text-[11px] text-[#4ADE80] mt-1">Attached: {receipt.fileName}</p>}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
            >
              {busy ? 'Creating...' : 'Create Subscription'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Renew Subscription Modal */}
      <Modal
        open={Boolean(renewTarget)}
        onClose={() => setRenewTarget(null)}
        title={`Renew Subscription · ${renewTarget?.registrationNumber || ''}`}
        subtitle={renewTarget ? `${renewTarget.customerName} · Bay ${renewTarget.bayCode || 'Unassigned'}` : ''}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleRenew} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Renewal Package</label>
              <select
                value={renewForm.packageType}
                onChange={(e) => {
                  const pt = e.target.value as PackageType;
                  const spec = STORAGE_PACKAGES.find((p) => p.type === pt) || STORAGE_PACKAGES[0];
                  setRenewForm({ ...renewForm, packageType: pt, initialPaid: String(spec.fee) });
                }}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                <optgroup label="Standard Packages">
                  {standardPackages.map((p) => (
                    <option key={p.type} value={p.type}>
                      {p.label} — {formatRM(p.fee)}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Staff Discount (50% Off)">
                  {staffPackages.map((p) => (
                    <option key={p.type} value={p.type}>
                      {p.label} — {formatRM(p.fee)}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">New Start Date</label>
              <input
                type="date"
                required
                value={renewForm.startDate}
                onChange={(e) => setRenewForm({ ...renewForm, startDate: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-md bg-[#111315] border border-[#2A3038] flex items-center justify-between text-xs">
            <div>
              <span className="text-[#9CA3AF]">New Expiry: </span>
              <span className="font-mono font-semibold text-[#F3F4F6]">{formatDateShort(liveRenewCalc.expiryDate)}</span>
            </div>
            <div className="font-mono font-semibold text-[#E07A2B]">{formatRM(liveRenewCalc.feeAmount)}</div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Amount Paid (RM)</label>
              <input
                type="number"
                min={0}
                max={liveRenewCalc.feeAmount}
                value={renewForm.initialPaid}
                onChange={(e) => setRenewForm({ ...renewForm, initialPaid: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Payment Method</label>
              <select
                value={renewForm.paymentMethod}
                onChange={(e) => setRenewForm({ ...renewForm, paymentMethod: e.target.value as PaymentMethod })}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                <option value="DuitNow">DuitNow</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
            <button
              type="button"
              onClick={() => setRenewTarget(null)}
              className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
            >
              {busy ? 'Renewing...' : 'Confirm Renewal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Subscription Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => {
          setConfirmDeleteSub(false);
          setEditTarget(null);
        }}
        title={`Edit Subscription · ${editTarget?.registrationNumber || ''}`}
        subtitle={
          editTarget ? `${editTarget.customerName} · ${editTarget.subId}` : ''
        }
        maxWidth="max-w-xl"
      >
        {editTarget && (
          <form onSubmit={handleSaveEditSub} className="space-y-4">
            {editSubError && (
              <div className="p-3 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
                {editSubError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                  Storage Package
                </label>
                <select
                  value={editSubForm.packageType}
                  onChange={(e) =>
                    setEditSubForm({ ...editSubForm, packageType: e.target.value as PackageType })
                  }
                  className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                >
                  <optgroup label="Standard Packages">
                    {standardPackages.map((p) => (
                      <option key={p.type} value={p.type}>
                        {p.label} — {formatRM(p.fee)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Staff Discount (50% Off)">
                    {staffPackages.map((p) => (
                      <option key={p.type} value={p.type}>
                        {p.label} — {formatRM(p.fee)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  required
                  value={editSubForm.startDate}
                  onChange={(e) => setEditSubForm({ ...editSubForm, startDate: e.target.value })}
                  className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                  Assigned Storage Bay
                </label>
                <select
                  value={editSubForm.bayCode}
                  onChange={(e) => setEditSubForm({ ...editSubForm, bayCode: e.target.value })}
                  className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                >
                  <option value="">Unassigned</option>
                  {storageBays
                    .filter(
                      (b) =>
                        b.status === 'available' ||
                        b.bayCode === editTarget.bayCode ||
                        b.plateKey === editTarget.plateKey,
                    )
                    .map((b) => (
                      <option key={b.bayCode} value={b.bayCode}>
                        {b.bayCode} — {b.zone}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                  Subscription Status
                </label>
                <select
                  value={editSubForm.status}
                  onChange={(e) =>
                    setEditSubForm({ ...editSubForm, status: e.target.value as SubscriptionStatus })
                  }
                  className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                >
                  <option value="active">Active</option>
                  <option value="expired">Expired</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-md bg-[#111315] border border-[#2A3038]">
              <div>
                <div className="text-[11px] text-[#9CA3AF]">Expiry Date</div>
                <div className="text-xs font-mono font-semibold text-[#F3F4F6] mt-0.5 tabular-nums">
                  {formatDateShort(liveEditCalc.expiryDate)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9CA3AF]">Renewal Date</div>
                <div className="text-xs font-mono font-semibold text-[#F3F4F6] mt-0.5 tabular-nums">
                  {formatDateShort(liveEditCalc.renewalDate)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9CA3AF]">Package Fee</div>
                <div className="text-xs font-mono font-semibold text-[#E07A2B] mt-0.5 tabular-nums">
                  {formatRM(liveEditCalc.feeAmount, true)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#9CA3AF]">New Balance</div>
                <div className="text-xs font-mono font-semibold text-[#F3F4F6] mt-0.5 tabular-nums">
                  {formatRM(Math.max(0, liveEditCalc.feeAmount - editPaidSum), true)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#2A3038]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteSub(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F87171] bg-[#2C1618]/60 border border-[#7F1D1D]/70 rounded-md hover:bg-[#3A1B1E] hover:text-[#FCA5A5]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Plan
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

      {/* Confirm Delete Subscription Pop-up */}
      <Modal
        open={confirmDeleteSub && Boolean(editTarget)}
        onClose={() => {
          if (!busy) setConfirmDeleteSub(false);
        }}
        title="Confirm Deletion"
        subtitle="Permanently remove this storage subscription."
        maxWidth="max-w-md"
      >
        {editTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
              <p className="leading-relaxed">
                Are you sure you want to delete subscription{' '}
                <strong className="font-mono text-[#FEE2E2]">{editTarget.subId}</strong> for{' '}
                <strong className="font-mono text-[#FEE2E2]">{editTarget.registrationNumber}</strong>?
                {editLinkedPayments.length > 0
                  ? ` Note: ${editLinkedPayments.length} payment record(s) linked to it will remain in Payment Records.`
                  : ''}
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteSub(false)}
                className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDeleteSub}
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

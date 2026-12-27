import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, Paperclip, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { Payment, PaymentMethod, Subscription } from '../../types/storage';
import {
  compressImageToDataUrl,
  formatDateShort,
  formatRM,
  generateReferenceNo,
  todayISO,
} from '../../lib/utils';
import {
  deletePaymentTransaction,
  loadPaymentReceipt,
  recordPayment,
  updatePaymentTransaction,
} from '../../lib/storageService';
import { exportPaymentsExcel, exportPaymentsPDF } from '../../lib/exportUtils';
import { Modal } from '../Modal';

interface PaymentsViewProps {
  payments: Payment[];
  subscriptions: Subscription[];
  facilityName: string;
  uid: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
  openCreateSignal?: number;
}

export function PaymentsView({
  payments,
  subscriptions,
  facilityName,
  uid,
  onRefresh,
  onToast,
  openCreateSignal,
}: PaymentsViewProps) {
  const [query, setQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [receiptModal, setReceiptModal] = useState<{
    fileName: string;
    mimeType: string;
    dataUrl: string;
    refNo: string;
  } | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const [editTarget, setEditTarget] = useState<Payment | null>(null);
  const [editForm, setEditForm] = useState({
    referenceNo: '',
    paymentDate: '',
    amountPaid: '',
    paymentMethod: 'DuitNow' as PaymentMethod,
    notes: '',
  });
  const [editReceipt, setEditReceipt] = useState<{
    fileName: string;
    mimeType: string;
    dataUrl: string;
  } | null>(null);
  const [editError, setEditError] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const payableSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.outstandingBalance > 0),
    [subscriptions],
  );

  const [form, setForm] = useState({
    subscriptionId: payableSubscriptions[0]?.subId || subscriptions[0]?.subId || '',
    amountPaid: '',
    paymentDate: todayISO(),
    paymentMethod: 'DuitNow' as PaymentMethod,
    referenceNo: '',
    notes: '',
  });
  const [receipt, setReceipt] = useState<{ fileName: string; mimeType: string; dataUrl: string } | null>(null);

  React.useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) {
      openRecord();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateSignal]);

  const selectedSub = useMemo(
    () => subscriptions.find((s) => s.subId === form.subscriptionId) || null,
    [subscriptions, form.subscriptionId],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== 'all' && p.paymentMethod !== methodFilter) return false;
      if (!q) return true;
      return (
        p.referenceNo.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.registrationNumber.toLowerCase().includes(q) ||
        p.packageLabel.toLowerCase().includes(q)
      );
    });
  }, [payments, query, methodFilter]);

  const totalCollected = useMemo(() => filtered.reduce((acc, p) => acc + p.amountPaid, 0), [filtered]);
  const totalOutstanding = useMemo(() => subscriptions.reduce((acc, s) => acc + s.outstandingBalance, 0), [subscriptions]);

  const openRecord = () => {
    const defaultSub = payableSubscriptions[0] || subscriptions[0];
    if (!defaultSub) {
      onToast('Create a storage subscription first before recording a payment.', 'error');
      return;
    }
    setForm({
      subscriptionId: defaultSub.subId,
      amountPaid: String(defaultSub.outstandingBalance > 0 ? defaultSub.outstandingBalance : defaultSub.feeAmount),
      paymentDate: todayISO(),
      paymentMethod: 'DuitNow',
      referenceNo: generateReferenceNo(payments),
      notes: '',
    });
    setReceipt(null);
    setFormError('');
    setModalOpen(true);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSub) {
      setFormError('Select a subscription.');
      return;
    }
    const amt = Number(form.amountPaid);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFormError('Payment amount must be greater than RM 0.');
      return;
    }
    setBusy(true);
    setFormError('');
    try {
      await recordPayment({
        subscription: selectedSub,
        amountPaid: amt,
        paymentDate: form.paymentDate,
        paymentMethod: form.paymentMethod,
        referenceNo: form.referenceNo || generateReferenceNo(payments, form.paymentDate),
        notes: form.notes,
        receipt,
        uid,
      });
      await onRefresh();
      setModalOpen(false);
      onToast(`Recorded ${formatRM(amt, true)} payment for ${selectedSub.registrationNumber}.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save payment.');
    } finally {
      setBusy(false);
    }
  };

  const editLinkedSub = useMemo(
    () =>
      editTarget
        ? subscriptions.find((s) => s.subId === editTarget.subscriptionId) || null
        : null,
    [subscriptions, editTarget],
  );

  const editPreview = useMemo(() => {
    if (!editTarget || !editLinkedSub) return null;
    const otherPaid = payments
      .filter(
        (p) =>
          p.subscriptionId === editLinkedSub.subId &&
          p.paymentId !== editTarget.paymentId,
      )
      .reduce((acc, p) => acc + p.amountPaid, 0);
    const nextAmt = Number(editForm.amountPaid);
    const safeAmt = Number.isFinite(nextAmt) && nextAmt > 0 ? nextAmt : 0;
    const totalPaid = Math.min(editLinkedSub.feeAmount, otherPaid + safeAmt);
    return {
      totalPaid,
      balance: Math.max(0, editLinkedSub.feeAmount - totalPaid),
      overpaid: otherPaid + safeAmt > editLinkedSub.feeAmount,
    };
  }, [editTarget, editLinkedSub, payments, editForm.amountPaid]);

  const openEdit = (p: Payment) => {
    setEditTarget(p);
    setConfirmDeleteOpen(false);
    setEditForm({
      referenceNo: p.referenceNo,
      paymentDate: p.paymentDate,
      amountPaid: String(p.amountPaid),
      paymentMethod: p.paymentMethod,
      notes: p.notes || '',
    });
    setEditReceipt(null);
    setEditError('');
  };

  const handleConfirmDelete = async () => {
    if (!editTarget) return;
    setBusy(true);
    setEditError('');
    try {
      await deletePaymentTransaction({
        payment: editTarget,
        subscription: editLinkedSub,
        allPayments: payments,
      });
      const deletedRef = editTarget.referenceNo;
      await onRefresh();
      setConfirmDeleteOpen(false);
      setEditTarget(null);
      onToast(`Deleted transaction ${deletedRef}.`);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setEditError(err instanceof Error ? err.message : 'Unable to delete transaction.');
    } finally {
      setBusy(false);
    }
  };

  const handleEditReceiptChange = async (file: File | null) => {
    if (!file) {
      setEditReceipt(null);
      return;
    }
    try {
      const processed = await compressImageToDataUrl(file, 900, 0.72);
      setEditReceipt(processed);
      setEditError('');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to attach receipt.');
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const amt = Number(editForm.amountPaid);
    if (!Number.isFinite(amt) || amt <= 0) {
      setEditError('Payment amount must be greater than RM 0.');
      return;
    }
    if (editForm.referenceNo.trim().length < 3) {
      setEditError('Reference number must be at least 3 characters.');
      return;
    }
    setBusy(true);
    setEditError('');
    try {
      await updatePaymentTransaction({
        payment: editTarget,
        subscription: editLinkedSub,
        allPayments: payments,
        referenceNo: editForm.referenceNo.trim().toUpperCase(),
        paymentDate: editForm.paymentDate,
        amountPaid: amt,
        paymentMethod: editForm.paymentMethod,
        notes: editForm.notes,
        receipt: editReceipt,
      });
      await onRefresh();
      setEditTarget(null);
      onToast(`Updated transaction ${editForm.referenceNo.trim().toUpperCase()}.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update transaction.');
    } finally {
      setBusy(false);
    }
  };

  const openReceipt = async (p: Payment) => {
    setLoadingReceipt(true);
    try {
      const data = await loadPaymentReceipt(p.paymentId);
      if (data) {
        setReceiptModal({ ...data, refNo: p.referenceNo });
      } else {
        onToast('Receipt attachment not found.', 'error');
      }
    } finally {
      setLoadingReceipt(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Financial Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 bg-[#181B1F] border border-[#2A3038] rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-[#2A3038] overflow-hidden">
        <div className="p-4">
          <div className="text-xs text-[#9CA3AF]">Filtered Transactions</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-0.5">{filtered.length}</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#9CA3AF]">Total Collected (View)</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#4ADE80] mt-0.5">
            {formatRM(totalCollected, true)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#9CA3AF]">Total Outstanding Balance</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F87171] mt-0.5">
            {formatRM(totalOutstanding, true)}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ref no, rider, plate, or package..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-[#181B1F] border border-[#2A3038] rounded-md text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#E07A2B] focus:border-[#E07A2B]"
            />
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-[#181B1F] border border-[#2A3038] rounded-md w-fit">
            {(['all', 'Cash', 'Bank Transfer', 'DuitNow'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMethodFilter(m)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  methodFilter === m ? 'bg-[#E07A2B] text-[#111315] font-semibold' : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {m === 'all' ? 'All' : m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportPaymentsExcel(filtered)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportPaymentsPDF(filtered, facilityName)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={openRecord}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Payment
          </button>
        </div>
      </div>

      {/* Payment Ledger */}
      <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#2A3038] bg-[#1F242A]">
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Ref No.</th>
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Date</th>
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Rider / Plate</th>
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Package</th>
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Method</th>
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">Amount Paid</th>
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">Balance After</th>
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] text-center whitespace-nowrap">Receipt</th>
                <th className="py-3 px-3 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232830]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 px-4 text-center text-xs text-[#9CA3AF]">
                    No payment records found.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.paymentId} className="hover:bg-[#1F242A]/60 transition-colors">
                    <td className="py-3 px-3 text-xs font-mono font-medium text-[#E07A2B] whitespace-nowrap">
                      {p.referenceNo}
                    </td>
                    <td className="py-3 px-3 text-xs tabular-nums text-[#9CA3AF] whitespace-nowrap">
                      {formatDateShort(p.paymentDate)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="text-xs font-medium text-[#F3F4F6]">{p.customerName}</div>
                      <span className="plate-tag inline-block mt-1 px-1.5 py-0.5 rounded text-[11px] font-semibold">
                        {p.registrationNumber}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#D1D5DB] whitespace-nowrap">{p.packageLabel}</td>
                    <td className="py-3 px-3 text-xs text-[#9CA3AF] whitespace-nowrap">{p.paymentMethod}</td>
                    <td className="py-3 px-3 text-xs font-mono font-semibold tabular-nums text-[#4ADE80] text-right whitespace-nowrap">
                      {formatRM(p.amountPaid, true)}
                    </td>
                    <td className="py-3 px-3 text-xs font-mono tabular-nums text-right whitespace-nowrap">
                      <span className={p.outstandingAfter > 0 ? 'text-[#F87171]' : 'text-[#6B7280]'}>
                        {formatRM(p.outstandingAfter, true)}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {p.hasReceipt ? (
                        <button
                          type="button"
                          disabled={loadingReceipt}
                          onClick={() => openReceipt(p)}
                          title="View receipt"
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#E07A2B] hover:text-[#F08C3E]"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          View
                        </button>
                      ) : (
                        <span className="text-xs text-[#6B7280]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#D1D5DB] hover:text-[#E07A2B] transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-[#2A3038] bg-[#1F242A]/60 text-xs text-[#9CA3AF]">
          Admins can edit transaction details; linked subscription balances recalculate automatically.
        </div>
      </div>

      {/* Record Payment Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Payment"
        subtitle="Settles full or partial balance and updates the subscription automatically."
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Subscription</label>
            <select
              required
              value={form.subscriptionId}
              onChange={(e) => {
                const sub = subscriptions.find((s) => s.subId === e.target.value);
                setForm({
                  ...form,
                  subscriptionId: e.target.value,
                  amountPaid: sub
                    ? String(sub.outstandingBalance > 0 ? sub.outstandingBalance : sub.feeAmount)
                    : '',
                });
              }}
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
            >
              {subscriptions.map((s) => (
                <option key={s.subId} value={s.subId}>
                  {s.registrationNumber} — {s.customerName} ({formatRM(s.outstandingBalance)} due)
                </option>
              ))}
            </select>
          </div>

          {selectedSub && (
            <div className="p-3 rounded-md bg-[#111315] border border-[#2A3038] flex items-center justify-between text-xs">
              <span className="text-[#9CA3AF]">{selectedSub.packageLabel}</span>
              <span className="font-mono tabular-nums text-[#F3F4F6]">
                Outstanding: <strong className="text-[#E07A2B]">{formatRM(selectedSub.outstandingBalance, true)}</strong>
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Reference Number</label>
              <input
                type="text"
                required
                maxLength={40}
                value={form.referenceNo}
                onChange={(e) => setForm({ ...form, referenceNo: e.target.value.toUpperCase() })}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Payment Date</label>
              <input
                type="date"
                required
                value={form.paymentDate}
                onChange={(e) => setForm({ ...form, paymentDate: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Amount Paid (RM)</label>
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={form.amountPaid}
                onChange={(e) => setForm({ ...form, amountPaid: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Method</label>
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
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Notes</label>
            <input
              type="text"
              maxLength={300}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional bank reference or remarks"
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
              Upload Receipt (image or PDF &le; 200 KB)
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
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
            >
              {busy ? 'Recording...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Transaction Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`Edit Transaction · ${editTarget?.referenceNo || ''}`}
        subtitle={
          editTarget
            ? `${editTarget.customerName} · ${editTarget.registrationNumber} · ${editTarget.packageLabel}`
            : ''
        }
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          {editError && (
            <div className="p-3 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
              {editError}
            </div>
          )}

          {editLinkedSub && editPreview && (
            <div className="p-3 rounded-md bg-[#111315] border border-[#2A3038] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#9CA3AF]">
                Plan fee: <strong className="font-mono text-[#F3F4F6]">{formatRM(editLinkedSub.feeAmount, true)}</strong>
              </span>
              <span className="font-mono tabular-nums text-[#F3F4F6]">
                New balance:{' '}
                <strong className={editPreview.balance > 0 ? 'text-[#F87171]' : 'text-[#4ADE80]'}>
                  {formatRM(editPreview.balance, true)}
                </strong>
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Reference Number</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={40}
                value={editForm.referenceNo}
                onChange={(e) => setEditForm({ ...editForm, referenceNo: e.target.value.toUpperCase() })}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Payment Date</label>
              <input
                type="date"
                required
                value={editForm.paymentDate}
                onChange={(e) => setEditForm({ ...editForm, paymentDate: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Amount Paid (RM)</label>
              <input
                type="number"
                required
                min={0.01}
                step="0.01"
                value={editForm.amountPaid}
                onChange={(e) => setEditForm({ ...editForm, amountPaid: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Method</label>
              <select
                value={editForm.paymentMethod}
                onChange={(e) =>
                  setEditForm({ ...editForm, paymentMethod: e.target.value as PaymentMethod })
                }
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                <option value="DuitNow">DuitNow</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Notes</label>
            <input
              type="text"
              maxLength={300}
              value={editForm.notes}
              onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
              placeholder="Optional bank reference or remarks"
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
              {editTarget?.hasReceipt
                ? `Replace Receipt (current: ${editTarget.receiptFileName || 'attached'})`
                : 'Attach Receipt (image or PDF ≤ 200 KB)'}
            </label>
            <input
              type="file"
              accept="image/*,application/pdf"
              onChange={(e) => handleEditReceiptChange(e.target.files?.[0] || null)}
              className="block w-full text-xs text-[#9CA3AF] file:mr-3 file:py-2 file:px-3 file:rounded-md file:border file:border-[#353C45] file:text-xs file:font-medium file:bg-[#1F242A] file:text-[#F3F4F6] hover:file:bg-[#2A3038]"
            />
            {editReceipt && (
              <p className="text-[11px] text-[#4ADE80] mt-1">New file ready: {editReceipt.fileName}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#2A3038]">
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmDeleteOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F87171] bg-[#2C1618]/60 border border-[#7F1D1D]/70 rounded-md hover:bg-[#3A1B1E] hover:text-[#FCA5A5] transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Transaction
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteOpen(false);
                  setEditTarget(null);
                }}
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
      </Modal>

      {/* Confirm Delete Transaction Pop-up */}
      <Modal
        open={confirmDeleteOpen && Boolean(editTarget)}
        onClose={() => {
          if (!busy) setConfirmDeleteOpen(false);
        }}
        title="Confirm Deletion"
        subtitle="This action permanently removes the payment record."
        maxWidth="max-w-md"
      >
        {editTarget && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
              <p className="leading-relaxed">
                Are you sure you want to delete{' '}
                <strong className="font-mono text-[#FEE2E2]">{editTarget.referenceNo}</strong>?
                {editTarget.hasReceipt ? ' Its attached receipt file will also be removed.' : ''}
              </p>
            </div>

            <div className="p-3.5 rounded-md bg-[#111315] border border-[#2A3038] space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9CA3AF]">Rider</span>
                <span className="font-medium text-[#F3F4F6] text-right">{editTarget.customerName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9CA3AF]">Plate / Plan</span>
                <span className="font-mono text-[#D1D5DB] text-right">
                  {editTarget.registrationNumber} · {editTarget.packageLabel}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#9CA3AF]">Date &amp; Method</span>
                <span className="text-[#D1D5DB] text-right">
                  {formatDateShort(editTarget.paymentDate)} · {editTarget.paymentMethod}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#2A3038]">
                <span className="text-[#9CA3AF]">Amount to Remove</span>
                <span className="font-mono font-semibold text-[#F87171]">
                  {formatRM(editTarget.amountPaid, true)}
                </span>
              </div>
              {editLinkedSub && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#9CA3AF]">Updated Plan Balance</span>
                  <span className="font-mono font-semibold text-[#E07A2B]">
                    {formatRM(
                      Math.max(
                        0,
                        editLinkedSub.feeAmount -
                          Math.min(
                            editLinkedSub.feeAmount,
                            payments
                              .filter(
                                (p) =>
                                  p.subscriptionId === editLinkedSub.subId &&
                                  p.paymentId !== editTarget.paymentId,
                              )
                              .reduce((acc, p) => acc + p.amountPaid, 0),
                          ),
                      ),
                      true,
                    )}
                  </span>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#DC2626] rounded-md hover:bg-[#EF4444] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {busy ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Receipt Preview Modal */}
      <Modal
        open={Boolean(receiptModal)}
        onClose={() => setReceiptModal(null)}
        title={`Receipt · ${receiptModal?.refNo || ''}`}
        subtitle={receiptModal?.fileName}
        maxWidth="max-w-xl"
      >
        {receiptModal && (
          <div className="space-y-4">
            {receiptModal.mimeType === 'application/pdf' ? (
              <iframe
                src={receiptModal.dataUrl}
                title={receiptModal.fileName}
                className="w-full h-96 border border-[#2A3038] rounded-md bg-white"
              />
            ) : (
              <img
                src={receiptModal.dataUrl}
                alt={`Payment receipt ${receiptModal.refNo}`}
                className="w-full max-h-[60vh] object-contain rounded-md border border-[#2A3038] bg-[#111315]"
              />
            )}
            <div className="flex justify-end">
              <a
                href={receiptModal.dataUrl}
                download={receiptModal.fileName}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
              >
                <Download className="w-3.5 h-3.5" />
                Download File
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

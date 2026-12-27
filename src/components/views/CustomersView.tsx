import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Plus, Search, Pencil, Trash2, Eye } from 'lucide-react';
import type { Customer, Motorcycle, Subscription } from '../../types/storage';
import { FIELD_LIMITS } from '../../types/storage';
import { generateNextCustomerId, formatDateShort, formatFriendlyError, formatRM } from '../../lib/utils';
import { exportCustomersExcel, exportCustomersPDF } from '../../lib/exportUtils';
import { removeCustomer, saveCustomer } from '../../lib/storageService';
import { Modal } from '../Modal';

interface CustomersViewProps {
  customers: Customer[];
  motorcycles: Motorcycle[];
  subscriptions: Subscription[];
  facilityName: string;
  uid: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
  openCreateSignal?: number;
}

const emptyForm = (nextId: string) => ({
  customerId: nextId,
  fullName: '',
  icPassport: '',
  contactNumber: '',
  email: '',
  emergencyContact: '',
  homeAddress: '',
});

export function CustomersView({
  customers,
  motorcycles,
  subscriptions,
  facilityName,
  uid,
  onRefresh,
  onToast,
  openCreateSignal,
}: CustomersViewProps) {
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [viewingCustomer, setViewingCustomer] = useState<Customer | null>(null);
  const [form, setForm] = useState(() => emptyForm(generateNextCustomerId(customers)));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  React.useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) {
      openAdd();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateSignal]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) => {
      const linkedPlates = motorcycles
        .filter((m) => m.customerId === c.customerId)
        .map((m) => m.registrationNumber.toLowerCase())
        .join(' ');
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.customerId.toLowerCase().includes(q) ||
        c.contactNumber.toLowerCase().includes(q) ||
        c.icPassport.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        linkedPlates.includes(q)
      );
    });
  }, [customers, motorcycles, query]);

  const openAdd = () => {
    setEditingCustomer(null);
    setForm(emptyForm(generateNextCustomerId(customers)));
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditingCustomer(c);
    setForm({
      customerId: c.customerId,
      fullName: c.fullName,
      icPassport: c.icPassport,
      contactNumber: c.contactNumber,
      email: c.email,
      emergencyContact: c.emergencyContact,
      homeAddress: c.homeAddress,
    });
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fullName.trim() || !form.icPassport.trim() || !form.contactNumber.trim()) {
      setFormError('Full name, IC/Passport, and contact number are required.');
      return;
    }
    if (!form.emergencyContact.trim() || !form.homeAddress.trim()) {
      setFormError('Emergency contact and home address are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const savedId = await saveCustomer(form, !editingCustomer, uid);
      await onRefresh();
      setModalOpen(false);
      onToast(editingCustomer ? 'Rider profile updated.' : `Rider ${savedId} registered.`);
    } catch (err) {
      setFormError(formatFriendlyError(err, 'Unable to save customer.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    const linked = motorcycles.filter((m) => m.customerId === c.customerId).length;
    if (linked > 0) {
      onToast(`Cannot delete ${c.fullName}: ${linked} motorcycle(s) still linked.`, 'error');
      return;
    }
    await removeCustomer(c.customerId);
    await onRefresh();
    onToast(`Removed ${c.fullName}.`);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search rider name, ID, phone, IC, or plate..."
            className="w-full h-10 pl-9 pr-3 text-sm bg-[#181B1F] border border-[#2A3038] rounded-md text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#E07A2B] focus:border-[#E07A2B]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportCustomersExcel(filtered)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A] whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportCustomersPDF(filtered, facilityName)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A] whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Register Rider
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#2A3038] bg-[#1F242A]">
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Customer ID</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Full Name</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">IC / Passport</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Contact</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Motorcycles</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Emergency Contact</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232830]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 px-4 text-center">
                    <p className="text-sm font-medium text-[#F3F4F6] mb-1">
                      {customers.length === 0 ? 'No riders registered yet' : 'No matching riders found'}
                    </p>
                    <p className="text-xs text-[#9CA3AF] mb-4">
                      {customers.length === 0
                        ? 'Register your first rider to link motorcycles, bays, and storage plans.'
                        : 'Try searching a different name, ID, phone number, or motorcycle plate.'}
                    </p>
                    {customers.length === 0 && (
                      <button
                        type="button"
                        onClick={openAdd}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Register First Rider
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const bikes = motorcycles.filter((m) => m.customerId === c.customerId);
                  return (
                    <tr key={c.customerId} className="hover:bg-[#1F242A]/60 transition-colors">
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#E07A2B] whitespace-nowrap">
                        {c.customerId}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-sm font-medium text-[#F3F4F6] whitespace-nowrap">{c.fullName}</div>
                        <div className="text-xs text-[#6B7280] truncate max-w-[220px]">{c.email || 'No email'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#9CA3AF] whitespace-nowrap">
                        {c.icPassport}
                      </td>
                      <td className="py-3 px-4 text-xs font-mono tabular-nums text-[#D1D5DB] whitespace-nowrap">
                        {c.contactNumber}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#D1D5DB] whitespace-nowrap">
                        {bikes.length === 0 ? (
                          <span className="text-[#6B7280]">None linked</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {bikes.map((b) => (
                              <span key={b.plateKey} className="plate-tag px-1.5 py-0.5 rounded text-[11px] font-semibold">
                                {b.registrationNumber}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#9CA3AF] max-w-[200px] truncate">
                        {c.emergencyContact}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingCustomer(c)}
                            aria-label="View rider details"
                            className="p-1.5 rounded text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#2A3038]"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            aria-label="Edit rider"
                            className="p-1.5 rounded text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#2A3038]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(c)}
                            aria-label="Delete rider"
                            className="p-1.5 rounded text-[#9CA3AF] hover:text-[#F87171] hover:bg-[#2C1618]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 border-t border-[#2A3038] bg-[#1F242A]/60 text-xs text-[#9CA3AF] tabular-nums">
          Showing {filtered.length} of {customers.length} riders
        </div>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingCustomer ? `Edit Rider · ${editingCustomer.customerId}` : 'Register New Rider'}
        subtitle="Customer ID is auto-generated and permanently linked to bikes and invoices."
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5] break-words whitespace-normal">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Customer ID</label>
              <input
                type="text"
                readOnly
                value={form.customerId}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#2A3038] rounded-md text-[#9CA3AF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Full Name <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.fullName}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="e.g. Ahmad Faizal bin Rahman"
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:outline-none focus:border-[#E07A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                IC / Passport Number <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.icPassport}
                value={form.icPassport}
                onChange={(e) => setForm({ ...form, icPassport: e.target.value })}
                placeholder="e.g. 880412-10-5431"
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:outline-none focus:border-[#E07A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Contact Number <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.contactNumber}
                value={form.contactNumber}
                onChange={(e) => setForm({ ...form, contactNumber: e.target.value })}
                placeholder="+60 12-345 6789"
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:outline-none focus:border-[#E07A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Email Address</label>
              <input
                type="email"
                maxLength={FIELD_LIMITS.email}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="rider@example.com"
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:outline-none focus:border-[#E07A2B]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Emergency Contact <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.emergencyContact}
                value={form.emergencyContact}
                onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })}
                placeholder="Name & phone number"
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:outline-none focus:border-[#E07A2B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
              Home Address <span className="text-[#F87171]">*</span>
            </label>
            <textarea
              required
              rows={2}
              maxLength={FIELD_LIMITS.homeAddress}
              value={form.homeAddress}
              onChange={(e) => setForm({ ...form, homeAddress: e.target.value })}
              placeholder="Street, postcode, city, state"
              className="w-full px-3 py-2 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:outline-none focus:border-[#E07A2B]"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#2A3038]">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md hover:bg-[#2A3038]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingCustomer ? 'Save Changes' : 'Register Rider'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Rider Detail Modal */}
      <Modal
        open={Boolean(viewingCustomer)}
        onClose={() => setViewingCustomer(null)}
        title={viewingCustomer?.fullName || 'Rider Profile'}
        subtitle={viewingCustomer ? `${viewingCustomer.customerId} · ${viewingCustomer.icPassport}` : ''}
      >
        {viewingCustomer && (
          <div className="space-y-6">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-[#9CA3AF]">Contact Number</dt>
                <dd className="font-mono text-[#F3F4F6] mt-0.5">{viewingCustomer.contactNumber}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3AF]">Email Address</dt>
                <dd className="text-[#F3F4F6] mt-0.5">{viewingCustomer.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3AF]">Emergency Contact</dt>
                <dd className="text-[#F3F4F6] mt-0.5">{viewingCustomer.emergencyContact}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3AF]">Home Address</dt>
                <dd className="text-[#F3F4F6] mt-0.5">{viewingCustomer.homeAddress}</dd>
              </div>
            </dl>

            <div className="pt-4 border-t border-[#2A3038]">
              <h3 className="text-xs font-semibold text-[#9CA3AF] mb-3">Registered Motorcycles</h3>
              {motorcycles.filter((m) => m.customerId === viewingCustomer.customerId).length === 0 ? (
                <p className="text-xs text-[#6B7280]">No motorcycles registered under this rider.</p>
              ) : (
                <div className="divide-y divide-[#232830] border border-[#2A3038] rounded-md bg-[#111315]">
                  {motorcycles
                    .filter((m) => m.customerId === viewingCustomer.customerId)
                    .map((m) => (
                      <div key={m.plateKey} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="plate-tag px-1.5 py-0.5 rounded font-semibold">{m.registrationNumber}</span>
                          <span className="text-[#D1D5DB]">
                            {m.brand} {m.model} ({m.engineCc} cc)
                          </span>
                        </div>
                        <span className={m.status === 'stored' ? 'text-[#4ADE80] font-medium' : 'text-[#9CA3AF]'}>
                          {m.status === 'stored' ? 'In Garage' : 'Checked Out'}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-[#2A3038]">
              <h3 className="text-xs font-semibold text-[#9CA3AF] mb-3">Subscriptions</h3>
              {subscriptions.filter((s) => s.customerId === viewingCustomer.customerId).length === 0 ? (
                <p className="text-xs text-[#6B7280]">No storage subscriptions yet.</p>
              ) : (
                <div className="divide-y divide-[#232830] border border-[#2A3038] rounded-md bg-[#111315]">
                  {subscriptions
                    .filter((s) => s.customerId === viewingCustomer.customerId)
                    .map((s) => (
                      <div key={s.subId} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                        <div>
                          <span className="font-mono font-medium text-[#F3F4F6]">{s.registrationNumber}</span>
                          <span className="text-[#6B7280] mx-1.5">·</span>
                          <span className="text-[#D1D5DB]">{s.packageLabel}</span>
                          <span className="text-[#6B7280] mx-1.5">·</span>
                          <span className="text-[#9CA3AF] tabular-nums">Exp {formatDateShort(s.expiryDate)}</span>
                        </div>
                        <span className="font-mono tabular-nums text-[#E07A2B]">
                          {formatRM(s.amountPaid)} / {formatRM(s.feeAmount)}
                        </span>
                      </div>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

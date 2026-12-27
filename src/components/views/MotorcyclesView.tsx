import React, { useMemo, useState } from 'react';
import {
  Camera,
  Download,
  Eye,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  FIELD_LIMITS,
  type Customer,
  type Motorcycle,
  type PhotoSlot,
  type StorageBay,
} from '../../types/storage';
import {
  compressImageToDataUrl,
  formatDateTimeShort,
  normalizePlate,
  nowDateTimeLocal,
} from '../../lib/utils';
import {
  loadMotorcyclePhotoUrl,
  removeMotorcycle,
  saveMotorcycleWithPhotos,
} from '../../lib/storageService';
import { exportMotorcyclesExcel, exportMotorcyclesPDF } from '../../lib/exportUtils';
import { Modal } from '../Modal';
import { ImageWithFallback } from '../ImageWithFallback';

interface MotorcyclesViewProps {
  motorcycles: Motorcycle[];
  customers: Customer[];
  storageBays: StorageBay[];
  facilityName: string;
  uid: string;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
  openCreateSignal?: number;
}

const SLOTS: { key: PhotoSlot; label: string }[] = [
  { key: 'front', label: 'Front View' },
  { key: 'rear', label: 'Rear View' },
  { key: 'side', label: 'Side Profile' },
];

export function MotorcyclesView({
  motorcycles,
  customers,
  storageBays,
  facilityName,
  uid,
  onRefresh,
  onToast,
  openCreateSignal,
}: MotorcyclesViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'stored' | 'checked_out'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Motorcycle | null>(null);
  const [viewing, setViewing] = useState<Motorcycle | null>(null);
  const [viewPhotos, setViewPhotos] = useState<Record<PhotoSlot, string>>({
    front: '',
    rear: '',
    side: '',
  });
  const [loadingPhotos, setLoadingPhotos] = useState(false);

  const [form, setForm] = useState({
    registrationNumber: '',
    customerId: customers[0]?.customerId || '',
    brand: '',
    model: '',
    engineCc: '250',
    colour: '',
    chassisNumber: '',
    conditionNotes: '',
    checkInAt: nowDateTimeLocal(),
    status: 'stored' as 'stored' | 'checked_out',
    frontPhotoRef: '',
    rearPhotoRef: '',
    sidePhotoRef: '',
  });
  const [photoPreviews, setPhotoPreviews] = useState<Partial<Record<PhotoSlot, string>>>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  React.useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) {
      openAdd();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreateSignal]);

  const bayByPlate = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of storageBays) {
      if (b.plateKey && b.status === 'occupied') map.set(b.plateKey, b.bayCode);
    }
    return map;
  }, [storageBays]);

  const duplicateDetected = useMemo(() => {
    if (editing) return false;
    const key = normalizePlate(form.registrationNumber);
    if (key.length < 2) return false;
    return motorcycles.some((m) => m.plateKey === key);
  }, [editing, form.registrationNumber, motorcycles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return motorcycles.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.registrationNumber.toLowerCase().includes(q) ||
        m.plateKey.toLowerCase().includes(q) ||
        m.brand.toLowerCase().includes(q) ||
        m.model.toLowerCase().includes(q) ||
        m.customerName.toLowerCase().includes(q) ||
        m.chassisNumber.toLowerCase().includes(q)
      );
    });
  }, [motorcycles, query, statusFilter]);

  const openAdd = () => {
    if (customers.length === 0) {
      onToast('Register a rider first before adding a motorcycle.', 'error');
      return;
    }
    setEditing(null);
    setForm({
      registrationNumber: '',
      customerId: customers[0]?.customerId || '',
      brand: '',
      model: '',
      engineCc: '250',
      colour: '',
      chassisNumber: '',
      conditionNotes: '',
      checkInAt: nowDateTimeLocal(),
      status: 'stored',
      frontPhotoRef: '',
      rearPhotoRef: '',
      sidePhotoRef: '',
    });
    setPhotoPreviews({});
    setFormError('');
    setModalOpen(true);
  };

  const openEdit = async (m: Motorcycle) => {
    setEditing(m);
    setForm({
      registrationNumber: m.registrationNumber,
      customerId: m.customerId,
      brand: m.brand,
      model: m.model,
      engineCc: String(m.engineCc),
      colour: m.colour,
      chassisNumber: m.chassisNumber,
      conditionNotes: m.conditionNotes,
      checkInAt: m.checkInAt.slice(0, 16) || nowDateTimeLocal(),
      status: m.status,
      frontPhotoRef: m.frontPhotoRef,
      rearPhotoRef: m.rearPhotoRef,
      sidePhotoRef: m.sidePhotoRef,
    });
    setPhotoPreviews({});
    setFormError('');
    setModalOpen(true);
    const [front, rear, side] = await Promise.all([
      loadMotorcyclePhotoUrl(m.frontPhotoRef),
      loadMotorcyclePhotoUrl(m.rearPhotoRef),
      loadMotorcyclePhotoUrl(m.sidePhotoRef),
    ]);
    setPhotoPreviews({
      front: front || undefined,
      rear: rear || undefined,
      side: side || undefined,
    });
  };

  const openInspect = async (m: Motorcycle) => {
    setViewing(m);
    setLoadingPhotos(true);
    setViewPhotos({ front: '', rear: '', side: '' });
    try {
      const [front, rear, side] = await Promise.all([
        loadMotorcyclePhotoUrl(m.frontPhotoRef),
        loadMotorcyclePhotoUrl(m.rearPhotoRef),
        loadMotorcyclePhotoUrl(m.sidePhotoRef),
      ]);
      setViewPhotos({ front: front || '', rear: rear || '', side: side || '' });
    } finally {
      setLoadingPhotos(false);
    }
  };

  const handlePhotoUpload = async (slot: PhotoSlot, file: File | null) => {
    if (!file) return;
    try {
      const { dataUrl } = await compressImageToDataUrl(file, 900, 0.72);
      setPhotoPreviews((prev) => ({ ...prev, [slot]: dataUrl }));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process photo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing && duplicateDetected) {
      setFormError(
        `Registration number "${form.registrationNumber.toUpperCase()}" is already registered. Duplicate plates are not allowed.`,
      );
      return;
    }
    const cust = customers.find((c) => c.customerId === form.customerId);
    if (!cust) {
      setFormError('Please select a valid rider.');
      return;
    }
    if (!form.registrationNumber.trim() || !form.brand.trim() || !form.model.trim() || !form.chassisNumber.trim()) {
      setFormError('Plate number, brand, model, and chassis number are required.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const newPhotosToUpload: Partial<Record<PhotoSlot, string>> = {};
      for (const s of ['front', 'rear', 'side'] as PhotoSlot[]) {
        if (photoPreviews[s]?.startsWith('data:')) {
          newPhotosToUpload[s] = photoPreviews[s];
        }
      }
      await saveMotorcycleWithPhotos(
        {
          ...form,
          customerName: cust.fullName,
          engineCc: Number(form.engineCc) || 150,
        },
        newPhotosToUpload,
        !editing,
        uid,
      );
      await onRefresh();
      setModalOpen(false);
      onToast(editing ? `Updated ${form.registrationNumber}.` : `Motorcycle ${form.registrationNumber.toUpperCase()} registered.`);
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('DUPLICATE_PLATE:')) {
        const plate = err.message.split(':')[1];
        setFormError(`Duplicate registration number detected: ${plate} already exists in garage.`);
      } else {
        setFormError(err instanceof Error ? err.message : 'Could not save motorcycle.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (m: Motorcycle) => {
    const occupiedBay = bayByPlate.get(m.plateKey);
    if (occupiedBay) {
      onToast(`Release Bay ${occupiedBay} first before deleting ${m.registrationNumber}.`, 'error');
      return;
    }
    await removeMotorcycle(m.plateKey);
    await onRefresh();
    onToast(`Removed motorcycle ${m.registrationNumber}.`);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#6B7280] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search plate, brand, model, rider, or chassis..."
              className="w-full h-10 pl-9 pr-3 text-sm bg-[#181B1F] border border-[#2A3038] rounded-md text-[#F3F4F6] placeholder:text-[#6B7280] focus:outline-none focus:ring-1 focus:ring-[#E07A2B] focus:border-[#E07A2B]"
            />
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-[#181B1F] border border-[#2A3038] rounded-md w-fit">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'stored', label: 'In Garage' },
                { id: 'checked_out', label: 'Checked Out' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === tab.id ? 'bg-[#E07A2B] text-[#111315] font-semibold' : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportMotorcyclesExcel(filtered)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportMotorcyclesPDF(filtered, facilityName)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <Download className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
          >
            <Plus className="w-3.5 h-3.5" />
            Register Motorcycle
          </button>
        </div>
      </div>

      {/* Data Grid */}
      <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#2A3038] bg-[#1F242A]">
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Reg. Number</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Motorcycle</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Rider</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Chassis No.</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Bay</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Check-In</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232830]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 px-4 text-center">
                    <p className="text-sm font-medium text-[#F3F4F6] mb-1">
                      {motorcycles.length === 0 ? 'No motorcycles registered yet' : 'No matching motorcycles'}
                    </p>
                    <p className="text-xs text-[#9CA3AF] mb-4">
                      {motorcycles.length === 0
                        ? 'Log incoming bikes with chassis numbers, arrival condition, and front/rear/side photos.'
                        : 'Adjust your search query or status filter.'}
                    </p>
                    {motorcycles.length === 0 && (
                      <button
                        type="button"
                        onClick={openAdd}
                        className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Register First Motorcycle
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filtered.map((m) => {
                  const bay = bayByPlate.get(m.plateKey);
                  const photoCount = [m.frontPhotoRef, m.rearPhotoRef, m.sidePhotoRef].filter(Boolean).length;
                  return (
                    <tr key={m.plateKey} className="hover:bg-[#1F242A]/60 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="plate-tag inline-block px-2 py-0.5 rounded text-xs font-semibold">
                          {m.registrationNumber}
                        </span>
                        <div className="text-[11px] text-[#6B7280] mt-1">{photoCount}/3 photos</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-sm font-medium text-[#F3F4F6]">
                          {m.brand} {m.model}
                        </div>
                        <div className="text-xs text-[#9CA3AF] tabular-nums">
                          {m.engineCc} cc · {m.colour}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="text-xs text-[#F3F4F6]">{m.customerName}</div>
                        <div className="text-[11px] font-mono text-[#6B7280]">{m.customerId}</div>
                      </td>
                      <td className="py-3 px-4 text-xs font-mono text-[#9CA3AF] whitespace-nowrap">
                        {m.chassisNumber}
                      </td>
                      <td className="py-3 px-4 font-display text-base font-bold tracking-wider text-[#E07A2B] whitespace-nowrap">
                        {bay || <span className="font-sans font-normal text-xs text-[#6B7280]">—</span>}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums text-[#9CA3AF] whitespace-nowrap">
                        {formatDateTimeShort(m.checkInAt)}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span className={m.status === 'stored' ? 'text-[#4ADE80]' : 'text-[#9CA3AF]'}>
                          {m.status === 'stored' ? 'In Garage' : 'Checked Out'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openInspect(m)}
                            aria-label="View motorcycle and photos"
                            className="p-1.5 rounded text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#2A3038]"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            aria-label="Edit motorcycle"
                            className="p-1.5 rounded text-[#9CA3AF] hover:text-[#F3F4F6] hover:bg-[#2A3038]"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(m)}
                            aria-label="Delete motorcycle"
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
          Showing {filtered.length} of {motorcycles.length} motorcycles
        </div>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Bike · ${editing.registrationNumber}` : 'Register Motorcycle'}
        subtitle="Unique plate enforcement prevents duplicate registration numbers."
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-5">
          {formError && (
            <div className="p-3 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Registration Number (Plate) <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                readOnly={Boolean(editing)}
                maxLength={FIELD_LIMITS.plate}
                value={form.registrationNumber}
                onChange={(e) => setForm({ ...form, registrationNumber: e.target.value.toUpperCase() })}
                placeholder="e.g. VAB 1288"
                className={`w-full h-10 px-3 text-sm font-mono border rounded-md focus:outline-none ${
                  editing
                    ? 'bg-[#111315] border-[#2A3038] text-[#9CA3AF]'
                    : duplicateDetected
                    ? 'bg-[#2C1618] border-[#DC2626] text-[#FCA5A5]'
                    : 'bg-[#111315] border-[#353C45] text-[#F3F4F6] focus:border-[#E07A2B]'
                }`}
              />
              {duplicateDetected && (
                <p className="text-[11px] text-[#F87171] mt-1">
                  This plate number is already registered in the garage.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Rider / Owner <span className="text-[#F87171]">*</span>
              </label>
              <select
                required
                value={form.customerId}
                onChange={(e) => setForm({ ...form, customerId: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                {customers.map((c) => (
                  <option key={c.customerId} value={c.customerId}>
                    {c.fullName} ({c.customerId})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Brand <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.brand}
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                placeholder="e.g. BMW, Yamaha, Honda"
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:border-[#E07A2B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Model <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.model}
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                placeholder="e.g. R1250GS Adventure"
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:border-[#E07A2B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Engine Capacity (CC) <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="number"
                required
                min={25}
                max={4000}
                value={form.engineCc}
                onChange={(e) => setForm({ ...form, engineCc: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Colour <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.colour}
                value={form.colour}
                onChange={(e) => setForm({ ...form, colour: e.target.value })}
                placeholder="e.g. Matte Black"
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:border-[#E07A2B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Chassis Number <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={FIELD_LIMITS.chassisNumber}
                value={form.chassisNumber}
                onChange={(e) => setForm({ ...form, chassisNumber: e.target.value.toUpperCase() })}
                placeholder="VIN / Frame Number"
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:border-[#E07A2B] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                Check-In Date &amp; Time <span className="text-[#F87171]">*</span>
              </label>
              <input
                type="datetime-local"
                required
                value={form.checkInAt}
                onChange={(e) => setForm({ ...form, checkInAt: e.target.value })}
                className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
              />
            </div>

            {editing && (
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                  Garage Status
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      status: e.target.value as 'stored' | 'checked_out',
                    })
                  }
                  className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
                >
                  <option value="stored">In Garage</option>
                  <option value="checked_out">Checked Out</option>
                </select>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
              Condition Upon Arrival
            </label>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.conditionNotes}
              value={form.conditionNotes}
              onChange={(e) => setForm({ ...form, conditionNotes: e.target.value })}
              placeholder="Document scratches, exhaust, accessories, key fob count, or battery notes..."
              className="w-full px-3 py-2 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md focus:border-[#E07A2B] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-[#D1D5DB]">
                Inspection Photos (Front, Rear &amp; Side)
              </label>
              <span className="text-[11px] text-[#6B7280]">Auto-compressed JPEG for cloud storage</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SLOTS.map(({ key, label }) => {
                const preview = photoPreviews[key];
                return (
                  <label
                    key={key}
                    className="group relative flex flex-col items-center justify-center aspect-[4/3] rounded-md border border-dashed border-[#353C45] bg-[#111315] hover:border-[#E07A2B] overflow-hidden cursor-pointer transition-colors"
                  >
                    {preview ? (
                      <>
                        <img src={preview} alt={label} className="w-full h-full object-cover" />
                        <div className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[#F3F4F6] text-xs font-medium">
                          Replace {label}
                        </div>
                      </>
                    ) : (
                      <div className="text-center p-3">
                        <Camera className="w-5 h-5 text-[#E07A2B] mx-auto mb-1.5" />
                        <span className="text-xs font-medium text-[#D1D5DB] block">{label}</span>
                        <span className="text-[11px] text-[#6B7280]">Click to upload</span>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => handlePhotoUpload(key, e.target.files?.[0] || null)}
                    />
                  </label>
                );
              })}
            </div>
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
              disabled={saving || duplicateDetected}
              className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Motorcycle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Inspect Modal */}
      <Modal
        open={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={viewing ? `${viewing.registrationNumber} · ${viewing.brand} ${viewing.model}` : 'Motorcycle Details'}
        subtitle={viewing ? `Rider: ${viewing.customerName} (${viewing.customerId})` : ''}
        maxWidth="max-w-3xl"
      >
        {viewing && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SLOTS.map(({ key, label }) => (
                <div key={key} className="space-y-1.5">
                  <div className="aspect-[4/3] rounded-md overflow-hidden border border-[#2A3038] bg-[#111315]">
                    {loadingPhotos ? (
                      <div className="w-full h-full animate-pulse bg-[#232830]" />
                    ) : (
                      <ImageWithFallback
                        src={viewPhotos[key]}
                        alt={`${viewing.registrationNumber} ${label}`}
                        className="w-full h-full object-cover"
                        fallbackLabel={`No ${label.toLowerCase()}`}
                      />
                    )}
                  </div>
                  <p className="text-[11px] font-medium text-[#9CA3AF]">{label}</p>
                </div>
              ))}
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-[#2A3038] text-sm">
              <div>
                <dt className="text-xs text-[#9CA3AF]">Engine Capacity</dt>
                <dd className="font-mono text-[#F3F4F6] mt-0.5 tabular-nums">{viewing.engineCc} cc</dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3AF]">Colour</dt>
                <dd className="text-[#F3F4F6] mt-0.5">{viewing.colour}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3AF]">Assigned Bay</dt>
                <dd className="font-display text-lg font-bold text-[#E07A2B] mt-0.5">
                  {bayByPlate.get(viewing.plateKey) || 'Unassigned'}
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-2">
                <dt className="text-xs text-[#9CA3AF]">Chassis Number</dt>
                <dd className="font-mono text-[#F3F4F6] mt-0.5 break-all">{viewing.chassisNumber}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#9CA3AF]">Check-In</dt>
                <dd className="font-mono text-xs text-[#F3F4F6] mt-1">{formatDateTimeShort(viewing.checkInAt)}</dd>
              </div>
            </dl>

            <div className="pt-4 border-t border-[#2A3038]">
              <h4 className="text-xs font-medium text-[#9CA3AF] mb-1">Condition Upon Arrival</h4>
              <p className="text-sm text-[#E5E7EB] leading-relaxed">
                {viewing.conditionNotes || 'No arrival condition remarks recorded.'}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  FileSpreadsheet,
  LogOut,
  Pencil,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { BayStatus, Motorcycle, StorageBay } from '../../types/storage';
import {
  addMonthsISO,
  formatDateShort,
  formatDurationLabel,
  todayISO,
} from '../../lib/utils';
import {
  allocateBay,
  createStorageBay,
  deleteStorageBay,
  generateDefaultBays,
  releaseBay,
  updateBayStatus,
  updateStorageBayDetails,
} from '../../lib/storageService';
import { exportBaysExcel } from '../../lib/exportUtils';
import { Modal } from '../Modal';

interface StorageBaysViewProps {
  storageBays: StorageBay[];
  motorcycles: Motorcycle[];
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

export function StorageBaysView({
  storageBays,
  motorcycles,
  onRefresh,
  onToast,
}: StorageBaysViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | BayStatus>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [allocBay, setAllocBay] = useState<StorageBay | null>(null);
  const [addBayOpen, setAddBayOpen] = useState(false);
  const [editBay, setEditBay] = useState<StorageBay | null>(null);
  const [editBayForm, setEditBayForm] = useState({
    zone: '',
    status: 'available' as BayStatus,
    plateKey: '',
    checkInDate: '',
    checkOutDate: '',
  });
  const [confirmDeleteBay, setConfirmDeleteBay] = useState(false);

  const [selectedPlate, setSelectedPlate] = useState('');
  const [checkInDate, setCheckInDate] = useState(todayISO());
  const [checkOutDate, setCheckOutDate] = useState(addMonthsISO(todayISO(), 1));
  const [newBayCode, setNewBayCode] = useState('');
  const [newBayZone, setNewBayZone] = useState('Zone A · Climate Controlled');
  const [busy, setBusy] = useState(false);

  const occupiedPlates = useMemo(() => {
    const s = new Set<string>();
    for (const b of storageBays) {
      if (b.status === 'occupied' && b.plateKey) s.add(b.plateKey);
    }
    return s;
  }, [storageBays]);

  const unallocatedMotorcycles = useMemo(
    () => motorcycles.filter((m) => !occupiedPlates.has(m.plateKey)),
    [motorcycles, occupiedPlates],
  );

  const counts = useMemo(
    () => ({
      total: storageBays.length,
      available: storageBays.filter((b) => b.status === 'available').length,
      occupied: storageBays.filter((b) => b.status === 'occupied').length,
      maintenance: storageBays.filter((b) => b.status === 'maintenance').length,
    }),
    [storageBays],
  );

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return storageBays;
    return storageBays.filter((b) => b.status === statusFilter);
  }, [storageBays, statusFilter]);

  const openAllocate = (bay: StorageBay) => {
    setAllocBay(bay);
    setSelectedPlate(unallocatedMotorcycles[0]?.plateKey || '');
    setCheckInDate(todayISO());
    setCheckOutDate(addMonthsISO(todayISO(), 1));
  };

  const handleAllocate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocBay) return;
    const moto = motorcycles.find((m) => m.plateKey === selectedPlate);
    if (!moto) {
      onToast('Please select a motorcycle to park in this bay.', 'error');
      return;
    }
    setBusy(true);
    try {
      await allocateBay(allocBay, moto, checkInDate, checkOutDate);
      await onRefresh();
      setAllocBay(null);
      onToast(`Assigned ${moto.registrationNumber} to Bay ${allocBay.bayCode}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleRelease = async (bay: StorageBay) => {
    setBusy(true);
    try {
      await releaseBay(bay, true);
      await onRefresh();
      onToast(`Released Bay ${bay.bayCode}. Motorcycle marked checked out.`);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMaintenance = async (bay: StorageBay) => {
    if (bay.status === 'occupied') {
      onToast('Release the parked motorcycle before marking this bay under maintenance.', 'error');
      return;
    }
    const next: BayStatus = bay.status === 'maintenance' ? 'available' : 'maintenance';
    await updateBayStatus(bay.bayCode, next);
    await onRefresh();
    onToast(`Bay ${bay.bayCode} set to ${next}.`);
  };

  const openEditBay = (bay: StorageBay) => {
    setEditBay(bay);
    setConfirmDeleteBay(false);
    setEditBayForm({
      zone: bay.zone,
      status: bay.status,
      plateKey: bay.plateKey || '',
      checkInDate: bay.checkInDate || todayISO(),
      checkOutDate: bay.checkOutDate || addMonthsISO(todayISO(), 1),
    });
  };

  const handleSaveEditBay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBay) return;
    setBusy(true);
    try {
      const assignedMoto =
        editBay.status === 'occupied'
          ? motorcycles.find((m) => m.plateKey === editBayForm.plateKey) || null
          : null;
      await updateStorageBayDetails({
        bay: editBay,
        zone: editBayForm.zone,
        status: editBayForm.status,
        checkInDate: editBayForm.checkInDate,
        checkOutDate: editBayForm.checkOutDate,
        assignedMoto,
      });
      await onRefresh();
      setEditBay(null);
      onToast(`Updated Bay ${editBay.bayCode}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteBay = async () => {
    if (!editBay) return;
    setBusy(true);
    try {
      await deleteStorageBay(editBay.bayCode);
      const code = editBay.bayCode;
      await onRefresh();
      setConfirmDeleteBay(false);
      setEditBay(null);
      onToast(`Deleted Bay ${code}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleAddBay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBayCode.trim()) return;
    setBusy(true);
    try {
      await createStorageBay(newBayCode, newBayZone);
      await onRefresh();
      setAddBayOpen(false);
      setNewBayCode('');
      onToast(`Created Bay ${newBayCode.toUpperCase()}.`);
    } finally {
      setBusy(false);
    }
  };

  const handleInitBays = async () => {
    setBusy(true);
    try {
      await generateDefaultBays(20);
      await onRefresh();
      onToast('Generated 20 storage bays (A-01 to B-10).');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-[#181B1F] border border-[#2A3038] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#2A3038] overflow-hidden">
        <div className="p-4">
          <div className="text-xs text-[#9CA3AF]">Total Pit Bays</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#F3F4F6] mt-0.5">{counts.total}</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#9CA3AF]">Available</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#4ADE80] mt-0.5">{counts.available}</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#9CA3AF]">Occupied</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#60A5FA] mt-0.5">{counts.occupied}</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-[#9CA3AF]">Maintenance</div>
          <div className="font-display text-3xl font-bold tabular-nums text-[#FBBF24] mt-0.5">{counts.maintenance}</div>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-[#181B1F] border border-[#2A3038] rounded-md">
            {(
              [
                { id: 'all', label: 'All Bays' },
                { id: 'available', label: 'Available' },
                { id: 'occupied', label: 'Occupied' },
                { id: 'maintenance', label: 'Maintenance' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-[#E07A2B] text-[#111315] font-semibold'
                    : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-[#181B1F] border border-[#2A3038] rounded-md">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors ${
                viewMode === 'grid' ? 'bg-[#2A3038] text-[#F3F4F6]' : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              Bay Map
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors ${
                viewMode === 'table' ? 'bg-[#2A3038] text-[#F3F4F6]' : 'text-[#9CA3AF] hover:text-[#F3F4F6]'
              }`}
            >
              List View
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportBaysExcel(filtered)}
            className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#D1D5DB] bg-[#181B1F] border border-[#2A3038] rounded-md hover:bg-[#1F242A]"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export
          </button>
          <button
            type="button"
            onClick={() => setAddBayOpen(true)}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Bay
          </button>
        </div>
      </div>

      {/* Bay Map */}
      {storageBays.length === 0 ? (
        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-12 text-center">
          <p className="text-sm font-medium text-[#F3F4F6] mb-1">No storage bays configured</p>
          <p className="text-xs text-[#9CA3AF] mb-5">
            Initialize 20 standard indoor garage bays (Zone A &amp; Zone B) or add bays individually.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={handleInitBays}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            Generate 20 Default Bays
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filtered.map((bay) => {
            const isOccupied = bay.status === 'occupied';
            const isMaint = bay.status === 'maintenance';
            return (
              <div
                key={bay.bayCode}
                className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-4 flex flex-col justify-between gap-4 hover:border-[#4B5563] transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <span className="font-display text-2xl font-bold tracking-wider text-[#F3F4F6] leading-none">
                      {bay.bayCode}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        isOccupied
                          ? 'text-[#60A5FA]'
                          : isMaint
                          ? 'text-[#FBBF24]'
                          : 'text-[#4ADE80]'
                      }`}
                    >
                      {isOccupied ? 'Occupied' : isMaint ? 'Maintenance' : 'Available'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6B7280] truncate">{bay.zone}</p>

                  {isOccupied ? (
                    <div className="mt-3 pt-3 border-t border-[#232830] space-y-1.5">
                      <span className="plate-tag inline-block px-2 py-0.5 rounded text-xs font-semibold">
                        {bay.registrationNumber}
                      </span>
                      <div className="text-xs text-[#D1D5DB] truncate">{bay.customerName}</div>
                      <div className="text-[11px] text-[#6B7280] tabular-nums">
                        In {formatDateShort(bay.checkInDate)} · {formatDurationLabel(bay.checkInDate)}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 pt-3 border-t border-[#232830]">
                      <p className="text-xs text-[#6B7280]">
                        {isMaint ? 'Offline for bay servicing' : 'Open slot ready for parking'}
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-[#232830]">
                  {isOccupied ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleRelease(bay)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-medium text-[#E5E7EB] bg-[#1F242A] border border-[#353C45] rounded hover:bg-[#2A3038] transition-colors"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        Check Out
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditBay(bay)}
                        aria-label={`Edit bay ${bay.bayCode}`}
                        title="Edit bay"
                        className="h-8 w-8 inline-flex items-center justify-center rounded border border-[#2A3038] bg-[#111315] text-[#9CA3AF] hover:text-[#E07A2B] hover:border-[#E07A2B]/60 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isMaint}
                        onClick={() => openAllocate(bay)}
                        className="flex-1 inline-flex items-center justify-center gap-1 h-8 px-2.5 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded hover:bg-[#F08C3E] disabled:opacity-35 transition-colors"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        Assign
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditBay(bay)}
                        aria-label={`Edit bay ${bay.bayCode}`}
                        title="Edit bay"
                        className="h-8 w-8 inline-flex items-center justify-center rounded border border-[#2A3038] bg-[#111315] text-[#9CA3AF] hover:text-[#E07A2B] hover:border-[#E07A2B]/60 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleMaintenance(bay)}
                        aria-label="Toggle maintenance status"
                        title="Toggle maintenance"
                        className="h-8 w-8 inline-flex items-center justify-center rounded border border-[#2A3038] bg-[#111315] text-[#9CA3AF] hover:text-[#FBBF24] hover:border-[#FBBF24]/60 transition-colors"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#2A3038] bg-[#1F242A]">
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Bay</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Zone</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Status</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Motorcycle</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Rider</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Check-In</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Check-Out</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF]">Duration</th>
                  <th className="py-3 px-4 text-xs font-semibold text-[#9CA3AF] text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232830]">
                {filtered.map((bay) => (
                  <tr key={bay.bayCode} className="hover:bg-[#1F242A]/60">
                    <td className="py-3 px-4 font-display text-base font-bold tracking-wider text-[#F3F4F6]">{bay.bayCode}</td>
                    <td className="py-3 px-4 text-xs text-[#9CA3AF] whitespace-nowrap">{bay.zone}</td>
                    <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                      <span
                        className={
                          bay.status === 'occupied'
                            ? 'text-[#60A5FA]'
                            : bay.status === 'maintenance'
                            ? 'text-[#FBBF24]'
                            : 'text-[#4ADE80]'
                        }
                      >
                        {bay.status === 'occupied' ? 'Occupied' : bay.status === 'maintenance' ? 'Maintenance' : 'Available'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      {bay.registrationNumber ? (
                        <span className="plate-tag px-1.5 py-0.5 rounded text-[11px] font-semibold">
                          {bay.registrationNumber}
                        </span>
                      ) : (
                        <span className="text-[#6B7280]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#D1D5DB] whitespace-nowrap">
                      {bay.customerName || '—'}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-[#9CA3AF] whitespace-nowrap">
                      {bay.checkInDate ? formatDateShort(bay.checkInDate) : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-[#9CA3AF] whitespace-nowrap">
                      {bay.checkOutDate ? formatDateShort(bay.checkOutDate) : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-[#9CA3AF] whitespace-nowrap">
                      {bay.checkInDate ? formatDurationLabel(bay.checkInDate) : '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openEditBay(bay)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#D1D5DB] hover:text-[#E07A2B]"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        {bay.status === 'occupied' ? (
                          <button
                            type="button"
                            onClick={() => handleRelease(bay)}
                            className="text-xs font-medium text-[#D1D5DB] hover:text-[#F3F4F6] underline"
                          >
                            Check Out
                          </button>
                        ) : bay.status === 'available' ? (
                          <button
                            type="button"
                            onClick={() => openAllocate(bay)}
                            className="text-xs font-medium text-[#E07A2B] hover:text-[#F08C3E] underline"
                          >
                            Assign
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleMaintenance(bay)}
                            className="text-xs font-medium text-[#FBBF24] underline"
                          >
                            Reopen
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Allocate Modal */}
      <Modal
        open={Boolean(allocBay)}
        onClose={() => setAllocBay(null)}
        title={`Assign Motorcycle · Bay ${allocBay?.bayCode || ''}`}
        subtitle={allocBay?.zone}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleAllocate} className="space-y-4">
          {unallocatedMotorcycles.length === 0 ? (
            <p className="text-sm text-[#9CA3AF]">
              All registered motorcycles are already assigned to bays. Register a new bike first.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Motorcycle</label>
                <select
                  required
                  value={selectedPlate}
                  onChange={(e) => setSelectedPlate(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                >
                  {unallocatedMotorcycles.map((m) => (
                    <option key={m.plateKey} value={m.plateKey}>
                      {m.registrationNumber} — {m.brand} {m.model} ({m.customerName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Check-In Date</label>
                  <input
                    type="date"
                    required
                    value={checkInDate}
                    onChange={(e) => setCheckInDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Scheduled Check-Out</label>
                  <input
                    type="date"
                    required
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                    className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
                <button
                  type="button"
                  onClick={() => setAllocBay(null)}
                  className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
                >
                  {busy ? 'Assigning...' : 'Confirm Allocation'}
                </button>
              </div>
            </>
          )}
        </form>
      </Modal>

      {/* Add Bay Modal */}
      <Modal
        open={addBayOpen}
        onClose={() => setAddBayOpen(false)}
        title="Add Pit Storage Bay"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleAddBay} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Bay Code</label>
            <input
              type="text"
              required
              maxLength={16}
              value={newBayCode}
              onChange={(e) => setNewBayCode(e.target.value.toUpperCase())}
              placeholder="e.g. C-01"
              className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Zone Description</label>
            <input
              type="text"
              required
              maxLength={60}
              value={newBayZone}
              onChange={(e) => setNewBayZone(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
            <button
              type="button"
              onClick={() => setAddBayOpen(false)}
              className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
            >
              Create Bay
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Storage Bay Modal */}
      <Modal
        open={Boolean(editBay)}
        onClose={() => {
          setConfirmDeleteBay(false);
          setEditBay(null);
        }}
        title={`Edit Storage Bay · ${editBay?.bayCode || ''}`}
        subtitle={
          editBay?.status === 'occupied'
            ? `Currently occupied by ${editBay.registrationNumber} (${editBay.customerName})`
            : 'Update zone details, status, or remove this unused bay.'
        }
        maxWidth="max-w-lg"
      >
        {editBay && (
          <form onSubmit={handleSaveEditBay} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Zone Description</label>
              <input
                type="text"
                required
                maxLength={60}
                value={editBayForm.zone}
                onChange={(e) => setEditBayForm({ ...editBayForm, zone: e.target.value })}
                className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              />
            </div>

            {editBay.status === 'occupied' ? (
              <>
                <div>
                  <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                    Parked Motorcycle
                  </label>
                  <select
                    value={editBayForm.plateKey}
                    onChange={(e) => setEditBayForm({ ...editBayForm, plateKey: e.target.value })}
                    className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                  >
                    {motorcycles
                      .filter(
                        (m) => m.plateKey === editBay.plateKey || !occupiedPlates.has(m.plateKey),
                      )
                      .map((m) => (
                        <option key={m.plateKey} value={m.plateKey}>
                          {m.registrationNumber} — {m.brand} {m.model} ({m.customerName})
                        </option>
                      ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                      Check-In Date
                    </label>
                    <input
                      type="date"
                      required
                      value={editBayForm.checkInDate}
                      onChange={(e) =>
                        setEditBayForm({ ...editBayForm, checkInDate: e.target.value })
                      }
                      className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#D1D5DB] mb-1">
                      Scheduled Check-Out
                    </label>
                    <input
                      type="date"
                      required
                      value={editBayForm.checkOutDate}
                      onChange={(e) =>
                        setEditBayForm({ ...editBayForm, checkOutDate: e.target.value })
                      }
                      className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                    />
                  </div>
                </div>
              </>
            ) : (
              <div>
                <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Bay Status</label>
                <select
                  value={editBayForm.status}
                  onChange={(e) =>
                    setEditBayForm({ ...editBayForm, status: e.target.value as BayStatus })
                  }
                  className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
                >
                  <option value="available">Available</option>
                  <option value="maintenance">Maintenance</option>
                </select>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#2A3038]">
              {editBay.status !== 'occupied' ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDeleteBay(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F87171] bg-[#2C1618]/60 border border-[#7F1D1D]/70 rounded-md hover:bg-[#3A1B1E] hover:text-[#FCA5A5]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Bay
                </button>
              ) : (
                <span className="text-[11px] text-[#6B7280]">Check out bike to delete bay</span>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditBay(null)}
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

      {/* Confirm Delete Bay Pop-up */}
      <Modal
        open={confirmDeleteBay && Boolean(editBay)}
        onClose={() => {
          if (!busy) setConfirmDeleteBay(false);
        }}
        title="Confirm Deletion"
        subtitle="Permanently remove this storage bay."
        maxWidth="max-w-md"
      >
        {editBay && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 p-3.5 rounded-md bg-[#2C1618] border border-[#7F1D1D] text-xs text-[#FCA5A5]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F87171]" />
              <p className="leading-relaxed">
                Are you sure you want to delete Bay{' '}
                <strong className="font-mono text-[#FEE2E2]">{editBay.bayCode}</strong> ({editBay.zone})?
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteBay(false)}
                className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConfirmDeleteBay}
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

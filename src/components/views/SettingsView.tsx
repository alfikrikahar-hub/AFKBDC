import React, { useState } from 'react';
import { Database, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import {
  OWNER_ADMIN_EMAIL,
  type AdminUser,
  type FacilitySettings,
} from '../../types/storage';
import {
  addAuthorizedAdmin,
  removeAuthorizedAdmin,
  saveFacilitySettings,
  updateAuthorizedAdmin,
} from '../../lib/storageService';
import { Modal } from '../Modal';

interface SettingsViewProps {
  settings: FacilitySettings;
  admins: AdminUser[];
  currentEmail: string;
  currentUid: string;
  isEmptyData: boolean;
  seeding: boolean;
  onSeedSampleData: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onToast: (msg: string, tone?: 'neutral' | 'error') => void;
}

export function SettingsView({
  settings,
  admins,
  currentEmail,
  currentUid,
  isEmptyData,
  seeding,
  onSeedSampleData,
  onRefresh,
  onToast,
}: SettingsViewProps) {
  const isOwner = currentEmail.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();
  const [form, setForm] = useState<FacilitySettings>(settings);
  const [saving, setSaving] = useState(false);

  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'admin' | 'staff'>('admin');
  const [addingAdmin, setAddingAdmin] = useState(false);

  const [editAdmin, setEditAdmin] = useState<AdminUser | null>(null);
  const [editAdminName, setEditAdminName] = useState('');
  const [editAdminRole, setEditAdminRole] = useState<'admin' | 'staff'>('admin');
  const [savingAdmin, setSavingAdmin] = useState(false);

  React.useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveFacilitySettings(form);
      await onRefresh();
      onToast('Garage settings saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdminUid.trim() || !newAdminEmail.trim() || !newAdminName.trim()) return;
    setAddingAdmin(true);
    try {
      await addAuthorizedAdmin(newAdminUid, newAdminEmail, newAdminName, newAdminRole, currentUid);
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      await onRefresh();
      onToast('Authorized administrator added.');
    } finally {
      setAddingAdmin(false);
    }
  };

  const handleRemoveAdmin = async (uid: string) => {
    await removeAuthorizedAdmin(uid);
    await onRefresh();
    onToast('Administrator access revoked.');
  };

  const openEditAdmin = (admin: AdminUser) => {
    setEditAdmin(admin);
    setEditAdminName(admin.name);
    setEditAdminRole(admin.role === 'staff' ? 'staff' : 'admin');
  };

  const handleSaveEditAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editAdmin || !editAdminName.trim()) return;
    setSavingAdmin(true);
    try {
      await updateAuthorizedAdmin(editAdmin.uid, editAdminName, editAdminRole);
      await onRefresh();
      setEditAdmin(null);
      onToast(`Updated access profile for ${editAdminName.trim()}.`);
    } finally {
      setSavingAdmin(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Garage Details */}
      <form onSubmit={handleSaveSettings} className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-6 space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6]">
            Garage Details &amp; Reminder Rules
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Displayed in the navigation bar, exported PDF reports, and copied renewal reminders.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Company / Garage Name</label>
            <input
              type="text"
              required
              maxLength={100}
              value={form.facilityName}
              onChange={(e) => setForm({ ...form, facilityName: e.target.value })}
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Contact Email</label>
            <input
              type="email"
              maxLength={120}
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Contact Phone</label>
            <input
              type="text"
              maxLength={40}
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              className="w-full h-10 px-3 text-sm font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Currency</label>
            <input
              type="text"
              readOnly
              value="RM (Malaysian Ringgit)"
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#2A3038] rounded-md text-[#9CA3AF]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Garage Address</label>
          <input
            type="text"
            maxLength={200}
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
            className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-[#232830]">
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Standard Alert Window (Days)</label>
            <input
              type="number"
              min={1}
              max={90}
              value={form.reminderDays}
              onChange={(e) => setForm({ ...form, reminderDays: Number(e.target.value) })}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Urgent Alert Window (Days)</label>
            <input
              type="number"
              min={1}
              max={30}
              value={form.urgentReminderDays}
              onChange={(e) => setForm({ ...form, urgentReminderDays: Number(e.target.value) })}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Default Bay Count</label>
            <input
              type="number"
              min={1}
              max={200}
              value={form.defaultBaysCount}
              onChange={(e) => setForm({ ...form, defaultBaysCount: Number(e.target.value) })}
              className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md focus:border-[#E07A2B] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Access Control */}
      <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-6 space-y-5">
        <div>
          <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6]">
            Administrator Access Control
          </h3>
          <p className="text-xs text-[#9CA3AF] mt-0.5">
            Only verified Google accounts listed below can access rider records, bays, and payments.
          </p>
        </div>

        <div className="divide-y divide-[#232830] border border-[#2A3038] rounded-md bg-[#111315]">
          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-[#F3F4F6]">{OWNER_ADMIN_EMAIL}</div>
              <div className="text-[11px] text-[#9CA3AF]">Primary Owner · Full Access</div>
            </div>
            <span className="text-xs font-medium text-[#4ADE80]">Verified</span>
          </div>
          {admins.map((admin) => (
            <div key={admin.uid} className="px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[#F3F4F6]">
                  {admin.name} · <span className="font-normal text-[#9CA3AF]">{admin.email}</span>
                </div>
                <div className="text-[11px] font-mono text-[#6B7280]">
                  UID: {admin.uid} · Role: {admin.role}
                </div>
              </div>
              {isOwner && admin.uid !== currentUid && (
                <div className="inline-flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditAdmin(admin)}
                    className="p-1.5 rounded text-[#9CA3AF] hover:text-[#E07A2B] hover:bg-[#1F242A]"
                    aria-label="Edit admin"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveAdmin(admin.uid)}
                    className="p-1.5 rounded text-[#9CA3AF] hover:text-[#F87171] hover:bg-[#2C1618]"
                    aria-label="Revoke admin"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {isOwner && (
          <form onSubmit={handleAddAdmin} className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2">
            <input
              type="text"
              required
              placeholder="Google Auth UID"
              value={newAdminUid}
              onChange={(e) => setNewAdminUid(e.target.value)}
              className="h-9 px-3 text-xs font-mono bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md"
            />
            <input
              type="email"
              required
              placeholder="Staff email"
              value={newAdminEmail}
              onChange={(e) => setNewAdminEmail(e.target.value)}
              className="h-9 px-3 text-xs bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md"
            />
            <input
              type="text"
              required
              placeholder="Full name"
              value={newAdminName}
              onChange={(e) => setNewAdminName(e.target.value)}
              className="h-9 px-3 text-xs bg-[#111315] border border-[#353C45] text-[#F3F4F6] placeholder:text-[#6B7280] rounded-md"
            />
            <div className="flex gap-2">
              <select
                value={newAdminRole}
                onChange={(e) => setNewAdminRole(e.target.value as 'admin' | 'staff')}
                className="h-9 px-2 text-xs bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
              >
                <option value="admin">Admin</option>
                <option value="staff">Staff</option>
              </select>
              <button
                type="submit"
                disabled={addingAdmin}
                className="flex-1 inline-flex items-center justify-center gap-1 h-9 px-3 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Sample Data Utility (only when empty) */}
      {isEmptyData && (
        <div className="bg-[#181B1F] border border-[#2A3038] rounded-lg p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-semibold tracking-wide text-[#F3F4F6]">
              Sample Dataset
            </h3>
            <p className="text-xs text-[#9CA3AF] mt-0.5">
              Populate 5 Malaysian rider records, 5 bikes, 16 pit bays, plans, and payment history.
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedSampleData}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E] whitespace-nowrap shrink-0"
          >
            <Database className="w-3.5 h-3.5" />
            {seeding ? 'Loading...' : 'Load Sample Data'}
          </button>
        </div>
      )}

      {/* Edit Admin Modal */}
      <Modal
        open={Boolean(editAdmin)}
        onClose={() => setEditAdmin(null)}
        title={`Edit Staff / Admin · ${editAdmin?.email || ''}`}
        subtitle={editAdmin ? `UID: ${editAdmin.uid}` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveEditAdmin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Full Name</label>
            <input
              type="text"
              required
              maxLength={100}
              value={editAdminName}
              onChange={(e) => setEditAdminName(e.target.value)}
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#D1D5DB] mb-1">Role</label>
            <select
              value={editAdminRole}
              onChange={(e) => setEditAdminRole(e.target.value as 'admin' | 'staff')}
              className="w-full h-10 px-3 text-sm bg-[#111315] border border-[#353C45] text-[#F3F4F6] rounded-md"
            >
              <option value="admin">Admin</option>
              <option value="staff">Staff</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[#2A3038]">
            <button
              type="button"
              onClick={() => setEditAdmin(null)}
              className="px-4 py-2 text-xs font-medium text-[#D1D5DB] bg-[#1F242A] border border-[#353C45] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAdmin}
              className="px-4 py-2 text-xs font-semibold text-[#111315] bg-[#E07A2B] rounded-md hover:bg-[#F08C3E]"
            >
              {savingAdmin ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

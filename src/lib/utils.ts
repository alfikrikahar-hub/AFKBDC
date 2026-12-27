import {
  STORAGE_PACKAGES,
  type Customer,
  type PackageType,
  type Payment,
  type PaymentStatus,
  type StoragePackageSpec,
  type Subscription,
} from '../types/storage';

export function formatRM(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `RM ${safe.toLocaleString('en-MY', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  })}`;
}

export function normalizePlate(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatPlateDisplay(raw: string): string {
  return raw.toUpperCase().trim().replace(/\s+/g, ' ');
}

export function getPackageSpec(type: PackageType): StoragePackageSpec {
  return STORAGE_PACKAGES.find((p) => p.type === type) ?? STORAGE_PACKAGES[0];
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nowDateTimeLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

export function addMonthsISO(dateStr: string, months: number): string {
  const base = parseLocalDate(dateStr);
  const targetMonth = base.getMonth() + months;
  const day = base.getDate();
  const result = new Date(base.getFullYear(), targetMonth, 1);
  const maxDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, maxDay));
  const y = result.getFullYear();
  const m = String(result.getMonth() + 1).padStart(2, '0');
  const d = String(result.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(dateStr: string, days: number): string {
  const base = parseLocalDate(dateStr);
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalDate(dateStr: string): Date {
  if (!dateStr) return new Date();
  const datePart = dateStr.slice(0, 10);
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return new Date(dateStr);
  return new Date(y, m - 1, d);
}

export function formatDateShort(dateStr: string): string {
  if (!dateStr) return '—';
  const d = parseLocalDate(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeShort(dateStr: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return formatDateShort(dateStr);
  return d.toLocaleString('en-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function daysUntil(dateStr: string): number {
  const today = parseLocalDate(todayISO());
  const target = parseLocalDate(dateStr);
  const diffMs = target.getTime() - today.getTime();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function calculatePackageDates(startDate: string, packageType: PackageType) {
  const spec = getPackageSpec(packageType);
  const expiryDate = addMonthsISO(startDate, spec.durationMonths);
  const renewalDate = addDaysISO(expiryDate, 1);
  return {
    packageType: spec.type,
    packageLabel: spec.label,
    durationMonths: spec.durationMonths,
    feeAmount: spec.fee,
    startDate,
    expiryDate,
    renewalDate,
  };
}

export function derivePaymentStatus(feeAmount: number, amountPaid: number): PaymentStatus {
  if (amountPaid >= feeAmount && feeAmount > 0) return 'paid';
  if (amountPaid > 0 && amountPaid < feeAmount) return 'partial';
  return 'unpaid';
}

export function generateNextCustomerId(customers: Customer[]): string {
  let maxNum = 0;
  for (const c of customers) {
    const m = /^CUS-(\d+)$/i.exec(c.customerId);
    if (m) {
      maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
  }
  return `CUS-${String(maxNum + 1).padStart(4, '0')}`;
}

export function generateReferenceNo(payments: Payment[], dateStr?: string): string {
  const d = dateStr ? parseLocalDate(dateStr) : new Date();
  const ym = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `PAY-${ym}-`;
  let maxSeq = 0;
  for (const p of payments) {
    if (p.referenceNo.startsWith(prefix)) {
      const n = parseInt(p.referenceNo.slice(prefix.length), 10);
      if (Number.isFinite(n)) maxSeq = Math.max(maxSeq, n);
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

export function generateUniqueId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const ts = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${ts}${rand}`;
}

export function formatDurationLabel(startDate: string, endDate?: string): string {
  if (!startDate) return '—';
  const start = parseLocalDate(startDate);
  const end = endDate ? parseLocalDate(endDate) : parseLocalDate(todayISO());
  const days = Math.max(0, Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
  if (days >= 30) {
    const months = Math.floor(days / 30);
    const rem = days % 30;
    return rem > 0 ? `${months} mo ${rem} d` : `${months} mo`;
  }
  return `${days} day${days === 1 ? '' : 's'}`;
}

export type AlertSeverity = 'expired' | 'expiring_7' | 'expiring_30' | 'overdue' | 'active';

export function classifySubscriptionAlert(
  sub: Subscription,
  reminderDays = 30,
  urgentReminderDays = 7,
): {
  daysRemaining: number;
  isExpired: boolean;
  isExpiring7: boolean;
  isExpiring30: boolean;
  isOverduePayment: boolean;
  primaryStatus: AlertSeverity;
} {
  const daysRemaining = daysUntil(sub.expiryDate);
  const isCompleted = sub.status === 'completed';
  const isExpired = !isCompleted && daysRemaining < 0;
  const isExpiring7 = !isCompleted && daysRemaining >= 0 && daysRemaining <= urgentReminderDays;
  const isExpiring30 = !isCompleted && daysRemaining > urgentReminderDays && daysRemaining <= reminderDays;
  const isOverduePayment = !isCompleted && sub.outstandingBalance > 0;

  let primaryStatus: AlertSeverity = 'active';
  if (isExpired) primaryStatus = 'expired';
  else if (isExpiring7) primaryStatus = 'expiring_7';
  else if (isOverduePayment) primaryStatus = 'overdue';
  else if (isExpiring30) primaryStatus = 'expiring_30';

  return { daysRemaining, isExpired, isExpiring7, isExpiring30, isOverduePayment, primaryStatus };
}

export async function compressImageToDataUrl(
  file: File,
  maxWidth = 900,
  quality = 0.72,
): Promise<{ dataUrl: string; mimeType: string; fileName: string }> {
  // Handle PDF receipts directly if small enough
  if (file.type === 'application/pdf') {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(file);
    });
    if (dataUrl.length > 290000) {
      throw new Error('PDF receipt exceeds 200 KB storage limit. Please upload a screenshot or photo instead.');
    }
    return { dataUrl, mimeType: 'application/pdf', fileName: file.name.slice(0, 120) };
  }

  const bitmapUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unsupported image format.'));
    image.src = bitmapUrl;
  });

  const canvas = document.createElement('canvas');
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxWidth) {
    height = Math.round((height * maxWidth) / width);
    width = maxWidth;
  }
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  ctx.drawImage(img, 0, 0, width, height);

  let currentQuality = quality;
  let dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
  while (dataUrl.length > 260000 && currentQuality > 0.35) {
    currentQuality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
  }
  if (dataUrl.length > 290000) {
    canvas.width = Math.round(width * 0.7);
    canvas.height = Math.round(height * 0.7);
    const ctx2 = canvas.getContext('2d');
    if (ctx2) ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
    dataUrl = canvas.toDataURL('image/jpeg', 0.6);
  }

  return {
    dataUrl,
    mimeType: 'image/jpeg',
    fileName: file.name.slice(0, 120),
  };
}

export function clampStr(val: string, max: number): string {
  return val.trim().slice(0, max);
}

export function formatFriendlyError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  if (!raw) return fallback;
  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as {
        error?: string;
        operationType?: string;
        path?: string | null;
        authInfo?: { email?: string | null; userId?: string | null };
      };
      const inner = parsed.error || '';
      if (
        inner.toLowerCase().includes('missing or insufficient permissions') ||
        inner.toLowerCase().includes('permission-denied')
      ) {
        const who = parsed.authInfo?.email || parsed.authInfo?.userId || 'your account';
        const op = parsed.operationType ? `${parsed.operationType} ` : '';
        const target = parsed.path ? ` (${parsed.path})` : '';
        return `Permission denied while trying to ${op}record${target}. Please check that ${who} is authorized in System Settings, then refresh the page and try again.`;
      }
      return inner || fallback;
    } catch {
      return raw;
    }
  }
  return raw;
}

export function buildRenewalReminderText(
  sub: Subscription,
  facilityName: string,
  daysRemaining: number,
): string {
  const statusPhrase =
    daysRemaining < 0
      ? `expired ${Math.abs(daysRemaining)} day(s) ago on ${formatDateShort(sub.expiryDate)}`
      : daysRemaining === 0
      ? `expires today (${formatDateShort(sub.expiryDate)})`
      : `expires in ${daysRemaining} day(s) on ${formatDateShort(sub.expiryDate)}`;

  const balanceLine =
    sub.outstandingBalance > 0
      ? `\nOutstanding Balance: ${formatRM(sub.outstandingBalance, true)}`
      : '';

  return (
    `Hello ${sub.customerName},\n\n` +
    `This is a renewal reminder from ${facilityName} regarding your motorcycle storage plan.\n\n` +
    `Motorcycle: ${sub.registrationNumber}\n` +
    `Storage Bay: ${sub.bayCode || 'Unassigned'}\n` +
    `Package: ${sub.packageLabel} (${formatRM(sub.feeAmount)})\n` +
    `Status: Your subscription ${statusPhrase}.` +
    balanceLine +
    `\n\nPlease reply to arrange renewal via Cash, Bank Transfer, or DuitNow. Thank you.`
  );
}

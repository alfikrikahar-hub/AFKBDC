import type { Timestamp } from 'firebase/firestore';

export type NavSection =
  | 'dashboard'
  | 'customers'
  | 'motorcycles'
  | 'storage'
  | 'subscriptions'
  | 'payments'
  | 'washes'
  | 'alerts'
  | 'reports'
  | 'settings';

export type PackageType =
  | 'monthly'
  | 'quarterly'
  | 'half_yearly'
  | 'yearly'
  | 'staff_monthly'
  | 'staff_quarterly'
  | 'staff_half_yearly'
  | 'staff_yearly';

export function isStaffPackage(type: PackageType): boolean {
  return type.startsWith('staff_');
}

export type PaymentMethod = 'Cash' | 'Bank Transfer' | 'DuitNow';

export type PaymentStatus = 'paid' | 'partial' | 'unpaid';

export type SubscriptionStatus = 'active' | 'expired' | 'completed';

export type BayStatus = 'available' | 'occupied' | 'maintenance';

export type MotorcycleStatus = 'stored' | 'checked_out';

export type PhotoSlot = 'front' | 'rear' | 'side';

export type WashType = 'Normal Wash';

export const FREE_WASHES_PER_MONTH = 2;

export function getFreeWashAllowance(durationMonths: number): number {
  return Math.max(0, Math.round(durationMonths)) * FREE_WASHES_PER_MONTH;
}

export const COMPANY_NAME = 'AFK Brothers Garage & Coffee';

export interface StoragePackageSpec {
  type: PackageType;
  label: string;
  shortLabel: string;
  tabLabel?: string;
  durationMonths: number;
  fee: number;
  originalFee?: number;
  monthlyEquivalent: number;
  description: string;
  isStaff?: boolean;
}

const BASE_MONTHLY_RATE = 150;
const STAFF_DISCOUNT_MULTIPLIER = 0.5;

export const STORAGE_PACKAGES: StoragePackageSpec[] = [
  {
    type: 'monthly',
    label: 'Monthly',
    shortLabel: '1 Mo',
    durationMonths: 1,
    fee: BASE_MONTHLY_RATE,
    monthlyEquivalent: BASE_MONTHLY_RATE,
    description: 'Flexible short-term indoor bay storage with 24/7 CCTV monitoring.',
  },
  {
    type: 'quarterly',
    label: 'Quarterly (3 Months)',
    shortLabel: '3 Mos',
    durationMonths: 3,
    fee: 550,
    monthlyEquivalent: Math.round(550 / 3),
    description: 'Seasonal storage plan including monthly battery health check.',
  },
  {
    type: 'half_yearly',
    label: 'Half-Yearly (6 Months)',
    shortLabel: '6 Mos',
    durationMonths: 6,
    fee: 800,
    monthlyEquivalent: Math.round(800 / 6),
    description: 'Mid-term value plan with dust cover and tire pressure care.',
  },
  {
    type: 'yearly',
    label: 'Yearly (12 Months)',
    shortLabel: '12 Mos',
    durationMonths: 12,
    fee: 1550,
    monthlyEquivalent: Math.round(1550 / 12),
    description: 'Full-year climate-controlled bay with priority check-out service.',
  },
  {
    type: 'staff_monthly',
    label: 'Staff Discount (50% Off)',
    shortLabel: 'Staff · 1 Mo',
    tabLabel: '1M',
    durationMonths: 1,
    fee: BASE_MONTHLY_RATE * 1 * STAFF_DISCOUNT_MULTIPLIER,
    originalFee: BASE_MONTHLY_RATE * 1,
    monthlyEquivalent: BASE_MONTHLY_RATE * STAFF_DISCOUNT_MULTIPLIER,
    description: '50% off RM 150/month origin rate exclusively for AFK Brothers Garage & Coffee staff.',
    isStaff: true,
  },
  {
    type: 'staff_quarterly',
    label: 'Staff Quarterly (50% Off)',
    shortLabel: 'Staff · 3 Mos',
    tabLabel: '3M',
    durationMonths: 3,
    fee: BASE_MONTHLY_RATE * 3 * STAFF_DISCOUNT_MULTIPLIER,
    originalFee: BASE_MONTHLY_RATE * 3,
    monthlyEquivalent: BASE_MONTHLY_RATE * STAFF_DISCOUNT_MULTIPLIER,
    description: '50% off 3-month origin rate (3 × RM 150) for AFK Brothers Garage & Coffee staff.',
    isStaff: true,
  },
  {
    type: 'staff_half_yearly',
    label: 'Staff Half-Yearly (50% Off)',
    shortLabel: 'Staff · 6 Mos',
    tabLabel: '6M',
    durationMonths: 6,
    fee: BASE_MONTHLY_RATE * 6 * STAFF_DISCOUNT_MULTIPLIER,
    originalFee: BASE_MONTHLY_RATE * 6,
    monthlyEquivalent: BASE_MONTHLY_RATE * STAFF_DISCOUNT_MULTIPLIER,
    description: '50% off 6-month origin rate (6 × RM 150) for AFK Brothers Garage & Coffee staff.',
    isStaff: true,
  },
  {
    type: 'staff_yearly',
    label: 'Staff Yearly (50% Off)',
    shortLabel: 'Staff · 12 Mos',
    tabLabel: '12M',
    durationMonths: 12,
    fee: BASE_MONTHLY_RATE * 12 * STAFF_DISCOUNT_MULTIPLIER,
    originalFee: BASE_MONTHLY_RATE * 12,
    monthlyEquivalent: BASE_MONTHLY_RATE * STAFF_DISCOUNT_MULTIPLIER,
    description: '50% off 12-month origin rate (12 × RM 150) for AFK Brothers Garage & Coffee staff.',
    isStaff: true,
  },
];

export const GENERATED_ASSETS = {
  loginHero: '/src/assets/images/login_facility_hero_1798312983777.jpg',
  sampleFront: '/src/assets/images/moto_sample_front_1798312984958.jpg',
  sampleSide: '/src/assets/images/moto_sample_side_1798312985000.jpg',
  sampleRear: '/src/assets/images/moto_sample_rear_1798312985906.jpg',
} as const;

export interface AdminUser {
  uid: string;
  email: string;
  name: string;
  role: 'super_admin' | 'admin' | 'staff';
  addedBy: string;
  createdAt?: Timestamp;
}

export interface Customer {
  customerId: string;
  fullName: string;
  icPassport: string;
  contactNumber: string;
  email: string;
  emergencyContact: string;
  homeAddress: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Motorcycle {
  plateKey: string;
  registrationNumber: string;
  customerId: string;
  customerName: string;
  brand: string;
  model: string;
  engineCc: number;
  colour: string;
  chassisNumber: string;
  conditionNotes: string;
  checkInAt: string;
  frontPhotoRef: string;
  rearPhotoRef: string;
  sidePhotoRef: string;
  status: MotorcycleStatus;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MotorcyclePhoto {
  id: string;
  plateKey: string;
  slot: PhotoSlot;
  dataUrl: string;
  updatedAt?: Timestamp;
}

export interface StorageBay {
  bayCode: string;
  zone: string;
  status: BayStatus;
  plateKey: string;
  registrationNumber: string;
  customerId: string;
  customerName: string;
  checkInDate: string;
  checkOutDate: string;
  updatedAt?: Timestamp;
}

export interface Subscription {
  subId: string;
  customerId: string;
  customerName: string;
  plateKey: string;
  registrationNumber: string;
  bayCode: string;
  packageType: PackageType;
  packageLabel: string;
  durationMonths: number;
  feeAmount: number;
  startDate: string;
  expiryDate: string;
  renewalDate: string;
  amountPaid: number;
  outstandingBalance: number;
  paymentStatus: PaymentStatus;
  status: SubscriptionStatus;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Payment {
  paymentId: string;
  referenceNo: string;
  subscriptionId: string;
  customerId: string;
  customerName: string;
  plateKey: string;
  registrationNumber: string;
  packageLabel: string;
  totalDue: number;
  amountPaid: number;
  outstandingAfter: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  hasReceipt: boolean;
  receiptFileName: string;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp;
}

export interface PaymentReceipt {
  paymentId: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  uploadedAt?: Timestamp;
}

export interface FacilitySettings {
  facilityName: string;
  location: string;
  contactPhone: string;
  contactEmail: string;
  currency: 'RM';
  reminderDays: number;
  urgentReminderDays: number;
  defaultBaysCount: number;
  updatedAt?: Timestamp;
}

export interface WashRecord {
  washId: string;
  subscriptionId: string;
  customerId: string;
  customerName: string;
  plateKey: string;
  registrationNumber: string;
  packageLabel: string;
  washType: WashType;
  washDate: string;
  handledBy: string;
  notes: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FieldLimits {
  readonly customerId: number;
  readonly fullName: number;
  readonly icPassport: number;
  readonly contactNumber: number;
  readonly email: number;
  readonly emergencyContact: number;
  readonly homeAddress: number;
  readonly plate: number;
  readonly brand: number;
  readonly model: number;
  readonly colour: number;
  readonly chassisNumber: number;
  readonly conditionNotes: number;
  readonly handledBy: number;
  readonly notes: number;
  readonly maxDataUrlLength: number;
}

export const FIELD_LIMITS: FieldLimits = {
  customerId: 32,
  fullName: 120,
  icPassport: 40,
  contactNumber: 30,
  email: 120,
  emergencyContact: 120,
  homeAddress: 300,
  plate: 30,
  brand: 60,
  model: 80,
  colour: 40,
  chassisNumber: 60,
  conditionNotes: 500,
  handledBy: 100,
  notes: 300,
  maxDataUrlLength: 290000,
};

export const OWNER_ADMIN_EMAIL = 'alfikri.kahar@gmail.com';

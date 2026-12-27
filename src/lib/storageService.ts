import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  FIELD_LIMITS,
  GENERATED_ASSETS,
  type AdminUser,
  type BayStatus,
  type Customer,
  type FacilitySettings,
  type Motorcycle,
  type PackageType,
  type Payment,
  type PaymentMethod,
  type PhotoSlot,
  type StorageBay,
  type Subscription,
  type SubscriptionStatus,
  type WashRecord,
  type WashType,
} from '../types/storage';
import {
  addDaysISO,
  addMonthsISO,
  calculatePackageDates,
  clampStr,
  derivePaymentStatus,
  formatPlateDisplay,
  generateNextCustomerId,
  generateUniqueId,
  normalizePlate,
  todayISO,
} from './utils';

export const DEFAULT_SETTINGS: FacilitySettings = {
  facilityName: 'AFK Brothers Garage & Coffee',
  location: 'Kuala Lumpur, Malaysia',
  contactPhone: '+60 3-8888 2140',
  contactEmail: 'admin@afkbrothers.my',
  currency: 'RM',
  reminderDays: 30,
  urgentReminderDays: 7,
  defaultBaysCount: 20,
};

// --- Read Helpers ---
export async function fetchAllData() {
  try {
    const [custSnap, motoSnap, baySnap, subSnap, paySnap, washSnap, settingsSnap, adminsSnap] =
      await Promise.all([
        getDocs(query(collection(db, 'customers'), limit(300))),
        getDocs(query(collection(db, 'motorcycles'), limit(300))),
        getDocs(query(collection(db, 'storage_bays'), limit(200))),
        getDocs(query(collection(db, 'subscriptions'), limit(400))),
        getDocs(query(collection(db, 'payments'), limit(500))),
        getDocs(query(collection(db, 'wash_records'), limit(500))),
        getDoc(doc(db, 'settings', 'facility')),
        getDocs(query(collection(db, 'admins'), limit(50))).catch(() => null),
      ]);

    const customers = custSnap.docs
      .map((d) => d.data() as Customer)
      .sort((a, b) => a.customerId.localeCompare(b.customerId));

    const motorcycles = motoSnap.docs
      .map((d) => d.data() as Motorcycle)
      .sort((a, b) => a.registrationNumber.localeCompare(b.registrationNumber));

    const storageBays = baySnap.docs
      .map((d) => d.data() as StorageBay)
      .sort((a, b) => a.bayCode.localeCompare(b.bayCode));

    const subscriptions = subSnap.docs
      .map((d) => d.data() as Subscription)
      .sort((a, b) => b.startDate.localeCompare(a.startDate));

    const payments = paySnap.docs
      .map((d) => d.data() as Payment)
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.referenceNo.localeCompare(a.referenceNo));

    const washRecords = washSnap.docs
      .map((d) => d.data() as WashRecord)
      .sort((a, b) => b.washDate.localeCompare(a.washDate) || b.washId.localeCompare(a.washId));

    const settings: FacilitySettings = settingsSnap.exists()
      ? (settingsSnap.data() as FacilitySettings)
      : DEFAULT_SETTINGS;

    const admins: AdminUser[] = adminsSnap
      ? adminsSnap.docs.map((d) => ({ uid: d.id, ...(d.data() as Omit<AdminUser, 'uid'>) }))
      : [];

    return { customers, motorcycles, storageBays, subscriptions, payments, washRecords, settings, admins };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'facility_workspace');
  }
}

export async function checkUserIsAdminDoc(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

// --- Customers ---
export async function saveCustomer(
  data: Omit<Customer, 'createdBy' | 'createdAt' | 'updatedAt'>,
  isNew: boolean,
  uid: string,
): Promise<string> {
  let targetId = clampStr(data.customerId, FIELD_LIMITS.customerId);
  try {
    const payload = {
      customerId: targetId,
      fullName: clampStr(data.fullName, FIELD_LIMITS.fullName),
      icPassport: clampStr(data.icPassport, FIELD_LIMITS.icPassport),
      contactNumber: clampStr(data.contactNumber, FIELD_LIMITS.contactNumber),
      email: clampStr(data.email, FIELD_LIMITS.email),
      emergencyContact: clampStr(data.emergencyContact, FIELD_LIMITS.emergencyContact),
      homeAddress: clampStr(data.homeAddress, FIELD_LIMITS.homeAddress),
    };
    if (isNew) {
      // Avoid overwriting an existing CUS-XXXX doc (which triggers update rules and fails on immutable createdAt/createdBy)
      const firstSnap = await getDoc(doc(db, 'customers', targetId));
      if (firstSnap.exists()) {
        const allSnap = await getDocs(query(collection(db, 'customers'), limit(300)));
        const existingCustomers = allSnap.docs.map((d) => ({
          customerId: d.id,
        })) as Customer[];
        targetId = generateNextCustomerId(existingCustomers);

        let attempts = 0;
        while (attempts < 5) {
          const checkSnap = await getDoc(doc(db, 'customers', targetId));
          if (!checkSnap.exists()) break;
          const m = /^CUS-(\d+)$/i.exec(targetId);
          const nextNum = m ? parseInt(m[1], 10) + 1 : Date.now() % 10000;
          targetId = `CUS-${String(nextNum).padStart(4, '0')}`;
          attempts += 1;
        }
      }

      await setDoc(doc(db, 'customers', targetId), {
        ...payload,
        customerId: targetId,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return targetId;
    } else {
      await updateDoc(doc(db, 'customers', payload.customerId), {
        fullName: payload.fullName,
        icPassport: payload.icPassport,
        contactNumber: payload.contactNumber,
        email: payload.email,
        emergencyContact: payload.emergencyContact,
        homeAddress: payload.homeAddress,
        updatedAt: serverTimestamp(),
      });
      return payload.customerId;
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `customers/${targetId}`,
    );
  }
}

export async function removeCustomer(customerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customers', customerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `customers/${customerId}`);
  }
}

// --- Motorcycles & Photos ---
export async function saveMotorcycleWithPhotos(
  input: {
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
    status: 'stored' | 'checked_out';
    frontPhotoRef: string;
    rearPhotoRef: string;
    sidePhotoRef: string;
  },
  newPhotos: Partial<Record<PhotoSlot, string>>,
  isNew: boolean,
  uid: string,
): Promise<string> {
  const plateKey = normalizePlate(input.registrationNumber);
  if (plateKey.length < 2) {
    throw new Error('Registration number must contain at least 2 alphanumeric characters.');
  }

  const motoRef = doc(db, 'motorcycles', plateKey);

  // Enforce duplicate plate prevention before creating
  if (isNew) {
    try {
      const existingSnap = await getDoc(motoRef);
      if (existingSnap.exists()) {
        throw new Error(`DUPLICATE_PLATE:${formatPlateDisplay(input.registrationNumber)}`);
      }
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('DUPLICATE_PLATE:')) {
        throw error;
      }
      handleFirestoreError(error, OperationType.GET, `motorcycles/${plateKey}`);
    }
  }

  try {
    const batch = writeBatch(db);
    let frontRef = input.frontPhotoRef;
    let rearRef = input.rearPhotoRef;
    let sideRef = input.sidePhotoRef;

    const slots: PhotoSlot[] = ['front', 'rear', 'side'];
    for (const slot of slots) {
      const dataUrl = newPhotos[slot];
      if (dataUrl && dataUrl.startsWith('data:')) {
        const photoDocId = `${plateKey}_${slot}`;
        batch.set(doc(db, 'motorcycle_photos', photoDocId), {
          plateKey,
          slot,
          dataUrl: dataUrl.slice(0, FIELD_LIMITS.maxDataUrlLength),
          updatedAt: serverTimestamp(),
        });
        const marker = `doc:${photoDocId}`;
        if (slot === 'front') frontRef = marker;
        if (slot === 'rear') rearRef = marker;
        if (slot === 'side') sideRef = marker;
      }
    }

    const basePayload = {
      registrationNumber: clampStr(formatPlateDisplay(input.registrationNumber), FIELD_LIMITS.plate),
      customerId: clampStr(input.customerId, FIELD_LIMITS.customerId),
      customerName: clampStr(input.customerName, FIELD_LIMITS.fullName),
      brand: clampStr(input.brand, FIELD_LIMITS.brand),
      model: clampStr(input.model, FIELD_LIMITS.model),
      engineCc: Math.min(4000, Math.max(25, Number(input.engineCc) || 150)),
      colour: clampStr(input.colour, FIELD_LIMITS.colour),
      chassisNumber: clampStr(input.chassisNumber, FIELD_LIMITS.chassisNumber),
      conditionNotes: clampStr(input.conditionNotes, FIELD_LIMITS.conditionNotes),
      checkInAt: input.checkInAt.slice(0, 40),
      frontPhotoRef: clampStr(frontRef, 300),
      rearPhotoRef: clampStr(rearRef, 300),
      sidePhotoRef: clampStr(sideRef, 300),
      status: input.status,
      updatedAt: serverTimestamp(),
    };

    if (isNew) {
      batch.set(motoRef, {
        plateKey,
        ...basePayload,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(motoRef, basePayload);
    }

    await batch.commit();
    return plateKey;
  } catch (error) {
    handleFirestoreError(
      error,
      isNew ? OperationType.CREATE : OperationType.UPDATE,
      `motorcycles/${plateKey}`,
    );
  }
}

export async function loadMotorcyclePhotoUrl(photoRef: string): Promise<string | null> {
  if (!photoRef) return null;
  if (!photoRef.startsWith('doc:')) return photoRef;
  const photoDocId = photoRef.slice(4);
  try {
    const snap = await getDoc(doc(db, 'motorcycle_photos', photoDocId));
    if (snap.exists()) {
      return (snap.data() as { dataUrl: string }).dataUrl;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `motorcycle_photos/${photoDocId}`);
  }
}

export async function removeMotorcycle(plateKey: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'motorcycles', plateKey));
    for (const slot of ['front', 'rear', 'side'] as PhotoSlot[]) {
      batch.delete(doc(db, 'motorcycle_photos', `${plateKey}_${slot}`));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `motorcycles/${plateKey}`);
  }
}

// --- Storage Bays ---
export async function createStorageBay(bayCode: string, zone: string): Promise<void> {
  const cleanCode = bayCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  try {
    await setDoc(doc(db, 'storage_bays', cleanCode), {
      bayCode: cleanCode,
      zone: clampStr(zone, 60),
      status: 'available',
      plateKey: '',
      registrationNumber: '',
      customerId: '',
      customerName: '',
      checkInDate: '',
      checkOutDate: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `storage_bays/${cleanCode}`);
  }
}

export async function allocateBay(
  bay: StorageBay,
  moto: Motorcycle,
  checkInDate: string,
  checkOutDate: string,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'storage_bays', bay.bayCode), {
      status: 'occupied',
      plateKey: moto.plateKey,
      registrationNumber: moto.registrationNumber,
      customerId: moto.customerId,
      customerName: moto.customerName,
      checkInDate,
      checkOutDate,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'motorcycles', moto.plateKey), {
      status: 'stored',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `storage_bays/${bay.bayCode}`);
  }
}

export async function releaseBay(bay: StorageBay, markMotoCheckedOut = true): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'storage_bays', bay.bayCode), {
      status: 'available',
      plateKey: '',
      registrationNumber: '',
      customerId: '',
      customerName: '',
      checkInDate: '',
      checkOutDate: '',
      updatedAt: serverTimestamp(),
    });
    if (markMotoCheckedOut && bay.plateKey) {
      batch.update(doc(db, 'motorcycles', bay.plateKey), {
        status: 'checked_out',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `storage_bays/${bay.bayCode}`);
  }
}

export async function updateBayStatus(bayCode: string, status: BayStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'storage_bays', bayCode), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `storage_bays/${bayCode}`);
  }
}

export async function updateStorageBayDetails(params: {
  bay: StorageBay;
  zone: string;
  status: BayStatus;
  checkInDate: string;
  checkOutDate: string;
  assignedMoto?: Motorcycle | null;
}): Promise<void> {
  const { bay, assignedMoto } = params;
  const zone = clampStr(params.zone, 60) || bay.zone;
  try {
    const batch = writeBatch(db);
    if (bay.status === 'occupied') {
      if (assignedMoto && assignedMoto.plateKey !== bay.plateKey) {
        if (bay.plateKey) {
          batch.update(doc(db, 'motorcycles', bay.plateKey), {
            status: 'checked_out',
            updatedAt: serverTimestamp(),
          });
        }
        batch.update(doc(db, 'motorcycles', assignedMoto.plateKey), {
          status: 'stored',
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'storage_bays', bay.bayCode), {
          zone,
          status: 'occupied',
          plateKey: assignedMoto.plateKey,
          registrationNumber: assignedMoto.registrationNumber,
          customerId: assignedMoto.customerId,
          customerName: assignedMoto.customerName,
          checkInDate: params.checkInDate,
          checkOutDate: params.checkOutDate,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.update(doc(db, 'storage_bays', bay.bayCode), {
          zone,
          checkInDate: params.checkInDate,
          checkOutDate: params.checkOutDate,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      const nextStatus: BayStatus = params.status === 'maintenance' ? 'maintenance' : 'available';
      batch.update(doc(db, 'storage_bays', bay.bayCode), {
        zone,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `storage_bays/${bay.bayCode}`);
  }
}

export async function deleteStorageBay(bayCode: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'storage_bays', bayCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `storage_bays/${bayCode}`);
  }
}

export async function generateDefaultBays(count: number): Promise<void> {
  try {
    const batch = writeBatch(db);
    const total = Math.min(60, Math.max(1, count));
    for (let i = 1; i <= total; i++) {
      const zoneLetter = i <= Math.ceil(total / 2) ? 'A' : 'B';
      const idxInZone = zoneLetter === 'A' ? i : i - Math.ceil(total / 2);
      const bayCode = `${zoneLetter}-${String(idxInZone).padStart(2, '0')}`;
      const zoneName = zoneLetter === 'A' ? 'Zone A · Climate Controlled' : 'Zone B · Covered Indoor';
      batch.set(doc(db, 'storage_bays', bayCode), {
        bayCode,
        zone: zoneName,
        status: 'available',
        plateKey: '',
        registrationNumber: '',
        customerId: '',
        customerName: '',
        checkInDate: '',
        checkOutDate: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'storage_bays');
  }
}

// --- Subscriptions & Payments ---
export async function createSubscriptionWithInitialPayment(params: {
  moto: Motorcycle;
  bayCode: string;
  packageType: PackageType;
  startDate: string;
  initialPaid: number;
  paymentMethod: PaymentMethod;
  referenceNo: string;
  notes: string;
  receipt?: { fileName: string; mimeType: string; dataUrl: string } | null;
  uid: string;
}): Promise<string> {
  const subId = generateUniqueId('SUB');
  const calc = calculatePackageDates(params.startDate, params.packageType);
  const amountPaid = Math.min(calc.feeAmount, Math.max(0, Number(params.initialPaid) || 0));
  const outstandingBalance = Math.max(0, calc.feeAmount - amountPaid);
  const paymentStatus = derivePaymentStatus(calc.feeAmount, amountPaid);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'subscriptions', subId), {
      subId,
      customerId: params.moto.customerId,
      customerName: params.moto.customerName,
      plateKey: params.moto.plateKey,
      registrationNumber: params.moto.registrationNumber,
      bayCode: params.bayCode,
      packageType: calc.packageType,
      packageLabel: calc.packageLabel,
      durationMonths: calc.durationMonths,
      feeAmount: calc.feeAmount,
      startDate: calc.startDate,
      expiryDate: calc.expiryDate,
      renewalDate: calc.renewalDate,
      amountPaid,
      outstandingBalance,
      paymentStatus,
      status: 'active',
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (params.bayCode) {
      batch.update(doc(db, 'storage_bays', params.bayCode), {
        status: 'occupied',
        plateKey: params.moto.plateKey,
        registrationNumber: params.moto.registrationNumber,
        customerId: params.moto.customerId,
        customerName: params.moto.customerName,
        checkInDate: calc.startDate,
        checkOutDate: calc.expiryDate,
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'motorcycles', params.moto.plateKey), {
      status: 'stored',
      updatedAt: serverTimestamp(),
    });

    if (amountPaid > 0) {
      const paymentId = generateUniqueId('PAY');
      batch.set(doc(db, 'payments', paymentId), {
        paymentId,
        referenceNo: clampStr(params.referenceNo, 40),
        subscriptionId: subId,
        customerId: params.moto.customerId,
        customerName: params.moto.customerName,
        plateKey: params.moto.plateKey,
        registrationNumber: params.moto.registrationNumber,
        packageLabel: calc.packageLabel,
        totalDue: calc.feeAmount,
        amountPaid,
        outstandingAfter: outstandingBalance,
        paymentDate: todayISO(),
        paymentMethod: params.paymentMethod,
        hasReceipt: Boolean(params.receipt),
        receiptFileName: params.receipt ? clampStr(params.receipt.fileName, 120) : '',
        notes: clampStr(params.notes || 'Initial package payment', FIELD_LIMITS.notes),
        createdBy: params.uid,
        createdAt: serverTimestamp(),
      });
      if (params.receipt) {
        batch.set(doc(db, 'payment_receipts', paymentId), {
          paymentId,
          fileName: clampStr(params.receipt.fileName, 120),
          mimeType: clampStr(params.receipt.mimeType, 80),
          dataUrl: params.receipt.dataUrl.slice(0, FIELD_LIMITS.maxDataUrlLength),
          uploadedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return subId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `subscriptions/${subId}`);
  }
}

export async function renewSubscription(
  oldSub: Subscription,
  packageType: PackageType,
  startDate: string,
  initialPaid: number,
  paymentMethod: PaymentMethod,
  referenceNo: string,
  uid: string,
): Promise<string> {
  const newSubId = generateUniqueId('SUB');
  const calc = calculatePackageDates(startDate, packageType);
  const amountPaid = Math.min(calc.feeAmount, Math.max(0, Number(initialPaid) || 0));
  const outstandingBalance = Math.max(0, calc.feeAmount - amountPaid);
  const paymentStatus = derivePaymentStatus(calc.feeAmount, amountPaid);

  try {
    const batch = writeBatch(db);
    // Mark previous subscription completed
    batch.update(doc(db, 'subscriptions', oldSub.subId), {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
    // Create renewed subscription
    batch.set(doc(db, 'subscriptions', newSubId), {
      subId: newSubId,
      customerId: oldSub.customerId,
      customerName: oldSub.customerName,
      plateKey: oldSub.plateKey,
      registrationNumber: oldSub.registrationNumber,
      bayCode: oldSub.bayCode,
      packageType: calc.packageType,
      packageLabel: calc.packageLabel,
      durationMonths: calc.durationMonths,
      feeAmount: calc.feeAmount,
      startDate: calc.startDate,
      expiryDate: calc.expiryDate,
      renewalDate: calc.renewalDate,
      amountPaid,
      outstandingBalance,
      paymentStatus,
      status: 'active',
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (oldSub.bayCode) {
      batch.update(doc(db, 'storage_bays', oldSub.bayCode), {
        checkOutDate: calc.expiryDate,
        updatedAt: serverTimestamp(),
      });
    }

    if (amountPaid > 0) {
      const paymentId = generateUniqueId('PAY');
      batch.set(doc(db, 'payments', paymentId), {
        paymentId,
        referenceNo: clampStr(referenceNo, 40),
        subscriptionId: newSubId,
        customerId: oldSub.customerId,
        customerName: oldSub.customerName,
        plateKey: oldSub.plateKey,
        registrationNumber: oldSub.registrationNumber,
        packageLabel: calc.packageLabel,
        totalDue: calc.feeAmount,
        amountPaid,
        outstandingAfter: outstandingBalance,
        paymentDate: todayISO(),
        paymentMethod,
        hasReceipt: false,
        receiptFileName: '',
        notes: `Renewal from ${oldSub.subId}`,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return newSubId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `subscriptions/${newSubId}`);
  }
}

export async function updateSubscriptionDetails(params: {
  sub: Subscription;
  packageType: PackageType;
  startDate: string;
  bayCode: string;
  status: SubscriptionStatus;
  storageBays: StorageBay[];
  allPayments: Payment[];
}): Promise<void> {
  const { sub, storageBays, allPayments } = params;
  const calc = calculatePackageDates(params.startDate, params.packageType);
  const linkedPayments = allPayments
    .filter((p) => p.subscriptionId === sub.subId)
    .sort((a, b) => {
      const dateCmp = a.paymentDate.localeCompare(b.paymentDate);
      if (dateCmp !== 0) return dateCmp;
      return a.referenceNo.localeCompare(b.referenceNo);
    });

  const paidSum =
    linkedPayments.length > 0
      ? linkedPayments.reduce((acc, p) => acc + p.amountPaid, 0)
      : sub.amountPaid;
  const clampedPaid = Math.min(calc.feeAmount, Math.max(0, paidSum));
  const outstandingBalance = Math.max(0, calc.feeAmount - clampedPaid);
  const paymentStatus = derivePaymentStatus(calc.feeAmount, clampedPaid);

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'subscriptions', sub.subId), {
      bayCode: params.bayCode,
      packageType: calc.packageType,
      packageLabel: calc.packageLabel,
      durationMonths: calc.durationMonths,
      feeAmount: calc.feeAmount,
      startDate: calc.startDate,
      expiryDate: calc.expiryDate,
      renewalDate: calc.renewalDate,
      amountPaid: clampedPaid,
      outstandingBalance,
      paymentStatus,
      status: params.status,
      updatedAt: serverTimestamp(),
    });

    // Update running outstandingAfter on linked payments if fee changed
    if (linkedPayments.length > 0 && calc.feeAmount !== sub.feeAmount) {
      let runningPaid = 0;
      for (const lp of linkedPayments) {
        runningPaid += lp.amountPaid;
        const after = Math.max(0, calc.feeAmount - runningPaid);
        if (lp.outstandingAfter !== after) {
          batch.update(doc(db, 'payments', lp.paymentId), {
            outstandingAfter: after,
          });
        }
      }
    }

    // Sync storage bay occupancy if bay changed or dates changed
    if (params.bayCode !== sub.bayCode) {
      if (sub.bayCode) {
        const oldBay = storageBays.find((b) => b.bayCode === sub.bayCode);
        if (oldBay && oldBay.plateKey === sub.plateKey) {
          batch.update(doc(db, 'storage_bays', oldBay.bayCode), {
            status: 'available',
            plateKey: '',
            registrationNumber: '',
            customerId: '',
            customerName: '',
            checkInDate: '',
            checkOutDate: '',
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (params.bayCode) {
        const newBay = storageBays.find((b) => b.bayCode === params.bayCode);
        if (newBay && (newBay.status === 'available' || newBay.plateKey === sub.plateKey)) {
          batch.update(doc(db, 'storage_bays', newBay.bayCode), {
            status: 'occupied',
            plateKey: sub.plateKey,
            registrationNumber: sub.registrationNumber,
            customerId: sub.customerId,
            customerName: sub.customerName,
            checkInDate: calc.startDate,
            checkOutDate: calc.expiryDate,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } else if (params.bayCode) {
      const sameBay = storageBays.find((b) => b.bayCode === params.bayCode);
      if (sameBay && sameBay.plateKey === sub.plateKey) {
        batch.update(doc(db, 'storage_bays', sameBay.bayCode), {
          checkInDate: calc.startDate,
          checkOutDate: calc.expiryDate,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `subscriptions/${sub.subId}`);
  }
}

export async function deleteSubscription(subId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'subscriptions', subId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `subscriptions/${subId}`);
  }
}

export async function recordPayment(params: {
  subscription: Subscription;
  amountPaid: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  referenceNo: string;
  notes: string;
  receipt?: { fileName: string; mimeType: string; dataUrl: string } | null;
  uid: string;
}): Promise<string> {
  const paymentId = generateUniqueId('PAY');
  const sub = params.subscription;
  const payAmount = Math.max(0.01, Number(params.amountPaid) || 0);
  const newPaidTotal = Math.min(sub.feeAmount, sub.amountPaid + payAmount);
  const newBalance = Math.max(0, sub.feeAmount - newPaidTotal);
  const newPaymentStatus = derivePaymentStatus(sub.feeAmount, newPaidTotal);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'payments', paymentId), {
      paymentId,
      referenceNo: clampStr(params.referenceNo, 40),
      subscriptionId: sub.subId,
      customerId: sub.customerId,
      customerName: sub.customerName,
      plateKey: sub.plateKey,
      registrationNumber: sub.registrationNumber,
      packageLabel: sub.packageLabel,
      totalDue: sub.feeAmount,
      amountPaid: payAmount,
      outstandingAfter: newBalance,
      paymentDate: params.paymentDate,
      paymentMethod: params.paymentMethod,
      hasReceipt: Boolean(params.receipt),
      receiptFileName: params.receipt ? clampStr(params.receipt.fileName, 120) : '',
      notes: clampStr(params.notes, FIELD_LIMITS.notes),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'subscriptions', sub.subId), {
      amountPaid: newPaidTotal,
      outstandingBalance: newBalance,
      paymentStatus: newPaymentStatus,
      updatedAt: serverTimestamp(),
    });

    if (params.receipt) {
      batch.set(doc(db, 'payment_receipts', paymentId), {
        paymentId,
        fileName: clampStr(params.receipt.fileName, 120),
        mimeType: clampStr(params.receipt.mimeType, 80),
        dataUrl: params.receipt.dataUrl.slice(0, FIELD_LIMITS.maxDataUrlLength),
        uploadedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return paymentId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `payments/${paymentId}`);
  }
}

export async function updatePaymentTransaction(params: {
  payment: Payment;
  subscription?: Subscription | null;
  allPayments: Payment[];
  referenceNo: string;
  paymentDate: string;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  notes: string;
  receipt?: { fileName: string; mimeType: string; dataUrl: string } | null;
}): Promise<void> {
  const { payment, subscription } = params;
  const newAmount = Math.max(0.01, Number(params.amountPaid) || 0);
  const hasReceipt = payment.hasReceipt || Boolean(params.receipt);
  const receiptFileName = params.receipt
    ? clampStr(params.receipt.fileName, 120)
    : payment.receiptFileName;

  try {
    const batch = writeBatch(db);

    if (subscription) {
      const subPayments = params.allPayments
        .filter((p) => p.subscriptionId === subscription.subId)
        .map((p) =>
          p.paymentId === payment.paymentId
            ? {
                ...p,
                referenceNo: clampStr(params.referenceNo, 40),
                paymentDate: params.paymentDate,
                amountPaid: newAmount,
                paymentMethod: params.paymentMethod,
                notes: clampStr(params.notes, FIELD_LIMITS.notes),
                hasReceipt,
                receiptFileName,
              }
            : p,
        )
        .sort((a, b) => {
          const dateCmp = a.paymentDate.localeCompare(b.paymentDate);
          if (dateCmp !== 0) return dateCmp;
          return a.referenceNo.localeCompare(b.referenceNo);
        });

      let runningPaid = 0;
      let editedOutstandingAfter = Math.max(0, subscription.feeAmount - newAmount);

      for (const sp of subPayments) {
        runningPaid += sp.amountPaid;
        const after = Math.max(0, subscription.feeAmount - runningPaid);
        if (sp.paymentId === payment.paymentId) {
          editedOutstandingAfter = after;
        } else if (sp.outstandingAfter !== after) {
          batch.update(doc(db, 'payments', sp.paymentId), {
            outstandingAfter: after,
          });
        }
      }

      const clampedTotalPaid = Math.min(subscription.feeAmount, Math.max(0, runningPaid));
      const newSubBalance = Math.max(0, subscription.feeAmount - clampedTotalPaid);
      const newPaymentStatus = derivePaymentStatus(subscription.feeAmount, clampedTotalPaid);

      batch.update(doc(db, 'payments', payment.paymentId), {
        referenceNo: clampStr(params.referenceNo, 40),
        paymentDate: params.paymentDate,
        amountPaid: newAmount,
        outstandingAfter: editedOutstandingAfter,
        paymentMethod: params.paymentMethod,
        hasReceipt,
        receiptFileName,
        notes: clampStr(params.notes, FIELD_LIMITS.notes),
      });

      batch.update(doc(db, 'subscriptions', subscription.subId), {
        amountPaid: clampedTotalPaid,
        outstandingBalance: newSubBalance,
        paymentStatus: newPaymentStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'payments', payment.paymentId), {
        referenceNo: clampStr(params.referenceNo, 40),
        paymentDate: params.paymentDate,
        amountPaid: newAmount,
        outstandingAfter: Math.max(0, payment.totalDue - newAmount),
        paymentMethod: params.paymentMethod,
        hasReceipt,
        receiptFileName,
        notes: clampStr(params.notes, FIELD_LIMITS.notes),
      });
    }

    if (params.receipt) {
      batch.set(doc(db, 'payment_receipts', payment.paymentId), {
        paymentId: payment.paymentId,
        fileName: clampStr(params.receipt.fileName, 120),
        mimeType: clampStr(params.receipt.mimeType, 80),
        dataUrl: params.receipt.dataUrl.slice(0, FIELD_LIMITS.maxDataUrlLength),
        uploadedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `payments/${payment.paymentId}`);
  }
}

export async function deletePaymentTransaction(params: {
  payment: Payment;
  subscription?: Subscription | null;
  allPayments: Payment[];
}): Promise<void> {
  const { payment, subscription } = params;

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'payments', payment.paymentId));

    if (payment.hasReceipt) {
      batch.delete(doc(db, 'payment_receipts', payment.paymentId));
    }

    if (subscription) {
      const remainingPayments = params.allPayments
        .filter(
          (p) =>
            p.subscriptionId === subscription.subId &&
            p.paymentId !== payment.paymentId,
        )
        .sort((a, b) => {
          const dateCmp = a.paymentDate.localeCompare(b.paymentDate);
          if (dateCmp !== 0) return dateCmp;
          return a.referenceNo.localeCompare(b.referenceNo);
        });

      let runningPaid = 0;
      for (const rp of remainingPayments) {
        runningPaid += rp.amountPaid;
        const after = Math.max(0, subscription.feeAmount - runningPaid);
        if (rp.outstandingAfter !== after) {
          batch.update(doc(db, 'payments', rp.paymentId), {
            outstandingAfter: after,
          });
        }
      }

      const clampedTotalPaid = Math.min(subscription.feeAmount, Math.max(0, runningPaid));
      const newSubBalance = Math.max(0, subscription.feeAmount - clampedTotalPaid);
      const newPaymentStatus = derivePaymentStatus(subscription.feeAmount, clampedTotalPaid);

      batch.update(doc(db, 'subscriptions', subscription.subId), {
        amountPaid: clampedTotalPaid,
        outstandingBalance: newSubBalance,
        paymentStatus: newPaymentStatus,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `payments/${payment.paymentId}`);
  }
}

export async function loadPaymentReceipt(paymentId: string): Promise<{
  fileName: string;
  mimeType: string;
  dataUrl: string;
} | null> {
  try {
    const snap = await getDoc(doc(db, 'payment_receipts', paymentId));
    if (!snap.exists()) return null;
    const d = snap.data() as { fileName: string; mimeType: string; dataUrl: string };
    return d;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `payment_receipts/${paymentId}`);
  }
}

// --- Free Normal Bike Wash Records ---
export async function createWashRecord(params: {
  subscription: Subscription;
  washDate: string;
  washType: WashType;
  handledBy: string;
  notes: string;
  uid: string;
}): Promise<string> {
  const washId = generateUniqueId('WSH');
  const sub = params.subscription;
  try {
    await setDoc(doc(db, 'wash_records', washId), {
      washId,
      subscriptionId: sub.subId,
      customerId: sub.customerId,
      customerName: sub.customerName,
      plateKey: sub.plateKey,
      registrationNumber: sub.registrationNumber,
      packageLabel: sub.packageLabel,
      washType: params.washType,
      washDate: params.washDate,
      handledBy: clampStr(params.handledBy, FIELD_LIMITS.handledBy),
      notes: clampStr(params.notes, FIELD_LIMITS.notes),
      createdBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return washId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `wash_records/${washId}`);
  }
}

export async function updateWashRecord(params: {
  washId: string;
  washDate: string;
  washType: WashType;
  handledBy: string;
  notes: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'wash_records', params.washId), {
      washDate: params.washDate,
      washType: params.washType,
      handledBy: clampStr(params.handledBy, FIELD_LIMITS.handledBy),
      notes: clampStr(params.notes, FIELD_LIMITS.notes),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `wash_records/${params.washId}`);
  }
}

export async function deleteWashRecord(washId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'wash_records', washId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `wash_records/${washId}`);
  }
}

// --- Settings & Admins ---
export async function saveFacilitySettings(settings: FacilitySettings): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'facility'), {
      facilityName: clampStr(settings.facilityName, 100),
      location: clampStr(settings.location, 200),
      contactPhone: clampStr(settings.contactPhone, 40),
      contactEmail: clampStr(settings.contactEmail, 120),
      currency: 'RM',
      reminderDays: Math.min(90, Math.max(1, Number(settings.reminderDays) || 30)),
      urgentReminderDays: Math.min(30, Math.max(1, Number(settings.urgentReminderDays) || 7)),
      defaultBaysCount: Math.min(200, Math.max(1, Number(settings.defaultBaysCount) || 20)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/facility');
  }
}

export async function addAuthorizedAdmin(
  uid: string,
  email: string,
  name: string,
  role: 'admin' | 'staff',
  addedBy: string,
): Promise<void> {
  try {
    await setDoc(doc(db, 'admins', uid.trim()), {
      email: clampStr(email.toLowerCase(), 120),
      name: clampStr(name, 100),
      role,
      addedBy,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admins/${uid}`);
  }
}

export async function updateAuthorizedAdmin(
  uid: string,
  name: string,
  role: 'admin' | 'staff',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'admins', uid.trim()), {
      name: clampStr(name, 100),
      role,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admins/${uid}`);
  }
}

export async function removeAuthorizedAdmin(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `admins/${uid}`);
  }
}

// --- One-Click Sample Data Seeding (User-Triggered Only) ---
export async function seedSampleFacilityData(uid: string): Promise<void> {
  const today = todayISO();
  try {
    const batch = writeBatch(db);

    // 1. Settings
    batch.set(doc(db, 'settings', 'facility'), {
      ...DEFAULT_SETTINGS,
      facilityName: 'AFK Brothers Garage & Coffee',
      location: 'No. 18, Jalan PJU 3/42, Petaling Jaya, Selangor',
      updatedAt: serverTimestamp(),
    });

    // 2. Customers (5 realistic Malaysian profiles)
    const sampleCustomers = [
      {
        customerId: 'CUS-0001',
        fullName: 'Ahmad Faizal bin Rahman',
        icPassport: '880412-10-5431',
        contactNumber: '+60 12-384 9120',
        email: 'faizal.rahman@gmail.com',
        emergencyContact: 'Nurul Huda (+60 12-384 9121)',
        homeAddress: '14, Jalan SS2/45, 47300 Petaling Jaya, Selangor',
      },
      {
        customerId: 'CUS-0002',
        fullName: 'Mei Ling Tan',
        icPassport: '920718-14-6082',
        contactNumber: '+60 16-229 4418',
        email: 'meiling.tan@outlook.com',
        emergencyContact: 'Wei Jie Tan (+60 16-229 4419)',
        homeAddress: '8-3A, Solaris Dutamas, 50480 Kuala Lumpur',
      },
      {
        customerId: 'CUS-0003',
        fullName: 'Suresh a/l Krishnan',
        icPassport: '851103-08-5127',
        contactNumber: '+60 19-672 3305',
        email: 'suresh.k@yahoo.com',
        emergencyContact: 'Kavitha Devi (+60 19-672 3306)',
        homeAddress: '29, Jalan USJ 9/5E, 47620 Subang Jaya, Selangor',
      },
      {
        customerId: 'CUS-0004',
        fullName: 'Daniel Lim Chee Keong',
        icPassport: '940225-07-5893',
        contactNumber: '+60 11-2804 7762',
        email: 'daniel.lim@proton.me',
        emergencyContact: 'Grace Lim (+60 12-774 8810)',
        homeAddress: '52, Persiaran Bukit Kiara, 60000 Kuala Lumpur',
      },
      {
        customerId: 'CUS-0005',
        fullName: 'Nurul Aina binti Zulkifli',
        icPassport: '960914-10-6324',
        contactNumber: '+60 13-511 2094',
        email: 'nurul.aina@gmail.com',
        emergencyContact: 'Zulkifli Haron (+60 13-511 2090)',
        homeAddress: '7, Jalan Setia Prima, 40170 Shah Alam, Selangor',
      },
    ];

    for (const c of sampleCustomers) {
      batch.set(doc(db, 'customers', c.customerId), {
        ...c,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 3. Motorcycles (5)
    const sampleMotos: Array<Omit<Motorcycle, 'createdBy' | 'createdAt' | 'updatedAt'>> = [
      {
        plateKey: 'VAB1288',
        registrationNumber: 'VAB 1288',
        customerId: 'CUS-0001',
        customerName: 'Ahmad Faizal bin Rahman',
        brand: 'Yamaha',
        model: 'FJR1300AS',
        engineCc: 1298,
        colour: 'Matte Slate Blue',
        chassisNumber: 'JYARP281000004512',
        conditionNotes: 'Clean touring fairing, left pannier minor scuff, battery tendered.',
        checkInAt: `${addMonthsISO(today, -3)}T10:15`,
        frontPhotoRef: GENERATED_ASSETS.sampleFront,
        rearPhotoRef: GENERATED_ASSETS.sampleRear,
        sidePhotoRef: GENERATED_ASSETS.sampleSide,
        status: 'stored',
      },
      {
        plateKey: 'WYX7741',
        registrationNumber: 'WYX 7741',
        customerId: 'CUS-0002',
        customerName: 'Mei Ling Tan',
        brand: 'Honda',
        model: 'CB1000R Black Edition',
        engineCc: 998,
        colour: 'Graphite Black',
        chassisNumber: 'JH2SC80A5MK001829',
        conditionNotes: 'Excellent showroom condition. Rear paddock stand included.',
        checkInAt: `${addMonthsISO(today, -5)}T14:40`,
        frontPhotoRef: GENERATED_ASSETS.sampleSide,
        rearPhotoRef: GENERATED_ASSETS.sampleRear,
        sidePhotoRef: GENERATED_ASSETS.sampleFront,
        status: 'stored',
      },
      {
        plateKey: 'BQM4092',
        registrationNumber: 'BQM 4092',
        customerId: 'CUS-0003',
        customerName: 'Suresh a/l Krishnan',
        brand: 'Triumph',
        model: 'Tiger 900 Rally Pro',
        engineCc: 888,
        colour: 'Silver Charcoal',
        chassisNumber: 'SMT915K50MT108843',
        conditionNotes: 'Aluminum side boxes mounted. Slight dust on rear tire tread.',
        checkInAt: `${addMonthsISO(today, -1)}T09:05`,
        frontPhotoRef: GENERATED_ASSETS.sampleRear,
        rearPhotoRef: GENERATED_ASSETS.sampleFront,
        sidePhotoRef: GENERATED_ASSETS.sampleSide,
        status: 'stored',
      },
      {
        plateKey: 'PKN8823',
        registrationNumber: 'PKN 8823',
        customerId: 'CUS-0004',
        customerName: 'Daniel Lim Chee Keong',
        brand: 'BMW',
        model: 'R1250GS Adventure',
        engineCc: 1254,
        colour: 'Triple Black',
        chassisNumber: 'WB10M1101N6F92014',
        conditionNotes: 'Full crash bars fitted. Keyless fob sealed in locker envelope.',
        checkInAt: `${addMonthsISO(today, -2)}T16:20`,
        frontPhotoRef: GENERATED_ASSETS.sampleFront,
        rearPhotoRef: GENERATED_ASSETS.sampleRear,
        sidePhotoRef: GENERATED_ASSETS.sampleSide,
        status: 'stored',
      },
      {
        plateKey: 'JTR3510',
        registrationNumber: 'JTR 3510',
        customerId: 'CUS-0005',
        customerName: 'Nurul Aina binti Zulkifli',
        brand: 'Kawasaki',
        model: 'Ninja ZX-6R',
        engineCc: 636,
        colour: 'Pearl White',
        chassisNumber: 'JKAZX4R12PA014320',
        conditionNotes: 'Stored with tank stabilized and front/rear wheel chocks.',
        checkInAt: `${addDaysISO(today, -36)}T11:10`,
        frontPhotoRef: GENERATED_ASSETS.sampleSide,
        rearPhotoRef: GENERATED_ASSETS.sampleFront,
        sidePhotoRef: GENERATED_ASSETS.sampleRear,
        status: 'stored',
      },
    ];

    for (const m of sampleMotos) {
      batch.set(doc(db, 'motorcycles', m.plateKey), {
        ...m,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Subscriptions spanning active, expiring 30d, expiring 7d, expired, overdue
    const subConfigs: Array<{
      subId: string;
      motoIndex: number;
      bayCode: string;
      packageType: PackageType;
      startDate: string;
      expiryDate: string;
      amountPaid: number;
      status: 'active' | 'expired';
      payRef: string;
      payDate: string;
      method: PaymentMethod;
    }> = [
      {
        subId: 'SUB-1001',
        motoIndex: 0,
        bayCode: 'A-01',
        packageType: 'yearly',
        startDate: addMonthsISO(today, -3),
        expiryDate: addMonthsISO(today, 9),
        amountPaid: 1550,
        status: 'active',
        payRef: 'PAY-202609-001',
        payDate: addMonthsISO(today, -3),
        method: 'Bank Transfer',
      },
      {
        subId: 'SUB-1002',
        motoIndex: 1,
        bayCode: 'A-02',
        packageType: 'half_yearly',
        startDate: addDaysISO(today, -158),
        expiryDate: addDaysISO(today, 22), // expiring within 30 days
        amountPaid: 800,
        status: 'active',
        payRef: 'PAY-202607-001',
        payDate: addDaysISO(today, -158),
        method: 'DuitNow',
      },
      {
        subId: 'SUB-1003',
        motoIndex: 2,
        bayCode: 'A-03',
        packageType: 'quarterly',
        startDate: addDaysISO(today, -86),
        expiryDate: addDaysISO(today, 4), // expiring within 7 days!
        amountPaid: 350, // RM200 overdue balance
        status: 'active',
        payRef: 'PAY-202610-001',
        payDate: addDaysISO(today, -86),
        method: 'DuitNow',
      },
      {
        subId: 'SUB-1004',
        motoIndex: 3,
        bayCode: 'A-04',
        packageType: 'quarterly',
        startDate: addMonthsISO(today, -1),
        expiryDate: addMonthsISO(today, 2),
        amountPaid: 550,
        status: 'active',
        payRef: 'PAY-202611-001',
        payDate: addMonthsISO(today, -1),
        method: 'Bank Transfer',
      },
      {
        subId: 'SUB-1005',
        motoIndex: 4,
        bayCode: 'B-01',
        packageType: 'monthly',
        startDate: addDaysISO(today, -36),
        expiryDate: addDaysISO(today, -6), // expired 6 days ago!
        amountPaid: 0, // unpaid
        status: 'expired',
        payRef: '',
        payDate: '',
        method: 'Cash',
      },
    ];

    // 5. Storage Bays (16 clean bays: A-01..A-08, B-01..B-08)
    for (let i = 1; i <= 16; i++) {
      const zoneLetter = i <= 8 ? 'A' : 'B';
      const idxInZone = zoneLetter === 'A' ? i : i - 8;
      const bayCode = `${zoneLetter}-${String(idxInZone).padStart(2, '0')}`;
      const matchSub = subConfigs.find((s) => s.bayCode === bayCode);
      const zoneName = zoneLetter === 'A' ? 'Zone A · Climate Controlled' : 'Zone B · Covered Indoor';
      if (matchSub) {
        const moto = sampleMotos[matchSub.motoIndex];
        batch.set(doc(db, 'storage_bays', bayCode), {
          bayCode,
          zone: zoneName,
          status: 'occupied',
          plateKey: moto.plateKey,
          registrationNumber: moto.registrationNumber,
          customerId: moto.customerId,
          customerName: moto.customerName,
          checkInDate: matchSub.startDate,
          checkOutDate: matchSub.expiryDate,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(doc(db, 'storage_bays', bayCode), {
          bayCode,
          zone: zoneName,
          status: bayCode === 'B-08' ? 'maintenance' : 'available',
          plateKey: '',
          registrationNumber: '',
          customerId: '',
          customerName: '',
          checkInDate: '',
          checkOutDate: '',
          updatedAt: serverTimestamp(),
        });
      }
    }

    for (const sc of subConfigs) {
      const moto = sampleMotos[sc.motoIndex];
      const spec = calculatePackageDates(sc.startDate, sc.packageType);
      const outstanding = Math.max(0, spec.feeAmount - sc.amountPaid);
      batch.set(doc(db, 'subscriptions', sc.subId), {
        subId: sc.subId,
        customerId: moto.customerId,
        customerName: moto.customerName,
        plateKey: moto.plateKey,
        registrationNumber: moto.registrationNumber,
        bayCode: sc.bayCode,
        packageType: spec.packageType,
        packageLabel: spec.packageLabel,
        durationMonths: spec.durationMonths,
        feeAmount: spec.feeAmount,
        startDate: sc.startDate,
        expiryDate: sc.expiryDate,
        renewalDate: addDaysISO(sc.expiryDate, 1),
        amountPaid: sc.amountPaid,
        outstandingBalance: outstanding,
        paymentStatus: derivePaymentStatus(spec.feeAmount, sc.amountPaid),
        status: sc.status,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (sc.amountPaid > 0) {
        const payId = `PAY-${sc.subId.slice(4)}`;
        batch.set(doc(db, 'payments', payId), {
          paymentId: payId,
          referenceNo: sc.payRef,
          subscriptionId: sc.subId,
          customerId: moto.customerId,
          customerName: moto.customerName,
          plateKey: moto.plateKey,
          registrationNumber: moto.registrationNumber,
          packageLabel: spec.packageLabel,
          totalDue: spec.feeAmount,
          amountPaid: sc.amountPaid,
          outstandingAfter: outstanding,
          paymentDate: sc.payDate,
          paymentMethod: sc.method,
          hasReceipt: false,
          receiptFileName: '',
          notes: `Package fee settlement (${spec.packageLabel})`,
          createdBy: uid,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seed_sample_data');
  }
}

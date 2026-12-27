import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { Customer, Motorcycle, Payment, StorageBay, Subscription, WashRecord } from '../types/storage';
import { formatDateShort, formatRM, todayISO } from './utils';

function triggerDownload(workbook: XLSX.WorkBook, filename: string) {
  XLSX.writeFile(workbook, filename);
}

function createPdfDoc(title: string, subtitle: string): jsPDF {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 40, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`${subtitle} · Generated ${formatDateShort(todayISO())}`, 40, 58);
  return doc;
}

export function exportCustomersExcel(customers: Customer[]) {
  const rows = customers.map((c) => ({
    'Customer ID': c.customerId,
    'Full Name': c.fullName,
    'IC / Passport': c.icPassport,
    'Contact Number': c.contactNumber,
    Email: c.email || '-',
    'Emergency Contact': c.emergencyContact,
    'Home Address': c.homeAddress,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Customers');
  triggerDownload(wb, `AFKBrothers_Customers_${todayISO()}.xlsx`);
}

export function exportCustomersPDF(customers: Customer[], facilityName: string) {
  const doc = createPdfDoc(`${facilityName} — Customer Directory`, `${customers.length} registered customers`);
  autoTable(doc, {
    startY: 74,
    head: [['ID', 'Full Name', 'IC / Passport', 'Contact', 'Email', 'Emergency Contact', 'Address']],
    body: customers.map((c) => [
      c.customerId,
      c.fullName,
      c.icPassport,
      c.contactNumber,
      c.email || '—',
      c.emergencyContact,
      c.homeAddress,
    ]),
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 247, 249] },
  });
  doc.save(`AFKBrothers_Customers_${todayISO()}.pdf`);
}

export function exportMotorcyclesExcel(motorcycles: Motorcycle[]) {
  const rows = motorcycles.map((m) => ({
    'Reg. Number': m.registrationNumber,
    'Customer ID': m.customerId,
    'Customer Name': m.customerName,
    Brand: m.brand,
    Model: m.model,
    'Engine (CC)': m.engineCc,
    Colour: m.colour,
    'Chassis Number': m.chassisNumber,
    'Check-In Date/Time': m.checkInAt,
    Status: m.status === 'stored' ? 'Stored' : 'Checked Out',
    'Condition Notes': m.conditionNotes,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Motorcycles');
  triggerDownload(wb, `AFKBrothers_Motorcycles_${todayISO()}.xlsx`);
}

export function exportMotorcyclesPDF(motorcycles: Motorcycle[], facilityName: string) {
  const doc = createPdfDoc(`${facilityName} — Motorcycle Registry`, `${motorcycles.length} registered motorcycles`);
  autoTable(doc, {
    startY: 74,
    head: [['Reg. No', 'Owner', 'Brand & Model', 'CC', 'Colour', 'Chassis No', 'Check-In', 'Status']],
    body: motorcycles.map((m) => [
      m.registrationNumber,
      m.customerName,
      `${m.brand} ${m.model}`,
      String(m.engineCc),
      m.colour,
      m.chassisNumber,
      formatDateShort(m.checkInAt),
      m.status === 'stored' ? 'Stored' : 'Checked Out',
    ]),
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 247, 249] },
  });
  doc.save(`AFKBrothers_Motorcycles_${todayISO()}.pdf`);
}

export function exportPaymentsExcel(payments: Payment[]) {
  const rows = payments.map((p) => ({
    'Reference No': p.referenceNo,
    'Payment Date': p.paymentDate,
    'Customer Name': p.customerName,
    'Motorcycle Plate': p.registrationNumber,
    Package: p.packageLabel,
    'Total Due (RM)': p.totalDue,
    'Amount Paid (RM)': p.amountPaid,
    'Balance After (RM)': p.outstandingAfter,
    Method: p.paymentMethod,
    'Receipt Attached': p.hasReceipt ? p.receiptFileName : 'No',
    Notes: p.notes,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Payments');
  triggerDownload(wb, `AFKBrothers_Payments_${todayISO()}.xlsx`);
}

export function exportPaymentsPDF(payments: Payment[], facilityName: string) {
  const totalCollected = payments.reduce((sum, p) => sum + p.amountPaid, 0);
  const doc = createPdfDoc(
    `${facilityName} — Payment Ledger Report`,
    `${payments.length} transactions · Total Collected: ${formatRM(totalCollected, true)}`,
  );
  autoTable(doc, {
    startY: 74,
    head: [['Ref No', 'Date', 'Customer', 'Plate', 'Package', 'Amount Paid', 'Balance After', 'Method', 'Receipt']],
    body: payments.map((p) => [
      p.referenceNo,
      formatDateShort(p.paymentDate),
      p.customerName,
      p.registrationNumber,
      p.packageLabel,
      formatRM(p.amountPaid, true),
      formatRM(p.outstandingAfter, true),
      p.paymentMethod,
      p.hasReceipt ? 'Yes' : 'No',
    ]),
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 247, 249] },
  });
  doc.save(`AFKBrothers_Payments_${todayISO()}.pdf`);
}

export function exportSubscriptionsExcel(subscriptions: Subscription[]) {
  const rows = subscriptions.map((s) => ({
    'Subscription ID': s.subId,
    Customer: s.customerName,
    Plate: s.registrationNumber,
    Bay: s.bayCode || 'Unassigned',
    Package: s.packageLabel,
    'Start Date': s.startDate,
    'Expiry Date': s.expiryDate,
    'Renewal Date': s.renewalDate,
    'Fee (RM)': s.feeAmount,
    'Paid (RM)': s.amountPaid,
    'Outstanding (RM)': s.outstandingBalance,
    'Payment Status': s.paymentStatus,
    Status: s.status,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Subscriptions');
  triggerDownload(wb, `AFKBrothers_Subscriptions_${todayISO()}.xlsx`);
}

export function exportSubscriptionsPDF(subscriptions: Subscription[], facilityName: string) {
  const doc = createPdfDoc(
    `${facilityName} — Subscriptions & Renewal Report`,
    `${subscriptions.length} subscriptions`,
  );
  autoTable(doc, {
    startY: 74,
    head: [['Customer', 'Plate', 'Bay', 'Package', 'Start', 'Expiry', 'Fee', 'Paid', 'Balance', 'Status']],
    body: subscriptions.map((s) => [
      s.customerName,
      s.registrationNumber,
      s.bayCode || '—',
      s.packageLabel,
      formatDateShort(s.startDate),
      formatDateShort(s.expiryDate),
      formatRM(s.feeAmount),
      formatRM(s.amountPaid),
      formatRM(s.outstandingBalance),
      `${s.status} / ${s.paymentStatus}`,
    ]),
    styles: { fontSize: 8, cellPadding: 4.5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 247, 249] },
  });
  doc.save(`AFKBrothers_Subscriptions_${todayISO()}.pdf`);
}

export function exportBaysExcel(bays: StorageBay[]) {
  const rows = bays.map((b) => ({
    'Bay Code': b.bayCode,
    Zone: b.zone,
    Status: b.status,
    Plate: b.registrationNumber || '-',
    Customer: b.customerName || '-',
    'Check-In Date': b.checkInDate || '-',
    'Check-Out Date': b.checkOutDate || '-',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Storage Bays');
  triggerDownload(wb, `AFKBrothers_StorageBays_${todayISO()}.xlsx`);
}

export function exportWashRecordsExcel(records: WashRecord[]) {
  const rows = records.map((w) => ({
    'Wash ID': w.washId,
    'Wash Date': w.washDate,
    'Customer Name': w.customerName,
    'Motorcycle Plate': w.registrationNumber,
    'Subscription ID': w.subscriptionId,
    Package: w.packageLabel,
    'Wash Type': w.washType,
    'Handled By': w.handledBy || '-',
    Notes: w.notes || '-',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Bike Wash Records');
  triggerDownload(wb, `AFKBrothers_BikeWashes_${todayISO()}.xlsx`);
}

export function exportWashRecordsPDF(records: WashRecord[], facilityName: string) {
  const doc = createPdfDoc(
    `${facilityName} — Free Bike Wash Records`,
    `${records.length} complimentary normal wash redemption(s)`,
  );
  autoTable(doc, {
    startY: 74,
    head: [['Wash ID', 'Date', 'Customer', 'Plate', 'Package', 'Type', 'Handled By', 'Notes']],
    body: records.map((w) => [
      w.washId,
      formatDateShort(w.washDate),
      w.customerName,
      w.registrationNumber,
      w.packageLabel,
      w.washType,
      w.handledBy || '—',
      w.notes || '—',
    ]),
    styles: { fontSize: 8.5, cellPadding: 5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 247, 249] },
  });
  doc.save(`AFKBrothers_BikeWashes_${todayISO()}.pdf`);
}

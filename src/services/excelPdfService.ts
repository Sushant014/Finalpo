import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DispatchRecord,
  Plant,
  PoItem,
  PurchaseOrder,
  Vendor,
} from '../types/procurement';
import { formatCurrency, formatNumber } from '../utils/validation';

export interface ParsedPoImportRow {
  rowNumber: number;
  poNumber: string;
  plantCode: string;
  deliveryPlant?: string;
  vendorCode: string;
  supplyingPlant?: string;
  poCreationDate: string;
  poApprovalDate?: string;
  expectedDeliveryDate: string;
  currency: string;
  paymentTerms: string;
  buyerRemarks: string;
  eanUpc: string;
  materialCode: string;
  shortText: string;
  sp: string;
  size: string;
  pattern: string;
  materialGroup: string;
  orderedQty: number;
  uom: string;
  unitPrice: number;
  itemExpectedDate: string;
  itemRemarks: string;
}

export interface PoImportValidationError {
  rowNumber: number;
  poNumber: string;
  field: string;
  message: string;
}

export interface PoImportValidationResult {
  validRows: ParsedPoImportRow[];
  errors: PoImportValidationError[];
  groupedPoCount: number;
}

const TEMPLATE_HEADERS = [
  'Purchasing Document',
  'Plant Code',
  'Delivery Plant',
  'Vendor Code',
  'Vendor / Supplying Plant',
  'PO Creation Date',
  'Approval Date',
  'Delivery Date',
  'Currency',
  'Payment Terms',
  'Remarks',
  'EAN / UPC',
  'Material Code',
  'Short Text',
  'SP',
  'Size',
  'Pattern',
  'Material Group',
  'Ordered Quantity',
  'UOM',
  'Unit Price',
  'Item Delivery Date',
  'Item Remarks',
];

export function downloadPoImportTemplate(): void {
  const today = new Date().toISOString().slice(0, 10);
  const due = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const sampleRows = [
    [
      'PO-2026-1001',
      'PLT-01',
      'PLT-01 - Chicago Central Assembly Plant',
      'VND-101',
      'Surat Mill Unit 4',
      today,
      today,
      due,
      'USD',
      'Net 30',
      'Standard replenishment order',
      '8901234567890',
      'MAT-1001',
      'Industrial Cotton Twill Fabric',
      'SP-440',
      '150cm',
      'Solid Navy',
      'Textiles',
      500,
      'MTR',
      12.5,
      due,
      'Pack in waterproof rolls',
    ],
  ];
  const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...sampleRows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'PO_Import_Template');
  XLSX.writeFile(wb, 'PO_Bulk_Import_Template.xlsx');
}

function normalizeHeader(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function normalizeDateCell(val: unknown): string {
  if (typeof val === 'number') {
    const d = XLSX.SSF.parse_date_code(val);
    if (d && d.y && d.m && d.d) {
      const mm = String(d.m).padStart(2, '0');
      const dd = String(d.d).padStart(2, '0');
      return `${d.y}-${mm}-${dd}`;
    }
  }
  const s = String(val ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return s;
}

export async function parseAndValidatePoExcel(
  file: File,
  plants: Plant[],
  vendors: Vendor[],
  existingPoNumbers: Set<string>
): Promise<PoImportValidationResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      validRows: [],
      errors: [{ rowNumber: 0, poNumber: '', field: 'File', message: 'Workbook contains no sheets.' }],
      groupedPoCount: 0,
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rawRows.length === 0) {
    return {
      validRows: [],
      errors: [{ rowNumber: 0, poNumber: '', field: 'File', message: 'Spreadsheet has no data rows.' }],
      groupedPoCount: 0,
    };
  }

  const plantCodeMap = new Map(plants.map((p) => [p.plantCode.trim().toUpperCase(), p]));
  const vendorCodeMap = new Map(vendors.map((v) => [v.vendorCode.trim().toUpperCase(), v]));

  const validRows: ParsedPoImportRow[] = [];
  const errors: PoImportValidationError[] = [];
  const poSet = new Set<string>();

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2;
    const mapped: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw)) {
      mapped[normalizeHeader(k)] = v;
    }

    const getVal = (...keys: string[]): string => {
      for (const k of keys) {
        if (mapped[k] !== undefined && String(mapped[k]).trim() !== '') {
          return String(mapped[k]).trim();
        }
      }
      return '';
    };

    const poNumber = getVal('ponumber', 'purchasingdocument', 'po');
    const plantCode = getVal('plantcode', 'plant', 'purchasingplant');
    const deliveryPlant = getVal('deliveryplant', 'deliveryplantcode', 'receivingplant');
    const vendorCode = getVal('vendorcode', 'vendor', 'supplyingplant');
    const supplyingPlant = getVal('vendorsupplyingplant', 'supplyingplant');
    const poCreationDate = normalizeDateCell(mapped['pocreationdate'] ?? mapped['creationdate'] ?? new Date().toISOString().slice(0, 10));
    const rawApproval = mapped['poapprovaldate'] ?? mapped['approvaldate'];
    const poApprovalDate = rawApproval ? normalizeDateCell(rawApproval) : '';
    const expectedDeliveryDate = normalizeDateCell(mapped['expecteddeliverydate'] ?? mapped['deliverydate'] ?? '');
    const currency = (getVal('currency') || 'USD').toUpperCase();
    const paymentTerms = getVal('paymentterms') || 'Net 30';
    const buyerRemarks = getVal('buyerremarks', 'remarks');
    const eanUpc = getVal('eanupc', 'ean', 'upc');
    const materialCode = getVal('materialcode', 'material') || getVal('eanupc', 'ean', 'upc');
    const shortText = getVal('shorttext', 'materialdescription', 'description');
    const sp = getVal('sp');
    const size = getVal('size');
    const pattern = getVal('pattern');
    const materialGroup = getVal('materialgroup') || 'General';
    const orderedQty = Number(mapped['orderedqty'] ?? mapped['orderedquantity'] ?? mapped['quantity'] ?? mapped['qty'] ?? 0);
    const uom = getVal('uom', 'unitofmeasurement') || 'PCS';
    const unitPrice = Number(mapped['unitprice'] ?? mapped['price'] ?? 0);
    const itemExpectedDate = normalizeDateCell(mapped['itemexpecteddeliverydate'] ?? mapped['itemdeliverydate'] ?? expectedDeliveryDate);
    const itemRemarks = getVal('itemremarks');

    let rowValid = true;
    const pushErr = (field: string, message: string) => {
      rowValid = false;
      errors.push({ rowNumber, poNumber: poNumber || '—', field, message });
    };

    if (!poNumber || poNumber.length < 2) pushErr('PO Number', 'PO Number is required (min 2 chars).');
    if (poNumber && existingPoNumbers.has(poNumber.toUpperCase())) {
      pushErr('PO Number', `PO Number "${poNumber}" already exists in the database.`);
    }
    if (!plantCode || !plantCodeMap.has(plantCode.toUpperCase())) {
      pushErr('Plant Code', `Unknown Plant Code "${plantCode}". Register the plant first.`);
    }
    const matchedVendor = vendorCode ? vendorCodeMap.get(vendorCode.toUpperCase()) : undefined;
    if (!matchedVendor) {
      pushErr('Vendor Code', `Unknown Vendor Code "${vendorCode}".`);
    } else if (matchedVendor.status !== 'active') {
      pushErr('Vendor Code', `Vendor "${vendorCode}" is not active (status: ${matchedVendor.status}).`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(poCreationDate)) {
      pushErr('PO Creation Date', 'Valid YYYY-MM-DD creation date is required.');
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expectedDeliveryDate)) {
      pushErr('Expected Delivery Date', 'Valid YYYY-MM-DD expected delivery date is required.');
    }
    if (!materialCode) pushErr('Material Code', 'Material Code is required.');
    if (!shortText) pushErr('Short Text', 'Short Text / Material Description is required.');
    if (!Number.isFinite(orderedQty) || orderedQty <= 0) {
      pushErr('Ordered Qty', 'Ordered Qty must be greater than 0.');
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      pushErr('Unit Price', 'Unit Price must be 0 or positive.');
    }

    if (rowValid) {
      poSet.add(poNumber);
      validRows.push({
        rowNumber,
        poNumber,
        plantCode,
        deliveryPlant: deliveryPlant || undefined,
        vendorCode,
        supplyingPlant: supplyingPlant || matchedVendor?.supplyingPlant || undefined,
        poCreationDate,
        poApprovalDate: /^\d{4}-\d{2}-\d{2}$/.test(poApprovalDate) ? poApprovalDate : undefined,
        expectedDeliveryDate,
        currency,
        paymentTerms,
        buyerRemarks,
        eanUpc,
        materialCode,
        shortText,
        sp,
        size,
        pattern,
        materialGroup,
        orderedQty,
        uom,
        unitPrice,
        itemExpectedDate: /^\d{4}-\d{2}-\d{2}$/.test(itemExpectedDate) ? itemExpectedDate : expectedDeliveryDate,
        itemRemarks,
      });
    }
  });

  return {
    validRows,
    errors,
    groupedPoCount: poSet.size,
  };
}

export function exportValidationErrorsExcel(errors: PoImportValidationError[]): void {
  const rows = errors.map((e) => ({
    'Row #': e.rowNumber,
    'PO Number': e.poNumber,
    Field: e.field,
    'Validation Error': e.message,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Import_Errors');
  XLSX.writeFile(wb, `PO_Import_Error_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportPurchaseOrdersExcel(pos: PurchaseOrder[], items: PoItem[]): void {
  const headerRows = pos.map((po) => ({
    'PO Record ID': po.id,
    'Purchasing Document': po.poNumber,
    'Buyer Company': po.buyerCompanyName,
    'Plant Code': po.plantCode,
    'Plant Name': po.plantName,
    'Delivery Plant': po.deliveryPlant || `${po.plantCode} - ${po.plantName}`,
    'Vendor Code': po.vendorCode,
    'Vendor Name': po.vendorName,
    'Vendor / Supplying Plant': po.supplyingPlant || '',
    'Creation Date': po.poCreationDate,
    'Approval Date': po.poApprovalDate || '',
    'Delivery Date': po.expectedDeliveryDate,
    Month: po.month || '',
    Week: po.weekNumber || '',
    'Material Group': po.materialGroup || '',
    Currency: po.currency,
    'Payment Terms': po.paymentTerms || '',
    Remarks: po.buyerRemarks || '',
    'Cancellation Reason': po.cancellationReason || '',
    'PO Status': po.poStatus,
    'Confirmation Status': po.vendorConfirmationStatus,
    'Delivery Status': po.deliveryStatus,
    'Ordered Qty': po.totalOrderedQty,
    'Dispatched Qty': po.totalDispatchedQty,
    'Received Qty': po.totalReceivedQty,
    'Pending Dispatch': Math.max(0, po.totalOrderedQty - po.totalDispatchedQty),
    'Pending Receipt': Math.max(0, po.totalDispatchedQty - po.totalReceivedQty),
    'Total Amount': po.totalAmount,
  }));

  const lineRows = items.map((it) => ({
    'PO Record ID': it.poId,
    'Purchasing Document': it.poNumber,
    'Line #': it.lineNumber,
    'EAN / UPC': it.eanUpc || '',
    'Material Code': it.materialCode,
    'Short Text': it.shortText,
    SP: it.sp || '',
    Size: it.size || '',
    Pattern: it.pattern || '',
    'Material Group': it.materialGroup || '',
    'Ordered Quantity': it.orderedQty,
    'Dispatched Qty': it.dispatchedQty,
    'Received Qty': it.receivedQty,
    'Pending Dispatch': it.pendingDispatchQty,
    'Pending Receipt': it.pendingReceiptQty,
    UOM: it.uom,
    'Unit Price': it.unitPrice,
    'Line Amount': it.lineAmount,
    'Delivery Date': it.expectedDeliveryDate || '',
    Remarks: it.buyerRemarks || '',
    'Delivery Status': it.deliveryStatus,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(headerRows), 'Purchase_Orders');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(lineRows), 'PO_Line_Items');
  XLSX.writeFile(wb, `Purchase_Orders_Export_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportVendorPerformanceExcel(pos: PurchaseOrder[], vendors: Vendor[]): void {
  const vendorMap = new Map(vendors.map((v) => [v.id, v]));
  const stats = new Map<
    string,
    { code: string; name: string; pos: number; ordered: number; dispatched: number; received: number; amount: number; overdue: number }
  >();

  pos.forEach((po) => {
    const cur = stats.get(po.vendorId) || {
      code: po.vendorCode,
      name: po.vendorName,
      pos: 0,
      ordered: 0,
      dispatched: 0,
      received: 0,
      amount: 0,
      overdue: 0,
    };
    cur.pos += 1;
    cur.ordered += po.totalOrderedQty;
    cur.dispatched += po.totalDispatchedQty;
    cur.received += po.totalReceivedQty;
    cur.amount += po.totalAmount;
    if (po.deliveryStatus === 'Overdue') cur.overdue += 1;
    stats.set(po.vendorId, cur);
  });

  const rows = Array.from(stats.entries()).map(([vid, s]) => {
    const v = vendorMap.get(vid);
    const fulfillmentPct = s.ordered > 0 ? Number(((s.received / s.ordered) * 100).toFixed(1)) : 0;
    return {
      'Vendor Code': s.code,
      'Vendor Name': s.name,
      Email: v?.email || '',
      'Total POs': s.pos,
      'Ordered Qty': s.ordered,
      'Dispatched Qty': s.dispatched,
      'Received Qty': s.received,
      'Fulfillment %': fulfillmentPct,
      'Overdue POs': s.overdue,
      'Total PO Value': s.amount,
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Vendor_Report');
  XLSX.writeFile(wb, `Vendor_Performance_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportPlantReportExcel(pos: PurchaseOrder[]): void {
  const stats = new Map<
    string,
    { code: string; name: string; pos: number; open: number; completed: number; ordered: number; received: number; amount: number }
  >();

  pos.forEach((po) => {
    const cur = stats.get(po.plantId) || {
      code: po.plantCode,
      name: po.plantName,
      pos: 0,
      open: 0,
      completed: 0,
      ordered: 0,
      received: 0,
      amount: 0,
    };
    cur.pos += 1;
    if (po.poStatus === 'Completed') cur.completed += 1;
    else if (po.poStatus !== 'Cancelled') cur.open += 1;
    cur.ordered += po.totalOrderedQty;
    cur.received += po.totalReceivedQty;
    cur.amount += po.totalAmount;
    stats.set(po.plantId, cur);
  });

  const rows = Array.from(stats.values()).map((s) => ({
    'Plant Code': s.code,
    'Plant Name': s.name,
    'Total POs': s.pos,
    'Open POs': s.open,
    'Completed POs': s.completed,
    'Ordered Qty': s.ordered,
    'Received Qty': s.received,
    'Total Spend': s.amount,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Plant_Report');
  XLSX.writeFile(wb, `Plant_Distribution_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function exportDeliveryReportExcel(items: PoItem[], dispatches: DispatchRecord[]): void {
  const itemRows = items.map((it) => ({
    'PO Number': it.poNumber,
    'Line #': it.lineNumber,
    'Material Code': it.materialCode,
    'Short Text': it.shortText,
    SP: it.sp || '',
    Size: it.size || '',
    Pattern: it.pattern || '',
    'Ordered Qty': it.orderedQty,
    'Dispatched Qty': it.dispatchedQty,
    'Received Qty': it.receivedQty,
    'Pending Dispatch': it.pendingDispatchQty,
    'Pending Receipt': it.pendingReceiptQty,
    'Delivery Status': it.deliveryStatus,
    'Expected Delivery': it.expectedDeliveryDate || '',
  }));

  const dispatchRows = dispatches.map((d) => ({
    'Dispatch #': d.dispatchNumber,
    'PO Number': d.poNumber,
    'Material Code': d.materialCode,
    'Dispatch Date': d.dispatchDate,
    'Dispatch Qty': d.dispatchQty,
    'Received Qty': d.receivedQty,
    Transporter: d.transporterName,
    'Vehicle #': d.vehicleNumber || '',
    'LR / Tracking #': d.trackingNumber || '',
    'Expected Arrival': d.expectedArrivalDate || '',
    Status: d.dispatchStatus,
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemRows), 'Item_Delivery_Tracking');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dispatchRows), 'Dispatch_Log');
  XLSX.writeFile(wb, `Delivery_Tracking_Report_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function downloadPurchaseOrderPdf(po: PurchaseOrder, items: PoItem[]): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.text('PURCHASE ORDER', 36, 36);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Purchasing Document: ${po.poNumber}   |   Record ID: ${po.id}`, 36, 52);
  doc.text(`Status: ${po.poStatus}  |  Confirmation: ${po.vendorConfirmationStatus}`, pageWidth - 36, 38, { align: 'right' });
  doc.text(`Generated: ${new Date().toISOString().slice(0, 10)}`, pageWidth - 36, 52, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('BUYER & DELIVERY PLANT', 36, 90);
  doc.text('VENDOR / SUPPLYING PLANT', 310, 90);
  doc.text('ORDER SCHEDULE & REGISTER', 580, 90);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Company: ${po.buyerCompanyName}`, 36, 106);
  doc.text(`Plant: ${po.plantCode} - ${po.plantName}`, 36, 120);
  doc.text(`Delivery Plant: ${po.deliveryPlant || `${po.plantCode} - ${po.plantName}`}`, 36, 134);
  doc.text(`Payment Terms: ${po.paymentTerms || 'Standard'}`, 36, 148);

  doc.text(`Vendor: ${po.vendorCode} - ${po.vendorName}`, 310, 106);
  doc.text(`Supplying Plant: ${po.supplyingPlant || 'Main Facility'}`, 310, 120);
  doc.text(`Material Group: ${po.materialGroup || 'General'}`, 310, 134);
  doc.text(`Currency: ${po.currency}`, 310, 148);

  doc.text(`Creation Date: ${po.poCreationDate}   |   Approval Date: ${po.poApprovalDate || '—'}`, 580, 106);
  doc.text(`Delivery Date: ${po.expectedDeliveryDate}`, 580, 120);
  doc.text(`Month / Week: ${po.month || '—'} / W${po.weekNumber || '—'}`, 580, 134);

  autoTable(doc, {
    startY: 168,
    head: [[
      'Line',
      'Material Code',
      'EAN / UPC',
      'Short Text',
      'SP',
      'Size',
      'Pattern',
      'Ordered',
      'Dispatched',
      'Received',
      'UOM',
      'Unit Price',
      'Line Amount',
    ]],
    body: items.map((it) => [
      String(it.lineNumber),
      it.materialCode,
      it.eanUpc || '—',
      it.shortText,
      it.sp || '—',
      it.size || '—',
      it.pattern || '—',
      formatNumber(it.orderedQty),
      formatNumber(it.dispatchedQty),
      formatNumber(it.receivedQty),
      it.uom,
      formatCurrency(it.unitPrice, po.currency),
      formatCurrency(it.lineAmount, po.currency),
    ]),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [30, 58, 138], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      7: { halign: 'right' },
      8: { halign: 'right' },
      9: { halign: 'right' },
      11: { halign: 'right' },
      12: { halign: 'right' },
    },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 260;
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Total Ordered Qty: ${formatNumber(po.totalOrderedQty)}   |   Total Amount: ${formatCurrency(po.totalAmount, po.currency)}`,
    pageWidth - 36,
    finalY + 24,
    { align: 'right' }
  );

  if (po.buyerRemarks) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Buyer Remarks: ${po.buyerRemarks}`, 36, finalY + 24);
  }

  doc.save(`${po.poNumber}.pdf`);
}

export function downloadDeliveryReportPdf(
  title: string,
  pos: PurchaseOrder[],
  items: PoItem[]
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 56, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(title, 36, 35);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(`Generated: ${new Date().toISOString().slice(0, 10)}   |   POs: ${pos.length}   |   Line Items: ${items.length}`, pageWidth - 36, 35, { align: 'right' });

  autoTable(doc, {
    startY: 74,
    head: [[
      'PO Number',
      'Material Code',
      'Short Text',
      'SP',
      'Ordered',
      'Dispatched',
      'Received',
      'Pending Disp.',
      'Pending Rcpt.',
      'Delivery Status',
      'Expected Date',
    ]],
    body: items.map((it) => [
      it.poNumber,
      it.materialCode,
      it.shortText,
      it.sp || '—',
      formatNumber(it.orderedQty),
      formatNumber(it.dispatchedQty),
      formatNumber(it.receivedQty),
      formatNumber(it.pendingDispatchQty),
      formatNumber(it.pendingReceiptQty),
      it.deliveryStatus,
      it.expectedDeliveryDate || '—',
    ]),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [30, 58, 138], textColor: 255 },
  });

  doc.save(`Delivery_Report_${new Date().toISOString().slice(0, 10)}.pdf`);
}

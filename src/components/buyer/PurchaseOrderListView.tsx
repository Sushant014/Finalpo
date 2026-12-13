import React, { useMemo, useState } from 'react';
import { ArrowUpDown, FileDown, FilePlus2, FileSpreadsheet, Pencil, Search } from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import { downloadDeliveryReportPdf, exportPurchaseOrdersExcel } from '../../services/excelPdfService';
import { PurchaseOrder } from '../../types/procurement';
import { formatCurrency, formatNumber } from '../../utils/validation';
import { EmptyState, PaginationBar, SectionHeader, StatusTag, TableSkeleton } from '../common/UiPrimitives';

export function PurchaseOrderListView({
  data,
  isVendorView = false,
  onSelectPo,
  onEditPo,
  onCreateNew,
}: {
  data: ProcurementDataState;
  isVendorView?: boolean;
  onSelectPo: (po: PurchaseOrder) => void;
  onEditPo?: (po: PurchaseOrder) => void;
  onCreateNew?: () => void;
}) {
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [plantFilter, setPlantFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [weekFilter, setWeekFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortField, setSortField] = useState<'poCreationDate' | 'expectedDeliveryDate' | 'poNumber' | 'totalAmount'>('poCreationDate');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const months = useMemo(
    () => Array.from(new Set(data.purchaseOrders.map((p) => p.month).filter(Boolean))) as string[],
    [data.purchaseOrders]
  );

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();

    // Build quick lookup maps by PO id for line items and invoices
    const itemsByPo = new Map<string, typeof data.poItems>();
    data.poItems.forEach((it) => {
      const arr = itemsByPo.get(it.poId) || [];
      arr.push(it);
      itemsByPo.set(it.poId, arr);
    });
    const invoicesByPo = new Map<string, typeof data.invoices>();
    data.invoices.forEach((inv) => {
      const arr = invoicesByPo.get(inv.poId) || [];
      arr.push(inv);
      invoicesByPo.set(inv.poId, arr);
    });

    const list = data.purchaseOrders.filter((po) => {
      if (statusFilter !== 'ALL' && po.poStatus !== statusFilter && po.deliveryStatus !== statusFilter) {
        return false;
      }
      if (plantFilter !== 'ALL' && po.plantId !== plantFilter) return false;
      if (monthFilter !== 'ALL' && po.month !== monthFilter) return false;
      if (weekFilter && String(po.weekNumber || '') !== weekFilter.trim()) return false;
      if (dateFrom && po.poCreationDate < dateFrom) return false;
      if (dateTo && po.poCreationDate > dateTo) return false;

      if (!q) return true;
      if (
        po.id.toLowerCase().includes(q) ||
        po.poNumber.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q) ||
        po.vendorCode.toLowerCase().includes(q) ||
        (po.supplyingPlant || '').toLowerCase().includes(q) ||
        po.plantName.toLowerCase().includes(q) ||
        po.plantCode.toLowerCase().includes(q) ||
        (po.deliveryPlant || '').toLowerCase().includes(q) ||
        (po.materialGroup || '').toLowerCase().includes(q)
      ) {
        return true;
      }

      const poLines = itemsByPo.get(po.id) || [];
      if (
        poLines.some(
          (l) =>
            l.materialCode.toLowerCase().includes(q) ||
            (l.eanUpc || '').toLowerCase().includes(q) ||
            l.shortText.toLowerCase().includes(q) ||
            (l.materialGroup || '').toLowerCase().includes(q)
        )
      ) {
        return true;
      }

      const poInvs = invoicesByPo.get(po.id) || [];
      if (poInvs.some((inv) => inv.invoiceNumber.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'totalAmount') {
        cmp = a.totalAmount - b.totalAmount;
      } else {
        cmp = String(a[sortField] || '').localeCompare(String(b[sortField] || ''));
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [
    data.purchaseOrders,
    data.poItems,
    data.invoices,
    searchText,
    statusFilter,
    plantFilter,
    monthFilter,
    weekFilter,
    dateFrom,
    dateTo,
    sortField,
    sortAsc,
  ]);

  const paged = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page]
  );

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) setSortAsc(!sortAsc);
    else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  if (data.loading) {
    return (
      <div className="space-y-4">
        <SectionHeader title={isVendorView ? 'My Purchase Orders' : 'Purchase Orders'} />
        <TableSkeleton rows={8} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        title={isVendorView ? 'My Purchase Orders' : 'Purchase Orders'}
        subtitle={
          isVendorView
            ? 'Assigned purchase orders, confirmation status, and dispatch progress'
            : 'Search, filter, review, and export company purchase orders'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                const poIds = new Set(filtered.map((p) => p.id));
                exportPurchaseOrdersExcel(
                  filtered,
                  data.poItems.filter((i) => poIds.has(i.poId))
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => {
                const poIds = new Set(filtered.map((p) => p.id));
                downloadDeliveryReportPdf(
                  'Purchase Order Delivery Summary',
                  filtered,
                  data.poItems.filter((i) => poIds.has(i.poId))
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              Export PDF
            </button>
            {!isVendorView && onCreateNew && (
              <button
                type="button"
                onClick={onCreateNew}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                Create PO
              </button>
            )}
          </>
        }
      />

      {/* Search & Multi-Faceted Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
        <div className="lg:col-span-2 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => {
              setSearchText(e.target.value);
              setPage(1);
            }}
            placeholder="Search PO #, vendor, plant, material, EAN, invoice #..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">All Statuses</option>
          {!isVendorView && <option value="Draft">Draft</option>}
          <option value="Issued">Issued</option>
          <option value="Confirmed">Confirmed</option>
          <option value="In Progress">In Progress</option>
          <option value="Completed">Completed</option>
          <option value="Cancelled">Cancelled</option>
          <option value="Overdue">Overdue Delivery</option>
        </select>

        <select
          value={plantFilter}
          onChange={(e) => {
            setPlantFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">All Plants</option>
          {data.plants.map((pl) => (
            <option key={pl.id} value={pl.id}>
              {pl.plantCode} - {pl.name}
            </option>
          ))}
        </select>

        <select
          value={monthFilter}
          onChange={(e) => {
            setMonthFilter(e.target.value);
            setPage(1);
          }}
          className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
        >
          <option value="ALL">All Months</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5">
          <input
            type="number"
            min={1}
            max={53}
            placeholder="Week #"
            value={weekFilter}
            onChange={(e) => {
              setWeekFilter(e.target.value);
              setPage(1);
            }}
            className="w-20 px-2 py-1.5 text-xs border border-slate-300 rounded-md"
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            title="Creation Date From"
            className="flex-1 min-w-0 px-2 py-1.5 text-xs border border-slate-300 rounded-md"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            title="Creation Date To"
            className="flex-1 min-w-0 px-2 py-1.5 text-xs border border-slate-300 rounded-md"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No Purchase Orders Found"
          description={
            data.purchaseOrders.length === 0
              ? 'No purchase orders have been created yet.'
              : 'Adjust your search terms or date/status filters to view matching orders.'
          }
          action={
            !isVendorView && onCreateNew ? (
              <button
                type="button"
                onClick={onCreateNew}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
              >
                Create First Purchase Order
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('poNumber')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      PO Number <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2.5 font-medium">Plant / Delivery Plant</th>
                  {!isVendorView && <th className="text-left px-3 py-2.5 font-medium">Vendor</th>}
                  <th className="text-left px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('poCreationDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      Created / Approved <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('expectedDeliveryDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      Delivery Date <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-right px-3 py-2.5 font-medium">Ord / Disp / Rcpt</th>
                  <th className="text-right px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('totalAmount')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      Amount <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2.5 font-medium">PO Status</th>
                  <th className="text-left px-3 py-2.5 font-medium">Confirmation</th>
                  <th className="text-left px-4 py-2.5 font-medium">Delivery Status</th>
                  {!isVendorView && onEditPo && (
                    <th className="text-right px-3 py-2.5 font-medium">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((po) => {
                  const canEdit = po.poStatus !== 'Completed' && po.poStatus !== 'Cancelled';
                  return (
                    <tr
                      key={po.id}
                      onClick={() => onSelectPo(po)}
                      className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-2.5 font-mono-tabular font-semibold text-blue-700">
                        {po.poNumber}
                        <div className="text-[11px] font-sans font-normal text-slate-500">
                          {po.itemCount} line{po.itemCount === 1 ? '' : 's'} · {po.materialGroup || 'General'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-medium text-slate-800">{po.plantCode}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[160px]" title={po.deliveryPlant || po.plantName}>
                          {po.deliveryPlant || po.plantName}
                        </div>
                      </td>
                      {!isVendorView && (
                        <td className="px-3 py-2.5">
                          <div className="font-medium text-slate-800 truncate max-w-[160px]">{po.vendorName}</div>
                          <div className="text-[11px] font-mono-tabular text-slate-500">
                            {po.vendorCode}{po.supplyingPlant ? ` · ${po.supplyingPlant}` : ''}
                          </div>
                        </td>
                      )}
                      <td className="px-3 py-2.5 font-mono-tabular text-slate-700">
                        <div>{po.poCreationDate}</div>
                        <div className="text-[11px] text-slate-500">Appr: {po.poApprovalDate || '—'}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono-tabular text-slate-700">
                        {po.expectedDeliveryDate}
                        <div className="text-[11px] text-slate-500">
                          {po.month} · W{po.weekNumber}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular">
                        {formatNumber(po.totalOrderedQty)} / {formatNumber(po.totalDispatchedQty)} /{' '}
                        <span className="font-semibold text-slate-900">{formatNumber(po.totalReceivedQty)}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-slate-900">
                        {formatCurrency(po.totalAmount, po.currency)}
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusTag status={po.poStatus} />
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusTag status={po.vendorConfirmationStatus} />
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusTag status={po.deliveryStatus} />
                      </td>
                      {!isVendorView && onEditPo && (
                        <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onEditPo(po)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}

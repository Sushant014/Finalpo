import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  RotateCcw,
  Search,
  Truck,
} from 'lucide-react';
import { ProcurementDataState } from '../../hooks/useProcurementData';
import { exportPurchaseOrdersExcel } from '../../services/excelPdfService';
import { PurchaseOrder } from '../../types/procurement';
import {
  buildCalendarMonthGrid,
  CalendarDeliveryEvent,
  DashboardPoFilters,
  filterDashboardPurchaseOrders,
} from '../../utils/buyerDashboardMetrics';
import { formatCurrency, formatNumber } from '../../utils/validation';
import { EmptyState, PaginationBar, StatusTag } from '../common/UiPrimitives';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function UpcomingDeliveryCalendar({
  purchaseOrders,
  calendarEventsByDate,
  overduePos,
  upcomingPos,
  onSelectPo,
  onOpenTracking,
}: {
  purchaseOrders: PurchaseOrder[];
  calendarEventsByDate: Map<string, CalendarDeliveryEvent[]>;
  overduePos: PurchaseOrder[];
  upcomingPos: PurchaseOrder[];
  onSelectPo: (po: PurchaseOrder) => void;
  onOpenTracking: () => void;
}) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const initialDate = upcomingPos[0]?.expectedDeliveryDate || todayStr;
  const initialYear = Number(initialDate.slice(0, 4)) || new Date().getUTCFullYear();
  const initialMonth = (Number(initialDate.slice(5, 7)) || new Date().getUTCMonth() + 1) - 1;

  const [viewYear, setViewYear] = useState<number>(initialYear);
  const [viewMonth, setViewMonth] = useState<number>(initialMonth);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const poById = useMemo(
    () => new Map(purchaseOrders.map((p) => [p.id, p])),
    [purchaseOrders]
  );

  const cells = useMemo(() => buildCalendarMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const monthTitle = useMemo(() => {
    const d = new Date(Date.UTC(viewYear, viewMonth, 1));
    return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(d.getUTCFullYear());
    setViewMonth(d.getUTCMonth());
  };

  const jumpToToday = () => {
    const now = new Date();
    setViewYear(now.getUTCFullYear());
    setViewMonth(now.getUTCMonth());
    setSelectedDate(now.toISOString().slice(0, 10));
  };

  const selectedDayEvents = useMemo(
    () => calendarEventsByDate.get(selectedDate) || [],
    [calendarEventsByDate, selectedDate]
  );

  const monthEventCount = useMemo(() => {
    let count = 0;
    cells.forEach((c) => {
      if (c.inCurrentMonth) {
        count += (calendarEventsByDate.get(c.dateStr) || []).length;
      }
    });
    return count;
  }, [cells, calendarEventsByDate]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Upcoming Delivery Calendar</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live expected PO delivery dates and vendor promised schedules ·{' '}
            <span className="font-mono-tabular text-slate-700">{monthEventCount}</span> scheduled in {monthTitle}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="p-1.5 border border-slate-200 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2.5 py-1 text-xs font-semibold text-slate-900 min-w-[130px] text-center whitespace-nowrap">
            {monthTitle}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="p-1.5 border border-slate-200 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={jumpToToday}
            className="ml-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={onOpenTracking}
            className="ml-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tracking
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Calendar Grid */}
        <div className="lg:col-span-7 p-4 border-b lg:border-b-0 lg:border-r border-slate-200">
          <div className="grid grid-cols-7 gap-1 text-[11px] font-medium text-slate-500 pb-2">
            {WEEKDAYS.map((day) => (
              <div key={day} className="text-center py-1">
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const events = calendarEventsByDate.get(cell.dateStr) || [];
              const hasOverdue = events.some((e) => e.isOverdue);
              const hasPending = events.some((e) => !e.isCompleted && !e.isOverdue);
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr)}
                  className={`min-h-[58px] p-1.5 rounded border text-left transition-colors flex flex-col justify-between cursor-pointer ${
                    isSelected
                      ? 'border-blue-700 bg-blue-50/70'
                      : isToday
                      ? 'border-slate-400 bg-slate-50'
                      : cell.inCurrentMonth
                      ? 'border-slate-200 bg-white hover:bg-slate-50'
                      : 'border-slate-100 bg-slate-50/50 text-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`text-[11px] font-mono-tabular ${
                        isSelected
                          ? 'font-semibold text-blue-800'
                          : isToday
                          ? 'font-semibold text-slate-900'
                          : cell.inCurrentMonth
                          ? 'text-slate-700'
                          : 'text-slate-400'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    {isToday && (
                      <span className="text-[10px] font-medium text-blue-700">Now</span>
                    )}
                  </div>

                  {events.length > 0 && (
                    <div className="mt-1 space-y-0.5">
                      <div
                        className={`text-[10px] font-mono-tabular font-medium truncate ${
                          hasOverdue
                            ? 'text-red-700'
                            : hasPending
                            ? 'text-blue-700'
                            : 'text-emerald-700'
                        }`}
                      >
                        {events.length} {events.length === 1 ? 'item' : 'items'}
                      </div>
                      <div className="text-[10px] font-mono-tabular text-slate-500 truncate">
                        {events[0].poNumber}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
            <span>Select any day to inspect scheduled POs & vendor milestones.</span>
            <span className="text-red-700 font-medium">Red: Overdue</span>
            <span className="text-blue-700 font-medium">Blue: Scheduled</span>
            <span className="text-emerald-700 font-medium">Green: Completed</span>
          </div>
        </div>

        {/* Selected Date + Upcoming & Overdue Queue */}
        <div className="lg:col-span-5 flex flex-col divide-y divide-slate-200">
          <div className="p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <CalendarDays className="w-3.5 h-3.5 text-blue-700" />
                <span>Schedule for {selectedDate}</span>
              </div>
              <span className="text-[11px] font-mono-tabular text-slate-500">
                {selectedDayEvents.length} {selectedDayEvents.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {selectedDayEvents.length === 0 ? (
              <p className="mt-2.5 text-xs text-slate-500">
                No purchase orders or vendor schedules fall on {selectedDate}.
              </p>
            ) : (
              <div className="mt-2.5 divide-y divide-slate-100 max-h-44 overflow-y-auto">
                {selectedDayEvents.map((ev) => {
                  const po = poById.get(ev.poId);
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => po && onSelectPo(po)}
                      className="w-full text-left py-2 flex items-center justify-between gap-2 hover:bg-slate-50 px-1.5 rounded cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          <span className="font-mono-tabular text-blue-700">{ev.poNumber}</span>
                          <span className="text-slate-400 mx-1.5">·</span>
                          <span className="font-normal text-slate-700">{ev.vendorName}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          {ev.plantCode} · Qty {formatNumber(ev.plannedQty)} ·{' '}
                          {ev.kind === 'vendor_schedule' ? 'Promised Milestone' : 'PO Expected Date'}
                        </div>
                      </div>
                      <StatusTag status={ev.statusLabel} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-4 flex-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900">
                Priority Delivery Queue ({overduePos.length} Overdue · {upcomingPos.length} Upcoming)
              </span>
            </div>

            {overduePos.length === 0 && upcomingPos.length === 0 ? (
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>All open purchase orders are on track or delivered.</span>
              </div>
            ) : (
              <div className="mt-2.5 divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {overduePos.slice(0, 4).map((po) => (
                  <button
                    key={`ov_${po.id}`}
                    type="button"
                    onClick={() => onSelectPo(po)}
                    className="w-full text-left py-2 px-1.5 flex items-center justify-between gap-2 hover:bg-red-50/40 rounded cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                        <span className="font-mono-tabular">{po.poNumber}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-normal text-slate-600 truncate">{po.vendorName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                        Due {po.expectedDeliveryDate} · Recv {formatNumber(po.totalReceivedQty)} /{' '}
                        {formatNumber(po.totalOrderedQty)}
                      </div>
                    </div>
                    <StatusTag status="Overdue" />
                  </button>
                ))}
                {upcomingPos.slice(0, 5).map((po) => (
                  <button
                    key={`up_${po.id}`}
                    type="button"
                    onClick={() => onSelectPo(po)}
                    className="w-full text-left py-2 px-1.5 flex items-center justify-between gap-2 hover:bg-slate-50 rounded cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                        <Truck className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                        <span className="font-mono-tabular">{po.poNumber}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-normal text-slate-600 truncate">{po.vendorName}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                        Due {po.expectedDeliveryDate} · {po.plantCode}
                      </div>
                    </div>
                    <StatusTag status={po.deliveryStatus} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DashboardSearchablePoTable({
  data,
  filters,
  onFiltersChange,
  onSelectPo,
  onCreateNew,
  tableRef,
}: {
  data: ProcurementDataState;
  filters: DashboardPoFilters;
  onFiltersChange: (next: DashboardPoFilters) => void;
  onSelectPo: (po: PurchaseOrder) => void;
  onCreateNew: () => void;
  tableRef?: React.RefObject<HTMLDivElement | null>;
}) {
  const [sortField, setSortField] = useState<'poCreationDate' | 'expectedDeliveryDate' | 'poNumber' | 'totalAmount'>('poCreationDate');
  const [sortAsc, setSortAsc] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const filtered = useMemo(() => {
    const list = filterDashboardPurchaseOrders(
      data.purchaseOrders,
      data.poItems,
      data.invoices,
      filters
    );
    return [...list].sort((a, b) => {
      const cmp =
        sortField === 'totalAmount'
          ? a.totalAmount - b.totalAmount
          : String(a[sortField] || '').localeCompare(String(b[sortField] || ''));
      return sortAsc ? cmp : -cmp;
    });
  }, [data.purchaseOrders, data.poItems, data.invoices, filters, sortField, sortAsc]);

  const paged = useMemo(
    () => filtered.slice((page - 1) * pageSize, page * pageSize),
    [filtered, page]
  );

  const toggleSort = (field: typeof sortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(false);
    }
  };

  const hasActiveFilters =
    filters.searchText.trim() !== '' ||
    filters.statusFilter !== 'ALL' ||
    filters.vendorFilter !== 'ALL' ||
    filters.plantFilter !== 'ALL';

  const resetFilters = () => {
    setPage(1);
    onFiltersChange({
      searchText: '',
      statusFilter: 'ALL',
      vendorFilter: 'ALL',
      plantFilter: 'ALL',
    });
  };

  const updateFilter = (patch: Partial<DashboardPoFilters>) => {
    setPage(1);
    onFiltersChange({ ...filters, ...patch });
  };

  return (
    <div ref={tableRef} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Purchase Orders Explorer</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live searchable ledger across PO numbers, vendors, plants, materials, and invoices ·{' '}
            <span className="font-mono-tabular text-slate-700">{filtered.length}</span> of{' '}
            <span className="font-mono-tabular text-slate-700">{data.purchaseOrders.length}</span> POs
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Filters
            </button>
          )}
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => {
              const ids = new Set(filtered.map((p) => p.id));
              exportPurchaseOrdersExcel(
                filtered,
                data.poItems.filter((it) => ids.has(it.poId))
              );
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-3.5 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
        <div className="lg:col-span-5 relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.searchText}
            onChange={(e) => updateFilter({ searchText: e.target.value })}
            placeholder="Search PO #, vendor, plant, material code, SP, EAN, invoice #..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
          />
        </div>

        <select
          value={filters.statusFilter}
          onChange={(e) => updateFilter({ statusFilter: e.target.value })}
          className="lg:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
        >
          <option value="ALL">All PO States</option>
          <option value="OPEN">Open POs</option>
          <option value="AWAITING_CONFIRMATION">Awaiting Confirmation</option>
          <option value="PENDING_DELIVERY">Pending Deliveries</option>
          <option value="OVERDUE">Overdue POs</option>
          <option value="Completed">Completed POs</option>
          <option value="Cancelled">Cancelled</option>
          <option value="Draft">Draft</option>
          <option value="Issued">Issued</option>
          <option value="Confirmed">Confirmed</option>
          <option value="In Progress">In Progress</option>
        </select>

        <select
          value={filters.vendorFilter}
          onChange={(e) => updateFilter({ vendorFilter: e.target.value })}
          className="lg:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
        >
          <option value="ALL">All Vendors</option>
          {data.vendors.map((v) => (
            <option key={v.id} value={v.id}>
              {v.vendorCode} - {v.name}
            </option>
          ))}
        </select>

        <select
          value={filters.plantFilter}
          onChange={(e) => updateFilter({ plantFilter: e.target.value })}
          className="lg:col-span-2 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
        >
          <option value="ALL">All Plants</option>
          {data.plants.map((pl) => (
            <option key={pl.id} value={pl.id}>
              {pl.plantCode} - {pl.name}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="No Matching Purchase Orders"
            description={
              data.purchaseOrders.length === 0
                ? 'Create your first purchase order to populate live dashboard tracking and analytics.'
                : 'No purchase orders matched the active search query or filters.'
            }
            action={
              data.purchaseOrders.length === 0 ? (
                <button
                  type="button"
                  onClick={onCreateNew}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800 cursor-pointer"
                >
                  Create Purchase Order
                </button>
              ) : (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                >
                  Clear All Filters
                </button>
              )
            }
          />
        </div>
      ) : (
        <>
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
                  <th className="text-left px-3 py-2.5 font-medium">Vendor</th>
                  <th className="text-left px-3 py-2.5 font-medium">Plant</th>
                  <th className="text-left px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('poCreationDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      Created <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-left px-3 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('expectedDeliveryDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                    >
                      Due Date <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="text-right px-3 py-2.5 font-medium">Ord / Disp / Recv</th>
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
                  <th className="text-left px-4 py-2.5 font-medium">Delivery</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((po) => (
                  <tr
                    key={po.id}
                    onClick={() => onSelectPo(po)}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-mono-tabular font-semibold text-blue-700">{po.poNumber}</div>
                      <div className="text-[11px] text-slate-500">
                        {po.itemCount} line{po.itemCount === 1 ? '' : 's'} · {po.materialGroup || 'General'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-800 truncate max-w-[160px]">{po.vendorName}</div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">{po.vendorCode}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-800">{po.plantCode}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[130px]">{po.plantName}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular text-slate-700 whitespace-nowrap">
                      {po.poCreationDate}
                    </td>
                    <td className="px-3 py-2.5 font-mono-tabular text-slate-700 whitespace-nowrap">
                      <div>{po.expectedDeliveryDate}</div>
                      <div className="text-[11px] text-slate-500">
                        {po.month} · W{po.weekNumber}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular whitespace-nowrap">
                      {formatNumber(po.totalOrderedQty)} / {formatNumber(po.totalDispatchedQty)} /{' '}
                      <span className="font-semibold text-slate-900">{formatNumber(po.totalReceivedQty)}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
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
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PaginationBar page={page} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

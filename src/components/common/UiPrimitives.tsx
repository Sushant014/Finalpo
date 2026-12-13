import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  X,
  XCircle,
} from 'lucide-react';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const TONE_MAP: Record<Tone, { wrap: string; Icon: React.ComponentType<{ className?: string }> }> = {
  neutral: { wrap: 'bg-slate-100 text-slate-700 border-slate-200', Icon: Info },
  info: { wrap: 'bg-blue-50 text-blue-800 border-blue-200', Icon: Info },
  success: { wrap: 'bg-emerald-50 text-emerald-800 border-emerald-200', Icon: CheckCircle2 },
  warning: { wrap: 'bg-amber-50 text-amber-800 border-amber-200', Icon: Clock },
  danger: { wrap: 'bg-red-50 text-red-800 border-red-200', Icon: XCircle },
};

export function getStatusTone(status: string): Tone {
  const s = (status || '').toLowerCase();
  if (
    s.includes('completed') ||
    s.includes('accepted') ||
    s.includes('verified') ||
    s.includes('approved') ||
    s.includes('fully received') ||
    s === 'active' ||
    s === 'confirmed'
  ) {
    return 'success';
  }
  if (
    s.includes('rejected') ||
    s.includes('cancelled') ||
    s.includes('overdue') ||
    s === 'inactive' ||
    s === 'revoked'
  ) {
    return 'danger';
  }
  if (
    s.includes('pending') ||
    s.includes('amendment') ||
    s.includes('partial') ||
    s.includes('hold') ||
    s.includes('review') ||
    s.includes('proposed') ||
    s.includes('conditional')
  ) {
    return 'warning';
  }
  if (s.includes('issued') || s.includes('dispatched') || s.includes('transit') || s.includes('progress')) {
    return 'info';
  }
  return 'neutral';
}

export function StatusTag({ status }: { status: string }) {
  const tone = getStatusTone(status);
  const { wrap, Icon } = TONE_MAP[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium border rounded whitespace-nowrap shrink-0 ${wrap}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{status}</span>
    </span>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200">
      <div>
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-600">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function KpiTile({
  label,
  value,
  subtext,
  tone = 'neutral',
  onClick,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: Tone;
  onClick?: () => void;
}) {
  const valueTone =
    tone === 'danger'
      ? 'text-red-700'
      : tone === 'warning'
      ? 'text-amber-700'
      : tone === 'success'
      ? 'text-emerald-700'
      : tone === 'info'
      ? 'text-blue-700'
      : 'text-slate-900';

  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`text-left bg-white border border-slate-200 rounded-lg p-4 transition-colors ${
        onClick ? 'hover:border-blue-300 cursor-pointer' : ''
      }`}
    >
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={`mt-1.5 text-2xl font-semibold font-mono-tabular ${valueTone}`}>{value}</div>
      {subtext && <div className="mt-1 text-xs text-slate-500 truncate">{subtext}</div>}
    </Tag>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
      <div className="mx-auto w-10 h-10 rounded-md bg-slate-100 text-slate-500 flex items-center justify-center mb-3">
        <Info className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      <div className="h-10 bg-slate-50 border-b border-slate-200" />
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="h-11 px-4 flex items-center gap-4">
            <div className="h-3.5 w-24 bg-slate-200 rounded animate-pulse" />
            <div className="h-3.5 w-40 bg-slate-100 rounded animate-pulse" />
            <div className="h-3.5 w-28 bg-slate-100 rounded animate-pulse ml-auto" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string; onDismiss?: () => void }) {
  return (
    <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 flex items-start gap-3 text-sm">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
      <div className="flex-1 min-w-0 break-words">{message}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-red-700 hover:text-red-900 p-0.5"
          aria-label="Dismiss error"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

export function PaginationBar({
  page,
  pageSize,
  total,
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(total, page * pageSize);

  return (
    <div className="flex items-center justify-between px-4 py-2.5 bg-white border-t border-slate-200 text-xs text-slate-600">
      <span className="tabular-nums">
        Showing {start}–{end} of {total} records
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          Prev
        </button>
        <span className="px-2 font-mono-tabular">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-slate-200 rounded bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          Next
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]">
      <div
        className={`w-full ${maxWidth} bg-white border border-slate-200 rounded-lg shadow-xl max-h-[90vh] flex flex-col`}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 rounded"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

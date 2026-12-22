import { SEVERITY_META, STATUS_META } from '../../data/demoReports';
import { ReportStatus, SeverityLevel } from '../../types/civic';
import { SeverityIcon, StatusIcon } from './Icons';

export function StatusText({ status }: { status: ReportStatus }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${meta.textClass} whitespace-nowrap`}>
      <StatusIcon status={status} className="w-3.5 h-3.5 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
}

export function SeverityText({ severity }: { severity: SeverityLevel }) {
  const meta = SEVERITY_META[severity];
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${meta.textClass} whitespace-nowrap`}>
      <SeverityIcon severity={severity} className="w-3.5 h-3.5 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
}

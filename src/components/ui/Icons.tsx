import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Construction,
  Droplets,
  Eye,
  LightbulbOff,
  Trash2,
  Wrench,
} from 'lucide-react';
import { IssueCategory, ReportStatus, SeverityLevel } from '../../types/civic';

export function CategoryIcon({
  category,
  className = 'w-4 h-4',
}: {
  category: IssueCategory;
  className?: string;
}) {
  switch (category) {
    case IssueCategory.RoadDamage:
      return <Construction className={className} aria-hidden="true" />;
    case IssueCategory.WasteManagement:
      return <Trash2 className={className} aria-hidden="true" />;
    case IssueCategory.BrokenStreetlights:
      return <LightbulbOff className={className} aria-hidden="true" />;
    case IssueCategory.DrainageProblems:
      return <Droplets className={className} aria-hidden="true" />;
  }
}

export function StatusIcon({
  status,
  className = 'w-3.5 h-3.5',
}: {
  status: ReportStatus;
  className?: string;
}) {
  switch (status) {
    case ReportStatus.Submitted:
      return <Clock className={className} aria-hidden="true" />;
    case ReportStatus.UnderReview:
      return <Eye className={className} aria-hidden="true" />;
    case ReportStatus.Assigned:
      return <Wrench className={className} aria-hidden="true" />;
    case ReportStatus.Resolved:
      return <CheckCircle2 className={className} aria-hidden="true" />;
  }
}

export function SeverityIcon({
  severity,
  className = 'w-3.5 h-3.5',
}: {
  severity: SeverityLevel;
  className?: string;
}) {
  if (severity === SeverityLevel.Urgent || severity === SeverityLevel.High) {
    return <AlertTriangle className={className} aria-hidden="true" />;
  }
  return <Clock className={className} aria-hidden="true" />;
}

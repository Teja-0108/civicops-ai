export function DemoBadge({ label = 'DEMO DATA' }: { label?: string }) {
  return (
    <span className="inline-flex items-center text-[11px] font-mono font-semibold tracking-wide text-purple-700 bg-purple-50 border border-purple-200 rounded px-1.5 py-0.5 whitespace-nowrap shrink-0">
      {label}
    </span>
  );
}

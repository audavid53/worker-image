import { cn } from "@/lib/utils";

/** Frontyr mark: a rounded green tile with a viewfinder corner and a play triangle. */
export function FrontyrMark({ className, animated = false }: { className?: string; animated?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-8", className)} aria-label="Frontyr">
      <defs>
        <linearGradient id="fy-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#B4E05A" />
          <stop offset=".55" stopColor="#7AB82B" />
          <stop offset="1" stopColor="#4E9A1A" />
        </linearGradient>
      </defs>
      <rect className={animated ? "h2" : undefined} width="24" height="24" rx="7" fill="url(#fy-g)" />
      <g className={animated ? "h1" : undefined} fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 9V6.5A.5.5 0 0 1 6.5 6H9" />
        <path d="M18 15v2.5a.5.5 0 0 1-.5.5H15" />
        <path d="M10.2 9.2v5.6c0 .5.5.8.9.5l4.2-2.8a.6.6 0 0 0 0-1l-4.2-2.8c-.4-.3-.9 0-.9.5Z" fill="#fff" />
      </g>
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-[17px] font-extrabold tracking-tight", className)}>
      <FrontyrMark className="size-7" />
      <span>
        Frontyr<span className="text-brand-500">.ai</span>
      </span>
    </span>
  );
}

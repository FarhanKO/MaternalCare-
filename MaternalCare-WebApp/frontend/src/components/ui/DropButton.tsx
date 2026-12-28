import { X } from 'lucide-react';

/** The small red ✕ that takes a chosen file out again. It grows a little under the pointer or a finger. */
export function DropButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="group grid h-9 w-9 flex-none place-items-center rounded-full">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-rose-500/15 text-rose-600 ring-1 ring-rose-500/20 transition duration-150 ease-out group-hover:scale-[1.18] group-hover:bg-rose-500/25 group-active:scale-[1.18] group-active:bg-rose-500/25">
        <X className="h-3.5 w-3.5" strokeWidth={2.75} />
      </span>
    </button>
  );
}

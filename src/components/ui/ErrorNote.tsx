import { AlertTriangle } from "lucide-react";

interface ErrorNoteProps {
  /** What did not work, in the user's words. */
  title: string;
  /** The technical reason, when there is one. */
  detail?: string | null;
  action?: { label: string; onClick: () => void };
}

export default function ErrorNote({ title, detail, action }: ErrorNoteProps) {
  return (
    <div role="alert" className="flex items-start gap-3 p-3 rounded-lg bg-red-50 dark:bg-red-900/10 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400">
      <AlertTriangle size={14} className="mt-0.5 flex-shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        {detail && <p className="text-xs mt-0.5 break-words">{detail}</p>}
      </div>
      {action && (
        <button onClick={action.onClick} className="text-sm font-medium underline flex-shrink-0">
          {action.label}
        </button>
      )}
    </div>
  );
}

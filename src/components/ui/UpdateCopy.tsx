import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Archive } from "lucide-react";
import * as bridge from "../../lib/bridge";

const SEEN_KEY = "omnilingo-update-copy-seen";

/**
 * Where the data removed by an update was kept. On every page until it is closed, and always
 * in the settings.
 */
export default function UpdateCopy({ closable = false }: { closable?: boolean }) {
  const { t } = useTranslation();
  const [paths, setPaths] = useState<string[]>([]);
  const [seen, setSeen] = useState(() => (closable ? localStorage.getItem(SEEN_KEY) : null));

  useEffect(() => {
    bridge.getUpdateCopies().then((found) => setPaths(found ?? [])).catch(() => {});
  }, []);

  const list = paths.join("\n");
  if (!list || seen === list) return null;
  return (
    <div role="status" className="flex items-start gap-3 p-4 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/10 text-amber-800 dark:text-amber-300">
      <Archive size={16} className="mt-0.5 flex-shrink-0" />
      <div className="min-w-0 flex-1 text-sm">
        <p>{t("app.updateCopy")}</p>
        {paths.map((path) => (
          <p key={path} className="mt-1 text-xs font-mono break-all select-text">{path}</p>
        ))}
      </div>
      {closable && (
        <button
          onClick={() => {
            localStorage.setItem(SEEN_KEY, list);
            setSeen(list);
          }}
          className="text-sm font-medium underline flex-shrink-0"
        >
          {t("common.close")}
        </button>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";

/** A link in a box, with a button that copies it. It says "Copied" only when the copy really worked. */
function useCopy(url: string) {
  const [said, setSaid] = useState<string | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setSaid("Copied");
    } catch {
      setSaid("Could not copy. Select the link and copy it");
    }
    setTimeout(() => setSaid(null), 4000);
  };
  return { said, copy };
}

export function CopyLink({ url, label = "Copy the link" }: { url: string; label?: string }) {
  const { said, copy } = useCopy(url);
  return (
    <div className="copyrow">
      <p className="copy">{url}</p>
      <button type="button" className="btn sm" onClick={copy} aria-live="polite">
        {said ?? label}
      </button>
    </div>
  );
}

/** Only the button, for the quick-action row on the vendor page. */
export function CopyButton({ url, label }: { url: string; label: string }) {
  const { said, copy } = useCopy(url);
  return (
    <button type="button" className="btn sm" onClick={copy} aria-live="polite">
      {said ?? label}
    </button>
  );
}

"use client";
import { useId, useState } from "react";

/**
 * A text box with an instant plain-code check. The problem shows under the box once the person leaves it
 * (or presses send), and screen readers hear it too. The check only catches typing mistakes: it decides nothing.
 */
export function CheckedInput({
  label,
  value,
  onChange,
  check,
  hint,
  show = false,
  type = "text",
  inputMode,
  autoComplete = "off",
  maxLength = 120,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  check: (v: string) => string | null;
  hint?: string;
  show?: boolean; // show the problem even before the box is left, for example after pressing send
  type?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  autoComplete?: string;
  maxLength?: number;
  placeholder?: string;
}) {
  const id = useId();
  const [left, setLeft] = useState(false);
  const problem = left || show ? check(value) : null;
  return (
    // The label names the box; the problem and the hint only describe it, so its name never changes.
    <div className="field">
      <label htmlFor={id}>
        <span>{label}</span>
      </label>
      <input
        id={id}
        type={type}
        value={value}
        inputMode={inputMode}
        autoComplete={autoComplete}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-invalid={problem ? true : undefined}
        aria-describedby={`${id}-p ${hint ? `${id}-h` : ""}`.trim()}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => setLeft(true)}
      />
      <em className="fe" id={`${id}-p`} aria-live="polite">
        {problem ?? ""}
      </em>
      {hint && (
        <em className="fh small" id={`${id}-h`}>
          {hint}
        </em>
      )}
    </div>
  );
}

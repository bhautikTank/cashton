"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { CircleCheck, Pencil } from "lucide-react";

import { normalizeName, ui, validateName } from "./demo";

interface FullNameCardProps {
  value: string;
  onSave: (name: string) => void;
  /** Tells the page whether this field is being edited (Save Changes waits for it). */
  onEditingChange?: (editing: boolean) => void;
}

/** Full name field: value with a pencil button → input with Save / Cancel. No OTP. Demo (local state) only. */
export default function FullNameCard({ value, onSave, onEditingChange }: FullNameCardProps) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<"input" | "edit" | null>(null);

  // Move focus after the view changes (into the field on Edit, back to the pencil on Save / Cancel).
  useEffect(() => {
    const target = focusAfter.current === "input" ? inputRef.current : focusAfter.current === "edit" ? editRef.current : null;
    target?.focus();
    focusAfter.current = null;
  }, [editing]);

  const startEdit = () => {
    setDraft(value);
    setError(null);
    setNotice(null);
    focusAfter.current = "input";
    setEditing(true);
    onEditingChange?.(true);
  };

  const cancel = () => {
    setError(null);
    focusAfter.current = "edit";
    setEditing(false);
    onEditingChange?.(false);
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = normalizeName(draft);
    const problem = validateName(name, value);
    if (problem) {
      setError(problem);
      inputRef.current?.focus();
      return;
    }
    onSave(name);
    setNotice("Demo only: your name has been updated in this preview. It hasn’t been saved and will reset when you reload the page.");
    focusAfter.current = "edit";
    setEditing(false);
    onEditingChange?.(false);
  };

  const label = (
    <h2 id={`${id}-title`} className={ui.boxLabel}>
      Full Name
    </h2>
  );

  return (
    <section aria-labelledby={`${id}-title`} className={ui.column}>
      {!editing ? (
        <div className={`${ui.box} ${ui.boxIdle}`}>
          {label}
          <p className={ui.value}>{value || <span className={ui.empty}>Not added</span>}</p>
          <button ref={editRef} type="button" onClick={startEdit} aria-label="Edit full name" className={ui.edit}>
            <Pencil aria-hidden="true" className="size-5" strokeWidth={2.25} />
          </button>
        </div>
      ) : (
        <form noValidate onSubmit={save}>
          <div className={`${ui.box} ${error ? ui.boxError : ui.boxEditing}`}>
            {label}
            <input
              ref={inputRef}
              id={`${id}-input`}
              type="text"
              autoComplete="name"
              maxLength={50}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (error) setError(null);
              }}
              aria-labelledby={`${id}-title`}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              className={ui.boxInput}
            />
          </div>
          {error && (
            <p id={`${id}-error`} role="alert" className={ui.error}>
              {error}
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="submit" className={ui.primary}>
              Save
            </button>
            <button type="button" onClick={cancel} className={ui.secondary}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {notice && !editing && (
        <p role="status" className={`${ui.notice} mt-3`}>
          <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
          {notice}
        </p>
      )}
    </section>
  );
}

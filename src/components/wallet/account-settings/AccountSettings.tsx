"use client";

import { useRef, useState } from "react";
import { CircleCheck } from "lucide-react";

import FullNameCard from "./FullNameCard";
import VerifiedContactCard from "./VerifiedContactCard";
import {
  DEMO_ACCOUNT,
  formatPhone,
  normalizeEmail,
  normalizePhone,
  ui,
  validateEmail,
  validatePhone,
} from "./demo";

type Field = "fullName" | "email" | "phone";

const FIELD_LABELS: Record<Field, string> = { fullName: "Full Name", email: "Email Address", phone: "Phone Number" };
const EMPTY_MESSAGES: Record<Field, string> = {
  fullName: "Add your full name.",
  email: "Add your email address.",
  phone: "Add your phone number.",
};

type Account = Record<Field, string>;
type Message = { kind: "success" | "error"; text: string };

/**
 * Account Settings (frontend only): sample details kept in local state, so every change resets on reload.
 * No backend and no real OTP. Save Changes and Delete Account act on this local state only.
 */
export default function AccountSettings() {
  const [account, setAccount] = useState<Account>(DEMO_ACCOUNT);
  const [editing, setEditing] = useState<Record<Field, boolean>>({ fullName: false, email: false, phone: false });
  const [message, setMessage] = useState<Message | null>(null);
  const [deleteNotice, setDeleteNotice] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);

  const setFieldEditing = (field: Field) => (value: boolean) => {
    setEditing((current) => ({ ...current, [field]: value }));
    if (value) {
      setMessage(null);
      setDeleteNotice(false);
    }
  };

  const saveChanges = () => {
    setDeleteNotice(false);
    const open = (Object.keys(editing) as Field[]).filter((field) => editing[field]);
    if (open.length) {
      setMessage({
        kind: "error",
        text: `Save or cancel your changes to ${open.map((field) => FIELD_LABELS[field]).join(" and ")} first.`,
      });
      return;
    }
    const missing = (Object.keys(account) as Field[]).filter((field) => !account[field]);
    if (missing.length) {
      setMessage({ kind: "error", text: missing.map((field) => EMPTY_MESSAGES[field]).join(" ") });
      return;
    }
    setMessage({ kind: "success", text: "Changes saved for this session. They’ll reset when you reload the page." });
  };

  const confirmDelete = () => {
    setAccount({ fullName: "", email: "", phone: "" });
    setMessage(null);
    setDeleteNotice(true);
    dialogRef.current?.close();
  };

  return (
    <div className="flex flex-col gap-9 sm:gap-10">
      <FullNameCard
        value={account.fullName}
        onSave={(fullName) => setAccount((a) => ({ ...a, fullName }))}
        onEditingChange={setFieldEditing("fullName")}
      />

      <VerifiedContactCard
        title="Email Address"
        noun="email address"
        channel="email"
        value={account.email}
        onVerified={(email) => setAccount((a) => ({ ...a, email }))}
        onEditingChange={setFieldEditing("email")}
        inputLabel="New email address"
        inputType="email"
        inputMode="email"
        autoComplete="email"
        maxLength={254}
        placeholder="name@example.com"
        normalize={normalizeEmail}
        validate={validateEmail}
        format={(email) => email}
      />

      <VerifiedContactCard
        title="Phone Number"
        noun="phone number"
        channel="SMS"
        value={account.phone}
        onVerified={(phone) => setAccount((a) => ({ ...a, phone }))}
        onEditingChange={setFieldEditing("phone")}
        inputLabel="New mobile number"
        inputType="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder="98765 43210"
        prefix="+91"
        normalize={normalizePhone}
        validate={validatePhone}
        format={formatPhone}
      />

      {/* Page actions, laid out like the reference: full-width Save Changes, Delete Account link below. */}
      <div className={`${ui.column} sm:mt-2`}>
        <button type="button" onClick={saveChanges} className={`${ui.primary} h-[55px] w-full text-[17px]`}>
          Save Changes
        </button>

        <div aria-live="polite">
          {message && (
            <p
              role={message.kind === "error" ? "alert" : "status"}
              className={message.kind === "error" ? `${ui.error} mt-3` : `${ui.notice} mt-3`}
            >
              {message.kind === "success" && <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />}
              {message.text}
            </p>
          )}
          {deleteNotice && (
            <p role="status" className={`${ui.notice} mt-3`}>
              <CircleCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
              Your account details have been cleared from this page. Reload the page to restore them.
            </p>
          )}
        </div>

        <button
          ref={deleteButtonRef}
          type="button"
          onClick={() => dialogRef.current?.showModal()}
          className="mt-8 rounded-sm text-[17px] font-bold text-[#b42318] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b42318]"
        >
          Delete Account
        </button>
      </div>

      <dialog
        ref={dialogRef}
        aria-labelledby="delete-account-title"
        aria-describedby="delete-account-text"
        onClose={() => deleteButtonRef.current?.focus()}
        className="m-auto w-[calc(100%-2rem)] max-w-[440px] rounded-2xl border border-brand-ink/10 bg-white p-6 text-brand-ink shadow-[0_16px_40px_-12px_rgb(23_23_23/0.35)] backdrop:bg-brand-ink/40 sm:p-7"
      >
        <h2 id="delete-account-title" className="font-heading text-xl font-semibold">
          Delete account?
        </h2>
        <p id="delete-account-text" className="mt-3 text-base leading-relaxed text-brand-ink/70">
          This clears your full name, email address and phone number from this page. Nothing is stored yet, so reloading the page brings them back.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={() => dialogRef.current?.close()} className={ui.secondary}>
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            className="inline-flex h-11 items-center justify-center rounded-full bg-[#b42318] px-6 text-[15px] font-bold text-white transition-[filter] duration-150 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b42318]"
          >
            Delete account
          </button>
        </div>
      </dialog>
    </div>
  );
}

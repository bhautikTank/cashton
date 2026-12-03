"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ChevronDown, CircleCheck, FileImage, IdCard, Info, Landmark } from "lucide-react";

import { ui } from "../account-settings/demo";
import {
  ACCOUNT_MAX,
  ACCOUNT_MIN,
  EMPTY_BANK,
  EMPTY_PAN,
  STATUS_INFO,
  checkPanImage,
  digitsOnly,
  formatFileSize,
  getVerificationSummary,
  maskAccountNumber,
  maskPan,
  normalizeBank,
  normalizePan,
  upperAlnum,
  validateBank,
  validatePan,
  type BankAccountForm,
  type FieldErrors,
  type PanForm,
  type SectionVerificationState,
} from "./bank";
import { DetailsSection, EMPTY_TEXT, SavedField, TextField, VerificationSummaryCard } from "./fields";

type Message = { kind: "success" | "error"; text: string };

/** Order used to move focus to the first field with an error. */
const FIELD_ORDER = [
  "holderName",
  "bankName",
  "accountNumber",
  "confirmAccountNumber",
  "ifsc",
  "branchName",
  "panNumber",
  "nameOnPan",
] as const;

const fieldId = (name: string) => `bank-details-${name}`;

export interface BankDetailsProps {
  /** Optional initial verification state (for future backend/admin integration or Local testing). */
  initialVerification?: {
    bank?: SectionVerificationState;
    pan?: SectionVerificationState;
  };
}

/**
 * Bank Details. Details are kept in local React state and reset on reload.
 * Nothing is sent for verification , so a saved section stays "Verification Pending".
 */
export default function BankDetails({ initialVerification }: BankDetailsProps = {}) {
  const [bank, setBank] = useState<BankAccountForm>(EMPTY_BANK);
  const [pan, setPan] = useState<PanForm>(EMPTY_PAN);
  const [savedBank, setSavedBank] = useState<BankAccountForm | null>(null);
  const [savedPan, setSavedPan] = useState<PanForm | null>(null);
  const [bankVerification, setBankVerification] = useState<SectionVerificationState>(
    initialVerification?.bank ?? { status: "not_submitted" },
  );
  const [panVerification, setPanVerification] = useState<SectionVerificationState>(
    initialVerification?.pan ?? { status: "not_submitted" },
  );
  const [editingBank, setEditingBank] = useState(true);
  const [editingPan, setEditingPan] = useState(true);
  const [showPanTerms, setShowPanTerms] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [imageError, setImageError] = useState<string | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const bankStatus = bankVerification.status;
  const panStatus = panVerification.status;
  const summary = getVerificationSummary(bankStatus, panStatus);

  const clearError = (name: keyof FieldErrors) => {
    setMessage(null);
    setErrors((current) => {
      if (!current[name]) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  };

  const bankInput = (name: keyof BankAccountForm, transform?: (value: string) => string) => ({
    id: fieldId(name),
    value: bank[name],
    error: errors[name],
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const value = transform ? transform(event.target.value) : event.target.value;
      setBank((current) => ({ ...current, [name]: value }));
      clearError(name);
    },
  });

  const panInput = (name: "panNumber" | "nameOnPan", transform?: (value: string) => string) => ({
    id: fieldId(name),
    value: pan[name],
    error: errors[name],
    onChange: (event: ChangeEvent<HTMLInputElement>) => {
      const value = transform ? transform(event.target.value) : event.target.value;
      setPan((current) => ({ ...current, [name]: value }));
      clearError(name);
    },
  });

  const onImageChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setMessage(null);
    if (!file) return;
    const problem = checkPanImage(file);
    if (problem) {
      setImageError(problem);
      event.target.value = "";
      return;
    }
    setImageError(null);
    setPan((current) => ({ ...current, panImage: file }));
  };

  const editBank = () => {
    if (savedBank) setBank(savedBank);
    setMessage(null);
    setEditingBank(true);
    requestAnimationFrame(() => document.getElementById(fieldId("holderName"))?.focus());
  };

  const editPan = () => {
    if (savedPan) setPan(savedPan);
    setMessage(null);
    setImageError(null);
    setEditingPan(true);
    requestAnimationFrame(() => document.getElementById(fieldId("panNumber"))?.focus());
  };

  const saveChanges = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingBank && !editingPan) {
      setMessage({ kind: "error", text: "There are no changes to save. Use the pencil next to a section to edit it." });
      return;
    }
    const nextBank = normalizeBank(bank);
    const nextPan = normalizePan(pan);
    const found: FieldErrors = {
      ...(editingBank ? validateBank(nextBank) : {}),
      ...(editingPan ? validatePan(nextPan) : {}),
    };
    if (Object.keys(found).length) {
      setErrors(found);
      setMessage({ kind: "error", text: "Please correct the highlighted fields." });
      const first = FIELD_ORDER.find((name) => found[name]);
      if (first) document.getElementById(fieldId(first))?.focus();
      return;
    }
    if (editingBank) {
      setSavedBank(nextBank);
      setBank(nextBank);
      setBankVerification({ status: "pending" });
      setEditingBank(false);
    }
    if (editingPan) {
      setSavedPan(nextPan);
      setPan(nextPan);
      setPanVerification({ status: "pending" });
      setEditingPan(false);
    }
    setErrors({});
    setMessage({
      kind: "success",
      text: "Your details have been saved for this session and will reset when you reload the page. Verification isn’t connected yet, so the status stays Verification Pending.",
    });
  };

  const confirmDelete = () => {
    setBank(EMPTY_BANK);
    setPan(EMPTY_PAN);
    setSavedBank(null);
    setSavedPan(null);
    setBankVerification({ status: "not_submitted" });
    setPanVerification({ status: "not_submitted" });
    setEditingBank(true);
    setEditingPan(true);
    setErrors({});
    setImageError(null);
    if (fileRef.current) fileRef.current.value = "";
    setMessage({ kind: "success", text: "Your bank and PAN details have been removed from this page. Your TheCashton account hasn’t been deleted." });
    dialogRef.current?.close();
  };

  return (
    <form noValidate onSubmit={saveChanges} className="flex flex-col gap-11 sm:gap-12">
      {/* Payment information */}
      <div className="w-full rounded-xl border border-brand-ink/10 bg-brand-section/60 px-4 py-4 text-sm leading-relaxed text-brand-ink sm:px-5">
        <p className="flex items-start gap-2.5">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
          <span>
            <span className="font-semibold">Payment Mode: Bank Transfer Only (NEFT / IMPS / RTGS)</span>
            <span className="mt-1 block text-brand-ink/70">
              Your cashback will be transferred directly to your verified bank account after successful verification of your submitted details.
            </span>
          </span>
        </p>
      </div>

      {/* Overall verification summary */}
      <VerificationSummaryCard summary={summary} bankStatus={bankStatus} panStatus={panStatus} />

      {/* A & B. Bank + PAN side-by-side on desktop, stacked on mobile */}
      <div className="grid w-full grid-cols-1 gap-11 sm:gap-12 lg:grid-cols-2 lg:items-start">
        {/* A. Bank account details */}
        <DetailsSection
          id="bank-account"
          title="Bank Account Details"
          subtitle="Cashback is transferred to this account."
          icon={<Landmark aria-hidden="true" className="size-5" strokeWidth={2} />}
          status={bankStatus}
          explanation={STATUS_INFO[bankStatus].bankExplanation}
          rejectionReason={bankVerification.rejectionReason}
          onEdit={!editingBank ? editBank : undefined}
          editLabel="Edit bank account details"
          resubmitLabel="Update & Resubmit Bank Details"
          className="w-full"
        >
          {editingBank ? (
            <>
              <TextField label="Account Holder Name" autoComplete="name" maxLength={100} {...bankInput("holderName")} />
              <TextField label="Bank Name" autoComplete="off" maxLength={100} {...bankInput("bankName")} />
              <TextField
                label="Account Number"
                inputMode="numeric"
                autoComplete="off"
                help={`${ACCOUNT_MIN}–${ACCOUNT_MAX} digits`}
                {...bankInput("accountNumber", (value) => digitsOnly(value, ACCOUNT_MAX))}
              />
              <TextField
                label="Confirm Account Number"
                inputMode="numeric"
                autoComplete="off"
                {...bankInput("confirmAccountNumber", (value) => digitsOnly(value, ACCOUNT_MAX))}
              />
              <TextField
                label="IFSC Code"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                help="11 characters, printed on your cheque book or passbook"
                {...bankInput("ifsc", (value) => upperAlnum(value, 11))}
              />
              <TextField label="Branch Name (Optional)" autoComplete="off" maxLength={100} {...bankInput("branchName")} />
            </>
          ) : (
            savedBank && (
              <>
                <SavedField label="Account Holder Name" value={savedBank.holderName} />
                <SavedField label="Bank Name" value={savedBank.bankName} />
                <SavedField label="Account Number" value={<span className="tracking-wide">{maskAccountNumber(savedBank.accountNumber)}</span>} />
                <SavedField label="IFSC Code" value={savedBank.ifsc} />
                <SavedField label="Branch Name" value={savedBank.branchName} />
              </>
            )
          )}
        </DetailsSection>

        {/* B. PAN card details */}
        <div className="flex w-full flex-col">
          <DetailsSection
            id="pan-card"
            title="PAN Card Details"
            subtitle="Your PAN is needed to process cashback payments."
            icon={<IdCard aria-hidden="true" className="size-5" strokeWidth={2} />}
            status={panStatus}
            explanation={STATUS_INFO[panStatus].panExplanation}
            rejectionReason={panVerification.rejectionReason}
            onEdit={!editingPan ? editPan : undefined}
            editLabel="Edit PAN card details"
            resubmitLabel="Update & Resubmit PAN Details"
            className="w-full"
          >
            {editingPan ? (
              <>
                <TextField
                  label="PAN Number"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  placeholder="ABCDE1234F"
                  help="10 characters: 5 letters, 4 numbers, 1 letter"
                  {...panInput("panNumber", (value) => upperAlnum(value, 10))}
                />
                <TextField label="Name as per PAN Card" autoComplete="name" maxLength={100} {...panInput("nameOnPan")} />

                <div>
                  <div className={`${ui.box} ${imageError ? ui.boxError : ui.boxIdle} focus-within:border-brand-ink focus-within:ring-2 focus-within:ring-brand-ink/10`}>
                    <span id="pan-image-label" className={ui.boxLabel}>
                      PAN Card Image (Optional)
                    </span>
                    <FileImage aria-hidden="true" className="size-5 shrink-0 text-brand-ink/65" strokeWidth={2} />
                    <p className={`${ui.value} text-sm sm:text-[15px]`}>
                      {pan.panImage ? (
                        <>
                          <span className="font-semibold wrap-anywhere">{pan.panImage.name}</span>{" "}
                          <span className="text-brand-ink/60">({formatFileSize(pan.panImage.size)})</span>
                        </>
                      ) : (
                        <span className={EMPTY_TEXT}>No file chosen</span>
                      )}
                    </p>
                    <input
                      ref={fileRef}
                      id={fieldId("panImage")}
                      type="file"
                      accept="image/jpeg,image/png"
                      onChange={onImageChange}
                      aria-labelledby="pan-image-label"
                      aria-describedby={imageError ? "pan-image-error" : "pan-image-help"}
                      className="peer sr-only"
                    />
                    <label
                      htmlFor={fieldId("panImage")}
                      className="shrink-0 cursor-pointer rounded-full bg-brand-section px-4 py-2 text-sm font-semibold text-brand-ink transition-[filter] hover:brightness-95 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-ink"
                    >
                      {pan.panImage ? "Change" : "Choose image"}
                    </label>
                  </div>
                  {imageError ? (
                    <p id="pan-image-error" role="alert" className={ui.error}>
                      {imageError}
                    </p>
                  ) : (
                    <p id="pan-image-help" className={ui.help}>
                      JPG or PNG, up to 2 MB. It stays in your browser and isn’t uploaded.
                    </p>
                  )}
                </div>
              </>
            ) : (
              savedPan && (
                <>
                  <SavedField label="PAN Number" value={<span className="tracking-wide">{maskPan(savedPan.panNumber)}</span>} />
                  <SavedField label="Name as per PAN Card" value={savedPan.nameOnPan} />
                  <SavedField label="PAN Card Image" value={savedPan.panImage?.name} empty="Not uploaded" />
                </>
              )
            )}

            <div className="flex justify-start">
              <button
                type="button"
                onClick={() => setShowPanTerms((prev) => !prev)}
                aria-expanded={showPanTerms}
                aria-controls="pan-tds-terms"
                className="inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs font-semibold text-brand-ink/75 underline decoration-brand-lime decoration-2 underline-offset-4 transition-colors hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink sm:text-[13px]"
              >
                <span>Terms &amp; Conditions</span>
                <ChevronDown
                  aria-hidden="true"
                  className={`size-3.5 transition-transform duration-200 ${showPanTerms ? "rotate-180" : ""}`}
                  strokeWidth={2.25}
                />
              </button>
            </div>
          </DetailsSection>

          <div
            id="pan-tds-terms"
            aria-hidden={!showPanTerms}
            className={`grid transition-[grid-template-rows,opacity,margin] duration-200 ease-out ${
              showPanTerms ? "mt-4 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="overflow-hidden">
              <div className="rounded-xl border border-brand-ink/10 bg-brand-section/50 px-4 py-4 text-sm leading-relaxed text-brand-ink/85 sm:px-5">
                <h3 className="font-heading text-sm font-semibold text-brand-ink">Why is TDS deducted?</h3>
                <p className="mt-2">
                  As per Indian Income Tax rules, 1% TDS is deducted on cashback payouts once your confirmed cashback
                  reaches ₹50,000 or above. No TDS applies before this limit.
                </p>
                <p className="mt-2.5">
                  This is mandatory tax compliance, not a platform fee. The deducted amount is deposited with the Income
                  Tax Department against your PAN.
                </p>
                <p className="mt-2.5 text-brand-ink/75">
                  <strong className="font-semibold text-brand-ink">Note:</strong> TDS applies only to payouts, not
                  amounts adjusted against recoveries.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Page actions */}
      <div className="w-full">
        <button type="submit" className={`${ui.primary} h-[55px] w-full max-w-[450px] text-[17px]`}>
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
        aria-labelledby="delete-bank-title"
        aria-describedby="delete-bank-text"
        onClose={() => deleteButtonRef.current?.focus()}
        className="m-auto w-[calc(100%-2rem)] max-w-[440px] rounded-2xl border border-brand-ink/10 bg-white p-6 text-brand-ink shadow-[0_16px_40px_-12px_rgb(23_23_23/0.35)] backdrop:bg-brand-ink/40 sm:p-7"
      >
        <h2 id="delete-bank-title" className="font-heading text-xl font-semibold">
          Delete bank and PAN details?
        </h2>
        <p id="delete-bank-text" className="mt-3 text-base leading-relaxed text-brand-ink/70">
          This removes the bank account and PAN details shown on this page. Your TheCashton account will not be deleted.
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
            Delete details
          </button>
        </div>
      </dialog>
    </form>
  );
}

"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode, type Ref } from "react";
import Link from "next/link";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  CircleCheck,
  History,
  IndianRupee,
  Info,
  Landmark,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

import WithdrawalHistory from "./WithdrawalHistory";
import {
  MIN_WITHDRAWAL,
  WITHDRAWAL_STATUS_INFO,
  formatINR,
  getEligibility,
  parseAmount,
  remainingAfter,
  submitWithdrawalRequest,
  validateAmount,
  type Eligibility,
  type PayoutAccount,
  type WithdrawalRecord,
  type WithdrawalSubmitter,
} from "./withdrawal";

/** Section id: the My Earnings "Withdraw" button scrolls here. */
export const WITHDRAW_SECTION_ID = "withdraw-cashback";
/** Amount field id: focused when the user jumps to the section and can withdraw. */
export const WITHDRAW_AMOUNT_ID = "withdraw-amount";

const BANK_DETAILS_HREF = "/bank-details";
/** How long the minimum-balance popup stays on screen. */
const TOAST_DURATION_MS = 6000;
const PAYMENT_HISTORY_HREF = "/payment-history";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-ink";
const primaryButton = `inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand-lime px-7 text-[15px] font-bold text-brand-ink transition-[filter] hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-70 ${focusRing}`;
const secondaryButton = `inline-flex h-11 items-center justify-center rounded-full border border-brand-ink/25 bg-white px-6 text-sm font-semibold text-brand-ink transition-colors hover:bg-brand-section/60 disabled:cursor-not-allowed disabled:opacity-60 ${focusRing}`;
/** Withdrawal Guidelines, left column (one icon per point). */
const GUIDELINES_LEFT: { icon: LucideIcon; text: string }[] = [
  { icon: CircleCheck, text: "Only approved and settled cashback is eligible for withdrawal." },
  { icon: IndianRupee, text: `You can withdraw any amount from ${formatINR(MIN_WITHDRAWAL)} up to your available balance.` },
  { icon: RefreshCw, text: "Any remaining cashback stays safely in your wallet." },
];
/** Withdrawal Guidelines, right column. The minimum balance point is shown as its own element below it. */
const GUIDELINES_RIGHT: { icon: LucideIcon; text: string }[] = [
  { icon: ShieldCheck, text: "Every withdrawal request is reviewed by our team before the bank transfer is processed." },
];

const textLink = `rounded-sm font-semibold text-brand-ink underline decoration-brand-lime decoration-2 underline-offset-[3px] hover:decoration-brand-ink ${focusRing}`;

type Result =
  | { kind: "success"; withdrawal: WithdrawalRecord }
  | { kind: "not_connected" }
  | { kind: "failed"; message?: string };

interface WithdrawCashbackProps {
  /** Settled (approved) cashback that can be withdrawn now, after amounts held by open requests. */
  availableBalance: number;
  /** Bank Account and PAN both verified. */
  verified: boolean;
  /** Bank accounts from Bank Details (masked). Only verified ones can receive a withdrawal. */
  accounts: readonly PayoutAccount[];
  /** Called with the request the backend saved, so My Earnings can show it and hold its amount. */
  onRequested: (withdrawal: WithdrawalRecord) => void;
  /** Where requests are sent. Defaults to the real hook, which is not connected yet. */
  submit?: WithdrawalSubmitter;
}

/**
 * Withdraw Cashback (My Earnings). Any amount from ₹200 up to the available balance, at any time; the rest stays in the wallet.
 * A request is reported as submitted only when the backend confirms it, and never as a completed transfer.
 */
export default function WithdrawCashback({
  availableBalance,
  verified,
  accounts,
  onRequested,
  submit = submitWithdrawalRequest,
}: WithdrawCashbackProps) {
  const id = useId();
  const amountRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);

  const verifiedAccounts = accounts.filter((account) => account.verified);
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState<string | null>(null);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  /** The amount panel opens from the Withdraw Cashback button. */
  const [panelOpen, setPanelOpen] = useState(false);

  const selectedAccount =
    verifiedAccounts.find((account) => account.id === accountId) ??
    (verifiedAccounts.length === 1 ? verifiedAccounts[0] : undefined);

  const eligibility: Eligibility = getEligibility({ verified, availableBalance, accounts });
  /** Approved and settled balance (pending cashback is never included) is below the ₹200 minimum. */
  const belowMinimum = availableBalance < MIN_WITHDRAWAL;
  const showForm = eligibility.eligible && panelOpen;

  const openPanel = () => {
    setResult(null);
    setPanelOpen(true);
    requestAnimationFrame(() => amountRef.current?.focus());
  };

  const closePanel = (returnFocusTo: "button" | "heading" = "button") => {
    setPanelOpen(false);
    setAmountError(null);
    setAccountError(null);
    requestAnimationFrame(() => document.getElementById(`${id}-${returnFocusTo === "button" ? "open" : "toggle"}`)?.focus());
  };

  /** Popup shown when the Withdraw Cashback button is clicked below the ₹200 minimum. */
  const [minimumToast, setMinimumToast] = useState(false);
  const toastTimer = useRef<number | undefined>(undefined);
  const hideMinimumToast = () => {
    window.clearTimeout(toastTimer.current);
    setMinimumToast(false);
  };
  const showMinimumToast = () => {
    window.clearTimeout(toastTimer.current);
    setMinimumToast(true);
    toastTimer.current = window.setTimeout(() => setMinimumToast(false), TOAST_DURATION_MS);
  };
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  useEffect(() => {
    if (!minimumToast) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") hideMinimumToast();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [minimumToast]);

  /**
   * Main Withdraw Cashback button. It checks the available approved and settled balance at the moment of the click:
   * below ₹200 it shows the minimum-balance popup (and doesn't open the form); otherwise it opens the amount panel.
   */
  const handleWithdrawClick = () => {
    if (availableBalance < MIN_WITHDRAWAL) {
      showMinimumToast();
      return;
    }
    hideMinimumToast();
    if (eligibility.eligible) openPanel();
  };

  /** The Withdraw Cashback heading opens the amount panel, or closes it when it is already open. */
  const togglePanel = () => {
    if (!eligibility.eligible) return;
    if (showForm) closePanel("heading");
    else openPanel();
  };

  const focusResult = () => requestAnimationFrame(() => resultRef.current?.focus());

  const handleReview = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextAmountError = validateAmount(amount, availableBalance);
    const nextAccountError = selectedAccount ? null : "Please choose the bank account to receive your withdrawal.";
    setAmountError(nextAmountError);
    setAccountError(nextAccountError);
    setResult(null);
    if (nextAmountError) {
      amountRef.current?.focus();
      return;
    }
    if (nextAccountError) {
      document.getElementById(`${id}-account-${verifiedAccounts[0]?.id}`)?.focus();
      return;
    }
    dialogRef.current?.showModal();
  };

  const handleConfirm = async () => {
    const value = parseAmount(amount);
    if (submittingRef.current || value === null || !selectedAccount) return; // prevents duplicate requests
    submittingRef.current = true;
    setSubmitting(true);
    let response: Awaited<ReturnType<WithdrawalSubmitter>>;
    try {
      response = await submit({ amount: value, accountId: selectedAccount.id });
    } catch {
      response = { ok: false, reason: "failed" };
    }
    submittingRef.current = false;
    setSubmitting(false);
    dialogRef.current?.close();
    if (response.ok) {
      setResult({ kind: "success", withdrawal: response.withdrawal });
      setAmount("");
      setPanelOpen(false);
      onRequested(response.withdrawal);
    } else if (response.reason === "not_connected") {
      setResult({ kind: "not_connected" });
    } else {
      setResult({ kind: "failed", message: response.message });
    }
    focusResult();
  };

  const parsedAmount = parseAmount(amount) ?? 0;
  /** Live preview: a valid amount within the balance, else nothing yet. */
  const previewAmount = parseAmount(amount);
  const previewValid = previewAmount !== null && previewAmount <= availableBalance;
  const amountHintId = `${id}-amount-hint`;
  const amountErrorId = `${id}-amount-error`;

  /** Bank Account + PAN verified, with a verified account on file to receive the money. */
  const canReceive = verified && verifiedAccounts.length > 0;
  /** Why the withdrawal controls are unavailable (for screen readers). */
  const unavailableReason = eligibility.eligible
    ? undefined
    : [belowMinimum ? `${id}-min-notice` : null, canReceive ? null : `${id}-verification-text`].filter(Boolean).join(" ");

  return (
    <section
      id={WITHDRAW_SECTION_ID}
      aria-labelledby={`${id}-title`}
      className="@container rounded-2xl border border-brand-ink/10 bg-white p-5 sm:p-6"
    >
      <h2 id={`${id}-title`} className="font-heading text-lg font-semibold text-brand-ink sm:text-xl">
        <button
          id={`${id}-toggle`}
          type="button"
          onClick={togglePanel}
          aria-expanded={showForm}
          aria-controls={`${id}-panel`}
          aria-disabled={!eligibility.eligible || undefined}
          aria-describedby={unavailableReason}
          className={`-mx-2 -my-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-left transition-colors ${focusRing} ${
            eligibility.eligible ? "cursor-pointer hover:bg-brand-section/60" : "cursor-default"
          }`}
        >
          Withdraw Cashback
          <ChevronDown
            aria-hidden="true"
            className={`size-5 shrink-0 transition-transform motion-reduce:transition-none ${showForm ? "rotate-180" : ""} ${
              eligibility.eligible ? "text-brand-ink/70" : "text-brand-ink/30"
            }`}
            strokeWidth={2.25}
          />
        </button>
      </h2>

      <div className="mt-4 grid grid-cols-1 gap-4 @2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* Balance card */}
        <div className="relative overflow-hidden rounded-2xl bg-brand-ink p-5 text-white sm:p-6">
          <span aria-hidden="true" className="pointer-events-none absolute -top-12 -right-12 size-40 rounded-full bg-brand-lime/10" />
          <p className="relative flex items-center gap-2 text-sm font-medium text-white/75">
            <Wallet aria-hidden="true" className="size-4" strokeWidth={2.25} />
            Available to withdraw
          </p>
          <p
            className="relative mt-2 font-heading text-[34px] leading-none font-bold tracking-tight text-brand-lime sm:text-[40px]"
            data-testid="withdrawable-balance"
          >
            {formatINR(availableBalance)}
          </p>
          <ul aria-label="Withdrawal limits" className="relative mt-5 flex flex-wrap gap-2">
            <li className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-white">
              <IndianRupee aria-hidden="true" className="size-3.5" strokeWidth={2.5} />
              Min. {formatINR(MIN_WITHDRAWAL)}
            </li>
          </ul>
        </div>

        {/* Verification card */}
        <div className="flex flex-col rounded-2xl border border-brand-ink/10 bg-brand-section/50 p-5 sm:p-6">
          <div className="flex items-start gap-3.5">
            <span
              aria-hidden="true"
              className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${
                canReceive ? "bg-[#dcfce7] text-[#166534]" : "border border-brand-ink/10 bg-white text-brand-ink"
              }`}
            >
              {canReceive ? (
                <ShieldCheck className="size-[22px]" strokeWidth={2} />
              ) : (
                <ShieldAlert className="size-[22px]" strokeWidth={2} />
              )}
            </span>
            <div className="min-w-0">
              <h3 className="font-heading text-base font-semibold text-brand-ink">Bank &amp; PAN verification</h3>
              <p id={`${id}-verification-text`} className="mt-0.5 text-sm leading-relaxed text-brand-ink/70">
                {canReceive
                  ? "Withdrawals are sent to your verified bank account."
                  : verified
                    ? "Add a verified bank account to withdraw."
                    : "Verify your bank account and PAN to withdraw."}
              </p>
            </div>
          </div>
          <div className="mt-auto flex flex-wrap items-center gap-3 pt-5">
            {canReceive ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dcfce7] px-3 py-1 text-xs font-bold text-[#166534]">
                  <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
                  Verified
                </span>
                <Link href={BANK_DETAILS_HREF} className={`text-sm ${textLink}`}>
                  View Bank Details
                </Link>
              </>
            ) : (
              <Link href={BANK_DETAILS_HREF} className={`inline-flex h-11 w-full items-center justify-center rounded-full bg-brand-lime px-6 text-sm font-bold text-brand-ink transition-[filter] hover:brightness-95 @md:w-auto ${focusRing}`}>
                Verify Bank Details
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Result of the last request */}
      {result ? (
        <div className="mt-5">
          <ResultNotice result={result} resultRef={resultRef} />
        </div>
      ) : null}

      {/* Minimum balance message: shown while the approved and settled balance is below ₹200 */}
      {belowMinimum ? (
        <div className="mt-5">
          <MinimumBalanceMessage availableBalance={availableBalance} messageId={`${id}-min-notice`} />
        </div>
      ) : null}

      {/* Withdraw Cashback button: opens the amount panel */}
      {!showForm ? (
        <div className="mt-5">
          <button
            id={`${id}-open`}
            type="button"
            onClick={handleWithdrawClick}
            // Stays clickable below ₹200 (it shows the minimum-balance popup); disabled only when ₹200+ is
            // available but there is no verified account to receive it.
            disabled={!belowMinimum && !eligibility.eligible}
            aria-expanded={false}
            aria-controls={`${id}-panel`}
            aria-describedby={unavailableReason}
            className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-[15px] font-bold whitespace-nowrap transition-[filter] @md:w-auto @md:px-7 ${focusRing} ${
              eligibility.eligible || belowMinimum
                ? "bg-brand-lime text-brand-ink hover:brightness-95"
                : "cursor-not-allowed bg-brand-section text-brand-ink/60"
            }`}
          >
            <Wallet aria-hidden="true" className="size-[18px]" strokeWidth={2.25} />
            Withdraw Cashback
          </button>
        </div>
      ) : null}

      {/* Amount panel */}
      {showForm ? (
        <form
          id={`${id}-panel`}
          onSubmit={handleReview}
          noValidate
          aria-label="Choose withdrawal amount"
          className="mt-6 space-y-6 border-t border-brand-ink/10 pt-6"
        >
          <div>
            <label htmlFor={WITHDRAW_AMOUNT_ID} className="font-heading text-base font-semibold text-brand-ink">
              Withdrawal amount
            </label>
            <p id={amountHintId} className="mt-1 text-sm text-brand-ink/65">
              Minimum {formatINR(MIN_WITHDRAWAL)} · Maximum {formatINR(availableBalance)} (your available balance)
            </p>
            <div className="mt-3 flex flex-col gap-3 @md:flex-row @md:items-center">
              <div className="relative @md:w-[260px]">
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-4 flex items-center text-base font-semibold text-brand-ink/70">
                  ₹
                </span>
                <input
                  ref={amountRef}
                  id={WITHDRAW_AMOUNT_ID}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amount}
                  onChange={(event) => {
                    setAmount(event.target.value);
                    if (amountError) setAmountError(validateAmount(event.target.value, availableBalance));
                  }}
                  aria-invalid={Boolean(amountError)}
                  aria-describedby={`${amountHintId}${amountError ? ` ${amountErrorId}` : ""}`}
                  placeholder={String(MIN_WITHDRAWAL)}
                  className={`block h-12 w-full rounded-2xl border bg-white pr-4 pl-9 text-base font-semibold text-brand-ink placeholder:font-normal placeholder:text-brand-ink/40 focus:outline-2 focus:outline-offset-0 focus:outline-brand-ink ${
                    amountError ? "border-[#b42318]" : "border-brand-ink/20"
                  }`}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setAmount(String(availableBalance));
                  setAmountError(null);
                  amountRef.current?.focus();
                }}
                className={`self-start rounded-sm text-sm @md:self-auto ${textLink}`}
              >
                Withdraw full balance ({formatINR(availableBalance)})
              </button>
            </div>
            {amountError ? (
              <p id={amountErrorId} className="mt-2 text-sm font-medium text-[#b42318]">
                {amountError}
              </p>
            ) : null}

            {/* Live balance summary */}
            <dl
              aria-live="polite"
              className="mt-4 grid grid-cols-1 divide-y divide-brand-ink/10 rounded-2xl border border-brand-ink/10 bg-brand-section/40 text-sm @lg:grid-cols-3 @lg:divide-x @lg:divide-y-0"
            >
              <div className="px-4 py-3">
                <dt className="text-xs font-medium text-brand-ink/65">Available balance</dt>
                <dd className="mt-0.5 font-heading text-base font-semibold text-brand-ink" data-testid="summary-available">
                  {formatINR(availableBalance)}
                </dd>
              </div>
              <div className="px-4 py-3">
                <dt className="text-xs font-medium text-brand-ink/65">Withdrawal amount</dt>
                <dd className="mt-0.5 font-heading text-base font-semibold text-brand-ink" data-testid="summary-amount">
                  {previewValid ? formatINR(previewAmount) : "—"}
                </dd>
              </div>
              <div className="px-4 py-3">
                <dt className="text-xs font-medium text-brand-ink/65">Remaining wallet balance</dt>
                <dd className="mt-0.5 font-heading text-base font-semibold text-brand-ink" data-testid="summary-remaining">
                  {previewValid ? formatINR(remainingAfter(availableBalance, previewAmount)) : formatINR(availableBalance)}
                </dd>
              </div>
            </dl>
          </div>

          <fieldset aria-describedby={accountError ? `${id}-account-error` : undefined}>
            <legend className="font-heading text-base font-semibold text-brand-ink">Send to</legend>
            <p className="mt-1 text-sm text-brand-ink/65">No need to enter your bank details again.</p>
            <div className="mt-3 grid grid-cols-1 gap-3 @2xl:grid-cols-2">
              {verifiedAccounts.map((account) => {
                const selected = selectedAccount?.id === account.id;
                return (
                  <label key={account.id} className="cursor-pointer">
                    <input
                      id={`${id}-account-${account.id}`}
                      type="radio"
                      name={`${id}-account`}
                      value={account.id}
                      checked={selected}
                      onChange={() => {
                        setAccountId(account.id);
                        setAccountError(null);
                      }}
                      className="peer sr-only"
                    />
                    <span
                      className={`flex items-center gap-3.5 rounded-2xl border p-4 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand-ink ${
                        selected
                          ? "border-brand-ink bg-brand-lime/20 shadow-[inset_0_0_0_1px_var(--brand-ink)]"
                          : "border-brand-ink/15 hover:border-brand-ink/35"
                      }`}
                    >
                      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-section">
                        <Landmark className="size-5 text-brand-ink/80" strokeWidth={2} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-brand-ink">{account.bankName}</span>
                        <span className="block text-sm tracking-wide text-brand-ink/70">{account.accountNumberMasked}</span>
                        <span className="block truncate text-xs text-brand-ink/60">{account.holderName}</span>
                      </span>
                      <span className="shrink-0 rounded-full bg-[#dcfce7] px-2.5 py-1 text-[11px] font-bold text-[#166534]">Verified</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {accountError ? (
              <p id={`${id}-account-error`} className="mt-2 text-sm font-medium text-[#b42318]">
                {accountError}
              </p>
            ) : null}
          </fieldset>

          <div className="flex flex-col-reverse gap-3 @md:flex-row @md:items-center">
            <button type="button" onClick={() => closePanel()} className={`inline-flex h-12 w-full items-center justify-center rounded-full border border-brand-ink/25 bg-white px-7 text-[15px] font-semibold text-brand-ink transition-colors hover:bg-brand-section/60 @md:w-auto ${focusRing}`}>
              Cancel
            </button>
            <button type="submit" className={`w-full @md:w-auto ${primaryButton}`}>
              Continue
            </button>
          </div>
        </form>
      ) : null}

      {/* Withdrawal Guidelines */}
      <div className="mt-6 rounded-2xl border border-brand-ink/10 bg-brand-section/40 p-4 @md:p-6">
        <h3 id={`${id}-guidelines-title`} className="font-heading text-base font-semibold text-brand-ink">
          Withdrawal Guidelines
        </h3>
        <div className="mt-4 grid grid-cols-1 gap-3.5 @2xl:grid-cols-2 @2xl:gap-x-8">
          <ul aria-labelledby={`${id}-guidelines-title`} className="space-y-3.5">
            {GUIDELINES_LEFT.map((item) => (
              <Guideline key={item.text} {...item} />
            ))}
          </ul>
          <ul aria-labelledby={`${id}-guidelines-title`} className="space-y-3.5">
            {GUIDELINES_RIGHT.map((item) => (
              <Guideline key={item.text} {...item} />
            ))}
            {/* Minimum balance requirement */}
            <li className="flex items-start gap-3 rounded-xl border border-brand-ink/10 bg-white p-3.5">
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-lime/35">
                <Wallet className="size-4 text-brand-ink" strokeWidth={2} />
              </span>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-brand-ink sm:text-[15px]">
                  <span>Minimum balance requirement</span>
                  <span className="rounded-full bg-brand-lime px-2.5 py-0.5 font-heading text-sm font-bold text-brand-ink">
                    {formatINR(MIN_WITHDRAWAL)}
                  </span>
                </p>
                <p className="mt-1 text-sm leading-relaxed text-brand-ink/75">
                  Your wallet must have at least {formatINR(MIN_WITHDRAWAL)} in approved and settled cashback to withdraw.
                </p>
              </div>
            </li>
          </ul>
        </div>
      </div>

      {/* Minimum-balance popup (from the Withdraw Cashback button) */}
      {minimumToast ? (
        <div
          role="alert"
          className="fixed inset-x-4 bottom-6 z-50 mx-auto flex max-w-[460px] items-start gap-3 rounded-2xl bg-brand-ink py-3.5 pr-2.5 pl-4 text-white shadow-[0_16px_40px_-12px_rgb(23_23_23/0.55)]"
        >
          <Info aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand-lime" strokeWidth={2.25} />
          <p className="min-w-0 flex-1 pt-px text-sm leading-relaxed font-medium sm:text-[15px]">
            You can withdraw only when your wallet has at least {formatINR(MIN_WITHDRAWAL)} in approved and settled cashback.
          </p>
          <button
            type="button"
            onClick={hideMinimumToast}
            aria-label="Dismiss message"
            className="flex size-8 shrink-0 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-lime"
          >
            <X aria-hidden="true" className="size-4" strokeWidth={2.5} />
          </button>
        </div>
      ) : null}

      {/* Review and confirm */}
      <dialog
        ref={dialogRef}
        aria-labelledby={`${id}-review-title`}
        onCancel={(event) => {
          if (submittingRef.current) event.preventDefault(); // keep it open while the request is being sent
        }}
        className="m-auto w-[calc(100%-2rem)] max-w-[480px] rounded-2xl border border-brand-ink/10 bg-white p-6 text-brand-ink shadow-[0_16px_40px_-12px_rgb(23_23_23/0.35)] backdrop:bg-brand-ink/40 sm:p-7"
      >
        <h2 id={`${id}-review-title`} className="font-heading text-xl font-semibold text-brand-ink">
          Review your withdrawal
        </h2>
        <dl className="mt-4 divide-y divide-brand-ink/10 rounded-xl border border-brand-ink/10 bg-brand-section/40 px-4 text-sm">
          <div className="flex items-baseline justify-between gap-4 py-3">
            <dt className="text-brand-ink/70">Amount</dt>
            <dd className="font-heading text-lg font-bold text-brand-ink">{formatINR(parsedAmount)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-3">
            <dt className="text-brand-ink/70">To</dt>
            <dd className="text-right font-semibold text-brand-ink">
              {selectedAccount?.bankName}
              <span className="block font-normal tracking-wide text-brand-ink/75">{selectedAccount?.accountNumberMasked}</span>
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-3">
            <dt className="text-brand-ink/70">Stays in your wallet</dt>
            <dd className="font-semibold text-brand-ink">{formatINR(remainingAfter(availableBalance, parsedAmount))}</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm leading-relaxed text-brand-ink/75">
          Your request will be reviewed by our team before any money is sent. You can follow its status in Payment History.
        </p>
        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => dialogRef.current?.close()} disabled={submitting} className={secondaryButton}>
            Back
          </button>
          <button type="button" onClick={handleConfirm} disabled={submitting} aria-disabled={submitting} className={primaryButton}>
            {submitting ? (
              <>
                <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={2.5} />
                Submitting…
              </>
            ) : (
              "Submit Withdrawal Request"
            )}
          </button>
        </div>
      </dialog>
    </section>
  );
}

/** One Withdrawal Guidelines row: icon on the left, text on the right. */
function Guideline({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-lime/35">
        <Icon className="size-4 text-brand-ink" strokeWidth={2} />
      </span>
      <span className="pt-1 text-sm leading-relaxed text-brand-ink/80 sm:text-[15px]">{text}</span>
    </li>
  );
}

/** Recent Withdrawals card (newest 3 requests, or an empty state). Shown on My Earnings below the cashback summary. */
export function RecentWithdrawals({ withdrawals }: { withdrawals: readonly WithdrawalRecord[] }) {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-recent-title`} className="rounded-2xl border border-brand-ink/10 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-recent-title`} className="font-heading text-lg font-semibold text-brand-ink sm:text-xl">
          Recent Withdrawals
        </h2>
        {withdrawals.length > 0 ? (
          <Link href={PAYMENT_HISTORY_HREF} className={`text-sm ${textLink}`}>
            View all in Payment History
          </Link>
        ) : null}
      </div>
      {withdrawals.length > 0 ? (
        <div className="mt-4">
          <WithdrawalHistory withdrawals={withdrawals} variant="compact" limit={3} />
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center rounded-2xl bg-brand-section/45 px-6 py-9 text-center">
          <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full border border-brand-ink/10 bg-white">
            <History className="size-[22px] text-brand-ink/70" strokeWidth={2} />
          </span>
          <p className="mt-3 font-heading text-base font-semibold text-brand-ink">No withdrawals yet</p>
          <p className="mt-1 text-sm text-brand-ink/65">Your withdrawal history will appear here.</p>
        </div>
      )}
    </section>
  );
}

function Notice({
  tone,
  title,
  children,
  noticeRef,
  role,
}: {
  tone: "info" | "success" | "error";
  title: string;
  children: ReactNode;
  noticeRef?: Ref<HTMLDivElement>;
  role?: "status" | "alert";
}) {
  const toneClass =
    tone === "success"
      ? "border-[#16a34a]/30 bg-[#dcfce7]/60"
      : tone === "error"
        ? "border-[#b42318]/25 bg-[#fde8e6]/60"
        : "border-brand-ink/15 bg-brand-section/70";
  const Icon = tone === "success" ? CheckCircle2 : Info;
  return (
    <div ref={noticeRef} tabIndex={noticeRef ? -1 : undefined} role={role} className={`flex gap-3 rounded-2xl border p-4 focus:outline-none sm:p-5 ${toneClass}`}>
      <Icon
        aria-hidden="true"
        className={`mt-0.5 size-5 shrink-0 ${tone === "success" ? "text-[#166534]" : tone === "error" ? "text-[#b42318]" : "text-brand-ink"}`}
        strokeWidth={2}
      />
      <div className="text-sm leading-relaxed text-brand-ink/80 sm:text-[15px]">
        <p className="font-semibold text-brand-ink">{title}</p>
        <div className="mt-1">{children}</div>
      </div>
    </div>
  );
}

function ResultNotice({ result, resultRef }: { result: Result; resultRef: Ref<HTMLDivElement> }) {
  if (result.kind === "success") {
    const { withdrawal } = result;
    return (
      <Notice tone="success" title="Withdrawal request submitted" noticeRef={resultRef} role="status">
        <p>
          Your request for {formatINR(withdrawal.amount)} to {withdrawal.bankAccountMasked} has been submitted for admin review.
          Current status: <strong className="font-semibold text-brand-ink">{WITHDRAWAL_STATUS_INFO[withdrawal.status].label}</strong>.
        </p>
        <p className="mt-1">
          No money has been transferred yet. We’ll update the status in{" "}
          <Link href={PAYMENT_HISTORY_HREF} className={textLink}>
            Payment History
          </Link>
          .
        </p>
      </Notice>
    );
  }
  if (result.kind === "not_connected") {
    return (
      <Notice tone="info" title="Withdrawal requests can’t be sent yet" noticeRef={resultRef} role="alert">
        <p>
          Online withdrawals aren’t connected yet, so no request has been created and no money has moved. Your balance hasn’t
          changed.
        </p>
      </Notice>
    );
  }
  return (
    <Notice tone="error" title="Your request wasn’t submitted" noticeRef={resultRef} role="alert">
      <p>{result.message ?? "Something went wrong, so no request has been created. Please try again."}</p>
    </Notice>
  );
}

/** Small information message shown while the available approved and settled balance is below ₹200. */
function MinimumBalanceMessage({ availableBalance, messageId }: { availableBalance: number; messageId: string }) {
  return (
    <div
      id={messageId}
      role="status"
      className="flex items-start gap-2.5 rounded-xl border border-brand-ink/15 bg-brand-section/70 px-4 py-3 text-sm leading-relaxed text-brand-ink/80"
    >
      <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brand-ink" strokeWidth={2.25} />
      <p className="min-w-0">
        <span className="font-semibold text-brand-ink">
          You can withdraw only when your wallet has at least {formatINR(MIN_WITHDRAWAL)} in approved and settled cashback.
        </span>{" "}
        <span className="mt-0.5 block @2xl:mt-0 @2xl:inline">
          Current available balance: <strong className="font-semibold text-brand-ink">{formatINR(availableBalance)}</strong>
        </span>
      </p>
    </div>
  );
}

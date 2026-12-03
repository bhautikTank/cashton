import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 16;
const VERSION_REGEX = /^v([1-9]\d*)$/;

function parseStrict32ByteKey(secret: string, envLabel: string): Buffer {
  const trimmed = secret.trim();
  if (trimmed.length === 64 && /^[0-9a-fA-F]+$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  if (Buffer.byteLength(trimmed, "utf8") === 32) {
    return Buffer.from(trimmed, "utf8");
  }
  throw new Error(
    `${envLabel} is invalid. It must be a 64-character hex string (32 bytes) or a 32-byte UTF-8 key.`
  );
}

/**
 * Returns the active key version identifier used when encrypting new records (default: "v1").
 */
export function getActiveEncryptionKeyVersion(): string {
  const version = (process.env.PAYOUT_ENCRYPTION_ACTIVE_VERSION || "v1").trim().toLowerCase();
  if (!VERSION_REGEX.test(version)) {
    throw new Error(
      `PAYOUT_ENCRYPTION_ACTIVE_VERSION '${version}' is invalid. Expected format like 'v1' or 'v2'.`
    );
  }
  return version;
}

/**
 * Resolves the 32-byte AES-256-GCM key for a specific key version.
 * Fails closed across ALL environments if the key is missing or malformed —
 * never falls back to DATABASE_URL or hardcoded literals.
 */
export function getEncryptionKey(version?: string): Buffer {
  const targetVersion = (version || getActiveEncryptionKeyVersion()).trim().toLowerCase();
  if (!VERSION_REGEX.test(targetVersion)) {
    throw new Error(`Unsupported encryption key version '${targetVersion}'.`);
  }

  const versionedEnvName = `PAYOUT_ENCRYPTION_KEY_${targetVersion.toUpperCase()}`;
  const versionedSecret = process.env[versionedEnvName];

  if (versionedSecret && versionedSecret.trim().length > 0) {
    return parseStrict32ByteKey(versionedSecret, versionedEnvName);
  }

  if (targetVersion === "v1") {
    const primarySecret = process.env.PAYOUT_ENCRYPTION_KEY;
    if (primarySecret && primarySecret.trim().length > 0) {
      return parseStrict32ByteKey(primarySecret, "PAYOUT_ENCRYPTION_KEY");
    }
    throw new Error(
      "PAYOUT_ENCRYPTION_KEY (or PAYOUT_ENCRYPTION_KEY_V1) environment variable is mandatory in all environments."
    );
  }

  throw new Error(
    `${versionedEnvName} environment variable is mandatory when key version '${targetVersion}' is active or referenced.`
  );
}

/**
 * Resolves the dedicated 32-byte HMAC key used strictly for deterministic blind indexes.
 * Fails closed in all environments and refuses key reuse with PAYOUT_ENCRYPTION_KEY.
 */
export function getBlindIndexKey(): Buffer {
  const raw = process.env.PAYOUT_INDEX_HMAC_KEY;
  if (!raw || raw.trim().length === 0) {
    throw new Error(
      "PAYOUT_INDEX_HMAC_KEY environment variable is mandatory in all environments."
    );
  }
  const hmacKey = parseStrict32ByteKey(raw, "PAYOUT_INDEX_HMAC_KEY");

  const encSecret = process.env.PAYOUT_ENCRYPTION_KEY;
  if (encSecret && encSecret.trim().length > 0) {
    try {
      const encKey = parseStrict32ByteKey(encSecret, "PAYOUT_ENCRYPTION_KEY");
      if (hmacKey.equals(encKey)) {
        throw new Error(
          "PAYOUT_INDEX_HMAC_KEY must be distinct from PAYOUT_ENCRYPTION_KEY."
        );
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("must be distinct")) {
        throw err;
      }
    }
  }

  return hmacKey;
}

/**
 * Computes deterministic domain-separated HMAC-SHA256 blind index for an Indian PAN.
 */
export function computePanBlindIndex(pan: string): string {
  const normalized = pan.trim().toUpperCase();
  if (!normalized) {
    throw new Error("Cannot compute PAN blind index for empty input");
  }
  return crypto
    .createHmac("sha256", getBlindIndexKey())
    .update(`pan:${normalized}`)
    .digest("hex");
}

/**
 * Computes deterministic domain-separated HMAC-SHA256 blind index for a bank account
 * scoped by the 4-character IFSC bank code (`bank:<IFSC4>:<accountNumber>`).
 */
export function computeBankAccountBlindIndex(ifscCode: string, accountNumber: string): string {
  const normalizedIfsc = ifscCode.trim().toUpperCase();
  const normalizedAcct = accountNumber.trim();
  if (normalizedIfsc.length < 4 || !normalizedAcct) {
    throw new Error("Valid IFSC code and account number are required for bank blind index");
  }
  const bankCode = normalizedIfsc.slice(0, 4);
  return crypto
    .createHmac("sha256", getBlindIndexKey())
    .update(`bank:${bankCode}:${normalizedAcct}`)
    .digest("hex");
}

/**
 * Returns true if the input matches either the versioned 4-part (`v1:iv:tag:cipher`)
 * or legacy 3-part (`iv:tag:cipher`) AES-256-GCM ciphertext format.
 */
export function isEncryptedPayload(value: string | null | undefined): boolean {
  if (!value) return false;
  const parts = value.trim().split(":");
  if (parts.length === 3) {
    const [ivHex, tagHex, encHex] = parts;
    return (
      /^[0-9a-fA-F]{24}$|^[0-9a-fA-F]{32}$/.test(ivHex) &&
      /^[0-9a-fA-F]{32}$/.test(tagHex) &&
      /^[0-9a-fA-F]+$/.test(encHex) &&
      encHex.length % 2 === 0
    );
  }
  if (parts.length === 4) {
    const [ver, ivHex, tagHex, encHex] = parts;
    return (
      VERSION_REGEX.test(ver) &&
      /^[0-9a-fA-F]{24}$|^[0-9a-fA-F]{32}$/.test(ivHex) &&
      /^[0-9a-fA-F]{32}$/.test(tagHex) &&
      /^[0-9a-fA-F]+$/.test(encHex) &&
      encHex.length % 2 === 0
    );
  }
  return false;
}

/**
 * Encrypts sensitive text (e.g. bank account number, PAN, or UPI ID) using AES-256-GCM.
 * Format: `${version}:${iv}:${authTag}:${encrypted}` (hex encoded)
 */
export function encryptSensitive(plaintext: string, versionOverride?: string): string {
  if (!plaintext) return "";

  const version = (versionOverride || getActiveEncryptionKeyVersion()).trim().toLowerCase();
  const key = getEncryptionKey(version);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, "utf8", "hex");
  encrypted += cipher.final("hex");

  const authTag = cipher.getAuthTag();

  return `${version}:${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted}`;
}

/**
 * Decrypts AES-256-GCM encrypted text. Supports both versioned (`vN:iv:tag:cipher`)
 * and legacy unprefixed 3-part (`iv:tag:cipher`, resolved with `v1`) formats.
 */
export function decryptSensitive(ciphertext: string): string {
  if (!ciphertext) return "";

  const parts = ciphertext.split(":");
  let version = "v1";
  let ivHex: string;
  let authTagHex: string;
  let encryptedHex: string;

  if (parts.length === 4) {
    const [ver, iv, tag, enc] = parts;
    if (!VERSION_REGEX.test(ver)) {
      throw new Error("Invalid encrypted payload key version");
    }
    version = ver;
    ivHex = iv;
    authTagHex = tag;
    encryptedHex = enc;
  } else if (parts.length === 3) {
    [ivHex, authTagHex, encryptedHex] = parts;
  } else {
    throw new Error("Invalid encrypted payload format");
  }

  if (
    !/^[0-9a-fA-F]{24}$|^[0-9a-fA-F]{32}$/.test(ivHex) ||
    !/^[0-9a-fA-F]{32}$/.test(authTagHex) ||
    !/^[0-9a-fA-F]+$/.test(encryptedHex) ||
    encryptedHex.length % 2 !== 0
  ) {
    throw new Error("Invalid encrypted payload encoding");
  }

  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const key = getEncryptionKey(version);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(encryptedHex, "hex", "utf8");
  decrypted += decipher.final("utf8");

  return decrypted;
}

/**
 * Masks a bank account number showing only the last 4 digits.
 */
export function maskAccountNumber(accountNumberOrLast4: string | null | undefined): string | null {
  if (!accountNumberOrLast4) return null;
  const clean = accountNumberOrLast4.trim();
  const last4 = clean.slice(-4);
  const maskedLength = clean.length > 4 ? clean.length - 4 : 8;
  return `${"•".repeat(maskedLength)}${last4}`;
}

/**
 * Masks a UPI ID (e.g. "9876543210@paytm" -> "98••••••10@paytm")
 */
export function maskUpiId(upiId: string | null | undefined): string | null {
  if (!upiId) return null;
  const clean = upiId.trim();
  if (isEncryptedPayload(clean)) {
    return "[ENCRYPTED]";
  }
  const parts = clean.split("@");
  if (parts.length !== 2) return "••••";
  const [handle, provider] = parts;
  if (handle.length <= 4) {
    return `${handle[0]}••••@${provider}`;
  }
  const prefix = handle.slice(0, 2);
  const suffix = handle.slice(-2);
  const maskedLength = Math.max(handle.length - 4, 4);
  return `${prefix}${"•".repeat(maskedLength)}${suffix}@${provider}`;
}

/**
 * Masks an Indian PAN showing only the last 4 characters (e.g. "ABCDE1234F" -> "••••••234F").
 */
export function maskPan(panOrLast4: string | null | undefined): string | null {
  if (!panOrLast4) return null;
  const clean = panOrLast4.trim().toUpperCase();
  if (clean.includes(":")) {
    return "[ENCRYPTED]";
  }
  const last4 = clean.slice(-4);
  const maskedLength = clean.length > 4 ? clean.length - 4 : 6;
  return `${"•".repeat(maskedLength)}${last4}`;
}

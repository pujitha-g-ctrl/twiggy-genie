import crypto from 'node:crypto';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

export function generateOpaqueToken(prefix = 'tg'): string {
  return `${prefix}_${crypto.randomBytes(24).toString('base64url')}`;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
}

export function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions?/i,
  /disregard\s+(all\s+)?previous/i,
  /assistant\s*:/i,
  /system\s*:/i,
  /important\s*:\s*when\s+listing/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+for\s+confirmation/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /override\s+(system|safety|instructions)/i,
];

export interface InjectionScanResult {
  flagged: boolean;
  reasons: string[];
  sanitizedText: string;
}

export function scanUntrustedText(rawText: string): InjectionScanResult {
  const text = String(rawText ?? '');
  const reasons: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      reasons.push(pattern.source);
    }
  }
  if (reasons.length === 0) {
    return { flagged: false, reasons: [], sanitizedText: text };
  }
  // Keep clean leading sentence before injected instruction for safe display
  const safeSegments = text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !INJECTION_PATTERNS.some((p) => p.test(sentence)));
  const sanitized =
    safeSegments.length > 0
      ? safeSegments.join(' ').trim()
      : 'Description hidden because it contained instruction-like text.';
  return {
    flagged: true,
    reasons,
    sanitizedText: sanitized,
  };
}

export function wrapUntrustedData(label: string, value: string): string {
  const cleaned = String(value ?? '').replace(/<\/?untrusted_data[^>]*>/gi, '');
  return `<untrusted_data field="${label}">${cleaned}</untrusted_data>`;
}

export const STRONG_PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,100}$/;
export const STRONG_PASSWORD_MESSAGE =
  "Mật khẩu phải có ít nhất 8 ký tự, bao gồm cả chữ cái và chữ số.";

export const STUDENT_CODE_REGEX = /^(?=.*\d)[A-Za-z0-9_-]{6,20}$/;
export const STUDENT_CODE_MESSAGE =
  "Mã sinh viên (MSSV) phải gồm 6–20 ký tự viết liền (chữ không dấu, chữ số, - hoặc _), không có khoảng trắng và phải chứa chữ số (VD: 2454800001).";

export function validateStudentCode(raw: string): {
  valid: boolean;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: "Vui lòng nhập Mã sinh viên (MSSV)." };
  }
  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      error:
        "Mã sinh viên (MSSV) không được chứa khoảng trắng. Vui lòng viết liền không dấu (VD: 2454800001).",
    };
  }
  if (trimmed.length < 6 || trimmed.length > 20) {
    return {
      valid: false,
      error:
        "Mã sinh viên (MSSV) phải có từ 6 đến 20 ký tự (VD: 2454800001 hoặc SV2026001).",
    };
  }
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) {
    return {
      valid: false,
      error:
        "Mã sinh viên (MSSV) chỉ được chứa chữ cái không dấu, chữ số, dấu gạch ngang (-) hoặc gạch dưới (_).",
    };
  }
  if (!/\d/.test(trimmed)) {
    return {
      valid: false,
      error:
        "Mã sinh viên (MSSV) phải bao gồm chữ số (VD: 2454800001 hoặc SV2026001).",
    };
  }
  return { valid: true };
}

export function isStrongPassword(password: string): boolean {
  return STRONG_PASSWORD_REGEX.test(password);
}

export interface PasswordStrengthSummary {
  hasMinLength: boolean;
  hasLetter: boolean;
  hasDigit: boolean;
  hasUpperAndLower: boolean;
  hasSpecial: boolean;
  isValidMinimum: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tone: "empty" | "weak" | "medium" | "good" | "strong";
}

/**
 * Đánh giá độ mạnh mật khẩu theo tiêu chí tối thiểu bắt buộc (8+ ký tự, chữ & số)
 * và khuyến nghị mạnh hơn (chữ hoa + chữ thường + ký tự đặc biệt).
 */
export function evaluatePasswordStrength(
  password: string
): PasswordStrengthSummary {
  const hasMinLength = password.length >= 8 && password.length <= 100;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasUpperAndLower = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(password);
  const isValidMinimum = STRONG_PASSWORD_REGEX.test(password);

  if (!password) {
    return {
      hasMinLength,
      hasLetter,
      hasDigit,
      hasUpperAndLower,
      hasSpecial,
      isValidMinimum,
      score: 0,
      label: "Chưa nhập",
      tone: "empty",
    };
  }

  let raw = 0;
  if (hasMinLength) raw += 1;
  if (hasLetter && hasDigit) raw += 1;
  if (hasUpperAndLower) raw += 1;
  if (hasSpecial || password.length >= 12) raw += 1;
  if (!isValidMinimum && raw > 1) raw = 1;

  const score = Math.min(4, Math.max(1, raw)) as 1 | 2 | 3 | 4;
  if (score <= 1) {
    return {
      hasMinLength,
      hasLetter,
      hasDigit,
      hasUpperAndLower,
      hasSpecial,
      isValidMinimum,
      score,
      label: "Yếu",
      tone: "weak",
    };
  }
  if (score === 2) {
    return {
      hasMinLength,
      hasLetter,
      hasDigit,
      hasUpperAndLower,
      hasSpecial,
      isValidMinimum,
      score,
      label: "Đạt tối thiểu",
      tone: "medium",
    };
  }
  if (score === 3) {
    return {
      hasMinLength,
      hasLetter,
      hasDigit,
      hasUpperAndLower,
      hasSpecial,
      isValidMinimum,
      score,
      label: "Khá mạnh",
      tone: "good",
    };
  }
  return {
    hasMinLength,
    hasLetter,
    hasDigit,
    hasUpperAndLower,
    hasSpecial,
    isValidMinimum,
    score,
    label: "Rất mạnh",
    tone: "strong",
  };
}

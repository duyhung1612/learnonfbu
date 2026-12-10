export const STRONG_PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,100}$/;
export const STRONG_PASSWORD_MESSAGE =
  "Mật khẩu phải có ít nhất 8 ký tự, bao gồm cả chữ cái và chữ số.";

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

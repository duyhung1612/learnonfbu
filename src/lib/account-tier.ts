export function isEffectivePremium(
  user: {
    isPremium?: boolean | null;
    premiumExpiresAt?: Date | string | null;
  } | null | undefined,
  premiumSystemEnabled = true,
  now: Date = new Date()
): boolean {
  if (!premiumSystemEnabled || !user || !user.isPremium) return false;
  if (!user.premiumExpiresAt) return true;
  const exp =
    user.premiumExpiresAt instanceof Date
      ? user.premiumExpiresAt
      : new Date(user.premiumExpiresAt);
  if (Number.isNaN(exp.getTime())) return false;
  return exp.getTime() > now.getTime();
}

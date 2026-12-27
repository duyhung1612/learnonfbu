import { unstable_cache } from "next/cache";
import {
  Role,
  SloganPreferenceMode,
  SloganSpeedMode,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAppSettings } from "@/lib/app-settings";
import { CACHE_TAGS, CACHE_TTL_SECONDS } from "@/lib/cache-tags";
import {
  getActiveSlogansForRole,
  normalizeStoredSloganAudience,
  resolveEffectiveSloganSpeed,
  resolveSloganListAudience,
  sanitizeSloganText,
  validatePersonalSloganText,
  type PersonalizedSloganPayload,
  type SloganTemplateDTO,
  type UserSloganPreferenceDTO,
  type UserSloganSettingsBundle,
  type UserSloganTemplateOption,
} from "@/lib/slogans";

export interface SloganUserInput {
  id: string;
  role: Role;
  username: string;
  email?: string | null;
  phone?: string | null;
  sloganEnabled?: boolean;
  sloganMode?: SloganPreferenceMode;
  sloganTemplateId?: string | null;
  sloganCustomText?: string | null;
  sloganSpeedMode?: SloganSpeedMode;
}

const SLOGAN_SELECT = {
  id: true,
  text: true,
  audience: true,
  isActive: true,
  sortOrder: true,
  createdAt: true,
  updatedAt: true,
} as const;

function mapSloganRow(row: {
  id: string;
  text: string;
  audience: "ALL" | "STUDENT" | "TEACHER" | "GUEST";
  isActive: boolean;
  sortOrder: number;
  createdAt: Date;
  updatedAt: Date;
}): SloganTemplateDTO {
  return {
    id: row.id,
    text: row.text,
    audience: normalizeStoredSloganAudience(row.audience),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const fetchCachedSloganTemplates = unstable_cache(
  async (): Promise<SloganTemplateDTO[]> => {
    const rows = await prisma.sloganTemplate.findMany({
      select: SLOGAN_SELECT,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      take: 200,
    });
    return rows.map(mapSloganRow);
  },
  ["slogan-templates-two-lists-v3"],
  {
    revalidate: CACHE_TTL_SECONDS.slogans,
    tags: [CACHE_TAGS.slogans],
  }
);

export async function getAllSloganTemplatesForAdmin(): Promise<SloganTemplateDTO[]> {
  const rows = await prisma.sloganTemplate.findMany({
    select: SLOGAN_SELECT,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    take: 200,
  });
  return rows.map(mapSloganRow);
}

function normalizePreference(user: SloganUserInput): UserSloganPreferenceDTO {
  return {
    enabled: user.sloganEnabled !== false,
    mode: user.sloganMode ?? "DEFAULT",
    templateId: user.sloganTemplateId ?? null,
    customText: user.sloganCustomText ?? null,
    speedMode: user.sloganSpeedMode ?? "DEFAULT",
  };
}

function buildAvailableTemplatesForRole(
  templates: SloganTemplateDTO[],
  role: Role
): UserSloganTemplateOption[] {
  const targetAudience = resolveSloganListAudience(role);
  return templates
    .filter((t) => t.isActive && t.audience === targetAudience)
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    })
    .map((t) => {
      const clean = sanitizeSloganText(t.text);
      return clean ? { id: t.id, text: clean } : null;
    })
    .filter((t): t is UserSloganTemplateOption => t !== null);
}

function resolveMessagesForPreference(params: {
  pref: UserSloganPreferenceDTO;
  user: SloganUserInput;
  defaultMessages: string[];
  availableTemplates: UserSloganTemplateOption[];
}): string[] {
  const { pref, user, defaultMessages, availableTemplates } = params;

  if (pref.mode === "CUSTOM" && pref.customText) {
    const check = validatePersonalSloganText(pref.customText, [
      user.username,
      user.email,
      user.phone,
    ]);
    if (check.ok) {
      return [check.value];
    }
  }

  if (pref.mode === "TEMPLATE" && pref.templateId) {
    const matched = availableTemplates.find((tpl) => tpl.id === pref.templateId);
    if (matched && matched.text) {
      return [matched.text];
    }
  }

  return defaultMessages;
}

export async function loadUserSloganSettingsBundle(
  user: SloganUserInput
): Promise<UserSloganSettingsBundle> {
  const [settings, templates] = await Promise.all([
    getAppSettings(),
    fetchCachedSloganTemplates(),
  ]);

  const globalEnabled = settings.sloganEnabled !== false;
  const globalSpeedSeconds = Math.min(
    90,
    Math.max(12, Math.round(settings.sloganSpeedSeconds ?? 34))
  );
  const pref = normalizePreference(user);
  const availableTemplates = buildAvailableTemplatesForRole(templates, user.role);
  const defaultMessages = getActiveSlogansForRole(templates, user.role);
  const effectiveMessages = resolveMessagesForPreference({
    pref,
    user,
    defaultMessages,
    availableTemplates,
  });
  const effectiveSpeedSeconds = resolveEffectiveSloganSpeed(
    pref.speedMode,
    globalSpeedSeconds
  );

  return {
    globalEnabled,
    globalSpeedSeconds,
    preference: pref,
    effectiveEnabled: globalEnabled && pref.enabled && effectiveMessages.length > 0,
    effectiveSpeedSeconds,
    effectiveMessages,
    defaultMessages,
    availableTemplates,
  };
}

export async function loadPersonalizedSloganPayload(
  user: SloganUserInput | null
): Promise<PersonalizedSloganPayload> {
  try {
    const [settings, templates] = await Promise.all([
      getAppSettings(),
      fetchCachedSloganTemplates(),
    ]);

    const globalEnabled = settings.sloganEnabled !== false;
    const globalSpeedSeconds = Math.min(
      90,
      Math.max(12, Math.round(settings.sloganSpeedSeconds ?? 34))
    );

    if (!globalEnabled) {
      return {
        enabled: false,
        globalEnabled: false,
        speedSeconds: globalSpeedSeconds,
        messages: [],
      };
    }

    const listMessages = getActiveSlogansForRole(templates, user?.role ?? null);

    if (!user) {
      return {
        enabled: listMessages.length > 0,
        globalEnabled: true,
        speedSeconds: globalSpeedSeconds,
        messages: listMessages,
      };
    }

    const pref = normalizePreference(user);
    const effectiveSpeedSeconds = resolveEffectiveSloganSpeed(
      pref.speedMode,
      globalSpeedSeconds
    );

    if (!pref.enabled) {
      return {
        enabled: false,
        globalEnabled: true,
        speedSeconds: effectiveSpeedSeconds,
        messages: [],
      };
    }

    const availableTemplates =
      pref.mode === "TEMPLATE"
        ? buildAvailableTemplatesForRole(templates, user.role)
        : [];
    const messages = resolveMessagesForPreference({
      pref,
      user,
      defaultMessages: listMessages,
      availableTemplates,
    });

    return {
      enabled: messages.length > 0,
      globalEnabled: true,
      speedSeconds: effectiveSpeedSeconds,
      messages,
    };
  } catch (err) {
    console.error("Load slogans error:", err);
    return {
      enabled: false,
      globalEnabled: true,
      speedSeconds: 34,
      messages: [],
    };
  }
}

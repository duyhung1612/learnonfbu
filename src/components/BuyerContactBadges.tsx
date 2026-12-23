import { Mail, MessageCircle, Phone, User } from "lucide-react";
import {
  formatStudentOrAccountCodeLabel,
  parseBuyerContact,
} from "@/lib/class-materials";
import {
  maskDisplayName,
  maskEmail,
  maskPhone,
  maskPiiInText,
  maskStudentCode,
} from "@/lib/mask-pii";

export function BuyerContactBadges({
  buyerName,
  buyerContact,
  buyerPhone,
  buyerEmail,
  maskedContact,
  studentCode,
  showZaloLink = true,
  compact = false,
  maskPii = false,
  layout = "inline",
}: {
  buyerName: string;
  buyerContact?: string | null;
  buyerPhone?: string | null;
  buyerEmail?: string | null;
  maskedContact?: string | null;
  studentCode?: string | null;
  showZaloLink?: boolean;
  compact?: boolean;
  maskPii?: boolean;
  layout?: "inline" | "stacked";
}) {
  const parsed = parseBuyerContact(buyerContact);
  const phone = buyerPhone || parsed.phone;
  const email = emailOrNull(buyerEmail || parsed.email);
  const displayName = maskPii ? maskDisplayName(buyerName) : buyerName;
  const displayPhone = phone ? (maskPii ? maskPhone(phone) : phone) : null;
  const displayEmail = email ? (maskPii ? maskEmail(email) : email) : null;
  const displayStudentCode = studentCode
    ? maskPii
      ? maskStudentCode(studentCode)
      : studentCode
    : null;
  const rawFallbackContact =
    parsed.legacyText || maskedContact || buyerContact || "Chưa có thông tin";
  const displayFallbackContact = maskPii
    ? maskedContact || maskPiiInText(rawFallbackContact)
    : rawFallbackContact;

  if (layout === "stacked") {
    return (
      <div className="space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 text-slate-900">
          <span className="inline-flex min-w-0 items-center gap-1.5 text-[13px] font-bold">
            <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="truncate">{displayName}</span>
          </span>
          {displayStudentCode && (
            <span className="shrink-0 whitespace-nowrap rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
              {formatStudentOrAccountCodeLabel(studentCode)}: {displayStudentCode}
            </span>
          )}
        </div>

        {phone || email ? (
          <div className="space-y-1.5 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex w-16 shrink-0 items-center gap-1.5 text-slate-500">
                <Phone className="h-3 w-3 shrink-0 text-emerald-600" />
                <span>SĐT:</span>
              </span>
              {displayPhone && phone ? (
                maskPii ? (
                  <span className="font-mono font-bold tabular-nums text-slate-900">
                    {displayPhone}
                  </span>
                ) : (
                  <div className="inline-flex flex-wrap items-center gap-1.5">
                    <a
                      href={`tel:${phone}`}
                      className="font-mono font-bold tabular-nums text-slate-900 hover:text-blue-700 hover:underline"
                    >
                      {displayPhone}
                    </a>
                    {showZaloLink && (
                      <a
                        href={`https://zalo.me/${phone}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100 whitespace-nowrap"
                      >
                        <MessageCircle className="h-2.5 w-2.5 shrink-0" />
                        <span>Mở Zalo</span>
                      </a>
                    )}
                  </div>
                )
              ) : (
                <span className="italic text-slate-400">Chưa có (đơn cũ)</span>
              )}
            </div>

            <div className="flex items-start gap-2">
              <span className="inline-flex w-16 shrink-0 items-center gap-1.5 pt-0.5 text-slate-500">
                <Mail className="h-3 w-3 shrink-0 text-blue-600" />
                <span>Gmail:</span>
              </span>
              {displayEmail && email ? (
                maskPii ? (
                  <span className="min-w-0 break-all font-semibold text-blue-800">
                    {displayEmail}
                  </span>
                ) : (
                  <a
                    href={`mailto:${email}`}
                    className="min-w-0 break-all font-semibold text-blue-800 hover:underline"
                  >
                    {displayEmail}
                  </a>
                )
              ) : (
                <span className="italic text-slate-400">Chưa có (đơn cũ)</span>
              )}
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-600">
            Liên hệ:{" "}
            <strong
              className={
                parsed.isMissingLegacy ? "font-normal italic text-slate-400" : ""
              }
            >
              {displayFallbackContact}
            </strong>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={compact ? "space-y-1 text-xs" : "space-y-1.5 text-xs"}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-900">
        <span className="inline-flex items-center gap-1 font-bold">
          <User className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span>{displayName}</span>
        </span>
        {displayStudentCode && (
          <span className="font-mono text-[11px] text-slate-600">
            ({formatStudentOrAccountCodeLabel(studentCode)}: {displayStudentCode})
          </span>
        )}
      </div>

      {phone || email ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700">
          <span className="inline-flex items-center gap-1">
            <Phone className="h-3 w-3 shrink-0 text-emerald-600" />
            <span className="text-slate-500">SĐT:</span>{" "}
            {displayPhone && phone ? (
              maskPii ? (
                <span className="font-mono font-bold text-slate-900">
                  {displayPhone}
                </span>
              ) : (
                <>
                  <a
                    href={`tel:${phone}`}
                    className="font-mono font-bold text-slate-900 hover:text-blue-700 hover:underline"
                  >
                    {displayPhone}
                  </a>
                  {showZaloLink && (
                    <a
                      href={`https://zalo.me/${phone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1 inline-flex items-center gap-0.5 rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100"
                    >
                      <MessageCircle className="h-2.5 w-2.5" />
                      <span>Mở Zalo</span>
                    </a>
                  )}
                </>
              )
            ) : (
              <span className="italic text-slate-400">Chưa có (đơn cũ)</span>
            )}
          </span>

          <span className="inline-flex items-center gap-1">
            <Mail className="h-3 w-3 shrink-0 text-blue-600" />
            <span className="text-slate-500">Gmail:</span>{" "}
            {displayEmail && email ? (
              maskPii ? (
                <span className="break-all font-semibold text-blue-800">
                  {displayEmail}
                </span>
              ) : (
                <a
                  href={`mailto:${email}`}
                  className="break-all font-semibold text-blue-800 hover:underline"
                >
                  {displayEmail}
                </a>
              )
            ) : (
              <span className="italic text-slate-400">Chưa có (đơn cũ)</span>
            )}
          </span>
        </div>
      ) : (
        <div className="text-xs text-slate-600">
          Liên hệ:{" "}
          <strong
            className={
              parsed.isMissingLegacy ? "font-normal italic text-slate-400" : ""
            }
          >
            {displayFallbackContact}
          </strong>
        </div>
      )}
    </div>
  );
}

function emailOrNull(value: string | null | undefined): string | null {
  const trimmed = String(value || "").trim();
  return trimmed ? trimmed : null;
}

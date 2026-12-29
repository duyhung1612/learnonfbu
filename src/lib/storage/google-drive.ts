import crypto from "crypto";

export const DRIVE_ROOT_FOLDER_NAME = "Learn on FBU";

export const DRIVE_CATEGORIES = [
  "Word",
  "PDF",
  "PowerPoint",
  "Excel",
  "Ảnh",
  "Audio",
  "Bill",
] as const;

export type DriveFileCategory = (typeof DRIVE_CATEGORIES)[number];

export type StorageErrorCode =
  | "DRIVE_NOT_CONFIGURED"
  | "DRIVE_AUTH_ERROR"
  | "DRIVE_PERMISSION_DENIED"
  | "DRIVE_QUOTA_EXCEEDED"
  | "DRIVE_RATE_LIMITED"
  | "DRIVE_NOT_FOUND"
  | "DRIVE_UPLOAD_FAILED"
  | "DRIVE_DOWNLOAD_FAILED"
  | "STORAGE_CONFIG_MISSING"
  | "STORAGE_QUOTA_EXCEEDED"
  | "STORAGE_UPLOAD_FAILED";

export class StorageUploadError extends Error {
  statusCode?: number;
  code: StorageErrorCode;

  constructor(
    message: string,
    statusCode?: number,
    code: StorageErrorCode = "STORAGE_UPLOAD_FAILED"
  ) {
    super(message);
    this.name = "StorageUploadError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface GoogleDriveConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  rootFolderId: string;
}

export function getGoogleDriveConfig(): GoogleDriveConfig | null {
  const clientId = process.env.GOOGLE_DRIVE_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim() || "";
  const refreshToken = process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim() || "";
  const rootFolderId = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim() || "";
  if (clientId && clientSecret && refreshToken && rootFolderId) {
    return { clientId, clientSecret, refreshToken, rootFolderId };
  }
  return null;
}

export function isGoogleDriveConfigured(): boolean {
  return getGoogleDriveConfig() !== null;
}

export function getMissingGoogleDriveEnvNames(): string[] {
  const missing: string[] = [];
  if (!process.env.GOOGLE_DRIVE_CLIENT_ID?.trim()) missing.push("GOOGLE_DRIVE_CLIENT_ID");
  if (!process.env.GOOGLE_DRIVE_CLIENT_SECRET?.trim()) missing.push("GOOGLE_DRIVE_CLIENT_SECRET");
  if (!process.env.GOOGLE_DRIVE_REFRESH_TOKEN?.trim()) missing.push("GOOGLE_DRIVE_REFRESH_TOKEN");
  if (!process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim()) missing.push("GOOGLE_DRIVE_ROOT_FOLDER_ID");
  return missing;
}

/**
 * Chuẩn hóa tên thư mục mã lớp trên Google Drive (giữ chữ, số, dấu gạch ngang/gạch dưới/dấu tiếng Việt an toàn,
 * chặn dấu `/` hoặc ký tự điều khiển).
 */
export function sanitizeDriveClassFolderName(classCode?: string | null): string {
  const cleaned = (classCode || "")
    .trim()
    .replace(/[\\/:*?"<>|\0\r\n\t]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 80)
    .trim();
  return cleaned || "CHUNG";
}

/**
 * Giữ tên file dễ đọc (có tiếng Việt, khoảng trắng, gạch ngang) nhưng loại ký tự nguy hiểm.
 */
export function sanitizeDriveDisplayFileName(originalName: string): string {
  const cleaned = (originalName || "file")
    .trim()
    .replace(/[\\/:*?"<>|\0\r\n\t]+/g, "_")
    .replace(/\s{2,}/g, " ")
    .slice(0, 180)
    .trim();
  return cleaned || "file";
}

function escapeDriveQueryString(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

let cachedToken: {
  cacheKey: string;
  accessToken: string;
  expiresAtMs: number;
} | null = null;
let inFlightTokenPromise: Promise<string> | null = null;

function tokenCacheKey(cfg: GoogleDriveConfig): string {
  return crypto
    .createHash("sha256")
    .update(`${cfg.clientId}:${cfg.refreshToken}`)
    .digest("hex")
    .slice(0, 16);
}

function invalidateTokenCache() {
  cachedToken = null;
}

export async function getGoogleDriveAccessToken(
  forceRefresh = false
): Promise<string> {
  const cfg = getGoogleDriveConfig();
  if (!cfg) {
    const missing = getMissingGoogleDriveEnvNames();
    throw new StorageUploadError(
      `Chưa cấu hình đầy đủ khóa kết nối Google Drive trên máy chủ (thiếu: ${missing.join(", ")}). Vui lòng báo quản trị viên cấu hình biến môi trường.`,
      500,
      "DRIVE_NOT_CONFIGURED"
    );
  }

  const key = tokenCacheKey(cfg);
  if (
    !forceRefresh &&
    cachedToken &&
    cachedToken.cacheKey === key &&
    Date.now() < cachedToken.expiresAtMs - 120_000
  ) {
    return cachedToken.accessToken;
  }

  if (!forceRefresh && inFlightTokenPromise) {
    return inFlightTokenPromise;
  }

  const promise = (async () => {
    let res: Response;
    try {
      res = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          refresh_token: cfg.refreshToken,
          grant_type: "refresh_token",
        }),
        cache: "no-store",
      });
    } catch (err) {
      throw new StorageUploadError(
        `Không thể kết nối máy chủ xác thực Google OAuth: ${
          err instanceof Error ? err.message : "Lỗi mạng"
        }`,
        502,
        "DRIVE_AUTH_ERROR"
      );
    }

    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };

    if (!res.ok || !data.access_token) {
      invalidateTokenCache();
      const errCode = data.error || `HTTP ${res.status}`;
      if (
        errCode === "invalid_grant" ||
        errCode === "unauthorized_client" ||
        errCode === "invalid_client" ||
        res.status === 401
      ) {
        throw new StorageUploadError(
          `Khóa kết nối Google Drive đã hết hạn hoặc bị thu hồi quyền (${errCode}). Vui lòng báo quản trị viên cấp lại quyền Google Drive.`,
          502,
          "DRIVE_AUTH_ERROR"
        );
      }
      throw new StorageUploadError(
        `Xác thực Google Drive thất bại (${errCode}): ${
          data.error_description || "Không lấy được access token."
        }`,
        502,
        "DRIVE_AUTH_ERROR"
      );
    }

    const expiresInSec =
      typeof data.expires_in === "number" && data.expires_in > 60
        ? data.expires_in
        : 3600;
    cachedToken = {
      cacheKey: key,
      accessToken: data.access_token,
      expiresAtMs: Date.now() + expiresInSec * 1000,
    };
    return data.access_token;
  })();

  inFlightTokenPromise = promise;
  try {
    return await promise;
  } finally {
    if (inFlightTokenPromise === promise) {
      inFlightTokenPromise = null;
    }
  }
}

export function classifyGoogleDriveHttpError(
  status: number,
  rawBody: string,
  actionLabel: string
): StorageUploadError {
  let reason = "";
  let apiMessage = "";
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    reason = parsed?.error?.errors?.[0]?.reason || "";
    apiMessage = parsed?.error?.message || "";
  } catch {
    apiMessage = rawBody.slice(0, 200);
  }

  if (
    reason === "storageQuotaExceeded" ||
    reason === "quotaExceeded" ||
    /storageQuotaExceeded/i.test(apiMessage)
  ) {
    return new StorageUploadError(
      `Kho Google Drive đã đầy dung lượng hoặc vượt hạn mức lưu trữ (${reason || "storageQuotaExceeded"}).`,
      507,
      "DRIVE_QUOTA_EXCEEDED"
    );
  }

  if (status === 401 || reason === "authError") {
    invalidateTokenCache();
    return new StorageUploadError(
      "Khóa truy cập Google Drive đã hết hạn hoặc không hợp lệ (HTTP 401). Vui lòng báo quản trị viên kiểm tra cấu hình Google Drive.",
      502,
      "DRIVE_AUTH_ERROR"
    );
  }

  if (
    status === 429 ||
    reason === "rateLimitExceeded" ||
    reason === "userRateLimitExceeded" ||
    reason === "sharingRateLimitExceeded"
  ) {
    return new StorageUploadError(
      "Google Drive đang giới hạn tần suất tạm thời (HTTP 429). Vui lòng đợi vài giây rồi thử lại.",
      429,
      "DRIVE_RATE_LIMITED"
    );
  }

  if (status === 403) {
    return new StorageUploadError(
      `Không có quyền truy cập thư mục Google Drive Learn on FBU (HTTP 403${
        reason ? ` — ${reason}` : ""
      }). Vui lòng kiểm tra quyền thư mục gốc Drive.`,
      403,
      "DRIVE_PERMISSION_DENIED"
    );
  }

  if (status === 404) {
    return new StorageUploadError(
      `Không tìm thấy file hoặc thư mục trên Google Drive (HTTP 404). Vui lòng kiểm tra GOOGLE_DRIVE_ROOT_FOLDER_ID hoặc file có thể đã bị di chuyển/xóa thủ công.`,
      404,
      "DRIVE_NOT_FOUND"
    );
  }

  const safeDetail = apiMessage
    ? apiMessage.replace(/\s+/g, " ").slice(0, 180)
    : `HTTP ${status}`;
  return new StorageUploadError(
    `Lỗi Google Drive khi ${actionLabel} (HTTP ${status}): ${safeDetail}`,
    status >= 400 && status < 600 ? status : 502,
    actionLabel.includes("tải xuống") || actionLabel.includes("đọc")
      ? "DRIVE_DOWNLOAD_FAILED"
      : "DRIVE_UPLOAD_FAILED"
  );
}

async function driveFetchWithRetry(
  url: string,
  init: RequestInit,
  actionLabel: string
): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getGoogleDriveAccessToken(attempt > 0);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);

    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers,
        cache: "no-store",
      });
    } catch (err) {
      throw new StorageUploadError(
        `Mất kết nối mạng khi ${actionLabel} với Google Drive: ${
          err instanceof Error ? err.message : "Lỗi kết nối"
        }`,
        502,
        actionLabel.includes("đọc") ? "DRIVE_DOWNLOAD_FAILED" : "DRIVE_UPLOAD_FAILED"
      );
    }

    if (res.status === 401 && attempt === 0) {
      invalidateTokenCache();
      continue;
    }
    return res;
  }
  throw new StorageUploadError(
    "Xác thực Google Drive thất bại sau khi làm mới token.",
    502,
    "DRIVE_AUTH_ERROR"
  );
}

// Cache ID thư mục (key = `${rootId}:${parentId}:${folderName}`) + khử trùng lặp request song song
const folderIdCache = new Map<string, string>();
const inFlightFolderPromises = new Map<string, Promise<string>>();

async function findOrCreateChildFolder(
  rootId: string,
  parentId: string,
  folderName: string
): Promise<string> {
  const cacheKey = `${rootId}:${parentId}:${folderName}`;
  const cached = folderIdCache.get(cacheKey);
  if (cached) return cached;

  const existingPromise = inFlightFolderPromises.get(cacheKey);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    const q = `'${escapeDriveQueryString(
      parentId
    )}' in parents and name = '${escapeDriveQueryString(
      folderName
    )}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;

    const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      q
    )}&fields=files(id,name)&pageSize=5&orderBy=createdTime`;

    const listRes = await driveFetchWithRetry(
      listUrl,
      { method: "GET" },
      `tìm thư mục "${folderName}"`
    );
    if (!listRes.ok) {
      const errText = await listRes.text().catch(() => "");
      throw classifyGoogleDriveHttpError(
        listRes.status,
        errText,
        `tìm thư mục "${folderName}"`
      );
    }

    const listJson = (await listRes.json().catch(() => ({}))) as {
      files?: Array<{ id?: string; name?: string }>;
    };
    const foundId = listJson.files?.[0]?.id;
    if (foundId) {
      folderIdCache.set(cacheKey, foundId);
      return foundId;
    }

    // Tạo thư mục mới bên trong parentId (tự thừa kế quyền Hạn chế, tuyệt đối không tạo permission công khai)
    const createRes = await driveFetchWithRetry(
      "https://www.googleapis.com/drive/v3/files?fields=id,name",
      {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({
          name: folderName,
          mimeType: "application/vnd.google-apps.folder",
          parents: [parentId],
        }),
      },
      `tạo thư mục "${folderName}"`
    );
    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => "");
      throw classifyGoogleDriveHttpError(
        createRes.status,
        errText,
        `tạo thư mục "${folderName}"`
      );
    }

    const created = (await createRes.json().catch(() => ({}))) as {
      id?: string;
    };
    if (!created.id) {
      throw new StorageUploadError(
        `Google Drive không trả về mã thư mục khi tạo "${folderName}".`,
        502,
        "DRIVE_UPLOAD_FAILED"
      );
    }

    folderIdCache.set(cacheKey, created.id);
    return created.id;
  })();

  inFlightFolderPromises.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    if (inFlightFolderPromises.get(cacheKey) === promise) {
      inFlightFolderPromises.delete(cacheKey);
    }
  }
}

export async function ensureDriveClassFolder(params: {
  category: DriveFileCategory;
  classCode?: string | null;
}): Promise<{
  categoryFolderId: string;
  folderId: string;
  folderPath: string;
  classFolderName: string;
}> {
  const cfg = getGoogleDriveConfig();
  if (!cfg) {
    const missing = getMissingGoogleDriveEnvNames();
    throw new StorageUploadError(
      `Chưa cấu hình đầy đủ khóa kết nối Google Drive trên máy chủ (thiếu: ${missing.join(", ")}).`,
      500,
      "DRIVE_NOT_CONFIGURED"
    );
  }

  const categoryFolderId = await findOrCreateChildFolder(
    cfg.rootFolderId,
    cfg.rootFolderId,
    params.category
  );
  const classFolderName = sanitizeDriveClassFolderName(params.classCode);
  const folderId = await findOrCreateChildFolder(
    cfg.rootFolderId,
    categoryFolderId,
    classFolderName
  );

  return {
    categoryFolderId,
    folderId,
    folderPath: `${DRIVE_ROOT_FOLDER_NAME}/${params.category}/${classFolderName}`,
    classFolderName,
  };
}

export interface UploadedDriveFileResult {
  driveFileId: string;
  driveFolderId: string;
  driveFolderPath: string;
  classFolderName: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

const MULTIPART_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;

export async function uploadBufferToGoogleDrive(params: {
  category: DriveFileCategory;
  classCode?: string | null;
  fileName: string;
  buffer: Buffer;
  mimeType: string;
  description?: string;
}): Promise<UploadedDriveFileResult> {
  const safeFileName = sanitizeDriveDisplayFileName(params.fileName);
  const safeMime = params.mimeType || "application/octet-stream";
  const folder = await ensureDriveClassFolder({
    category: params.category,
    classCode: params.classCode,
  });

  const metadata = {
    name: safeFileName,
    parents: [folder.folderId],
    ...(params.description ? { description: params.description.slice(0, 400) } : {}),
  };

  if (params.buffer.length <= MULTIPART_UPLOAD_MAX_BYTES) {
    const boundary = `fbu_drive_${crypto.randomBytes(12).toString("hex")}`;
    const metaPart = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
        metadata
      )}\r\n--${boundary}\r\nContent-Type: ${safeMime}\r\n\r\n`,
      "utf8"
    );
    const closingPart = Buffer.from(`\r\n--${boundary}--`, "utf8");
    const bodyBuffer = Buffer.concat([metaPart, params.buffer, closingPart]);

    const res = await driveFetchWithRetry(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,parents",
      {
        method: "POST",
        headers: {
          "Content-Type": `multipart/related; boundary=${boundary}`,
          "Content-Length": String(bodyBuffer.length),
        },
        body: new Uint8Array(bodyBuffer),
      },
      `tải file "${safeFileName}" lên thư mục ${folder.folderPath}`
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw classifyGoogleDriveHttpError(
        res.status,
        errText,
        `tải file "${safeFileName}" lên ${folder.folderPath}`
      );
    }

    const created = (await res.json().catch(() => ({}))) as { id?: string };
    if (!created.id) {
      throw new StorageUploadError(
        "Google Drive không trả về mã file sau khi tải lên.",
        502,
        "DRIVE_UPLOAD_FAILED"
      );
    }

    return {
      driveFileId: created.id,
      driveFolderId: folder.folderId,
      driveFolderPath: folder.folderPath,
      classFolderName: folder.classFolderName,
      fileName: safeFileName,
      fileSize: params.buffer.length,
      mimeType: safeMime,
    };
  }

  // File > 5 MB: dùng Google Drive Resumable Upload
  const initRes = await driveFetchWithRetry(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,parents",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": safeMime,
        "X-Upload-Content-Length": String(params.buffer.length),
      },
      body: JSON.stringify(metadata),
    },
    `khởi tạo phiên tải file lớn "${safeFileName}"`
  );
  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => "");
    throw classifyGoogleDriveHttpError(
      initRes.status,
      errText,
      `khởi tạo phiên tải file lớn "${safeFileName}"`
    );
  }

  const uploadUrl = initRes.headers.get("location");
  if (!uploadUrl) {
    throw new StorageUploadError(
      "Google Drive không trả về địa chỉ phiên tải file lớn (resumable location).",
      502,
      "DRIVE_UPLOAD_FAILED"
    );
  }

  let putRes: Response;
  try {
    putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": safeMime,
        "Content-Length": String(params.buffer.length),
      },
      body: new Uint8Array(params.buffer),
      cache: "no-store",
    });
  } catch (err) {
    throw new StorageUploadError(
      `Mất kết nối mạng khi truyền nội dung file lớn "${safeFileName}" lên Google Drive: ${
        err instanceof Error ? err.message : "Lỗi mạng"
      }`,
      502,
      "DRIVE_UPLOAD_FAILED"
    );
  }

  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => "");
    throw classifyGoogleDriveHttpError(
      putRes.status,
      errText,
      `truyền dữ liệu file "${safeFileName}" lên ${folder.folderPath}`
    );
  }

  const created = (await putRes.json().catch(() => ({}))) as { id?: string };
  if (!created.id) {
    throw new StorageUploadError(
      "Google Drive không trả về mã file sau khi hoàn tất tải file lớn.",
      502,
      "DRIVE_UPLOAD_FAILED"
    );
  }

  return {
    driveFileId: created.id,
    driveFolderId: folder.folderId,
    driveFolderPath: folder.folderPath,
    classFolderName: folder.classFolderName,
    fileName: safeFileName,
    fileSize: params.buffer.length,
    mimeType: safeMime,
  };
}

/**
 * Khởi tạo phiên Google Drive Resumable Upload một lần cho file âm thanh > 4 MB
 * (trình duyệt giảng viên PUT trực tiếp tới URI dùng một lần này — tuyệt đối không chứa OAuth token).
 */
export async function createGoogleDriveResumableUploadSession(params: {
  category: DriveFileCategory;
  classCode?: string | null;
  fileName: string;
  fileSize: number;
  mimeType: string;
  origin?: string | null;
}): Promise<{
  uploadUrl: string;
  driveFolderId: string;
  driveFolderPath: string;
  classFolderName: string;
  fileName: string;
}> {
  const safeFileName = sanitizeDriveDisplayFileName(params.fileName);
  const safeMime = params.mimeType || "application/octet-stream";
  const folder = await ensureDriveClassFolder({
    category: params.category,
    classCode: params.classCode,
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": safeMime,
    "X-Upload-Content-Length": String(params.fileSize),
  };
  if (params.origin) {
    headers.Origin = params.origin;
  }

  const initRes = await driveFetchWithRetry(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,parents",
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: safeFileName,
        parents: [folder.folderId],
      }),
    },
    `khởi tạo phiên tải trực tiếp "${safeFileName}"`
  );

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => "");
    throw classifyGoogleDriveHttpError(
      initRes.status,
      errText,
      `khởi tạo phiên tải trực tiếp "${safeFileName}"`
    );
  }

  const uploadUrl = initRes.headers.get("location");
  if (!uploadUrl) {
    throw new StorageUploadError(
      "Google Drive không trả về URL phiên tải trực tiếp.",
      502,
      "DRIVE_UPLOAD_FAILED"
    );
  }

  return {
    uploadUrl,
    driveFolderId: folder.folderId,
    driveFolderPath: folder.folderPath,
    classFolderName: folder.classFolderName,
    fileName: safeFileName,
  };
}

export async function getGoogleDriveFileMetadata(driveFileId: string): Promise<{
  id: string;
  name: string;
  size: number;
  mimeType: string;
  parents: string[];
  trashed: boolean;
}> {
  const res = await driveFetchWithRetry(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      driveFileId
    )}?fields=id,name,size,mimeType,parents,trashed`,
    { method: "GET" },
    "kiểm tra thông tin file"
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw classifyGoogleDriveHttpError(res.status, errText, "kiểm tra thông tin file");
  }
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    name?: string;
    size?: string | number;
    mimeType?: string;
    parents?: string[];
    trashed?: boolean;
  };
  return {
    id: data.id || driveFileId,
    name: data.name || "",
    size: Number(data.size || 0),
    mimeType: data.mimeType || "application/octet-stream",
    parents: Array.isArray(data.parents) ? data.parents : [],
    trashed: Boolean(data.trashed),
  };
}

export async function downloadGoogleDriveFileBuffer(
  driveFileId: string
): Promise<Buffer> {
  const res = await driveFetchWithRetry(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      driveFileId
    )}?alt=media`,
    { method: "GET" },
    "đọc file gốc"
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw classifyGoogleDriveHttpError(res.status, errText, "đọc file gốc");
  }
  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

/**
 * Stream file trực tiếp từ Google Drive (hỗ trợ HTTP Range cho file nghe để không tải cả file vào RAM Node).
 */
export async function streamGoogleDriveFileResponse(
  driveFileId: string,
  rangeHeader?: string | null
): Promise<Response> {
  const headers: Record<string, string> = {};
  if (rangeHeader && rangeHeader.startsWith("bytes=")) {
    const [rawStart, rawEnd] = rangeHeader.replace("bytes=", "").split("-");
    const start = rawStart ? Number.parseInt(rawStart, 10) : 0;
    const MAX_STREAM_CHUNK_BYTES = 2 * 1024 * 1024;
    if (!Number.isNaN(start) && start >= 0) {
      const parsedEnd = rawEnd ? Number.parseInt(rawEnd, 10) : NaN;
      const cappedEnd = Number.isNaN(parsedEnd)
        ? start + MAX_STREAM_CHUNK_BYTES - 1
        : Math.min(parsedEnd, start + MAX_STREAM_CHUNK_BYTES - 1);
      if (cappedEnd >= start) {
        headers.Range = `bytes=${start}-${cappedEnd}`;
      }
    }
  }

  return driveFetchWithRetry(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      driveFileId
    )}?alt=media`,
    { method: "GET", headers },
    "phát luồng file"
  );
}

/**
 * Di chuyển file đã tải lên (vd từ CHUA-GAN-LOP / CHUNG) sang đúng thư mục `Learn on FBU/[category]/[classCode]/`.
 * Giữ nguyên mã file Drive (`driveFileId`) và quyền Hạn chế, không xóa hay nhân bản file.
 */
export async function moveGoogleDriveFileToClassFolder(params: {
  driveFileId: string;
  category: DriveFileCategory;
  classCode: string;
}): Promise<{
  moved: boolean;
  driveFolderId: string;
  driveFolderPath: string;
  classFolderName: string;
}> {
  const target = await ensureDriveClassFolder({
    category: params.category,
    classCode: params.classCode,
  });

  const meta = await getGoogleDriveFileMetadata(params.driveFileId);
  if (meta.trashed) {
    throw new StorageUploadError(
      "File trên Google Drive đã nằm trong thùng rác, không thể di chuyển.",
      404,
      "DRIVE_NOT_FOUND"
    );
  }
  if (meta.parents.includes(target.folderId) && meta.parents.length === 1) {
    return {
      moved: false,
      driveFolderId: target.folderId,
      driveFolderPath: target.folderPath,
      classFolderName: target.classFolderName,
    };
  }

  const removeParents = meta.parents
    .filter((p) => p !== target.folderId)
    .join(",");

  const query = new URLSearchParams({
    addParents: target.folderId,
    fields: "id,parents",
  });
  if (removeParents) {
    query.set("removeParents", removeParents);
  }

  const res = await driveFetchWithRetry(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      params.driveFileId
    )}?${query.toString()}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({}),
    },
    `chuyển file vào thư mục ${target.folderPath}`
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw classifyGoogleDriveHttpError(
      res.status,
      errText,
      `chuyển file vào thư mục ${target.folderPath}`
    );
  }

  return {
    moved: true,
    driveFolderId: target.folderId,
    driveFolderPath: target.folderPath,
    classFolderName: target.classFolderName,
  };
}

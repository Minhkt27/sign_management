import { AxiosError } from 'axios';
import { apiClient } from './apiClient';
import { getApiError } from '@/shared/helpers/apiError';

export interface RestoreSummary {
  hospitalId: number;
  insertedCounts: Record<string, number>;
  imagesRestored: number;
  imagesFailed: number;
  safetySnapshotFilename: string;
}

/** Đọc tên tệp từ header Content-Disposition, lùi về tên mặc định nếu không có. */
function filenameFromHeader(header: string | undefined, fallback: string): string {
  if (!header) return fallback;
  const match = /filename="?([^"]+)"?/i.exec(header);
  return match?.[1] ?? fallback;
}

function triggerDownload(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(href);
}

/** Khi responseType=blob, body lỗi cũng là Blob — đọc text rồi lấy message, nếu không thì về getApiError. */
async function blobErrorMessage(err: unknown, fallback: string): Promise<string> {
  const data = err instanceof AxiosError ? err.response?.data : undefined;
  if (data instanceof Blob) {
    try {
      const json = JSON.parse(await data.text());
      if (json?.message) return json.message;
    } catch {
      // body không phải JSON — bỏ qua, dùng fallback
    }
  }
  return getApiError(err, fallback);
}

export const tenantBackupService = {
  /**
   * Xuất gói sao lưu đã mã hóa cho một viện và kích hoạt tải xuống. Dùng apiClient (URL tuyệt đối
   * theo VITE_API_URL + tự gắn token) — KHÔNG dùng fetch URL tương đối, vì trên môi trường test
   * frontend (Cloudflare Pages) khác origin với backend (Render), '/api/...' tương đối sẽ trỏ nhầm.
   */
  async exportHospital(hospitalId: number, passphrase: string): Promise<void> {
    let res;
    try {
      res = await apiClient.post(`/tenant-backup/${hospitalId}/export`, { passphrase }, {
        responseType: 'blob',
      });
    } catch (err) {
      throw new Error(await blobErrorMessage(err, 'Sao lưu thất bại.'));
    }
    const filename = filenameFromHeader(
      res.headers['content-disposition'] as string | undefined,
      `backup-${hospitalId}.sigbak`,
    );
    triggerDownload(res.data as Blob, filename);
  },

  /**
   * Khôi phục TẠI CHỖ một viện từ gói sao lưu. GHI ĐÈ dữ liệu hiện tại của viện (giữ nguyên id).
   * Gửi multipart (tệp + passphrase) — đặt rõ Content-Type multipart như importService.
   */
  async restoreHospital(hospitalId: number, file: File, passphrase: string): Promise<RestoreSummary> {
    const form = new FormData();
    form.append('file', file);
    form.append('passphrase', passphrase);
    try {
      const res = await apiClient.post<RestoreSummary>(`/tenant-backup/${hospitalId}/restore`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    } catch (err) {
      throw new Error(getApiError(err, 'Khôi phục thất bại.'));
    }
  },
};

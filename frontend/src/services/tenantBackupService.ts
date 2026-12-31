import { authStore } from '@/app/store/authStore';

const BASE = '/api/tenant-backup';

/** Đọc tên tệp từ header Content-Disposition, lùi về tên mặc định nếu không có. */
function filenameFromHeader(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const match = /filename="?([^"]+)"?/i.exec(header);
  return match?.[1] ?? fallback;
}

export interface RestoreSummary {
  hospitalId: number;
  insertedCounts: Record<string, number>;
  imagesRestored: number;
  imagesFailed: number;
  safetySnapshotFilename: string;
}

export const tenantBackupService = {
  /**
   * Xuất gói sao lưu đã mã hóa cho một viện và kích hoạt tải xuống trên trình duyệt.
   * Passphrase gửi qua body POST (không qua URL) để không lọt vào log.
   */
  async exportHospital(hospitalId: number, passphrase: string): Promise<void> {
    const token = authStore.getToken();
    const res = await fetch(`${BASE}/${hospitalId}/export`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: token ? `Bearer ${token}` : '',
        'ngrok-skip-browser-warning': 'true',
      },
      body: JSON.stringify({ passphrase }),
    });

    if (!res.ok) {
      let message = `Sao lưu thất bại: ${res.status}`;
      try {
        const body = await res.json();
        if (body?.message) message = body.message;
      } catch {
        // body không phải JSON — giữ message mặc định
      }
      throw new Error(message);
    }

    const blob = await res.blob();
    const filename = filenameFromHeader(
      res.headers.get('Content-Disposition'),
      `backup-${hospitalId}.sigbak`,
    );
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(href);
  },

  /**
   * Khôi phục TẠI CHỖ một viện từ gói sao lưu. GHI ĐÈ dữ liệu hiện tại của viện (giữ nguyên id).
   * Gửi multipart (tệp + passphrase).
   */
  async restoreHospital(hospitalId: number, file: File, passphrase: string): Promise<RestoreSummary> {
    const token = authStore.getToken();
    const form = new FormData();
    form.append('file', file);
    form.append('passphrase', passphrase);

    const res = await fetch(`${BASE}/${hospitalId}/restore`, {
      method: 'POST',
      headers: {
        // KHÔNG đặt Content-Type — trình duyệt tự thêm boundary cho multipart.
        Authorization: token ? `Bearer ${token}` : '',
        'ngrok-skip-browser-warning': 'true',
      },
      body: form,
    });

    if (!res.ok) {
      let message = `Khôi phục thất bại: ${res.status}`;
      try {
        const body = await res.json();
        if (body?.message) message = body.message;
      } catch {
        // body không phải JSON — giữ message mặc định
      }
      throw new Error(message);
    }

    return (await res.json()) as RestoreSummary;
  },
};

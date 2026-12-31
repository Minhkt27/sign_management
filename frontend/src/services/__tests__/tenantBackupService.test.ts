import { vi } from 'vitest';
import { AxiosError } from 'axios';
import { tenantBackupService } from '@/services/tenantBackupService';
import { apiClient } from '@/services/apiClient';

vi.mock('@/services/apiClient', () => ({
  apiClient: { post: vi.fn() },
}));

describe('tenantBackupService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom không có createObjectURL — stub để luồng tải không vỡ.
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
  });

  it('exportHospital POST tới /tenant-backup/:id/export (responseType blob) và kích hoạt tải', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.mocked(apiClient.post).mockResolvedValueOnce({
      data: new Blob(['x']),
      headers: { 'content-disposition': 'attachment; filename="backup-BVTEST-20261231-1530.sigbak"' },
    });

    await tenantBackupService.exportHospital(5, 'passphrase-1234');

    expect(apiClient.post).toHaveBeenCalledWith(
      '/tenant-backup/5/export',
      { passphrase: 'passphrase-1234' },
      { responseType: 'blob' },
    );
    expect(clickSpy).toHaveBeenCalledTimes(1);
    clickSpy.mockRestore();
  });

  it('restoreHospital POST multipart (tệp + passphrase) và trả về tóm tắt', async () => {
    const summary = {
      hospitalId: 5,
      insertedCounts: { assets: 3 },
      imagesRestored: 2,
      imagesFailed: 0,
      safetySnapshotFilename: 'pre-restore-BVTEST-20261231-1530.sigbak',
    };
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: summary });
    const file = new File(['encrypted-bytes'], 'backup.sigbak');

    const result = await tenantBackupService.restoreHospital(5, file, 'passphrase-1234');

    expect(result).toEqual(summary);
    const [url, body, config] = vi.mocked(apiClient.post).mock.calls[0];
    expect(url).toBe('/tenant-backup/5/restore');
    expect(body).toBeInstanceOf(FormData);
    expect((body as FormData).get('passphrase')).toBe('passphrase-1234');
    expect((body as FormData).get('file')).toBe(file);
    expect((config as { headers: Record<string, string> }).headers['Content-Type']).toBe('multipart/form-data');
  });

  it('restoreHospital ném message từ server khi thất bại', async () => {
    const axiosErr = new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 409,
      data: { message: 'Không thể khôi phục khi lệch phiên bản.' },
    } as never);
    vi.mocked(apiClient.post).mockRejectedValueOnce(axiosErr);
    const file = new File(['x'], 'backup.sigbak');

    await expect(tenantBackupService.restoreHospital(5, file, 'passphrase-1234')).rejects.toThrow(
      'Không thể khôi phục khi lệch phiên bản.',
    );
  });
});

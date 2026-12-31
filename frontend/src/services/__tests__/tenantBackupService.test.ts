import { vi } from 'vitest';
import { tenantBackupService } from '@/services/tenantBackupService';
import { authStore } from '@/app/store/authStore';

vi.mock('@/app/store/authStore', () => ({
  authStore: { getToken: vi.fn() },
}));

describe('tenantBackupService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(authStore.getToken).mockReturnValue('tok-123');
    // jsdom không có createObjectURL — stub để luồng tải không vỡ.
    URL.createObjectURL = vi.fn(() => 'blob:fake');
    URL.revokeObjectURL = vi.fn();
  });

  it('exportHospital POST passphrase trong body và kích hoạt tải với tên tệp từ header', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: async () => new Blob(['x']),
      headers: { get: (h: string) => (h === 'Content-Disposition' ? 'attachment; filename="backup-BVTEST-20261230-1530.sigbak"' : null) },
    });
    vi.stubGlobal('fetch', fetchMock);

    await tenantBackupService.exportHospital(5, 'passphrase-1234');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/tenant-backup/5/export');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer tok-123');
    expect(JSON.parse(options.body)).toEqual({ passphrase: 'passphrase-1234' });
    expect(clickSpy).toHaveBeenCalledTimes(1);

    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it('exportHospital ném lỗi với thông điệp từ server khi thất bại', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ message: 'Passphrase phải dài ít nhất 10 ký tự.' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(tenantBackupService.exportHospital(5, 'short')).rejects.toThrow(
      'Passphrase phải dài ít nhất 10 ký tự.',
    );

    vi.unstubAllGlobals();
  });

  it('restoreHospital POST multipart (tệp + passphrase) và trả về tóm tắt', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        hospitalId: 5,
        insertedCounts: { assets: 3 },
        imagesRestored: 2,
        imagesFailed: 0,
        safetySnapshotFilename: 'pre-restore-BVTEST-20261230-1530.sigbak',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['encrypted-bytes'], 'backup.sigbak');

    const summary = await tenantBackupService.restoreHospital(5, file, 'passphrase-1234');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/tenant-backup/5/restore');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer tok-123');
    // KHÔNG được tự đặt Content-Type (để trình duyệt thêm boundary multipart).
    expect(options.headers['Content-Type']).toBeUndefined();
    expect(options.body).toBeInstanceOf(FormData);
    expect((options.body as FormData).get('passphrase')).toBe('passphrase-1234');
    expect((options.body as FormData).get('file')).toBe(file);
    expect(summary.safetySnapshotFilename).toContain('pre-restore-BVTEST');

    vi.unstubAllGlobals();
  });

  it('restoreHospital ném lỗi với thông điệp từ server khi thất bại', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ message: 'Không thể khôi phục khi lệch phiên bản.' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['x'], 'backup.sigbak');

    await expect(tenantBackupService.restoreHospital(5, file, 'passphrase-1234')).rejects.toThrow(
      'Không thể khôi phục khi lệch phiên bản.',
    );

    vi.unstubAllGlobals();
  });
});

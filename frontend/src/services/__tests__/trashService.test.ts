import { vi } from 'vitest';
import { trashService } from '@/services/trashService';
import { apiClient } from '@/services/apiClient';

vi.mock('@/services/apiClient', () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

describe('trashService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getTrash fetches /trash without params by default', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { assets: [], locations: [] } });

    const result = await trashService.getTrash();

    expect(apiClient.get).toHaveBeenCalledWith('/trash', { params: undefined });
    expect(result).toEqual({ assets: [], locations: [] });
  });

  // SUPER_ADMIN truyền hospitalId để xem thùng rác của viện đang chọn; admin thường bị máy chủ
  // ép về viện của họ dù có truyền.
  it('getTrash truyền hospitalId khi được chỉ định', async () => {
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { assets: [], locations: [] } });

    await trashService.getTrash(7);

    expect(apiClient.get).toHaveBeenCalledWith('/trash', { params: { hospitalId: 7 } });
  });

  it('restoreAsset posts to /trash/assets/:id/restore', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: undefined });

    await trashService.restoreAsset('uuid-123');

    expect(apiClient.post).toHaveBeenCalledWith('/trash/assets/uuid-123/restore');
  });

  it('restoreLocation posts to /trash/locations/:batchId/restore', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: undefined });

    await trashService.restoreLocation('batch-abc');

    expect(apiClient.post).toHaveBeenCalledWith('/trash/locations/batch-abc/restore');
  });
});

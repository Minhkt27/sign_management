import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import TrashPage from '@/features/admin/trash/pages/TrashPage';
import { trashService } from '@/services/trashService';

vi.mock('@/services/trashService', () => ({
  trashService: {
    getTrash: vi.fn(),
    restoreAsset: vi.fn(),
    restoreLocation: vi.fn(),
    restoreFloor: vi.fn(),
  },
}));

vi.mock('@/app/store/adminStore', () => ({
  useAdminStore: () => ({ selectedHospitalId: null }),
}));

const mockPermissions = vi.fn<() => string[]>();
vi.mock('@/app/store/authStore', () => ({
  authStore: { getToken: () => 'tok' },
  getPermissionsFromToken: () => mockPermissions(),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const sampleTrash = {
  assets: [
    { id: 'a1', code: 'BB-001', name: 'Biển sảnh', deletedAt: '2026-12-20T00:00:00Z',
      deletedByName: 'Nguyễn A', purgeAt: '2027-01-03T00:00:00Z' },
  ],
  locations: [
    { batchId: 'b1', rootName: 'Khoa Nội', rootCode: 'KHOA_NOI', itemCount: 3, assetCount: 2, floorCount: 1,
      deletedAt: '2026-12-20T00:00:00Z', deletedByName: 'Trần B', purgeAt: '2027-01-03T00:00:00Z' },
  ],
  floors: [
    { id: 7, name: 'Sơ đồ Tầng 3', campus: false, nodeCount: 12,
      deletedAt: '2026-12-20T00:00:00Z', deletedByName: 'Lê C', purgeAt: '2027-01-03T00:00:00Z' },
  ],
};

const renderPage = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <TrashPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('TrashPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPermissions.mockReturnValue(['ASSET_MANAGE', 'MAP_MANAGE']);
  });

  it('hiển thị biển báo, vị trí và sơ đồ trong thùng rác', async () => {
    vi.mocked(trashService.getTrash).mockResolvedValue(sampleTrash);

    renderPage();

    expect(await screen.findByText('Biển sảnh')).toBeInTheDocument();
    expect(screen.getByText('BB-001')).toBeInTheDocument();
    expect(screen.getByText('Khoa Nội')).toBeInTheDocument();
    // Cụm nhiều vị trí hiện rõ tổng số + số biển & sơ đồ cascade.
    expect(screen.getByText(/3 vị trí \(cả cây\)/)).toBeInTheDocument();
    expect(screen.getByText(/kèm 2 biển báo/)).toBeInTheDocument();
    expect(screen.getByText(/kèm 1 sơ đồ tầng/)).toBeInTheDocument();
    // Sơ đồ xóa lẻ hiện tên + số điểm.
    expect(screen.getByText('Sơ đồ Tầng 3')).toBeInTheDocument();
    expect(screen.getByText(/12 điểm/)).toBeInTheDocument();
  });

  it('bấm Khôi phục sơ đồ gọi service sau khi xác nhận', async () => {
    vi.mocked(trashService.getTrash).mockResolvedValue({ assets: [], locations: [], floors: sampleTrash.floors });
    vi.mocked(trashService.restoreFloor).mockResolvedValue();
    vi.stubGlobal('confirm', vi.fn(() => true));

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Sơ đồ Tầng 3');
    await user.click(screen.getByRole('button', { name: /khôi phục/i }));

    await waitFor(() => expect(trashService.restoreFloor).toHaveBeenCalled());
    expect(vi.mocked(trashService.restoreFloor).mock.calls[0][0]).toBe(7);
    vi.unstubAllGlobals();
  });

  it('bấm Khôi phục biển báo gọi service sau khi xác nhận', async () => {
    vi.mocked(trashService.getTrash).mockResolvedValue({ assets: sampleTrash.assets, locations: [], floors: [] });
    vi.mocked(trashService.restoreAsset).mockResolvedValue();
    vi.stubGlobal('confirm', vi.fn(() => true));

    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Biển sảnh');
    await user.click(screen.getByRole('button', { name: /khôi phục/i }));

    // react-query v5 gọi mutationFn(variables, context) → chỉ kiểm tham số đầu (id biển báo).
    await waitFor(() => expect(trashService.restoreAsset).toHaveBeenCalled());
    expect(vi.mocked(trashService.restoreAsset).mock.calls[0][0]).toBe('a1');
    vi.unstubAllGlobals();
  });

  it('ẩn nút khôi phục khi thiếu quyền tương ứng', async () => {
    // Chỉ có quyền quản lý vị trí → không được khôi phục biển báo.
    mockPermissions.mockReturnValue(['MAP_MANAGE']);
    vi.mocked(trashService.getTrash).mockResolvedValue({ assets: sampleTrash.assets, locations: [], floors: [] });

    renderPage();
    await screen.findByText('Biển sảnh');

    expect(screen.queryByRole('button', { name: /khôi phục/i })).not.toBeInTheDocument();
  });

  it('hiển thị trạng thái trống khi thùng rác rỗng', async () => {
    vi.mocked(trashService.getTrash).mockResolvedValue({ assets: [], locations: [], floors: [] });

    renderPage();

    expect(await screen.findByText('Thùng rác trống')).toBeInTheDocument();
  });
});

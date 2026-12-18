import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { MapTab } from '@/features/map/components/MapTab';
import { mapService } from '@/services/mapService';
import { MapFloorData } from '@/shared/types';

// jsdom không có ResizeObserver (khung bản đồ dùng để đo kích thước).
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

vi.mock('@/services/mapService', () => ({
  mapService: {
    findPathWithSegments: vi.fn(),
    getCampusMap: vi.fn().mockResolvedValue({ nodes: [], edges: [] }),
  },
}));

const node = (id: number, type = 'ROOM', label: string | null = null) =>
  ({ id, floorId: 1, x: id / 10, y: 0.5, type, label, locationId: null, assetId: null }) as never;

const floorData: MapFloorData[] = [{
  floor: { id: 1, locationId: null, imageUrl: '/f.png', imgWidth: 100, imgHeight: 100, campus: false },
  nodes: [node(1, 'ENTRANCE'), node(2, 'ROOM', 'Phòng 105'), node(3), node(4)],
  edges: [],
} as never];

const route = (...ids: number[]) => ({
  segments: [{ type: 'INDOOR', nodes: ids.map(id => node(id)) }],
});

const renderTab = (destNodeId: number | null, client: QueryClient) => (
  <QueryClientProvider client={client}>
    <MapTab
      fromNodeId={1}
      fromLabel="Cổng"
      destNodeId={destNodeId}
      floors={[floorData[0].floor]}
      locations={[]}
      allFloorData={floorData}
      onGoToQR={() => {}}
      onSetLocation={() => {}}
    />
  </QueryClientProvider>
);

describe('MapTab — đổi điểm đến từ danh sách Khoa/Phòng', () => {
  beforeEach(() => vi.clearAllMocks());

  it('tìm đường lại tới điểm đến mới, không giữ đường cũ', async () => {
    const find = vi.mocked(mapService.findPathWithSegments);
    find.mockResolvedValueOnce(route(1, 2) as never).mockResolvedValueOnce(route(1, 3) as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { rerender } = render(renderTab(2, client));
    await waitFor(() => expect(find).toHaveBeenCalledWith(1, 2, false));

    rerender(renderTab(3, client));
    await waitFor(() => expect(find).toHaveBeenLastCalledWith(1, 3, false));
    expect(find).toHaveBeenCalledTimes(2);
  });

  it('chọn lại đúng điểm đến cũ thì không tìm thêm lần nữa', async () => {
    const find = vi.mocked(mapService.findPathWithSegments);
    find.mockResolvedValue(route(1, 2) as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { rerender } = render(renderTab(2, client));
    await waitFor(() => expect(find).toHaveBeenCalledTimes(1));
    rerender(renderTab(2, client));
    await new Promise(r => setTimeout(r, 50));
    expect(find).toHaveBeenCalledTimes(1);
  });
});

// Báo lỗi thật: xuất phát ở thang máy Tầng 3, đích Phòng 118 Tầng 1 — bản đồ lại mở sẵn Tầng 1.
// Mở link QR thì kết quả tìm đường thường về TRƯỚC dữ liệu sơ đồ, rồi dữ liệu còn được làm mới.
describe('MapTab — tầng mở sẵn khi có lộ trình nhiều tầng', () => {
  beforeEach(() => vi.clearAllMocks());

  const mk = (id: number, floorId: number, type = 'JUNCTION') =>
    ({ id, floorId, x: 0.5, y: 0.5, type, label: null, locationId: null, assetId: null }) as never;
  const F1 = { id: 10, locationId: 101, imageUrl: '/1.png', imgWidth: 100, imgHeight: 100, campus: false };
  const F3 = { id: 12, locationId: 103, imageUrl: '/3.png', imgWidth: 100, imgHeight: 100, campus: false };
  const locs = [
    { id: 100, name: 'Tòa A', parentId: null, type: 'BUILDING' },
    { id: 101, name: 'Tầng 1', parentId: 100, type: 'FLOOR' },
    { id: 103, name: 'Tầng 3', parentId: 100, type: 'FLOOR' },
  ] as never[];
  const data = (): MapFloorData[] => [
    { floor: F1, nodes: [mk(139, 10, 'ELEVATOR'), mk(150, 10), mk(138, 10, 'ROOM')], edges: [] },
    { floor: F3, nodes: [mk(353, 12, 'ELEVATOR')], edges: [] },
  ] as never;
  const tab = (allFloorData: MapFloorData[], client: QueryClient) => (
    <QueryClientProvider client={client}>
      <MapTab fromNodeId={353} fromLabel="Thang máy số 2" destNodeId={138} floors={[F1, F3]}
        locations={locs} allFloorData={allFloorData} onGoToQR={() => {}} onSetLocation={() => {}} />
    </QueryClientProvider>
  );
  // Dòng tiêu đề ngay trên ảnh sơ đồ (📍) ghi tên tầng đang xem.
  const shownFloor = () => screen.getAllByText(/^Tầng [13]$/).find(el => el.tagName === 'SPAN')?.textContent;

  it('mở tầng xuất phát kể cả khi dữ liệu sơ đồ về sau kết quả tìm đường, và giữ nguyên khi dữ liệu làm mới', async () => {
    vi.mocked(mapService.findPathWithSegments).mockResolvedValue({
      segments: [{ type: 'INDOOR', nodes: [mk(353, 12, 'ELEVATOR'), mk(139, 10, 'ELEVATOR'), mk(150, 10), mk(138, 10, 'ROOM')] }],
    } as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const { rerender } = render(tab([], client));               // sơ đồ chưa tải
    await waitFor(() => expect(mapService.findPathWithSegments).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 20));                   // kết quả tìm đường về trước

    rerender(tab(data(), client));                               // sơ đồ tải xong
    await waitFor(() => expect(shownFloor()).toBe('Tầng 3'));

    rerender(tab(data(), client));                               // dữ liệu làm mới (mảng mới)
    await new Promise(r => setTimeout(r, 20));
    expect(shownFloor()).toBe('Tầng 3');
  });
});

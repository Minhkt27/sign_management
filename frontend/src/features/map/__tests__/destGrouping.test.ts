import { vi } from 'vitest';
import { groupDestMatches, neutralWcName, destLabel, buildSteps } from '../utils/pathHelpers';
import { pickNearestNode, routeLength } from '../utils/nearestNode';
import { mapService } from '@/services/mapService';
import type { MapNode, MapFloor, MapFloorData, Location } from '@/shared/types';

vi.mock('@/services/mapService', () => ({ mapService: { findPathWithSegments: vi.fn() } }));

const floor = (id: number, locId: number): MapFloor => ({ id, locationId: locId, imageUrl: '', imgWidth: 0, imgHeight: 0, campus: false });
const F1 = floor(10, 101), F2 = floor(11, 102), F3 = floor(12, 103);
const FLOORS = [F1, F2, F3];
const LOCS: Location[] = [
  { id: 101, name: 'Tầng 1', parentId: null }, { id: 102, name: 'Tầng 2', parentId: null }, { id: 103, name: 'Tầng 3', parentId: null },
  { id: 201, name: 'WC Nam (cạnh thang máy số 2)', parentId: 101 },
  { id: 202, name: 'WC Nữ (cạnh thang máy số 2)', parentId: 101 },
  { id: 203, name: 'WC Người khuyết tật (cạnh thang máy số 2)', parentId: 101 },
  { id: 204, name: 'WC Nam (cạnh phòng 123)', parentId: 101 },
  { id: 205, name: 'WC (cạnh phòng 215)', parentId: 102 },
  { id: 206, name: 'WC Nữ (cạnh thang máy số 2)', parentId: 103 },
  { id: 207, name: 'Phòng 118', parentId: 101 },
];
const n = (id: number, floorId: number, locationId?: number, label?: string, x = 0.5): MapNode =>
  ({ id, floorId, x, y: 0.5, type: 'ROOM', label, locationId }) as MapNode;
const fd = (f: MapFloor, nodes: MapNode[]): MapFloorData => ({ floor: f, nodes, edges: [] });

describe('groupDestMatches — gộp kết quả tìm điểm đến', () => {
  const f1 = [n(1, 10, 201), n(2, 10, 202), n(3, 10, 203), n(4, 10, 204), n(5, 10, 207), n(6, 10, undefined, 'Phòng 118')];
  const f2 = [n(7, 11, 205)];
  const f3 = [n(8, 12, 206)];
  const all = [...f1.map(x => ({ node: x, floorData: fd(F1, f1) })), ...f2.map(x => ({ node: x, floorData: fd(F2, f2) })), ...f3.map(x => ({ node: x, floorData: fd(F3, f3) }))];

  it('mọi cửa WC thường trên một tầng thành một dòng "WC"; WC người khuyết tật là dòng riêng', () => {
    const g = groupDestMatches(all.filter(m => m.node.id !== 5 && m.node.id !== 6), LOCS, FLOORS, null);
    expect(g.map(x => `${x.name}@${x.floorData.floor.id}:${x.nodes.map(y => y.id).join(',')}`)).toEqual([
      'WC@10:1,2,4', 'WC người khuyết tật@10:3', 'WC@11:7', 'WC@12:8',
    ]);
  });

  it('trong một tầng WC thường đứng trước WC người khuyết tật, kể cả khi điểm NKT xuất hiện trước', () => {
    const nktFirst = [3, 1, 2, 7].map(id => all.find(m => m.node.id === id)!);
    expect(groupDestMatches(nktFirst, LOCS, FLOORS, 10).map(x => `${x.key}@${x.floorData.floor.id}`))
      .toEqual(['wc@10', 'wc-nkt@10', 'wc@11']);
  });

  it('phòng có hai cửa (một gắn phòng, một chỉ đặt tên) gộp thành một dòng', () => {
    const g = groupDestMatches(all.filter(m => m.node.id === 5 || m.node.id === 6), LOCS, FLOORS, null);
    expect(g).toHaveLength(1);
    expect(g[0].nodes.map(x => x.id)).toEqual([5, 6]);
  });

  it('tầng đang đứng lên đầu, rồi tới tầng gần hơn', () => {
    const wcOnly = all.filter(m => [1, 7, 8].includes(m.node.id));
    expect(groupDestMatches(wcOnly, LOCS, FLOORS, 12).map(x => x.floorData.floor.id)).toEqual([12, 11, 10]);
    expect(groupDestMatches(wcOnly, LOCS, FLOORS, 11).map(x => x.floorData.floor.id)).toEqual([11, 10, 12]);
  });
});

describe('pickNearestNode — chọn cửa có đường đi ngắn nhất', () => {
  beforeEach(() => vi.clearAllMocks());
  const route = (...pts: [number, number, number][]) => ({
    segments: [{ type: 'INDOOR', nodes: pts.map(([floorId, x, y], i) => ({ id: i, floorId, x, y })) }],
  });

  it('một cửa hoặc chưa biết đứng đâu: không hỏi máy chủ', async () => {
    const a = n(1, 10), b = n(2, 10);
    expect(await pickNearestNode(99, [a])).toBe(a);
    expect(await pickNearestNode(null, [a, b])).toBe(a);
    expect(mapService.findPathWithSegments).not.toHaveBeenCalled();
  });

  it('chọn theo quãng đường thật, không theo thứ tự danh sách', async () => {
    const far = n(1, 10), near = n(2, 10);
    vi.mocked(mapService.findPathWithSegments).mockImplementation(async (_f, to) =>
      (to === 1 ? route([10, 0, 0], [10, 0.9, 0]) : route([10, 0, 0], [10, 0.2, 0])) as never);
    expect(await pickNearestNode(50, [far, near])).toBe(near);
  });

  it('cửa không tìm được đường thì bị bỏ qua', async () => {
    const broken = n(1, 10), ok = n(2, 10);
    vi.mocked(mapService.findPathWithSegments).mockImplementation(async (_f, to) => {
      if (to === 1) throw new Error('404');
      return route([10, 0, 0], [10, 0.5, 0]) as never;
    });
    expect(await pickNearestNode(50, [broken, ok])).toBe(ok);
  });

  it('đổi tầng tính thêm một khoản cố định', () => {
    expect(routeLength(route([10, 0, 0], [11, 0, 0], [11, 0.1, 0]) as never)).toBeCloseTo(0.4);
  });
});

describe('Tên WC khi là điểm đến: bỏ Nam/Nữ', () => {
  it.each([
    ['WC Nam (cạnh phòng 123)', 'WC (cạnh phòng 123)'],
    ['WC Nữ (cạnh thang máy số 2)', 'WC (cạnh thang máy số 2)'],
    ['wc nữ', 'WC'],
    ['WC Người khuyết tật (cạnh thang máy số 2)', 'WC Người khuyết tật (cạnh thang máy số 2)'],
    ['WC (cạnh phòng 215)', 'WC (cạnh phòng 215)'],
    ['Phòng 118', 'Phòng 118'],
    ['WC Namdinh', 'WC Namdinh'],
  ])('%s → %s', (input, out) => expect(neutralWcName(input)).toBe(out));

  it('ô điểm đến và bước "Bạn đã đến nơi" ghi tên trung tính', () => {
    const j = n(1, 10, undefined, undefined, 0.2), wc = n(2, 10, 201, undefined, 0.2);
    wc.y = 0.2;
    expect(destLabel(wc, LOCS)).toBe('WC (cạnh thang máy số 2)');
    const steps = buildSteps([j, wc], [fd(F1, [j, wc])], LOCS, FLOORS);
    expect(steps[steps.length - 1].sub).toBe('WC (cạnh thang máy số 2)');
  });
});

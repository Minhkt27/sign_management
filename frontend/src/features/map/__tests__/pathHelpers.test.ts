import { describe, it, expect } from 'vitest';
import { buildSteps, matchesDestQuery, destLabel, normalize, floorLevel } from '../utils/pathHelpers';
import type { MapNode, MapFloor, MapFloorData, Location } from '@/shared/types';

// --- Helpers ---

const mkFloor = (id: number, locId: number): MapFloor => ({
  id, locationId: locId, imageUrl: '', imgWidth: 0, imgHeight: 0, campus: false,
});

const mkNode = (
  overrides: Partial<MapNode> & Pick<MapNode, 'id' | 'type' | 'floorId' | 'x' | 'y'>,
): MapNode => ({ label: undefined, locationId: undefined, ...overrides });

// --- Shared fixtures ---

const FLOOR_1 = mkFloor(1, 10);
const FLOOR_2 = mkFloor(2, 11);
const FLOORS = [FLOOR_1, FLOOR_2];

const LOCATIONS: Location[] = [
  { id: 10, name: 'Tầng 1',    parentId: null },
  { id: 11, name: 'Tầng 2',    parentId: null },
  { id: 20, name: 'Phòng 120', parentId: 11  },
  { id: 30, name: 'Khoa Nội',  parentId: 10  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 1: user bắt đầu TẠI thang máy → Phòng 120 (tầng 2)
//
// Đứng ngay thang máy vẫn phải nói rõ lên tầng nào. Trước đây bỏ bước này, hướng dẫn
// nhảy thẳng sang tầng đích nên người dùng tưởng mình đang đứng ở tầng đó (báo lỗi thật:
// chọn thang máy Tầng 3 làm điểm xuất phát mà hướng dẫn như thể bắt đầu ở Tầng 1).
// ─────────────────────────────────────────────────────────────────────────────
describe('Scenario 1 — bắt đầu tại Thang máy số 3, đến Phòng 120 (tầng 2)', () => {
  const elev1 = mkNode({ id: 1, type: 'ELEVATOR', floorId: 1, x: 0.5, y: 0.5, label: 'Thang máy số 3' });
  const elev2 = mkNode({ id: 2, type: 'ELEVATOR', floorId: 2, x: 0.5, y: 0.5, label: 'Thang máy số 3' });
  const junc3 = mkNode({ id: 3, type: 'JUNCTION', floorId: 2, x: 0.5, y: 0.3 });
  const junc4 = mkNode({ id: 4, type: 'JUNCTION', floorId: 2, x: 0.3, y: 0.3 });
  const junc5 = mkNode({ id: 5, type: 'JUNCTION', floorId: 2, x: 0.3, y: 0.1 });
  const room6 = mkNode({ id: 6, type: 'ROOM',     floorId: 2, x: 0.3, y: 0.0, locationId: 20 });

  const path = [elev1, elev2, junc3, junc4, junc5, room6];
  const allFloorData: MapFloorData[] = [
    { floor: FLOOR_1, nodes: [elev1],                              edges: [] },
    { floor: FLOOR_2, nodes: [elev2, junc3, junc4, junc5, room6], edges: [] },
  ];

  const steps = buildSteps(path, allFloorData, LOCATIONS, FLOORS);

  it('bước đầu: Bắt đầu tại Thang máy số 3', () => {
    expect(steps[0].icon).toBe('📍');
    expect(steps[0].text).toBe('Bắt đầu tại Thang máy số 3 (Tầng 1)');
  });

  it('bước kế: Đi Thang máy số 3 lên Tầng 2, rồi mới Ra khỏi thang ở Tầng 2', () => {
    expect(steps[1].icon).toBe('🛗');
    expect(steps[1].text).toBe('Đi Thang máy số 3 lên Tầng 2');
    expect(steps[2].text).toBe('Ra khỏi Thang máy số 3 ở Tầng 2');
  });

  it('có bước rẽ phải', () => {
    const turn = steps.find(s => /rẽ.*phải/i.test(s.text));
    expect(turn).toBeTruthy();
    expect(turn!.icon).toBe('↪️');
  });

  it('bước cuối cùng trước đích nhắc đến Phòng 120', () => {
    const dest = steps[steps.length - 2];
    expect(dest.text).toContain('Phòng 120');
  });

  it('bước cuối: Bạn đã đến nơi tại Phòng 120', () => {
    const last = steps[steps.length - 1];
    expect(last.icon).toBe('🎯');
    expect(last.text).toBe('Bạn đã đến nơi');
    expect(last.sub).toBe('Phòng 120');
  });

  it('không bỏ sót lượt rẽ ngay sau khi ra khỏi thang máy', () => {
    // Trước đây bước ra khỏi thang máy tự gắn hướng rẽ (tính từ vector chéo tầng, vô nghĩa)
    // rồi bỏ qua luôn ngã rẽ kế tiếp. Với dữ liệu này, lượt rẽ trái THẬT tại junc3
    // (0.5,0.3 → 0.3,0.3) vì thế biến mất khỏi hướng dẫn. Giờ nó phải có mặt.
    const idxExit = steps.findIndex(s => s.text === 'Ra khỏi Thang máy số 3 ở Tầng 2');
    const idxLeft = steps.findIndex(s => /rẽ sang trái/i.test(s.text));
    expect(idxExit).toBeGreaterThan(0);
    expect(idxLeft).toBe(idxExit + 1);
  });

  it('số lượng bước — đủ cả đoạn đường trước ngã rẽ cuối (không bị bỏ sót)', () => {
    expect(steps).toHaveLength(8);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Thang máy đi qua nhiều tầng (dữ liệu Hoằng Hóa có 3 tầng): lộ trình chứa một chuỗi node
// thang máy liên tiếp T3 → T2 → T1. Phải nói đúng tầng ĐÍCH và chỉ "Ra khỏi" một lần.
// ─────────────────────────────────────────────────────────────────────────────
describe('Thang máy đi qua nhiều tầng', () => {
  const FLOOR_3 = mkFloor(3, 12);
  const FLOORS3 = [FLOOR_1, FLOOR_2, FLOOR_3];
  const LOCS3: Location[] = [...LOCATIONS, { id: 12, name: 'Tầng 3', parentId: null }];

  const e3 = mkNode({ id: 3, type: 'ELEVATOR', floorId: 3, x: 0.5, y: 0.5, label: 'Thang máy số 2' });
  const e2 = mkNode({ id: 2, type: 'ELEVATOR', floorId: 2, x: 0.5, y: 0.5, label: 'Thang máy số 2' });
  const e1 = mkNode({ id: 1, type: 'ELEVATOR', floorId: 1, x: 0.5, y: 0.5, label: 'Thang máy số 2' });
  const j1 = mkNode({ id: 10, type: 'JUNCTION', floorId: 1, x: 0.5, y: 0.6 });
  const j2 = mkNode({ id: 11, type: 'JUNCTION', floorId: 1, x: 0.8, y: 0.6 });
  const room = mkNode({ id: 12, type: 'ROOM', floorId: 1, x: 0.8, y: 0.7, label: 'Phòng 118' });
  const allFloorData: MapFloorData[] = [
    { floor: FLOOR_1, nodes: [e1, j1, j2, room], edges: [] },
    { floor: FLOOR_2, nodes: [e2], edges: [] },
    { floor: FLOOR_3, nodes: [e3], edges: [] },
  ];

  it('bắt đầu tại thang máy Tầng 3: nói xuống Tầng 1, ra khỏi thang đúng 1 lần', () => {
    const steps = buildSteps([e3, e2, e1, j1, j2, room], allFloorData, LOCS3, FLOORS3);
    expect(steps[0].text).toBe('Bắt đầu tại Thang máy số 2 (Tầng 3)');
    expect(steps[1].text).toBe('Đi Thang máy số 2 xuống Tầng 1');
    expect(steps[2].text).toBe('Ra khỏi Thang máy số 2 ở Tầng 1');
    expect(steps.filter(s => s.text.startsWith('Ra khỏi'))).toHaveLength(1);
    expect(steps.some(s => s.text.includes('Tầng 2'))).toBe(false);
    expect(steps[steps.length - 1].sub).toBe('Phòng 118');
  });

  it('thang máy giữa lộ trình từ Tầng 1 lên Tầng 3: nói lên Tầng 3, không phải Tầng 2', () => {
    const j3 = mkNode({ id: 20, type: 'JUNCTION', floorId: 3, x: 0.5, y: 0.6 });
    const r3 = mkNode({ id: 21, type: 'ROOM', floorId: 3, x: 0.5, y: 0.9, label: 'Phòng 301' });
    const data: MapFloorData[] = [
      allFloorData[0], allFloorData[1],
      { floor: FLOOR_3, nodes: [e3, j3, r3], edges: [] },
    ];
    const steps = buildSteps([j1, e1, e2, e3, j3, r3], data, LOCS3, FLOORS3);
    const elev = steps.filter(s => s.icon === '🛗');
    expect(elev.map(s => s.text)).toEqual(['Đi Thang máy số 2 lên Tầng 3', 'Ra khỏi Thang máy số 2 ở Tầng 3']);
    expect(steps[steps.length - 1].sub).toBe('Phòng 301');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Lên hay xuống phải theo SỐ TẦNG, không theo id sơ đồ (id tăng theo thứ tự tạo).
// ─────────────────────────────────────────────────────────────────────────────
describe('floorLevel — đọc số tầng từ tên', () => {
  it.each([
    ['Tầng 1', 1], ['Tầng 3', 3], ['Tầng 10', 10], ['Lầu 2', 2],
    ['Tầng trệt', 0], ['Tầng G', 0],
    ['Tầng hầm 1', -1], ['Hầm 2', -2], ['Tầng hầm', -1], ['B1', -1], ['Tầng B2', -2],
  ])('%s → %d', (name, level) => {
    expect(floorLevel(name)).toBe(level);
  });

  it.each(['Tầng lửng', '', null, undefined])('không đọc được: %s → null', name => {
    expect(floorLevel(name)).toBeNull();
  });
});

describe('Lên/xuống theo số tầng thật', () => {
  const eA = (floorId: number) => mkNode({ id: floorId * 100, type: 'ELEVATOR', floorId, x: 0.5, y: 0.5 });
  const room = (floorId: number) => mkNode({ id: floorId * 100 + 1, type: 'ROOM', floorId, x: 0.5, y: 0.9, label: 'Phòng X' });
  const run = (fromFloor: MapFloor, toFloor: MapFloor, locs: Location[]) => {
    const path = [eA(fromFloor.id), eA(toFloor.id), room(toFloor.id)];
    const data: MapFloorData[] = [
      { floor: fromFloor, nodes: [path[0]], edges: [] },
      { floor: toFloor, nodes: [path[1], path[2]], edges: [] },
    ];
    return buildSteps(path, data, locs, [fromFloor, toFloor])[1].text;
  };

  it('sơ đồ Tầng 2 tạo SAU Tầng 3 (id lớn hơn) vẫn ghi đúng "lên Tầng 3"', () => {
    const t3 = mkFloor(5, 53), t2 = mkFloor(9, 52); // Tầng 2 bị xoá rồi tạo lại → id 9
    const locs: Location[] = [{ id: 52, name: 'Tầng 2', parentId: null }, { id: 53, name: 'Tầng 3', parentId: null }];
    expect(run(t2, t3, locs)).toBe('Đi thang máy lên Tầng 3');
    expect(run(t3, t2, locs)).toBe('Đi thang máy xuống Tầng 2');
  });

  it('tầng hầm thấp hơn tầng trệt', () => {
    const g = mkFloor(1, 60), b1 = mkFloor(2, 61);
    const locs: Location[] = [{ id: 60, name: 'Tầng trệt', parentId: null }, { id: 61, name: 'Tầng hầm 1', parentId: null }];
    expect(run(g, b1, locs)).toBe('Đi thang máy xuống Tầng hầm 1');
  });

  it('tên tầng không có số: không đoán lên/xuống', () => {
    const a = mkFloor(1, 70), b = mkFloor(2, 71);
    const locs: Location[] = [{ id: 70, name: 'Tầng 1', parentId: null }, { id: 71, name: 'Tầng lửng', parentId: null }];
    expect(run(a, b, locs)).toBe('Đi thang máy đến Tầng lửng');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 2: đi xuống cầu thang từ tầng 2 → tầng 1
// Kiểm tra hướng "Đi xuống" (không phải "Đi lên")
// ─────────────────────────────────────────────────────────────────────────────
describe('Scenario 2 — xuống cầu thang từ tầng 2 sang tầng 1', () => {
  const start  = mkNode({ id: 1, type: 'JUNCTION', floorId: 2, x: 0.5, y: 0.9 });
  const stair2 = mkNode({ id: 2, type: 'STAIRS',   floorId: 2, x: 0.5, y: 0.5 });
  const stair1 = mkNode({ id: 3, type: 'STAIRS',   floorId: 1, x: 0.5, y: 0.5 });
  const junc4  = mkNode({ id: 4, type: 'JUNCTION', floorId: 1, x: 0.5, y: 0.3 });
  const room5  = mkNode({ id: 5, type: 'ROOM',     floorId: 1, x: 0.5, y: 0.1, locationId: 30 });

  const path = [start, stair2, stair1, junc4, room5];
  const allFloorData: MapFloorData[] = [
    { floor: FLOOR_1, nodes: [stair1, junc4, room5], edges: [] },
    { floor: FLOOR_2, nodes: [start, stair2],        edges: [] },
  ];

  const steps = buildSteps(path, allFloorData, LOCATIONS, FLOORS);

  it('bước cầu thang có icon 🪜', () => {
    const stairStep = steps.find(s => s.icon === '🪜');
    expect(stairStep).toBeTruthy();
  });

  it('nói "Đi xuống cầu thang" (không phải Đi lên)', () => {
    const stairStep = steps.find(s => s.icon === '🪜')!;
    expect(stairStep.text).toMatch(/Đi xuống cầu thang/);
    expect(stairStep.text).not.toMatch(/Đi lên/);
  });

  it('chỉ đích đến là Tầng 1', () => {
    const stairStep = steps.find(s => s.icon === '🪜')!;
    expect(stairStep.text).toContain('Tầng 1');
  });

  it('sau cầu thang có bước Ra khỏi cầu thang', () => {
    const exitStep = steps.find(s => s.text.includes('Ra khỏi cầu thang'));
    expect(exitStep).toBeTruthy();
  });

  it('điểm đến cuối: Khoa Nội', () => {
    expect(steps[steps.length - 1].sub).toBe('Khoa Nội');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 3: phát hiện phòng bên tay trái khi đi thẳng
// Khi đi thẳng về phía bắc (y giảm), Khoa Nội nằm phía tây (x nhỏ hơn) → trái
// ─────────────────────────────────────────────────────────────────────────────
describe('Scenario 3 — side detection: thấy Khoa Nội bên tay trái', () => {
  const start  = mkNode({ id: 1, type: 'JUNCTION', floorId: 1, x: 0.5, y: 0.9 });
  const junc2  = mkNode({ id: 2, type: 'JUNCTION', floorId: 1, x: 0.5, y: 0.5 });
  // roomL không nằm trong path, chỉ dùng để landmarkOf() phát hiện
  const roomL  = mkNode({ id: 6, type: 'ROOM',     floorId: 1, x: 0.4, y: 0.5, locationId: 30 });
  const junc3  = mkNode({ id: 3, type: 'JUNCTION', floorId: 1, x: 0.1, y: 0.5 });
  const room4  = mkNode({ id: 4, type: 'ROOM',     floorId: 1, x: 0.1, y: 0.2, locationId: 20 });

  const path = [start, junc2, junc3, room4];
  const allFloorData: MapFloorData[] = [
    { floor: FLOOR_1, nodes: [start, junc2, roomL, junc3, room4], edges: [
      // roomL nối trực tiếp với junc2 → phát hiện side landmark
      { id: 1, nodeFromId: 2, nodeToId: 6, weight: 0.1, bidirectional: true },
    ]},
  ];

  const steps = buildSteps(path, allFloorData, LOCATIONS, FLOORS);

  it('có bước nhắc đến "bên tay trái"', () => {
    const sideStep = steps.find(s => s.text.includes('bên tay trái'));
    expect(sideStep).toBeTruthy();
    expect(sideStep!.icon).toBe('↩️');
  });

  it('bước đó nhắc đến Khoa Nội', () => {
    const sideStep = steps.find(s => s.text.includes('bên tay trái'))!;
    expect(sideStep.text).toContain('Khoa Nội');
  });

  it('không nói "bên tay phải" nhầm chiều', () => {
    const sideStep = steps.find(s => s.text.includes('Khoa Nội'))!;
    expect(sideStep.text.includes('bên tay phải')).toBe(false);
  });

  it('cuối cùng đến Phòng 120', () => {
    expect(steps[steps.length - 1].sub).toBe('Phòng 120');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 4: thang máy nằm GIỮA lộ trình → sinh đủ bước "Đi thang máy lên"
// Đây là use-case chuẩn hơn Scenario 1 vì user không đứng ngay thang máy
// ─────────────────────────────────────────────────────────────────────────────
describe('Scenario 4 — thang máy ở giữa lộ trình, sinh đủ bước lên tầng', () => {
  const junc0  = mkNode({ id: 0, type: 'JUNCTION', floorId: 1, x: 0.3, y: 0.5 });
  const elev1  = mkNode({ id: 1, type: 'ELEVATOR', floorId: 1, x: 0.5, y: 0.5, label: 'Thang máy số 3' });
  const elev2  = mkNode({ id: 2, type: 'ELEVATOR', floorId: 2, x: 0.5, y: 0.5, label: 'Thang máy số 3' });
  const junc3  = mkNode({ id: 3, type: 'JUNCTION', floorId: 2, x: 0.5, y: 0.3 });
  const room4  = mkNode({ id: 4, type: 'ROOM',     floorId: 2, x: 0.5, y: 0.0, locationId: 20 });

  const path = [junc0, elev1, elev2, junc3, room4];
  const allFloorData: MapFloorData[] = [
    { floor: FLOOR_1, nodes: [junc0, elev1],        edges: [] },
    { floor: FLOOR_2, nodes: [elev2, junc3, room4], edges: [] },
  ];

  const steps = buildSteps(path, allFloorData, LOCATIONS, FLOORS);

  it('có bước đi đến Thang máy số 3', () => {
    const toElev = steps.find(s => s.text.includes('Thang máy số 3') && s.icon !== '📍');
    expect(toElev).toBeTruthy();
  });

  it('có bước Đi Thang máy số 3 lên Tầng 2 với icon 🛗', () => {
    const elevStep = steps.find(s => s.icon === '🛗');
    expect(elevStep).toBeTruthy();
    expect(elevStep!.text).toBe('Đi Thang máy số 3 lên Tầng 2');
  });

  it('sau thang máy có bước Ra khỏi thang máy', () => {
    const exitStep = steps.find(s => /^Ra khỏi thang máy/i.test(s.text));
    expect(exitStep).toBeTruthy();
  });

  it('kết thúc tại Phòng 120', () => {
    expect(steps[steps.length - 1].sub).toBe('Phòng 120');
  });

  it('thứ tự bước: đến thang máy → lên → ra khỏi → đến nơi', () => {
    const icons = steps.map(s => s.icon);
    const elevIdx = icons.indexOf('🛗');
    const exitIdx = steps.findIndex(s => /^Ra khỏi thang máy/i.test(s.text));
    expect(elevIdx).toBeGreaterThan(0);
    expect(exitIdx).toBeGreaterThan(elevIdx);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 5: dữ liệu thật Phòng 120 → Phòng 130 (cùng tầng, 4 ngã rẽ, đi vòng
// 3 cạnh 1 hình chữ nhật) — kiểm tra qualifier "một đoạn dài"/"một đoạn ngắn"
// gắn đúng chỗ khi các đoạn thẳng trong lộ trình chênh lệch rõ rệt về độ dài.
// ─────────────────────────────────────────────────────────────────────────────
describe('Scenario 5 — Phòng 120 → Phòng 130 (dữ liệu thật, có đoạn dài rõ rệt)', () => {
  const FLOOR_7 = mkFloor(7, 40);
  const room120 = mkNode({ id: 195, type: 'ROOM', floorId: 7, x: 0.24296296296296296, y: 0.1964728855603976, label: '120', locationId: 9 });
  const j198 = mkNode({ id: 198, type: 'JUNCTION', floorId: 7, x: 0.2437037037037037, y: 0.21606792148463014 });
  const j213 = mkNode({ id: 213, type: 'JUNCTION', floorId: 7, x: 0.10148148148148148, y: 0.21737425721291231 });
  const j214 = mkNode({ id: 214, type: 'JUNCTION', floorId: 7, x: 0.10444444444444445, y: 0.7806662292281138 });
  const j199 = mkNode({ id: 199, type: 'JUNCTION', floorId: 7, x: 0.2437037037037037, y: 0.7789671218337495 });
  const room130 = mkNode({ id: 197, type: 'ROOM', floorId: 7, x: 0.2437037037037037, y: 0.7571521861190348, label: '130', locationId: 19 });
  // Thang máy kề 2 ngã rẽ giữa lộ trình — dữ liệu thật (node 209/212 trong DB), dùng để
  // kiểm tra landmark thang máy có hiện ra thay vì "Sau đó rẽ sang trái" trơn không.
  const elevator1 = mkNode({ id: 209, type: 'ELEVATOR', floorId: 7, x: 0.05, y: 0.2, label: 'Thang máy 1' });
  const elevator2 = mkNode({ id: 212, type: 'ELEVATOR', floorId: 7, x: 0.05, y: 0.78, label: 'Thang máy 2' });

  const path = [room120, j198, j213, j214, j199, room130];
  const nodes = [...path, elevator1, elevator2];
  const edges = [
    { id: 1, nodeFromId: 195, nodeToId: 198, weight: 0.02, bidirectional: true },
    { id: 2, nodeFromId: 198, nodeToId: 213, weight: 0.14, bidirectional: true },
    { id: 3, nodeFromId: 213, nodeToId: 214, weight: 0.56, bidirectional: true },
    { id: 4, nodeFromId: 214, nodeToId: 199, weight: 0.14, bidirectional: true },
    { id: 5, nodeFromId: 199, nodeToId: 197, weight: 0.02, bidirectional: true },
    { id: 6, nodeFromId: 213, nodeToId: 209, weight: 0.06, bidirectional: true },
    { id: 7, nodeFromId: 214, nodeToId: 212, weight: 0.06, bidirectional: true },
  ];
  const allFloorData: MapFloorData[] = [{ floor: FLOOR_7, nodes, edges }];
  const locations: Location[] = [
    { id: 40, name: 'Tầng 1', parentId: null },
    { id: 9, name: 'Phòng bệnh 120', parentId: 40 },
    { id: 19, name: 'Phòng 130', parentId: 40 },
  ];

  const steps = buildSteps(path, allFloorData, locations, [FLOOR_7]);

  it('dùng thang máy gần đó làm landmark thay vì "rẽ" trơn không rõ ở đâu', () => {
    const atElev1 = steps.find(s => s.text.includes('Thang máy 1'));
    const atElev2 = steps.find(s => s.text.includes('Thang máy 2'));
    expect(atElev1?.text).toBe('Đến Thang máy 1, rẽ trái');
    expect(atElev2?.text).toContain('Thang máy 2');
  });

  it('có đúng 1 bước gắn "một đoạn dài" — ứng với đoạn 213→214 dài nhất', () => {
    const longSteps = steps.filter(s => s.text.includes('một đoạn dài'));
    expect(longSteps.length).toBe(1);
  });

  it('không gắn "một đoạn ngắn" ở đâu cả — ngắn là mặc định, không cần nêu ra', () => {
    const shortSteps = steps.filter(s => s.text.includes('một đoạn ngắn'));
    expect(shortSteps.length).toBe(0);
  });

  it('bước "Ra khỏi phòng" KHÔNG chêm qualifier độ dài — rẽ ngay, không gây rối', () => {
    expect(steps[1].text).toBe('Ra khỏi Phòng bệnh 120, rẽ phải');
  });

  it('không có bước riêng "Đi thẳng đến cửa Phòng 130" — gộp thẳng vào câu đến nơi vì không có gì bất thường', () => {
    const finalStraight = steps.find(s => s.text.includes('cửa Phòng 130'));
    expect(finalStraight).toBeUndefined();
  });

  it('3 lượt rẽ đầu: phải, trái, trái (khớp tính tay bằng công thức bearing)', () => {
    const turns = steps
      .filter(s => s.icon === '↪️' || s.icon === '↩️')
      .map(s => (s.icon === '↪️' ? 'right' : 'left'));
    expect(turns).toEqual(['right', 'left', 'left']);
  });

  it('lượt rẽ cuối (trái) được gộp vào câu "đã đến nơi — bên tay trái"', () => {
    const dest = steps[steps.length - 1];
    expect(dest.icon).toBe('🎯');
    expect(dest.text).toContain('bên tay trái');
  });

  it('không bỏ sót đoạn đường ngay trước ngã rẽ cuối (214→199, có landmark) — đủ 7 bước', () => {
    // Trước khi sửa entryIsJunction, đoạn 214→199 (và landmark "thấy Phòng 130" đi kèm)
    // bị mất tích hoàn toàn khỏi mô tả. Đoạn cuối 199→197 thì không cần bước riêng
    // (không có gì bất thường, gộp vào câu đến nơi).
    expect(steps).toHaveLength(7);
    const straightSteps = steps.filter(s => s.icon === '⬆️');
    expect(straightSteps.length).toBe(2); // đoạn dài (213→214) + đoạn có landmark (214→199)
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Scenario 6: node thang máy hai tầng đặt LỆCH nhau trên hai ảnh
//
// Toạ độ node thuộc hệ toạ độ của ảnh từng tầng, nên hiệu (elev tầng 2 − elev
// tầng 1) không mang ý nghĩa hình học nào. Trước khi sửa, hướng "ra khỏi thang
// máy" được tính từ chính vector vô nghĩa đó: với cặp toạ độ dưới đây nó cho ra
// góc 135° và sinh câu "rẽ trái", trong khi thực tế chỉ cần đi thẳng là thấy
// phòng đích bên tay trái. Báo cáo từ người dùng: tuyến 119 → 201.
// ─────────────────────────────────────────────────────────────────────────────
describe('Scenario 6 — thang máy lệch toạ độ giữa 2 tầng, sau thang máy chỉ cần đi thẳng', () => {
  const LOCS: Location[] = [
    ...LOCATIONS,
    { id: 40, name: 'Phòng 119', parentId: 10 },
    { id: 41, name: 'Phòng 201', parentId: 11 },
  ];

  const room119 = mkNode({ id: 10, type: 'ROOM',     floorId: 1, x: 0.2, y: 0.4, locationId: 40 });
  const juncA   = mkNode({ id: 11, type: 'JUNCTION', floorId: 1, x: 0.4, y: 0.4 });
  // Thang máy tầng 1 và tầng 2 đặt lệch nhau — chuyện bình thường vì là 2 ảnh khác nhau
  const elevF1  = mkNode({ id: 12, type: 'ELEVATOR', floorId: 1, x: 0.4, y: 0.4, label: 'Thang máy' });
  const elevF2  = mkNode({ id: 13, type: 'ELEVATOR', floorId: 2, x: 0.5, y: 0.5, label: 'Thang máy' });
  const juncB   = mkNode({ id: 14, type: 'JUNCTION', floorId: 2, x: 0.5, y: 0.2 });
  const room201 = mkNode({ id: 15, type: 'ROOM',     floorId: 2, x: 0.3, y: 0.2, locationId: 41 });

  const path = [room119, juncA, elevF1, elevF2, juncB, room201];
  const allFloorData: MapFloorData[] = [
    { floor: FLOOR_1, nodes: [room119, juncA, elevF1],   edges: [] },
    { floor: FLOOR_2, nodes: [elevF2, juncB, room201],   edges: [] },
  ];

  const steps = buildSteps(path, allFloorData, LOCS, FLOORS);
  const exitStep = steps.find(s => /^Ra khỏi thang máy/i.test(s.text))!;

  it('có bước ra khỏi thang máy', () => {
    expect(exitStep).toBeTruthy();
  });

  it('KHÔNG bịa hướng rẽ khi vừa đổi tầng', () => {
    expect(exitStep.text).not.toContain('rẽ trái');
    expect(exitStep.text).not.toContain('rẽ phải');
    expect(exitStep.text).toBe('Ra khỏi Thang máy ở Tầng 2');
  });

  it('sau khi ra thang máy là đi thẳng, thấy Phòng 201 bên tay trái', () => {
    const exitIdx = steps.indexOf(exitStep);
    const after = steps.slice(exitIdx + 1);
    const mentionsDest = after.some(s => s.text.includes('bên tay trái'));
    expect(mentionsDest).toBe(true);
  });

  it('kết thúc tại Phòng 201', () => {
    expect(steps[steps.length - 1].sub).toBe('Phòng 201');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Tìm điểm đến: lối ra/vào phải tìm được kể cả khi không được đặt tên trên bản đồ
// ─────────────────────────────────────────────────────────────────────────────
describe('matchesDestQuery / destLabel', () => {
  const entrance = mkNode({ id: 1, type: 'ENTRANCE', floorId: 1, x: 0, y: 0 });
  const namedGate = mkNode({ id: 2, type: 'ENTRANCE', floorId: 1, x: 0, y: 0, label: 'Cổng Giải Phóng' });
  const room = mkNode({ id: 3, type: 'ROOM', floorId: 2, x: 0, y: 0, locationId: 20 });
  const junction = mkNode({ id: 4, type: 'JUNCTION', floorId: 1, x: 0, y: 0, label: 'Lối vào sảnh' });
  const q = (s: string) => normalize(s);

  it('lối ra/vào không tên khớp các từ chung, gõ có dấu hay không dấu đều được', () => {
    for (const s of ['Lối vào', 'lối ra', 'loi', 'cổng', 'Cửa ra vào']) {
      expect(matchesDestQuery(entrance, q(s), LOCATIONS)).toBe(true);
    }
    expect(matchesDestQuery(entrance, q('Phòng 120'), LOCATIONS)).toBe(false);
  });

  it('lối ra/vào có tên riêng tìm được theo tên', () => {
    expect(matchesDestQuery(namedGate, q('giai phong'), LOCATIONS)).toBe(true);
  });

  it('phòng vẫn tìm theo tên vị trí; điểm nối không bao giờ là điểm đến', () => {
    expect(matchesDestQuery(room, q('phong 120'), LOCATIONS)).toBe(true);
    expect(matchesDestQuery(room, q('loi vao'), LOCATIONS)).toBe(false);
    expect(matchesDestQuery(junction, q('loi vao'), LOCATIONS)).toBe(false);
  });

  it('tên hiển thị: lối không tên gọi chung, có tên thì giữ tên', () => {
    expect(destLabel(entrance, LOCATIONS)).toBe('Lối ra/vào');
    expect(destLabel(namedGate, LOCATIONS)).toBe('Cổng Giải Phóng');
    expect(destLabel(room, LOCATIONS)).toBe('Phòng 120');
  });
});

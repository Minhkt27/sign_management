import { MapNode, MapFloorData, Location, MapFloor } from '@/shared/types';

// Loại bỏ dấu tiếng Việt để tìm kiếm không phân biệt dấu.
// "phong" khớp "Phòng", "khu x ray" khớp "Khu X-Quang".
export const normalize = (s: string) =>
  s.normalize('NFD')
   .replace(/\p{Mn}/gu, '')  // strip all combining marks: à→a, ò→o, ê→e …
   .replace(/[đĐ]/g, 'd')   // đ/Đ không decompose qua NFD, phải xử lý riêng
   .toLowerCase();

export type PathStep = {
  node: MapNode;
  icon: string;
  text: string;
  sub?: string;
  highlight?: boolean;
};

export const turnDir = (prev: MapNode, curr: MapNode, next: MapNode): 'left' | 'right' | 'straight' => {
  const dx1 = curr.x - prev.x, dy1 = curr.y - prev.y;
  const dx2 = next.x - curr.x, dy2 = next.y - curr.y;
  const cross = dx1 * dy2 - dy1 * dx2; // dương = rẽ phải (screen coords y↓)
  const dot = dx1 * dx2 + dy1 * dy2;
  const angle = Math.atan2(Math.abs(cross), dot) * 180 / Math.PI;
  if (angle < 45) return 'straight';
  return cross > 0 ? 'right' : 'left';
};

export const displayName = (node: MapNode, locations: Location[]): string | null => {
  if (!node) return null;
  const loc = node.locationId ? locations.find(l => l?.id === node.locationId) : null;
  return loc?.name ?? node.label ?? null;
};

// Các loại điểm người dùng được chọn làm điểm đến trong ô tìm kiếm.
export const DEST_TYPES = new Set(['ROOM', 'DEPARTMENT', 'ELEVATOR', 'ENTRANCE']);

const ENTRANCE_NAME = 'Lối ra/vào';
// Lối ra/vào thường không được đặt tên riêng khi vẽ bản đồ, nên luôn cho tìm bằng các từ chung
// này (đã bỏ dấu). Gõ một phần cũng khớp: "loi" khớp "loi ra vao".
const ENTRANCE_TERMS = ['loi ra vao', 'loi ra/vao', 'loi vao', 'loi ra', 'cua ra vao', 'cua vao', 'cong', 'entrance', 'exit'];

// Tên hiển thị của một điểm đến; lối ra/vào chưa đặt tên thì gọi chung là "Lối ra/vào".
// Khi WC là ĐIỂM ĐẾN thì bỏ chữ Nam/Nữ: tìm "WC" hệ thống tự chọn cửa gần nhất trong khu,
// có thể là cửa nam hay cửa nữ — người dùng nữ đọc "Bạn đã đến nơi – WC Nam" sẽ khó hiểu dù
// đã tới đúng khu (biển Nam/Nữ ở cửa lo phần còn lại). Tên đầy đủ vẫn giữ trong quản lý, và
// khi WC là điểm XUẤT PHÁT (quét QR ở cửa) vì lúc đó người dùng đang đứng đúng cửa đó.
export const neutralWcName = (name: string): string =>
  name.replace(/^WC\s+(nam|nữ)(?=\s|$)/iu, 'WC');

export const destLabel = (node: MapNode, locations: Location[]): string | null => {
  const name = displayName(node, locations);
  if (name) return neutralWcName(name);
  return node?.type === 'ENTRANCE' ? ENTRANCE_NAME : null;
};

// q phải đã qua normalize().
export const matchesDestQuery = (node: MapNode, q: string, locations: Location[]): boolean => {
  if (!node || !DEST_TYPES.has(node.type)) return false;
  if (node.label && normalize(node.label).includes(q)) return true;
  if (node.locationId && normalize(locations.find(l => l?.id === node.locationId)?.name ?? '').includes(q)) return true;
  return node.type === 'ENTRANCE' && ENTRANCE_TERMS.some(term => term.includes(q));
};

// Số tầng thật đọc từ tên tầng trong cây vị trí: "Tầng 3" → 3, "Tầng trệt"/"Tầng G" → 0,
// "Tầng hầm 1"/"Hầm 2"/"B1" → -1/-2. Không đọc được thì null.
// KHÔNG dùng id sơ đồ để so cao thấp: id theo thứ tự TẠO, nên xoá rồi tạo lại sơ đồ một tầng
// là nó nhảy lên đứng sau các tầng trên, hướng dẫn "lên" thành "xuống".
export const floorLevel = (name: string | null | undefined): number | null => {
  if (!name) return null;
  const s = normalize(name).trim();
  const num = s.match(/\d+/);
  if (/\bham\b/.test(s) || /^b\d+$/.test(s.replace(/^tang\s*/, ''))) return -(num ? Number(num[0]) : 1);
  if (/\btret\b/.test(s) || /^(tang\s*)?g$/.test(s)) return 0;
  return num ? Number(num[0]) : null;
};

export const floorName = (floorId: number, floors: MapFloor[], locations: Location[]): string => {
  const floor = floors.find(f => f?.id === floorId);
  if (!floor) return `Tầng #${floorId}`;
  return locations.find(l => l?.id === floor.locationId)?.name ?? `Tầng #${floorId}`;
};

// ── Gộp kết quả tìm kiếm điểm đến ─────────────────────────────────────────────
// Một khu WC có nhiều cửa (nam, nữ…), một phòng có thể có nhiều cửa: mỗi cửa là một điểm,
// trước đây mỗi điểm là một dòng kết quả nên gõ "wc" ra cả chục dòng "WC – Tầng 1" giống
// hệt. Giờ gộp lại mỗi tầng một dòng; bấm vào thì chọn cửa gần người dùng nhất
// (xem nearestNode.ts). WC người khuyết tật là dòng riêng — người cần thì cần đúng loại đó.
export type DestGroup = { key: string; name: string; floorData: MapFloorData; nodes: MapNode[] };

const groupKeyOf = (node: MapNode, locations: Location[]): { key: string; name: string } => {
  const name = destLabel(node, locations) ?? node.label ?? node.type;
  const n = normalize(name);
  if (/^wc\b/.test(n)) {
    return n.includes('khuyet tat') ? { key: 'wc-nkt', name: 'WC người khuyết tật' } : { key: 'wc', name: 'WC' };
  }
  return { key: n, name };
};

export const destIcon = (group: Pick<DestGroup, 'key'>, node: MapNode): string =>
  group.key === 'wc' ? '🚻' : group.key === 'wc-nkt' ? '♿'
    : node.type === 'DEPARTMENT' ? '🏢' : node.type === 'ELEVATOR' ? '🛗' : '🚪';

export const groupDestMatches = (
  matches: { node: MapNode; floorData: MapFloorData }[],
  locations: Location[],
  floors: MapFloor[],
  fromFloorId: number | null,
): DestGroup[] => {
  const groups = new Map<string, DestGroup>();
  for (const { node, floorData } of matches) {
    const { key, name } = groupKeyOf(node, locations);
    const k = `${key}|${floorData.floor.id}`;
    const g = groups.get(k);
    if (g) { if (!g.nodes.some(x => x.id === node.id)) g.nodes.push(node); }
    else groups.set(k, { key, name, floorData, nodes: [node] });
  }
  // Tầng đang đứng lên đầu, rồi tầng gần hơn (theo số tầng thật); giữ thứ tự cũ khi bằng nhau.
  const fromLevel = fromFloorId != null ? floorLevel(floorName(fromFloorId, floors, locations)) : null;
  const rank = (g: DestGroup) => {
    if (fromFloorId == null) return 0;
    if (g.floorData.floor.id === fromFloorId) return -1;
    const lv = floorLevel(floorName(g.floorData.floor.id, floors, locations));
    return fromLevel != null && lv != null ? Math.abs(lv - fromLevel) : 999;
  };
  // Cùng mức: các dòng của một tầng đứng liền nhau; trong một tầng WC thường lên trước WC
  // người khuyết tật (đa số người tìm "wc" cần loại thường).
  // Thứ tự tầng theo số tầng thật (không theo id sơ đồ — id theo thứ tự tạo).
  const nkt = (g: DestGroup) => (g.key === 'wc-nkt' ? 1 : 0);
  const level = (g: DestGroup) => floorLevel(floorName(g.floorData.floor.id, floors, locations)) ?? g.floorData.floor.id;
  return [...groups.values()].map((g, i) => ({ g, i, r: rank(g), lv: level(g) }))
    .sort((a, b) => a.r - b.r || a.lv - b.lv || nkt(a.g) - nkt(b.g) || a.i - b.i)
    .map(x => x.g);
};

// Landmark node kèm tên hiển thị
type NearbyNode = { name: string; node: MapNode } | null;

// Target đang ở bên tay nào khi đi từ `from` hướng `to`?
const sideOf = (from: MapNode, to: MapNode, target: MapNode): 'trái' | 'phải' | null => {
  const dx = to.x - from.x, dy = to.y - from.y;
  const rx = target.x - from.x, ry = target.y - from.y;
  const len1 = Math.hypot(dx, dy);
  const len2 = Math.hypot(rx, ry);
  if (len1 < 1e-5 || len2 < 1e-5) return null;
  const cross = (dx / len1) * (ry / len2) - (dy / len1) * (rx / len2);
  if (Math.abs(cross) < 0.15) return null; // sin(theta) < 0.15 => theta < ~8.6 degrees
  return cross > 0 ? 'phải' : 'trái';
};

// Độ dài từng "đoạn thẳng" trong lộ trình — gộp các bước đi thẳng liên tiếp
// (kể cả qua các junction không rẽ) thành 1 đoạn, khoá bằng id node kết thúc đoạn đó.
// Chỉ dùng để so sánh tương đối "dài hơn/ngắn hơn các đoạn khác trong lộ trình này" —
// toạ độ node không phải hệ mét thật nên không suy ra khoảng cách tuyệt đối được.
const computeStraightRunLengths = (path: MapNode[]): Map<number, number> => {
  const runs = new Map<number, number>();
  let accum = 0;
  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1], curr = path[i];
    accum += Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const isLast = i === path.length - 1;
    const floorChanged = prev.floorId !== curr.floorId;
    const isBoundaryType = curr.type === 'STAIRS' || curr.type === 'ELEVATOR' || curr.type === 'ENTRANCE';
    const isTurn = !isLast && turnDir(prev, curr, path[i + 1]) !== 'straight';
    if (isLast || floorChanged || isBoundaryType || isTurn) {
      runs.set(curr.id, accum);
      accum = 0;
    }
  }
  return runs;
};

export const buildSteps = (
  path: MapNode[],
  allFloorData: MapFloorData[],
  locations: Location[],
  floors: MapFloor[]
): PathStep[] => {
  if (path.length === 0) return [];
  const steps: PathStep[] = [];
  const nm = (n: MapNode) => displayName(n, locations);
  const fn = (fid: number) => floorName(fid, floors, locations);

  const runLengths = computeStraightRunLengths(path);
  const runValues = [...runLengths.values()];
  const maxRun = runValues.length ? Math.max(...runValues) : 0;
  const avgRun = runValues.length ? runValues.reduce((a, b) => a + b, 0) / runValues.length : 0;
  // Chỉ nêu "đoạn dài" cho đúng đoạn dài nhất, khi nó thực sự nổi bật hơn mức trung bình —
  // đoạn ngắn thì không nêu (phản hồi thực tế: "ngắn" không giúp hành động gì, chỉ đoạn dài
  // bất thường mới đáng cảnh báo trước để người dùng khỏi tưởng đi lạc).
  const lengthQualifier = (toNodeId: number): string => {
    const len = runLengths.get(toNodeId);
    if (len === undefined || avgRun <= 0) return '';
    if (len === maxRun && len >= avgRun * 1.5) return ' một đoạn dài';
    return '';
  };

  // Lookup nhanh: nodeId → node object và type
  const nodeMap = new Map<number, MapNode>();
  const nodeTypeMap = new Map<number, string>();
  for (const fd of allFloorData) {
    for (const n of fd.nodes ?? []) {
      if (n) { nodeMap.set(n.id, n); nodeTypeMap.set(n.id, n.type); }
    }
  }

  // adjacencyMap: nodeId → danh sách neighbor id (từ edges, có bidirectional)
  // navDegreeMap: số cạnh JUNCTION↔JUNCTION — dùng để xác định ngã 3/4
  const NAV_TYPES = new Set(['JUNCTION', 'ENTRANCE']);
  const adjacencyMap = new Map<number, number[]>();
  const navDegreeMap = new Map<number, number>();
  for (const fd of allFloorData) {
    for (const edge of fd.edges ?? []) {
      if (!edge) continue;
      const { nodeFromId: f, nodeToId: t, bidirectional: bi } = edge;
      if (!adjacencyMap.has(f)) adjacencyMap.set(f, []);
      adjacencyMap.get(f)!.push(t);
      if (bi) {
        if (!adjacencyMap.has(t)) adjacencyMap.set(t, []);
        adjacencyMap.get(t)!.push(f);
      }
      const ft = nodeTypeMap.get(f), tt = nodeTypeMap.get(t);
      if (NAV_TYPES.has(ft ?? '') && NAV_TYPES.has(tt ?? '')) {
        navDegreeMap.set(f, (navDegreeMap.get(f) ?? 0) + 1);
        if (bi) navDegreeMap.set(t, (navDegreeMap.get(t) ?? 0) + 1);
      }
    }
  }

  // Phòng/khoa/thang máy/thang bộ nối trực tiếp qua cạnh đồ thị — đều là mốc dễ nhận ra
  // khi đứng tại ngã rẽ, khác với JUNCTION khác (không có gì để mô tả bằng lời).
  const LANDMARK_TYPES = new Set(['ROOM', 'DEPARTMENT', 'STAIRS', 'ELEVATOR']);
  const connectedLandmark = (node: MapNode, excludeId?: number): NearbyNode => {
    for (const nid of adjacencyMap.get(node.id) ?? []) {
      if (excludeId !== undefined && nid === excludeId) continue;
      const t = nodeTypeMap.get(nid);
      if (!LANDMARK_TYPES.has(t ?? '')) continue;
      const n = nodeMap.get(nid);
      if (!n) continue;
      const lbl = nm(n);
      if (lbl) return { name: lbl, node: n };
    }
    return null;
  };

  // Landmark: tên chính của node → phòng/thang máy/thang bộ nối trực tiếp → null
  const landmarkOf = (node: MapNode, excludeId?: number): NearbyNode => {
    const selfName = nm(node);
    if (selfName) return { name: selfName, node };
    return connectedLandmark(node, excludeId);
  };

  const junctionMark = (node: MapNode, prevId?: number): string | null => landmarkOf(node, prevId)?.name ?? null;

  // Mô tả topo điểm rẽ khi không có landmark
  const topoLabel = (node: MapNode): string | null => {
    if (!NAV_TYPES.has(node.type)) return null;
    const deg = navDegreeMap.get(node.id) ?? 0;
    if (deg === 3) return 'ngã 3';
    if (deg >= 4) return 'ngã 4';
    return null;
  };

  // Thang máy/thang bộ đi qua nhiều tầng là một chuỗi node liên tiếp, mỗi node một tầng
  // (vd. T3 → T2 → T1). Trả về vị trí node CUỐI chuỗi — tầng người dùng thật sự bước ra.
  // Không gộp thì hướng dẫn ghi "Đi thang máy lên Tầng 2" cho chuyến lên Tầng 3, rồi
  // "Ra khỏi thang máy" ở mỗi tầng đi ngang qua.
  const verticalEnd = (i: number): number => {
    let k = i;
    while (k + 1 < path.length && path[k + 1].floorId !== path[k].floorId) k++;
    return k;
  };
  // Thang máy/thang bộ có tên thì gọi đúng tên (người dùng nhìn biển "Thang máy số 2" mà đi),
  // chưa đặt tên thì gọi chung.
  const isTransit = (n: MapNode) => n.type === 'ELEVATOR' || n.type === 'STAIRS';
  const transitName = (n: MapNode): string => nm(n) ?? (n.type === 'STAIRS' ? 'cầu thang' : 'thang máy');
  // Ghi kèm tầng: cùng một "Thang máy số 2" có mặt ở mọi tầng, thiếu tầng là không biết
  // mình đang đứng / sẽ bước ra ở đâu.
  const transitWithFloor = (n: MapNode): string => `${transitName(n)} (${fn(n.floorId)})`;

  const verticalText = (from: MapNode, toFloorId: number): string => {
    const target = fn(toFloorId);
    const name = nm(from);
    const fromLevel = floorLevel(fn(from.floorId));
    const toLevel = floorLevel(target);
    // Không biết chắc tầng nào cao hơn thì không nói lên/xuống — nói sai còn tệ hơn không nói.
    if (fromLevel === null || toLevel === null || fromLevel === toLevel) {
      return `Đi ${transitName(from)} đến ${target}`;
    }
    const dir = toLevel > fromLevel ? 'lên' : 'xuống';
    if (name) return `Đi ${name} ${dir} ${target}`;
    return from.type === 'STAIRS' ? `Đi ${dir} cầu thang sang ${target}` : `Đi thang máy ${dir} ${target}`;
  };

  steps.push({
    node: path[0], icon: '📍',
    text: `Bắt đầu tại ${isTransit(path[0]) ? transitWithFloor(path[0]) : (nm(path[0]) ?? 'điểm xuất phát')}`,
  });

  let needStraight = true;
  let startIdx = 1;

  const startType = path[0].type;
  // Đứng ngay tại thang máy/thang bộ và việc đầu tiên là đổi tầng: phải nói rõ lên/xuống
  // tầng nào. Trước đây bỏ qua bước này nên hướng dẫn nhảy thẳng sang tầng đích — người
  // dùng đứng ở Tầng 3 đọc như thể mình đang ở Tầng 1.
  if ((startType === 'ELEVATOR' || startType === 'STAIRS') && path.length > 1
      && path[1].floorId !== path[0].floorId) {
    const k = verticalEnd(0);
    steps.push({ node: path[0], icon: startType === 'STAIRS' ? '🪜' : '🛗', text: verticalText(path[0], path[k].floorId) });
    // Vòng lặp bắt đầu tại node cuối chuỗi: prev khác tầng nên sinh đúng "Ra khỏi …".
    startIdx = k;
  }

  const isExitableStart = startIdx === 1 && (startType === 'ROOM' || startType === 'DEPARTMENT'
    || startType === 'ELEVATOR' || startType === 'STAIRS')
    && path.length > 2 && path[1].type === 'JUNCTION';
  if (isExitableStart) {
    const exitTurn = turnDir(path[0], path[1], path[2]);
    const dirText = exitTurn === 'right' ? 'rẽ phải' : exitTurn === 'left' ? 'rẽ trái' : 'đi thẳng';
    // ⬆️ khi đi thẳng ra hành lang, không dùng ➡️ tránh nhầm "rẽ phải"
    const icon = exitTurn === 'right' ? '↪️' : exitTurn === 'left' ? '↩️' : '⬆️';
    const startName = nm(path[0]);
    const exitText = startName ? `Ra khỏi ${startName}` : (
      startType === 'ELEVATOR' ? 'Ra khỏi thang máy' :
        startType === 'STAIRS' ? 'Ra khỏi cầu thang' : 'Ra hành lang'
    );
    // Không gắn qualifier độ dài ở đây — "ra khỏi phòng rồi rẽ" vốn là 1 hành động liền mạch,
    // chêm thêm "đi một đoạn ngắn" vào giữa gây rối chứ không giúp ích (phản hồi thực tế từ người dùng).
    steps.push({ node: path[1], icon, text: `${exitText}, ${dirText}` });
    startIdx = 2;
    needStraight = true;
  }

  const last = path[path.length - 1];
  const secondLast = path[path.length - 2];
  const endIsRoom = last?.type === 'ROOM' || last?.type === 'DEPARTMENT';
  const entryIsJunction = path.length > 2 && secondLast?.type === 'JUNCTION' && endIsRoom;
  // Trước đây entryIsJunction làm loopEnd lùi thêm 1, bỏ qua hẳn việc xử lý secondLast —
  // khiến đoạn đường + lượt rẽ TRƯỚC ngã rẽ cuối cùng (secondLast) bị mất tích trong mô tả,
  // dù lượt rẽ cuối (tại secondLast, hướng vào phòng) vẫn đúng ý là nên gộp vào "bên tay X"
  // ở bước đến nơi chứ không cần câu "rẽ" riêng. Xử lý việc gộp đó ngay trong vòng lặp
  // (xem điều kiện entryIsJunction && curr.id === secondLast.id bên dưới) thay vì né cả bước.
  const loopEnd = path.length - 1;

  let skipNextJunction = false;

  // ⬆️ là icon duy nhất cho "đi thẳng" — dùng để nhận biết khi merge
  const addStraight = (fromNode: MapNode, toNode: MapNode) => {
    if (!needStraight) return;
    const qualifier = lengthQualifier(toNode.id);
    const lm = landmarkOf(toNode, fromNode.id);
    let text: string;
    if (lm) {
      const side = lm.node.id !== toNode.id ? sideOf(fromNode, toNode, lm.node) : null;
      text = side ? `Đi thẳng${qualifier}, thấy ${lm.name} bên tay ${side}` : `Đi thẳng${qualifier} đến ${lm.name}`;
    } else {
      const topo = topoLabel(toNode);
      text = topo ? `Đi thẳng${qualifier} đến ${topo}` : `Đi thẳng${qualifier}`;
    }
    steps.push({ node: toNode, icon: '⬆️', text });
    needStraight = false;
  };

  // Merge bước "rẽ" vào bước "đi thẳng" trước đó nếu có (nhận biết qua icon ⬆️)
  const mergeWithPrevStraight = (newText: string, newIcon: string, refNode: MapNode): boolean => {
    const lastStep = steps[steps.length - 1];
    if (!lastStep || lastStep.icon !== '⬆️') return false;
    // Đoạn "một đoạn dài" cần giữ nguyên thành câu riêng — gộp thẳng vào bước rẽ
    // sẽ mất luôn thông tin độ dài vừa tính (nhánh ghi đè text bên dưới).
    if (lastStep.text.includes('một đoạn dài')) return false;

    if (lastStep.text.startsWith('Ra khỏi') || lastStep.text.includes('bên tay')) {
      const baseText = lastStep.text.replace(', đi thẳng', '');
      const turnSuffix = newText.startsWith('Đến') ? newText.split(',')[1].trim() : newText.toLowerCase();
      steps[steps.length - 1] = { node: refNode, icon: newIcon, text: `${baseText}, ${turnSuffix}` };
      return true;
    }

    steps[steps.length - 1] = { node: refNode, icon: newIcon, text: newText };
    return true;
  };

  for (let i = startIdx; i < loopEnd; i++) {
    const prev = path[i - 1];
    const curr = path[i];
    const next = path[i + 1];
    const n = nm(curr);
    const nextFloor = next.floorId !== curr.floorId ? fn(next.floorId) : null;

    const justArrived = prev.floorId !== curr.floorId;
    if (justArrived) {
      // KHÔNG kèm hướng rẽ ở đây. turnDir cần vector prev→curr, mà lúc vừa đổi tầng thì
      // prev nằm trên ảnh tầng khác — hai hệ toạ độ không liên quan gì nhau, nên hiệu của
      // chúng không mang ý nghĩa hình học. Node thang máy hai tầng đặt lệch nhau (chuyện
      // bình thường vì là hai ảnh khác nhau) sẽ sinh ra hướng rẽ hoàn toàn bịa: thực tế chỉ
      // cần đi thẳng nhưng lại được chỉ "rẽ trái".
      //
      // Hướng nhìn của người vừa bước ra khỏi thang máy phụ thuộc vào cửa thang mở về phía
      // nào — dữ liệu hiện không có thông tin đó, nên đoán là sai. Chỉ nói "Ra khỏi thang
      // máy", rồi để ngã rẽ kế tiếp tự mô tả bằng hình học TRONG CÙNG một tầng (vì thế cũng
      // không đặt skipNextJunction: bỏ qua ngã rẽ đó là mất luôn lượt rẽ thật, nếu có).
      const icon = prev.type === 'STAIRS' ? '🪜' : '🛗';
      steps.push({ node: curr, icon, text: `Ra khỏi ${transitName(curr)} ở ${fn(curr.floorId)}` });
      needStraight = true;
      continue;
    }

    if (skipNextJunction && curr.type === 'JUNCTION') {
      skipNextJunction = false;
      needStraight = true;
      continue;
    }
    skipNextJunction = false;

    if (curr.type === 'STAIRS' || curr.type === 'ELEVATOR') {
      addStraight(prev, curr);
      const isStairs = curr.type === 'STAIRS';
      if (nextFloor) {
        const k = verticalEnd(i);
        steps.push({ node: curr, icon: isStairs ? '🪜' : '🛗', text: verticalText(curr, path[k].floorId) });
        // Bỏ qua các tầng đi ngang qua: lượt kế tiếp xử lý node cuối chuỗi (→ "Ra khỏi …").
        i = k - 1;
      } else {
        steps.push({
          node: curr, icon: isStairs ? '🪜' : '🛗',
          text: isStairs ? `Đi qua cầu thang${n ? ` ${n}` : ''}` : `Vào thang máy${n ? ` ${n}` : ''}`,
        });
      }
      needStraight = true; continue;
    }
    if (curr.type === 'ENTRANCE') {
      // Named entrance: skip addStraight — "Đi qua X" already implies "go there".
      // Unnamed: keep addStraight as direction hint.
      if (!n) addStraight(prev, curr);
      steps.push({ node: curr, icon: '🚪', text: n ? `Đi qua ${n}` : 'Đi qua lối vào' });
      needStraight = true; continue;
    }

    if (next.type === 'STAIRS' || next.type === 'ELEVATOR') {
      needStraight = true; continue;
    }

    // Ngã rẽ ngay trước phòng đích: vẫn ghi nhận đoạn đường tới đây (addStraight),
    // nhưng không đẩy thêm bước "rẽ" riêng — hướng rẽ đã được thể hiện qua "bên tay X"
    // ở bước "Bạn đã đến nơi" cuối cùng.
    if (entryIsJunction && curr.id === secondLast!.id) {
      addStraight(prev, curr);
      needStraight = true;
      continue;
    }

    const turn = turnDir(prev, curr, next);
    if (turn === 'straight') { needStraight = true; continue; }

    const dir = turn === 'right' ? 'phải' : 'trái';
    const icon = turn === 'right' ? '↪️' : '↩️';
    const mark = junctionMark(curr, prev.id);
    const topo = !mark ? topoLabel(curr) : null;
    const contextMark = mark ?? topo; // landmark → ngã 3/4 → null

    // Capture what came before — used to add "Sau đó" connector on consecutive turns
    const prevStepIcon = steps[steps.length - 1]?.icon ?? '';
    const prevWasTurn = prevStepIcon === '↪️' || prevStepIcon === '↩️';

    // With context: concise "rẽ phải" (landmark already orients the user)
    // Without context: natural "rẽ sang phải/trái" + connector "Sau đó" when consecutive
    const noCtxText = prevWasTurn ? `Sau đó rẽ sang ${dir}` : `Rẽ sang ${dir}`;
    const mergeText = contextMark ? `Đến ${contextMark}, rẽ ${dir}` : noCtxText;

    // Merge bước rẽ vào bước "đi thẳng" kề trước (nếu có) — 2 lần thử:
    // Lần 1: trước addStraight (⬆️ đã có sẵn từ trước)
    // Lần 2: sau addStraight (⬆️ vừa được thêm vào)
    if (!mergeWithPrevStraight(mergeText, icon, curr)) {
      addStraight(prev, curr);
      if (!mergeWithPrevStraight(mergeText, icon, curr)) {
        steps.push({ node: curr, icon, text: contextMark ? `Rẽ ${dir} tại ${contextMark}` : noCtxText });
      }
    }
    needStraight = true;
  }

  // Đoạn cuối cùng trước khi "Bạn đã đến nơi" — chỉ đáng có bước riêng khi nó thực sự dài
  // bất thường (đáng báo trước). Ngắn/bình thường thì gộp thẳng vào câu đến nơi cho gọn,
  // vì "đã đến nơi" ngay sau đó đã tự nói lên là gần tới rồi (cùng nguyên tắc đã áp dụng
  // cho bước "Ra khỏi phòng").
  const skipTrivialFinalStraight = entryIsJunction && !lengthQualifier(last.id);
  if (needStraight && last && path.length > 1 && !skipTrivialFinalStraight) {
    const fromNode = secondLast ?? path[0];
    const qualifier = lengthQualifier(last.id);
    let text: string;
    if (entryIsJunction) {
      const finalName = destLabel(last, locations);
      text = finalName ? `Đi thẳng${qualifier} đến cửa ${finalName}` : `Đi thẳng${qualifier}`;
    } else {
      const lm = connectedLandmark(fromNode) ?? landmarkOf(last);
      if (lm) {
        const side = lm.node.id !== last.id ? sideOf(fromNode, last, lm.node) : null;
        text = side ? `Đi thẳng${qualifier}, thấy ${lm.name} bên tay ${side}` : `Đi thẳng${qualifier} đến ${lm.name}`;
      } else {
        text = `Đi thẳng${qualifier}`;
      }
    }
    steps.push({ node: last, icon: '⬆️', text });
  }

  if (last) {
    const destName = isTransit(last) ? transitWithFloor(last) : destLabel(last, locations);
    let sideText = '';
    if (endIsRoom && path.length >= 3) {
      const thirdFromLast = path[path.length - 3];
      const turn = turnDir(thirdFromLast, secondLast!, last);
      if (turn === 'left') sideText = ' — bên tay trái';
      else if (turn === 'right') sideText = ' — bên tay phải';
    }
    steps.push({ node: last, icon: '🎯', text: `Bạn đã đến nơi${sideText}`, sub: destName ?? undefined, highlight: true });
  }
  return steps;
};

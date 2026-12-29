import { apiClient } from './apiClient';

/** Một biển báo trong thùng rác. */
export interface AssetTrashView {
  id: string;
  code: string;
  name: string;
  deletedAt: string;
  deletedByName: string | null;
  purgeAt: string;
}

/** Một cụm vị trí đã xóa (gom theo lần "xóa cây"); itemCount là tổng số vị trí trong cụm. */
export interface LocationTrashView {
  batchId: string;
  rootName: string;
  rootCode: string;
  itemCount: number;
  /** Số biển báo đã cascade vào thùng rác cùng cụm (khôi phục cụm sẽ mang lại cả chúng). */
  assetCount: number;
  deletedAt: string;
  deletedByName: string | null;
  purgeAt: string;
}

export interface TrashContents {
  assets: AssetTrashView[];
  locations: LocationTrashView[];
}

export const trashService = {
  /**
   * hospitalId chỉ có tác dụng với SUPER_ADMIN (xem thùng rác của viện đang chọn). Admin viện
   * luôn bị máy chủ ép về viện của chính họ dù truyền gì.
   */
  getTrash: async (hospitalId?: number): Promise<TrashContents> => {
    const response = await apiClient.get<TrashContents>('/trash', {
      params: hospitalId != null ? { hospitalId } : undefined,
    });
    return response.data;
  },

  restoreAsset: async (id: string): Promise<void> => {
    await apiClient.post(`/trash/assets/${id}/restore`);
  },

  restoreLocation: async (batchId: string): Promise<void> => {
    await apiClient.post(`/trash/locations/${batchId}/restore`);
  },
};

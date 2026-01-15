export type InitResponse = {
  type: 'init';
  postId: string;
  count: number;
  username: string;
};

export type IncrementResponse = {
  type: 'increment';
  postId: string;
  count: number;
};

export type DecrementResponse = {
  type: 'decrement';
  postId: string;
  count: number;
};

export type ImageMimeType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
export type VideoMimeType = 'video/mp4' | 'video/webm' | 'video/ogg' | 'video/quicktime';
export type AudioMimeType = 'audio/mpeg' | 'audio/wav' | 'audio/ogg' | 'audio/webm' | 'audio/mp4';
export type MediaMimeType = ImageMimeType | VideoMimeType | AudioMimeType;

export type UploadResponse = {
  type: 'upload';
  mimeType: MediaMimeType;
  bytes: number;
  fileName?: string;
};

export type UploadedAsset = {
  mediaType: 'image' | 'gif' | 'video' | 'audio';
  mediaUrl: string;
  mediaId: string;
  date: string; // ISO timestamp
};

export type ListUploadsResponse = {
  type: 'listUploads';
  assets: UploadedAsset[];
};

export type DeleteResponse = {
  type: 'delete';
  mediaUrl: string;
};

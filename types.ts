export enum AnalysisStatus {
  IDLE = 'IDLE',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

export enum Orientation {
  LANDSCAPE = 'Landscape',
  PORTRAIT = 'Portrait',
  UNKNOWN = 'Unknown',
}

export enum ContentType {
  HUMAN = 'Human',
  NO_HUMAN = 'No Human',
  UNKNOWN = 'Unknown',
}

export interface VideoAsset {
  id: string;
  file: File;
  url: string;
  thumbnailUrl?: string;
  name: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  status: AnalysisStatus;
  tags: string[];
  orientation: Orientation;
  contentType: ContentType;
  description?: string; // AI generated description
  createdAt: number;
}

export type FilterType = 
  | 'all' 
  | 'human_portrait' 
  | 'human_landscape' 
  | 'scenery_portrait' 
  | 'scenery_landscape' 
  | 'other';
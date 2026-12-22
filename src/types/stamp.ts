export type StampLanguage = 'en' | 'id';

export type LocationSource = 'gps' | 'exif' | 'manual' | 'default';

export type AspectMode = 'full' | '4:3' | '16:9';

export type DriveSyncStatus = 'pending' | 'uploading' | 'synced' | 'failed' | 'disabled';

export interface LocationData {
  lat: number;
  lng: number;
  accuracy: number | null;
  heading: number | null;
  headline: string;
  addressLine: string;
  countryCode: string;
  plusCode: string;
  source: LocationSource;
}

export interface StampConfig {
  location: LocationData;
  timestamp: Date;
  /** East-positive UTC offset in minutes, e.g. +480 for GMT +08:00 */
  timezoneOffsetMinutes: number;
  isManualTime: boolean;
  isManualLocation: boolean;
  badgeText: string;
  noteText: string;
  language: StampLanguage;
}

export interface CapturedPhotoRecord {
  id: string;
  createdAt: number;
  filename: string;
  blob: Blob;
  thumbnailBlob: Blob;
  headline: string;
  coordinatesText: string;
  dateText: string;
  noteText: string;
  driveStatus?: DriveSyncStatus;
  driveFileUrl?: string;
  driveFolderName?: string;
  driveError?: string;
}

export interface SearchLocationResult {
  displayName: string;
  lat: number;
  lng: number;
  headline: string;
  addressLine: string;
  countryCode: string;
}

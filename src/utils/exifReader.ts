import exifr from 'exifr';

export interface ExtractedExif {
  lat?: number;
  lng?: number;
  timestamp?: Date;
}

/**
 * Safely extracts GPS coordinates and original capture timestamp from uploaded image files.
 * Returns empty fields without throwing if the file has no EXIF metadata (e.g. PNG, WebP, WhatsApp JPEG).
 */
export async function readPhotoExif(file: File): Promise<ExtractedExif> {
  try {
    const parsed = await exifr.parse(file, {
      gps: true,
      pick: [
        'DateTimeOriginal',
        'CreateDate',
        'ModifyDate',
        'GPSLatitude',
        'GPSLongitude',
        'GPSLatitudeRef',
        'GPSLongitudeRef',
      ],
    });

    if (!parsed || typeof parsed !== 'object') {
      return {};
    }

    const result: ExtractedExif = {};

    if (
      typeof parsed.latitude === 'number' &&
      typeof parsed.longitude === 'number' &&
      Number.isFinite(parsed.latitude) &&
      Number.isFinite(parsed.longitude) &&
      (parsed.latitude !== 0 || parsed.longitude !== 0)
    ) {
      result.lat = parsed.latitude;
      result.lng = parsed.longitude;
    }

    const rawDate = parsed.DateTimeOriginal ?? parsed.CreateDate ?? parsed.ModifyDate;
    if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
      result.timestamp = rawDate;
    } else if (typeof rawDate === 'string') {
      const parsedDate = new Date(rawDate);
      if (!Number.isNaN(parsedDate.getTime())) {
        result.timestamp = parsedDate;
      }
    }

    return result;
  } catch {
    return {};
  }
}

import { useCallback, useEffect, useRef, useState } from 'react';

export type CameraStatus = 'starting' | 'ready' | 'error';
export type CameraFacing = 'environment' | 'user';
export type CameraErrorType =
  | 'permission_denied'
  | 'not_found'
  | 'insecure_context'
  | 'busy'
  | 'unknown'
  | null;

interface UseCameraResult {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  status: CameraStatus;
  errorType: CameraErrorType;
  errorMessage: string | null;
  facingMode: CameraFacing;
  hasMultipleCameras: boolean;
  toggleFacingMode: () => void;
  retryCamera: () => void;
}

function classifyCameraError(err: unknown): {
  type: CameraErrorType;
  message: string;
} {
  if (
    typeof window !== 'undefined' &&
    !window.isSecureContext &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return {
      type: 'insecure_context',
      message:
        'Akses kamera membutuhkan koneksi HTTPS. Buka situs ini melalui HTTPS atau unggah foto dari galeri.',
    };
  }

  const name = err instanceof DOMException || err instanceof Error ? err.name : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      type: 'permission_denied',
      message:
        'Izin kamera ditolak. Aktifkan izin kamera pada browser lalu coba lagi, atau unggah foto dari galeri.',
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      type: 'not_found',
      message:
        'Kamera tidak ditemukan pada perangkat ini. Anda tetap bisa mengunggah foto dari galeri untuk diberi stamp GPS.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      type: 'busy',
      message:
        'Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi kamera lain lalu ketuk Coba Lagi.',
    };
  }

  return {
    type: 'unknown',
    message:
      'Kamera tidak dapat diakses saat ini. Periksa izin browser atau unggah foto dari galeri.',
  };
}

export function useCamera(): UseCameraResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<CameraFacing>('environment');
  const [status, setStatus] = useState<CameraStatus>('starting');
  const [errorType, setErrorType] = useState<CameraErrorType>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      stopStream();
      setStatus('starting');
      setErrorType(null);
      setErrorMessage(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!cancelled) {
          setStatus('error');
          setErrorType('not_found');
          setErrorMessage(
            'Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Unggah Foto dari galeri.'
          );
        }
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
      } catch (primaryErr) {
        const errName = primaryErr instanceof Error ? primaryErr.name : '';
        if (errName === 'OverconstrainedError' || errName === 'ConstraintNotSatisfiedError') {
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          } catch (fallbackErr) {
            if (!cancelled) {
              const info = classifyCameraError(fallbackErr);
              setStatus('error');
              setErrorType(info.type);
              setErrorMessage(info.message);
            }
            return;
          }
        } else {
          if (!cancelled) {
            const info = classifyCameraError(primaryErr);
            setStatus('error');
            setErrorType(info.type);
            setErrorMessage(info.message);
          }
          return;
        }
      }

      if (cancelled) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        try {
          await videoRef.current.play();
        } catch {
          // Autoplay promise may resolve after user interaction on some browsers
        }
      }

      setStatus('ready');

      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        if (!cancelled) {
          setHasMultipleCameras(videoInputs.length > 1);
        }
      } catch {
        // Non-critical
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode, retryToken, stopStream]);

  const toggleFacingMode = useCallback(() => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  }, []);

  const retryCamera = useCallback(() => {
    setRetryToken((prev) => prev + 1);
  }, []);

  return {
    videoRef,
    status,
    errorType,
    errorMessage,
    facingMode,
    hasMultipleCameras,
    toggleFacingMode,
    retryCamera,
  };
}

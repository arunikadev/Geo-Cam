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
  actualFacing: CameraFacing;
  hasMultipleCameras: boolean;
  isSwitching: boolean;
  switchNotice: string | null;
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

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

async function pickFallbackDeviceId(
  desiredFacing: CameraFacing,
  previousDeviceId: string | null
): Promise<string | null> {
  if (!navigator.mediaDevices?.enumerateDevices) return null;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === 'videoinput' && d.deviceId);
    if (videoInputs.length < 2) return null;

    const matcher =
      desiredFacing === 'user'
        ? /front|user|selfie|facetime|depan/i
        : /back|rear|environment|belakang|wide/i;

    const labelMatch = videoInputs.find(
      (d) => matcher.test(d.label) && d.deviceId !== previousDeviceId
    );
    if (labelMatch) return labelMatch.deviceId;

    // Otherwise cycle to the next distinct video input
    const prevIdx = videoInputs.findIndex((d) => d.deviceId === previousDeviceId);
    if (prevIdx >= 0) {
      return videoInputs[(prevIdx + 1) % videoInputs.length].deviceId;
    }

    return videoInputs[0].deviceId;
  } catch {
    return null;
  }
}

async function acquireCameraStream(
  desiredFacing: CameraFacing,
  previousDeviceId: string | null,
  isUserTriggeredSwitch: boolean
): Promise<MediaStream> {
  const attempts: MediaStreamConstraints[] = [];

  if (isUserTriggeredSwitch) {
    // 1. Strict facingMode first so Android/iOS actually switches physical lenses
    attempts.push({
      video: {
        facingMode: { exact: desiredFacing },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
      audio: false,
    });

    // 2. Explicit deviceId fallback when `exact` is rejected on certain devices
    const fallbackDeviceId = await pickFallbackDeviceId(desiredFacing, previousDeviceId);
    if (fallbackDeviceId) {
      attempts.push({
        video: {
          deviceId: { exact: fallbackDeviceId },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
    }
  }

  // 3. Ideal facingMode
  attempts.push({
    video: {
      facingMode: { ideal: desiredFacing },
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
    audio: false,
  });

  // 4. Minimal constraint fallback
  attempts.push({ video: true, audio: false });

  let lastError: unknown = null;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastError = err;
      const errName = err instanceof Error ? err.name : '';
      // Do not keep retrying if user explicitly denied permission
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        throw err;
      }
    }
  }

  throw lastError ?? new Error('Kamera tidak tersedia.');
}

export function useCamera(): UseCameraResult {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const activeDeviceIdRef = useRef<string | null>(null);
  const switchTriggeredRef = useRef(false);
  const noticeTimerRef = useRef<number | null>(null);

  const [facingMode, setFacingMode] = useState<CameraFacing>('environment');
  const [actualFacing, setActualFacing] = useState<CameraFacing>('environment');
  const [status, setStatus] = useState<CameraStatus>('starting');
  const [isSwitching, setIsSwitching] = useState(false);
  const [switchNotice, setSwitchNotice] = useState<string | null>(null);
  const [errorType, setErrorType] = useState<CameraErrorType>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const showTransientNotice = useCallback((message: string) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setSwitchNotice(message);
    noticeTimerRef.current = window.setTimeout(() => {
      setSwitchNotice(null);
      noticeTimerRef.current = null;
    }, 3000);
  }, []);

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
    const wasSwitch = switchTriggeredRef.current;
    const prevDeviceId = activeDeviceIdRef.current;
    switchTriggeredRef.current = false;

    async function startCamera() {
      stopStream();
      if (wasSwitch) {
        setIsSwitching(true);
        // Brief hardware settle delay so mobile lenses release cleanly before reopening
        await waitMs(80);
      } else {
        setStatus('starting');
      }
      setErrorType(null);
      setErrorMessage(null);

      if (cancelled) return;

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setStatus('error');
        setIsSwitching(false);
        setErrorType('not_found');
        setErrorMessage(
          'Browser ini tidak mendukung akses kamera langsung. Gunakan tombol Unggah Foto dari galeri.'
        );
        return;
      }

      let stream: MediaStream;
      try {
        stream = await acquireCameraStream(facingMode, prevDeviceId, wasSwitch);
      } catch (err) {
        if (!cancelled) {
          const info = classifyCameraError(err);
          setStatus('error');
          setIsSwitching(false);
          setErrorType(info.type);
          setErrorMessage(info.message);
        }
        return;
      }

      if (cancelled) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings ? track.getSettings() : {};
      const newDeviceId = settings.deviceId ?? null;
      activeDeviceIdRef.current = newDeviceId;

      if (settings.facingMode === 'user' || settings.facingMode === 'environment') {
        setActualFacing(settings.facingMode);
      } else {
        setActualFacing(facingMode);
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        try {
          await videoRef.current.play();
        } catch {
          // Autoplay promise may resolve after user interaction
        }
      }

      setStatus('ready');
      setIsSwitching(false);

      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        if (!cancelled) {
          const multi = videoInputs.length > 1;
          setHasMultipleCameras(multi);
          if (wasSwitch && !multi && prevDeviceId && newDeviceId === prevDeviceId) {
            showTransientNotice('Hanya 1 kamera terdeteksi di perangkat ini.');
          }
        }
      } catch {
        // Non-critical
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [facingMode, retryToken, showTransientNotice, stopStream]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const toggleFacingMode = useCallback(() => {
    switchTriggeredRef.current = true;
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  }, []);

  const retryCamera = useCallback(() => {
    switchTriggeredRef.current = false;
    setRetryToken((prev) => prev + 1);
  }, []);

  return {
    videoRef,
    status,
    errorType,
    errorMessage,
    facingMode,
    actualFacing,
    hasMultipleCameras,
    isSwitching,
    switchNotice,
    toggleFacingMode,
    retryCamera,
  };
}

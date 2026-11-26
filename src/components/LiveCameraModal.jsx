import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, Flashlight, RefreshCw, RotateCcw, Upload } from 'lucide-react';
import NativeModalDialog from './NativeModalDialog';

export default function LiveCameraModal({ open, onClose, onCapture }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [facingMode, setFacingMode] = useState('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [capturedPreview, setCapturedPreview] = useState(null);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setTorchSupported(false);
    setTorchOn(false);
  }, []);

  const startCameraStream = useCallback(async (preferredFacing) => {
    stopCameraStream();
    setCameraError('');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser di perangkat ini belum mengizinkan akses kamera langsung. Gunakan tombol Ambil Foto Sistem di bawah.');
      return;
    }

    try {
      let stream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: preferredFacing },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: true,
        });
      }

      streamRef.current = stream;
      const videoTrack = stream.getVideoTracks()[0];
      const capabilities = videoTrack?.getCapabilities?.() || {};
      setTorchSupported(Boolean(capabilities.torch));

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch (err) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      setCameraError(
        denied
          ? 'Izin kamera ditolak. Buka Pengaturan Safari / Browser lalu izinkan Kamera untuk situs ini, atau gunakan tombol Ambil Foto Sistem di bawah.'
          : 'Kamera tidak dapat dibuka saat ini. Pastikan tidak sedang dipakai aplikasi lain, atau gunakan tombol Ambil Foto Sistem di bawah.'
      );
    }
  }, [stopCameraStream]);

  useEffect(() => {
    if (open && !capturedPreview) {
      startCameraStream(facingMode);
    } else if (!open) {
      stopCameraStream();
      setCapturedPreview((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return null;
      });
      setCameraError('');
    }

    return () => {
      stopCameraStream();
    };
  }, [open, facingMode, capturedPreview, startCameraStream, stopCameraStream]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || !torchSupported) return;
    const nextTorch = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: nextTorch }] });
      setTorchOn(nextTorch);
    } catch {
      setTorchSupported(false);
    }
  };

  const flipCamera = () => {
    setFacingMode((curr) => (curr === 'environment' ? 'user' : 'environment'));
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `struk-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const url = URL.createObjectURL(blob);
        stopCameraStream();
        setCapturedPreview({
          file,
          url,
          width: canvas.width,
          height: canvas.height,
        });
      },
      'image/jpeg',
      0.92,
    );
  };

  const retakePhoto = () => {
    if (capturedPreview?.url) {
      URL.revokeObjectURL(capturedPreview.url);
    }
    setCapturedPreview(null);
  };

  const confirmPhoto = () => {
    if (!capturedPreview?.file) return;
    const chosenFile = capturedPreview.file;
    onClose();
    onCapture(chosenFile);
  };

  const handleFallbackCapture = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    onClose();
    onCapture(file);
  };

  return (
    <NativeModalDialog
      open={open}
      onClose={onClose}
      eyebrow="Live scanner"
      title="Foto struk belanja"
      maxWidthClass="max-w-lg"
    >
      {capturedPreview ? (
        <div className="space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-white/15">
            <img
              src={capturedPreview.url}
              alt="Hasil foto struk sebelum dipindai"
              width={capturedPreview.width}
              height={capturedPreview.height}
              className="w-full max-h-[60dvh] object-contain mx-auto"
            />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 text-center">
            Pastikan angka total belanja terlihat jelas dan tidak buram sebelum dipindai.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={retakePhoto}
              className="min-h-[48px] rounded-2xl liquid-nav-pill text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2"
            >
              <RotateCcw size={16} aria-hidden="true" />
              Foto ulang
            </button>
            <button
              type="button"
              onClick={confirmPhoto}
              className="min-h-[48px] rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              <Check size={16} aria-hidden="true" />
              Gunakan & scan
            </button>
          </div>
        </div>
      ) : cameraError ? (
        <div className="space-y-4 py-2">
          <div className="rounded-2xl bg-rose-500/[.09] border border-rose-500/20 p-4 text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
            {cameraError}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => startCameraStream(facingMode)}
              className="min-h-[48px] rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-2"
            >
              <RefreshCw size={15} aria-hidden="true" />
              Coba buka ulang
            </button>
            <div className="lf-file-trigger min-h-[48px] rounded-2xl liquid-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-2 px-4">
              <input
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFallbackCapture}
                aria-label="Ambil foto menggunakan kamera sistem"
                className="lf-file-overlay-input border-0"
              />
              <Upload size={15} aria-hidden="true" />
              <span>Ambil foto sistem</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[3/4] max-h-[60dvh] w-full mx-auto border border-white/15">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />

            {/* Framing guide brackets help align tall thermal receipts cleanly. */}
            <div className="pointer-events-none absolute inset-5 sm:inset-7 rounded-2xl border border-white/35">
              <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[3px] border-l-[3px] border-indigo-400 rounded-tl-xl" />
              <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[3px] border-r-[3px] border-indigo-400 rounded-tr-xl" />
              <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[3px] border-l-[3px] border-indigo-400 rounded-bl-xl" />
              <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[3px] border-r-[3px] border-indigo-400 rounded-br-xl" />
            </div>

            {!cameraReady && (
              <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center text-white p-4 text-center">
                <div className="w-8 h-8 rounded-full border-2 border-white/30 border-t-white animate-spin mb-3" />
                <p className="text-xs font-medium">Menyalakan kamera belakang…</p>
              </div>
            )}
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-400 text-center">
            Arahkan struk belanja ke dalam bingkai agar nama toko dan total harga terbaca tajam.
          </p>

          <div className="flex items-center justify-between gap-2.5">
            <button
              type="button"
              onClick={flipCamera}
              className="min-h-[48px] px-3.5 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5"
            >
              <RefreshCw size={15} aria-hidden="true" />
              <span>Putar</span>
            </button>

            <button
              type="button"
              disabled={!cameraReady}
              onClick={capturePhoto}
              className="flex-1 min-h-[50px] rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-45 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm"
            >
              <Camera size={18} aria-hidden="true" />
              <span>Ambil foto struk</span>
            </button>

            {torchSupported ? (
              <button
                type="button"
                onClick={toggleTorch}
                aria-pressed={torchOn}
                aria-label="Lampu flash kamera"
                className={`min-h-[48px] px-3.5 rounded-2xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${
                  torchOn
                    ? 'bg-amber-500 text-slate-950'
                    : 'liquid-nav-pill text-slate-700 dark:text-slate-200'
                }`}
              >
                <Flashlight size={15} aria-hidden="true" />
                <span>Flash</span>
              </button>
            ) : (
              <div className="lf-file-trigger min-h-[48px] px-3.5 rounded-2xl liquid-nav-pill text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFallbackCapture}
                  aria-label="Pilih foto struk dari galeri"
                  className="lf-file-overlay-input border-0"
                />
                <Upload size={15} aria-hidden="true" />
                <span>Galeri</span>
              </div>
            )}
          </div>
        </div>
      )}
    </NativeModalDialog>
  );
}

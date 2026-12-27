import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface Props {
  /** the text of the first QR code that `onFound` accepts */
  onFound: (text: string) => boolean;
  onClose: () => void;
}

/** The camera, looking for her QR code. Pictures are read here and kept nowhere. */
export function ScanCode({ onFound, onClose }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const found = useRef(onFound);
  found.current = onFound;

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stop = false;

    void (async () => {
      try {
        const [{ default: jsQR }, cam] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }),
        ]);
        stream = cam;
        const v = video.current;
        if (stop || !v) { cam.getTracks().forEach((t) => t.stop()); return; }
        v.srcObject = cam;
        await v.play();
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const look = () => {
          if (stop || !ctx) return;
          if (v.videoWidth) {
            const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (hit?.data) {
              if (found.current(hit.data)) return;
              setError('That is not her pairing code.');
            }
          }
          timer = window.setTimeout(look, 200);
        };
        look();
      } catch {
        if (!stop) setError('The camera did not open. Allow it for this app, or type the code instead.');
      }
    })();

    return () => { stop = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  return (
    <div className="mt-4">
      <div className="relative overflow-hidden rounded-3xl bg-ink">
        <video ref={video} playsInline muted className="aspect-square w-full object-cover" />
        <button type="button" onClick={onClose} aria-label="Close the camera"
          className="absolute right-2.5 top-2.5 grid h-10 w-10 place-items-center rounded-2xl bg-white/85 text-ink">
          <X className="h-4 w-4" />
        </button>
      </div>
      <p role="status" className="mt-2 text-center text-[11.5px] font-semibold text-ink-muted">
        {error || 'Point the camera at the QR code on her phone.'}
      </p>
    </div>
  );
}

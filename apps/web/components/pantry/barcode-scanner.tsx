"use client";

import { Button } from "@repo/ui/button";
import { Input } from "@repo/ui/input";
import { Camera, CameraOff, ImageUp, Loader2, ScanBarcode } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { FormField } from "@/components/form-field";
import {
  canUseCamera,
  scanFromCamera,
  scanFromImage,
  type ScannerControls,
} from "@/lib/barcode";

type BarcodeScannerProps = {
  /** Called with the digits of a scanned or typed barcode. */
  onCode: (code: string) => void;
  busy?: boolean;
};

/**
 * Three ways to get a barcode: the live camera, a photo, or typing the
 * number printed under the bars. Scanning happens on the device (ZXing).
 */
export function BarcodeScanner({ onCode, busy }: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<ScannerControls | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraSupported, setCameraSupported] = useState(false);
  const [message, setMessage] = useState<string>();
  const [reading, setReading] = useState(false);
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState<string>();

  // Feature detection must wait for the browser (not available on the server).
  useEffect(() => setCameraSupported(canUseCamera()), []);

  function stopCamera() {
    controlsRef.current?.stop();
    controlsRef.current = null;
    setCameraOn(false);
    setCameraReady(false);
  }

  useEffect(() => stopCamera, []);

  useEffect(() => {
    if (!cameraOn || !videoRef.current) return;
    let cancelled = false;
    scanFromCamera(videoRef.current, (code) => {
      stopCamera();
      onCode(code);
    })
      .then((controls) => {
        if (cancelled) controls.stop();
        else {
          controlsRef.current = controls;
          setCameraReady(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setCameraOn(false);
        setMessage(
          "Couldn't open the camera. Allow camera access, or scan a photo instead.",
        );
      });
    return () => {
      cancelled = true;
    };
    // onCode changes identity on every render of the parent; the camera
    // should only restart when it's switched on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOn]);

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    stopCamera();
    setMessage(undefined);
    setReading(true);
    try {
      const code = await scanFromImage(file);
      if (code) onCode(code);
      else
        setMessage(
          "No barcode found in that photo. Get closer, keep it sharp, or type the number.",
        );
    } finally {
      setReading(false);
    }
  }

  function onTyped(event: React.FormEvent) {
    event.preventDefault();
    const digits = typed.replace(/\D/g, "");
    if (digits.length < 6 || digits.length > 14) {
      setTypedError("Enter the 6-14 digits printed under the barcode.");
      return;
    }
    setTypedError(undefined);
    onCode(digits);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {cameraSupported ? (
          cameraOn ? (
            <Button variant="outline" onClick={stopCamera}>
              <CameraOff aria-hidden="true" />
              Stop camera
            </Button>
          ) : (
            <Button
              variant="secondary"
              onClick={() => {
                setMessage(undefined);
                setCameraOn(true);
              }}
              disabled={busy}
            >
              <Camera aria-hidden="true" />
              Scan with camera
            </Button>
          )
        ) : null}
        <Button variant="outline" asChild disabled={busy || reading}>
          <label className="cursor-pointer">
            {reading ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <ImageUp aria-hidden="true" />
            )}
            Scan a photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(event) => {
                void onPhoto(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
        </Button>
      </div>

      {cameraOn ? (
        <div className="relative overflow-hidden rounded-lg border border-border bg-black">
          <video
            ref={videoRef}
            className="aspect-video w-full object-cover"
            muted
            playsInline
            aria-label="Camera preview"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[10%] top-1/2 h-[45%] -translate-y-1/2 rounded-md border-2 border-dashed border-white/80"
          />
          <p
            role="status"
            className="absolute inset-x-0 bottom-0 bg-black/60 px-3 py-2 text-center text-sm text-white"
          >
            {cameraReady
              ? "Center the barcode in the box. It doesn't need to fill it. Move closer if it won't scan."
              : "Starting the camera…"}
          </p>
        </div>
      ) : null}

      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
      {!cameraSupported ? (
        <p className="text-xs text-muted-foreground">
          Live camera scanning needs HTTPS (or localhost). You can still scan a
          photo or type the number.
        </p>
      ) : null}

      <form
        onSubmit={onTyped}
        className="flex flex-col gap-2 sm:flex-row sm:items-start"
      >
        <div className="flex-1">
          <FormField
            id="barcode-number"
            label="Barcode number"
            error={typedError}
          >
            <Input
              inputMode="numeric"
              autoComplete="off"
              placeholder="e.g. 016000275263"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </FormField>
        </div>
        <Button
          type="submit"
          variant="outline"
          className="sm:mt-6"
          disabled={busy}
        >
          <ScanBarcode aria-hidden="true" />
          Look up
        </Button>
      </form>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { allowRecording } from "../sounds";

const TYPES = ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/mp4"];

/** Records a voice message from the microphone. */
export function useRecorder(onDone: (file: File) => void, onError: (message: string) => void) {
  const [seconds, setSeconds] = useState<number | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  /** Whether you chose to send or discard. Null means the browser ended the recording itself. */
  const choice = useRef<"send" | "discard" | null>(null);
  const starting = useRef(false);
  const unmounted = useRef(false);

  const start = useCallback(async () => {
    if (recorder.current || starting.current) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      return onError("This browser can't record voice messages");
    }
    starting.current = true;
    try {
      allowRecording(true);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => {
        stream.getTracks().forEach((track) => track.stop());
        allowRecording(false);
      };
      if (unmounted.current) return release();

      const active = new MediaRecorder(stream, {
        mimeType: TYPES.find((type) => MediaRecorder.isTypeSupported(type)),
      });
      const chunks: Blob[] = [];
      active.ondataavailable = (event) => chunks.push(event.data);
      active.onstop = () => {
        release();
        recorder.current = null;
        setSeconds(null);
        const blob = new Blob(chunks, { type: active.mimeType });
        if (choice.current === "send" && blob.size) {
          onDone(new File([blob], "voice", { type: blob.type }));
        } else if (choice.current !== "discard") {
          onError("The recording stopped unexpectedly. Please try again");
        }
      };
      choice.current = null;
      active.start();
      recorder.current = active;
      setSeconds(0);
    } catch {
      allowRecording(false);
      onError("Allow microphone access in your browser to record a voice message");
    } finally {
      starting.current = false;
    }
  }, [onDone, onError]);

  const stop = useCallback((send: boolean) => {
    choice.current = send ? "send" : "discard";
    if (recorder.current?.state === "recording") recorder.current.stop();
  }, []);

  const recording = seconds !== null;
  useEffect(() => {
    if (!recording) return;
    const began = Date.now();
    const timer = setInterval(() => setSeconds((Date.now() - began) / 1000), 250);
    return () => clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
      stop(false);
    };
  }, [stop]);

  return { seconds, start, stop };
}

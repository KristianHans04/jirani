import { useEffect, useRef } from "react";
import { DEFAULT_TIME_ZONE, nextLocalCheckIn } from "./schedule";

export function useCheckInSchedule({
  time,
  onRing,
  enabled,
  timeZone = DEFAULT_TIME_ZONE,
}: {
  time: string;
  onRing: () => void;
  enabled: boolean;
  timeZone?: string;
}) {
  const onRingRef = useRef(onRing);
  useEffect(() => {
    onRingRef.current = onRing;
  }, [onRing]);

  useEffect(() => {
    if (!enabled) return;
    let next = nextLocalCheckIn(time, new Date(), timeZone);
    let deadline: ReturnType<typeof setTimeout>;
    const advance = () => {
      clearTimeout(deadline);
      const now = new Date();
      if (now >= next) {
        const withinWindow = now.getTime() - next.getTime() < 120_000;
        next = nextLocalCheckIn(time, now, timeZone);
        if (withinWindow) onRingRef.current();
      }
      deadline = setTimeout(advance, Math.max(25, next.getTime() - Date.now()));
    };
    advance();
    document.addEventListener("visibilitychange", advance);
    return () => {
      clearTimeout(deadline);
      document.removeEventListener("visibilitychange", advance);
    };
  }, [enabled, time, timeZone]);
}

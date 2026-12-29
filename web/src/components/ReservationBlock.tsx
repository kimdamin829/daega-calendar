import { useEffect, useMemo, useRef, useState } from "react";
import type { Reservation } from "@/types/reservation";
import type { BlockLayout } from "@/lib/overlapLayout";
import { durationToHeight, minutesToY } from "@/lib/dayGrid";
import { formatReservationDisplay } from "@/lib/reservationDisplay";
import { getColorStyles } from "@/lib/reservationColors";

interface ReservationBlockProps {
  reservation: Reservation;
  layout: BlockLayout;
  hourHeight: number;
  isDragging: boolean;
  isRepositioning?: boolean;
  isPending?: boolean;
  isEditing?: boolean;
  liveText?: string;
  dragOffsetY: number;
  repositionOffsetY?: number;
  onDragStart: (id: string, clientY: number) => void;
  onDragMove: (clientY: number) => void;
  onDragEnd: (id: string) => void;
  onDragCancel: () => void;
  onSelect: (id: string) => void;
}

const DRAG_THRESHOLD = 10;
const TOUCH_DRAG_THRESHOLD = 2;
const HORIZONTAL_GAP = 4;
const TOUCH_LONG_PRESS_MS = 500;

export function ReservationBlock({
  reservation,
  layout,
  hourHeight,
  isDragging,
  isRepositioning = false,
  isPending = false,
  isEditing = false,
  liveText,
  dragOffsetY,
  repositionOffsetY = 0,
  onDragStart,
  onDragMove,
  onDragEnd,
  onDragCancel,
  onSelect,
}: ReservationBlockProps) {
  const blockRef = useRef<HTMLDivElement>(null);
  const pointerStart = useRef({ x: 0, y: 0 });
  const dragStarted = useRef(false);
  const didDragRef = useRef(false);
  const didScrollRef = useRef(false);
  const touchLongPressReady = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [lockTouchScroll, setLockTouchScroll] = useState(false);
  const colorStyles = getColorStyles(reservation.color);
  const displayText = useMemo(
    () => (isEditing ? liveText : formatReservationDisplay(reservation)),
    [isEditing, liveText, reservation],
  );

  const visualOffsetY = isDragging ? dragOffsetY : isRepositioning ? repositionOffsetY : 0;
  const top = minutesToY(reservation.start_minutes, hourHeight);
  const height = Math.max(durationToHeight(reservation.duration_minutes, hourHeight) - 2, 24);
  const widthPercent = 100 / layout.totalColumns;
  const leftPercent = layout.column * widthPercent;
  const isMoving = isDragging || isRepositioning;

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const capturePointer = (pointerId: number) => {
    const node = blockRef.current;
    if (!node || node.hasPointerCapture(pointerId)) return;
    try {
      node.setPointerCapture(pointerId);
    } catch {
      // Ignore capture failures from synthetic or already-released pointers.
    }
  };

  const releasePointer = (pointerId: number) => {
    const node = blockRef.current;
    if (!node?.hasPointerCapture(pointerId)) return;
    node.releasePointerCapture(pointerId);
  };

  const armTouchDrag = (pointerId: number) => {
    touchLongPressReady.current = true;
    setLockTouchScroll(true);
    capturePointer(pointerId);
  };

  useEffect(() => {
    const node = blockRef.current;
    if (!node) return;

    const preventScrollWhileDragging = (event: TouchEvent) => {
      if (touchLongPressReady.current || dragStarted.current) {
        event.preventDefault();
      }
    };

    node.addEventListener("touchmove", preventScrollWhileDragging, { passive: false });
    return () => {
      node.removeEventListener("touchmove", preventScrollWhileDragging);
    };
  }, []);

  return (
    <div
      ref={blockRef}
      role="button"
      tabIndex={0}
      style={{
        top: `${top}px`,
        height: `${height}px`,
        left: `calc(${leftPercent}% + ${HORIZONTAL_GAP / 2}px)`,
        width: `calc(${widthPercent}% - ${HORIZONTAL_GAP}px)`,
        transform: visualOffsetY ? `translateY(${visualOffsetY}px)` : undefined,
        willChange: isMoving ? "transform" : undefined,
      }}
      className={[
        "absolute overflow-hidden rounded border px-2 py-1 text-left text-sm shadow-sm",
        lockTouchScroll || isDragging || isRepositioning ? "touch-none" : "touch-pan-y",
        colorStyles.block,
        isMoving
          ? "z-30 shadow-md"
          : isPending || isEditing
            ? "z-20 shadow-md"
            : "z-10 cursor-grab hover:shadow",
        isDragging ? "cursor-grabbing opacity-90" : "",
        lockTouchScroll && !isDragging ? "ring-2 ring-gcal-blue/40" : "",
        isPending || isEditing || !displayText ? "border-2 border-dashed" : "",
        isEditing ? "ring-2 ring-gcal-blue/50" : "",
        isPending ? "ring-2 ring-gcal-blue/30" : "",
      ].join(" ")}
      onPointerDown={(event) => {
        event.stopPropagation();
        pointerStart.current = { x: event.clientX, y: event.clientY };
        dragStarted.current = false;
        didDragRef.current = false;
        didScrollRef.current = false;
        activePointerIdRef.current = event.pointerId;
        setLockTouchScroll(false);
        touchLongPressReady.current = event.pointerType !== "touch";
        clearLongPressTimer();

        if (event.pointerType === "touch") {
          const pointerId = event.pointerId;
          longPressTimerRef.current = window.setTimeout(() => {
            longPressTimerRef.current = null;
            armTouchDrag(pointerId);
          }, TOUCH_LONG_PRESS_MS);
        }
      }}
      onPointerMove={(event) => {
        const dx = event.clientX - pointerStart.current.x;
        const dy = event.clientY - pointerStart.current.y;
        const distance = Math.hypot(dx, dy);
        const dragThreshold =
          event.pointerType === "touch" ? TOUCH_DRAG_THRESHOLD : DRAG_THRESHOLD;

        if (event.pointerType === "touch" && !touchLongPressReady.current) {
          // Long-press 전에 손가락이 움직이면 드래그를 취소해 스크롤/핀치 우선.
          if (distance > DRAG_THRESHOLD) {
            didScrollRef.current = true;
            clearLongPressTimer();
          }
          return;
        }

        if (!dragStarted.current && distance > dragThreshold) {
          dragStarted.current = true;
          didDragRef.current = true;
          setLockTouchScroll(true);
          capturePointer(event.pointerId);
          onDragStart(reservation.id, event.clientY);
        }

        if (dragStarted.current) {
          event.preventDefault();
          onDragMove(event.clientY);
        }
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        clearLongPressTimer();
        touchLongPressReady.current = false;
        activePointerIdRef.current = null;
        setLockTouchScroll(false);
        releasePointer(event.pointerId);

        const wasDrag = dragStarted.current;
        dragStarted.current = false;

        if (wasDrag) {
          void onDragEnd(reservation.id);
        }
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (didDragRef.current || didScrollRef.current) {
          didDragRef.current = false;
          didScrollRef.current = false;
          return;
        }
        onSelect(reservation.id);
      }}
      onPointerCancel={(event) => {
        clearLongPressTimer();
        touchLongPressReady.current = false;
        activePointerIdRef.current = null;
        setLockTouchScroll(false);
        releasePointer(event.pointerId);

        const wasDrag = dragStarted.current;
        dragStarted.current = false;
        if (wasDrag) {
          onDragCancel();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(reservation.id);
        }
      }}
    >
      {displayText ? (
        <span className="line-clamp-3 text-sm font-semibold leading-tight">{displayText}</span>
      ) : !isEditing ? (
        <span className="text-[10px] opacity-60">탭해서 입력</span>
      ) : null}
    </div>
  );
}

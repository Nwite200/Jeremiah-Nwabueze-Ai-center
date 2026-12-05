'use client';

import { useRef, useState } from 'react';

interface CoreOrbProps {
  count: number;
  label?: string;
}

interface Ripple {
  id: number;
  x: number;
  y: number;
}

export function CoreOrb({ count, label = 'One verified memory' }: CoreOrbProps) {
  const stageRef = useRef<HTMLButtonElement>(null);
  const gesture = useRef({ dragging: false, startX: 0, baseSpin: 0, moved: 0, spin: 0 });
  const rippleId = useRef(0);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  function setTilt(rect: DOMRect, clientX: number, clientY: number) {
    const el = stageRef.current;
    if (!el) return;
    const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
    const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
    el.style.setProperty('--rx', `${(-ny * 13).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(nx * 16).toFixed(2)}deg`);
    el.style.setProperty('--hx', `${(50 + nx * 22).toFixed(1)}%`);
    el.style.setProperty('--hy', `${(36 + ny * 18).toFixed(1)}%`);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    const el = stageRef.current;
    if (!el) return;
    setTilt(el.getBoundingClientRect(), event.clientX, event.clientY);
    if (gesture.current.dragging) {
      const dx = event.clientX - gesture.current.startX;
      gesture.current.moved = Math.max(gesture.current.moved, Math.abs(dx));
      gesture.current.spin = gesture.current.baseSpin + dx * 0.7;
      el.style.setProperty('--spin', `${gesture.current.spin.toFixed(2)}deg`);
    }
  }

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    gesture.current.dragging = true;
    gesture.current.startX = event.clientX;
    gesture.current.baseSpin = gesture.current.spin;
    gesture.current.moved = 0;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function endGesture() {
    gesture.current.dragging = false;
  }

  function handlePointerLeave() {
    gesture.current.dragging = false;
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--hx', '34%');
    el.style.setProperty('--hy', '26%');
  }

  function handleClick() {
    if (gesture.current.moved > 6) return;
    const id = rippleId.current++;
    setRipples((current) => [...current.slice(-3), { id, x: 50, y: 52 }]);
    window.setTimeout(() => {
      setRipples((current) => current.filter((ripple) => ripple.id !== id));
    }, 1200);
  }

  function handleKeyboardRotate(event: React.KeyboardEvent<HTMLButtonElement>) {
    const el = stageRef.current;
    if (!el) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      gesture.current.spin += event.key === 'ArrowLeft' ? -18 : 18;
      el.style.setProperty('--spin', `${gesture.current.spin}deg`);
    }
  }

  return (
    <button
      type="button"
      ref={stageRef}
      className="md-orb"
      aria-label={`Interactive core: ${count} departments, ${label}. Drag or use arrow keys to rotate.`}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onPointerLeave={handlePointerLeave}
      onClick={handleClick}
      onKeyDown={handleKeyboardRotate}
    >
      <span className="md-orb-aura" aria-hidden="true" />

      <span className="md-orb-tilt" aria-hidden="true">
        <span className="md-orb-sphere">
          <span className="md-orb-fluid" />
          <span className="md-orb-caustic" />
          <span className="md-orb-glass" />
          <span className="md-orb-rim" />
        </span>
        <span className="md-orb-ring md-orb-ring-a" />
        <span className="md-orb-ring md-orb-ring-b" />
        <span className="md-orb-sat md-orb-sat-a" />
        <span className="md-orb-sat md-orb-sat-b" />
        <span className="md-orb-sat md-orb-sat-c" />
      </span>

      {ripples.map((ripple) => (
        <span
          key={ripple.id}
          className="md-orb-ripple"
          style={{ left: `${ripple.x}%`, top: `${ripple.y}%` }}
          aria-hidden="true"
        />
      ))}

      <span className="md-orb-label" aria-hidden="true">
        <b>{count}</b>
        <i>Departments</i>
        <em>{label}</em>
      </span>
      <span className="md-orb-hint" aria-hidden="true">
        Drag to rotate
      </span>
    </button>
  );
}

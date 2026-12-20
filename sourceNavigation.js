import { useEffect } from 'react';

export function selectLinkedChild(children, requested) {
  return requested === null
    ? children[0]?.id ?? null
    : children.find(child => String(child.id) === requested)?.id ?? null;
}

export function linkedMonday(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return null;
  const day = new Date(value + 'T00:00:00Z');
  return day.getUTCDay() === 1 && day.toISOString().slice(0, 10) === value ? value : null;
}

export function recordTarget(type, id) {
  return `${type}-${id}`;
}

export function useFocusSource(target, ready) {
  useEffect(() => {
    if (!ready || !target) return;
    const element = document.getElementById(target);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block: 'center' });
  }, [target, ready]);
}

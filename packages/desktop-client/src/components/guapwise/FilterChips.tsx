import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { css } from '@emotion/css';

import type { PlanFilter } from './planUtils';
import { gw } from './tokens';

type FilterChipsProps = {
  filters: Array<[PlanFilter, string]>;
  value: PlanFilter;
  onChange: (value: PlanFilter) => void;
};

/**
 * The category filters. They always keep their full size and spacing; when
 * the space is too narrow (two months with the side pane pinned) the row
 * scrolls sideways, with the mouse wheel too, and fades at the edge that
 * has more chips behind it.
 */
export function FilterChips({ filters, value, onChange }: FilterChipsProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ start: false, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) {
      return;
    }
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setOverflow({ start: el.scrollLeft > 1, end: el.scrollLeft < max - 1 });
    };
    // A plain mouse wheel only scrolls up and down, so turn it sideways
    // here, where there is nothing to scroll vertically.
    const onWheel = (event: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth) {
        return;
      }
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        el.scrollLeft += event.deltaY;
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', update);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

  const fade = 28;
  const mask = `linear-gradient(to right, ${
    overflow.start ? 'transparent' : gw.text
  } 0, ${gw.text} ${overflow.start ? fade : 0}px, ${gw.text} calc(100% - ${
    overflow.end ? fade : 0
  }px), ${overflow.end ? 'transparent' : gw.text} 100%)`;

  return (
    <div
      ref={ref}
      data-guide="filters"
      role="group"
      aria-label={t('Filter categories')}
      style={{
        display: 'flex',
        gap: 8,
        // One line always, so the month tabs keep their height.
        flexWrap: 'nowrap',
        overflowX: 'auto',
        minWidth: 0,
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    >
      {filters.map(([filter, label]) => (
        <button
          key={filter}
          type="button"
          aria-pressed={value === filter}
          onClick={event => {
            onChange(filter);
            event.currentTarget.scrollIntoView({
              block: 'nearest',
              inline: 'nearest',
              behavior: 'smooth',
            });
          }}
          className={css({
            minHeight: 28,
            padding: '3px 12px',
            flexShrink: 0,
            borderRadius: 999,
            border: `1px solid ${value === filter ? gw.gold : gw.line}`,
            background: value === filter ? gw.gold : gw.surfaceRaised,
            color: value === filter ? gw.onGold : gw.text,
            font: 'inherit',
            fontSize: 13,
            fontWeight: 500,
            whiteSpace: 'nowrap',
            cursor: 'pointer',
          })}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { SEMESTER, allEvents, eventDates, upcomingEvents } from '../lib/semester-dates';

export const EVENT_COLOR = '#60a5fa';

/** One line above the calendar with the next date. Opens the whole semester's list. */
export default function SemesterDates({ todayKey, isMobile }) {
  const [open, setOpen] = useState(false);
  const next = upcomingEvents(todayKey)[0];

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', minHeight: isMobile ? '36px' : '38px', padding: isMobile ? '6px 10px' : '8px 12px', background: 'var(--hover-bg)', border: '1px solid var(--border-color)', borderLeft: `3px solid ${EVENT_COLOR}`, borderRadius: '4px', marginBottom: isMobile ? '4px' : '6px', fontSize: isMobile ? '11px' : '12px', color: 'var(--text-primary)', textAlign: 'left', cursor: 'pointer', flexShrink: 0 }}
      >
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {next ? <><strong>{eventDates(next)}</strong> {next.name}</> : `${SEMESTER} is over`}
        </span>
        <span style={{ flexShrink: 0, color: 'var(--text-secondary)' }}>All dates</span>
      </button>

      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 'var(--gx-header-h, 0px) 0 0 0', background: 'rgba(3, 7, 18, 0.78)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 20000, boxSizing: 'border-box', padding: isMobile ? 'max(10px, calc(env(safe-area-inset-top, 0px) + 64px - var(--gx-header-h, 0px))) 8px calc(env(safe-area-inset-bottom, 0px) + 80px)' : '20px' }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${SEMESTER} dates`}
            onClick={(e) => e.stopPropagation()}
            style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: isMobile ? '16px' : '20px', width: '100%', maxWidth: '460px', maxHeight: '100%', boxSizing: 'border-box', overflow: 'hidden', boxShadow: '0 24px 80px rgba(0, 0, 0, 0.38)', display: 'flex', flexDirection: 'column' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: isMobile ? '10px 12px' : '14px 20px', borderBottom: '1px solid var(--border-color)', background: 'linear-gradient(180deg, rgba(56, 189, 248, 0.10) 0%, rgba(15, 23, 42, 0) 100%)', flexShrink: 0 }}>
              <h3 style={{ fontSize: isMobile ? '17px' : '20px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>{SEMESTER} dates</h3>
              <button type="button" aria-label="Close" onClick={() => setOpen(false)} style={{ width: '36px', height: '36px', padding: 0, border: '1px solid var(--border-color)', background: 'var(--hover-bg)', borderRadius: '10px', cursor: 'pointer', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: '4px 20px 16px', overflowY: 'auto' }}>
              {allEvents().map((event) => (
                <li
                  key={event.start + event.name}
                  style={{ display: 'grid', gridTemplateColumns: '112px 1fr', gap: '12px', padding: '10px 0', borderBottom: '1px solid var(--border-color)', fontSize: '13px', color: event.end < todayKey ? 'var(--text-tertiary)' : 'var(--text-primary)', fontWeight: event === next ? 700 : 400 }}
                >
                  <span style={{ color: event === next ? EVENT_COLOR : 'inherit' }}>{eventDates(event)}</span>
                  <span>{event.name}</span>
                </li>
              ))}
            </ul>
            <p style={{ margin: 0, padding: '10px 20px 14px', fontSize: '11px', color: 'var(--text-secondary)' }}>
              From the Dean (UGS)'s notice of 6 Nov 2026. If a date falls on a holiday, it moves to the next working day.
            </p>
          </div>
        </div>
      )}
    </>
  );
}

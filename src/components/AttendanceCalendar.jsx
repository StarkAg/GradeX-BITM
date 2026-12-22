import React, { useState, useEffect } from 'react';
import { useAcademicSnapshot, useSetDailyAttendanceStatus, useSetHoliday } from '../lib/academic-data';
import { DEFAULT_TIMETABLE, TIME_SLOTS, getSubjectColor } from '../lib/subjects';
import { buildDayClasses } from '../lib/attendance-codes';
import { logActivity } from '../lib/activity-log';
import { isViewOnlyMode } from '../lib/view-only';
import { OFFICIAL_HOLIDAYS } from '../lib/official-holidays';
import { eventsOn, noClassesReason } from '../lib/semester-dates';
import SemesterDates, { EVENT_COLOR as BLUE } from './SemesterDates';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// GradeX's own calendar colours: a red day has no classes, and the bar under a
// day is green when every class was attended, amber when some were missed and
// red when all were.
const GREEN = '#4ade80';
const RED = '#f87171';
const AMBER = '#fbbf24';

// The dates that open and close the classes get the amber ribbon.
const IMPORTANT = /^(classes start|last day of classes)/i;

export default function AttendanceCalendar() {
  const snapshot = useAcademicSnapshot();
  const setDailyAttendanceStatus = useSetDailyAttendanceStatus();
  const setHolidayStatus = useSetHoliday();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(null);
  const [subjects, setSubjects] = useState([]);
  const [timetable, setTimetable] = useState(DEFAULT_TIMETABLE);
  const [dailyAttendance, setDailyAttendance] = useState({});
  const [holidays, setHolidays] = useState({});
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 1024);
  const [viewOnly, setViewOnly] = useState(false);

  useEffect(() => {
    setViewOnly(isViewOnlyMode());
  }, []);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 1024);
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    if (!snapshot) return;
    setSubjects(snapshot.subjects || []);
    setTimetable({
      ...DEFAULT_TIMETABLE,
      ...(snapshot.timetable || {}),
    });
    setDailyAttendance(snapshot.dailyAttendance || {});
    setHolidays(snapshot.holidays || {});
  }, [snapshot]);

  // Every class hour on a weekday, each with its own attendance code (shared
  // with Home, which marks the same records).
  const getClassesForDay = (dayOfWeek) => buildDayClasses(subjects, timetable, DAYS[dayOfWeek]);

  // Toggle attendance for a class on a specific date
  const toggleAttendance = async (date, subjectCode, newStatus) => {
    if (viewOnly) return; // Prevent edits in view-only mode
    // No classes outside the semester or in the future, but an old mark can be cleared
    if (cannotMarkAttendance(date) && newStatus !== null) return;
    const dateStr = formatDateKey(date);

    // Update local state immediately for instant UI feedback
    setDailyAttendance(prev => {
      const updated = JSON.parse(JSON.stringify(prev)); // Deep clone to ensure React detects change
      if (!updated[dateStr]) updated[dateStr] = {};
      if (newStatus === null) {
        delete updated[dateStr][subjectCode];
        // Remove the date entry if it's now empty
        if (Object.keys(updated[dateStr]).length === 0) {
          delete updated[dateStr];
        }
      } else {
        updated[dateStr][subjectCode] = newStatus;
      }
      return updated;
    });

    try {
      const subject = subjects.find(s => s.code === subjectCode);
      await setDailyAttendanceStatus({
        date: dateStr,
        subjectCode,
        status: newStatus,
      });
      logActivity('attendance_updated', {
        subject: subject?.name || subjectCode,
        subjectCode,
        action: newStatus === null ? 'removed' : 'marked',
        status: newStatus || undefined,
        date: dateStr,
        method: 'calendar'
      });
    } catch (err) {
      console.error('Error syncing attendance:', err);
      if (snapshot?.dailyAttendance) {
        setDailyAttendance(snapshot.dailyAttendance);
      }
    }
  };

  // "Mark all" covers the hours actually timetabled for that weekday. On a day
  // with none it used to fall back to every subject, so one tap on a Sunday
  // added a class to all of them; extra classes are marked one by one instead.
  const markAllForDay = (date, status) => {
    getClassesForDay(date.getDay()).forEach(cls => {
      toggleAttendance(date, cls.attendanceCode, status);
    });
  };

  const formatDateKey = (date) => {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  };

  const officialHoliday = (date) => OFFICIAL_HOLIDAYS[formatDateKey(date)];
  const isHoliday = (date) => Boolean(officialHoliday(date) || holidays[formatDateKey(date)]);

  // Mark / unmark a whole day as a holiday. Independent of attendance - a
  // holiday can be set on any date, including ones already marked.
  const toggleHoliday = async (date) => {
    if (viewOnly) return;
    const dateStr = formatDateKey(date);
    const nextIsHoliday = !holidays[dateStr];

    setHolidays(prev => {
      const updated = { ...prev };
      if (nextIsHoliday) {
        updated[dateStr] = 'Holiday';
      } else {
        delete updated[dateStr];
      }
      return updated;
    });

    try {
      await setHolidayStatus({ date: dateStr, isHoliday: nextIsHoliday });
      logActivity('holiday_updated', {
        date: dateStr,
        action: nextIsHoliday ? 'marked' : 'removed',
        method: 'calendar'
      });
    } catch (err) {
      console.error('Error syncing holiday:', err);
      setHolidays(snapshot?.holidays || {});
    }
  };

  // Get calendar days for current month
  const getCalendarDays = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startPadding = firstDay.getDay();
    const days = [];

    // Previous month padding
    for (let i = 0; i < startPadding; i++) {
      const d = new Date(year, month, -startPadding + i + 1);
      days.push({ date: d, isCurrentMonth: false });
    }

    // Current month
    for (let i = 1; i <= lastDay.getDate(); i++) {
      days.push({ date: new Date(year, month, i), isCurrentMonth: true });
    }

    // Next month padding
    const remaining = 42 - days.length;
    for (let i = 1; i <= remaining; i++) {
      days.push({ date: new Date(year, month + 1, i), isCurrentMonth: false });
    }

    return days;
  };

  // Get attendance status for a day
  const getDayStatus = (date) => {
    const dateStr = formatDateKey(date);
    const dayData = dailyAttendance[dateStr] || {};

    // Get number of classes scheduled for this day
    const scheduledClasses = getClassesForDay(date.getDay());
    const totalHours = scheduledClasses.length;

    if (totalHours === 0) return null;

    // Each hour is looked up by its own code only. Falling back to the
    // subject's base code made a second hour ("PD-2") show as marked the
    // moment the first one ("PD") was.
    const presentHours = [];
    const absentHours = [];

    scheduledClasses.forEach(cls => {
      const status = dayData[cls.attendanceCode];
      if (status === 'present') {
        presentHours.push(cls.attendanceCode);
      } else if (status === 'absent') {
        absentHours.push(cls.attendanceCode);
      }
    });

    return {
      total: totalHours,
      present: presentHours.length,
      absent: absentHours.length,
      presentHours,
      absentHours
    };
  };

  const navigateMonth = (delta) => {
    setCurrentDate(prev => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const isToday = (date) => {
    const today = new Date();
    return date.getDate() === today.getDate() &&
           date.getMonth() === today.getMonth() &&
           date.getFullYear() === today.getFullYear();
  };

  // Dates outside the semester's classes have no real timetable/attendance
  // data, so mark them red the same way weekends are.
  const isOutsideClasses = (date) => noClassesReason(formatDateKey(date)) !== null;

  // A class in the future hasn't happened yet, so it can't be marked present
  // or absent. Compared at midnight so "today" itself is always markable.
  const isFutureDate = (date) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d > today;
  };

  // Single source of truth for "can this date have attendance marked" -
  // covers both the no-classes guard and the future-date guard everywhere
  // (the write itself, the dots, and every mark-attendance control).
  const cannotMarkAttendance = (date) => isOutsideClasses(date) || isFutureDate(date);

  const isWeekend = (date) => {
    const day = date.getDay();
    return day === 0 || day === 6;
  };

  // What the day is on the calendar, for its ribbon and its box: a holiday
  // first, then the academic calendar's dates.
  const holidayNameOn = (date) => officialHoliday(date) || holidays[formatDateKey(date)] || null;
  const noteOn = (date) => {
    const events = eventsOn(formatDateKey(date));
    const holidayName = holidayNameOn(date);
    const text = [holidayName, ...events.map((event) => event.name)].filter(Boolean).join(', ');
    if (!text) return null;
    if (holidayName) return { text, color: RED, label: 'Holiday' };
    if (events.some((event) => IMPORTANT.test(event.name))) return { text, color: AMBER, label: 'Important date' };
    return { text, color: BLUE, label: 'Event' };
  };

  // The sheet for one day: what is on, its classes, and the holiday switch.
  const renderDay = (date) => {
    const dateStr = formatDateKey(date);
    const dayData = dailyAttendance[dateStr] || {};
    const note = noteOn(date);
    const closedReason = noClassesReason(dateStr);
    const markable = !viewOnly && !cannotMarkAttendance(date);
    const scheduled = getClassesForDay(date.getDay());
    // On weekends with no scheduled classes, any subject can be marked as an extra class
    const extraClasses = isWeekend(date) && scheduled.length === 0;
    const dayClasses = extraClasses ? subjects.map((s) => ({ ...s, room: s.room || 'LH-11' })) : scheduled;
    // With no classes on, only list marks made earlier, so they can be removed
    const classes = closedReason || (extraClasses && isFutureDate(date))
      ? dayClasses.filter((cls) => dayData[cls.attendanceCode || cls.code])
      : dayClasses;

    const box = { border: '1px solid var(--border-color)', borderRadius: '10px', background: 'var(--hover-bg)', padding: isMobile ? '8px 9px' : '10px 12px' };
    const smallLabel = { fontSize: isMobile ? '10px' : '11px', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.5px', margin: 0 };
    const allDayButton = (color) => ({ minHeight: isMobile ? '40px' : '38px', padding: '6px', borderRadius: '8px', border: `1px solid ${color}55`, background: `${color}16`, color, fontSize: isMobile ? '11px' : '12px', fontWeight: 700, lineHeight: 1.15, cursor: 'pointer' });
    const markButton = (on, color) => ({ minHeight: '36px', padding: isMobile ? '7px 9px' : '8px 12px', borderRadius: '8px', border: `1px solid ${on ? color : `${color}5c`}`, background: on ? `${color}2e` : 'transparent', color: on ? color : 'var(--text-secondary)', fontSize: isMobile ? '11px' : '12px', fontWeight: on ? 700 : 600, cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 });

    return (
      <div
        onClick={() => setSelectedDate(null)}
        style={{
          position: 'fixed', inset: 'var(--gx-header-h, 0px) 0 0 0',
          background: 'rgba(3, 7, 18, 0.78)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
          display: 'flex', alignItems: isMobile ? 'flex-start' : 'center', justifyContent: 'center',
          zIndex: 20000, boxSizing: 'border-box', overflowY: 'auto',
          // Clear of the header and the bottom bar, which stay on top
          padding: isMobile ? 'max(10px, calc(env(safe-area-inset-top, 0px) + 64px - var(--gx-header-h, 0px))) 8px calc(env(safe-area-inset-bottom, 0px) + 80px)' : '20px',
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${DAYS[date.getDay()]} ${date.getDate()} ${MONTH_NAMES[date.getMonth()]}`}
          onClick={(e) => e.stopPropagation()}
          style={{
            background: 'var(--card-bg)', borderRadius: isMobile ? '16px' : '20px', border: '1px solid var(--border-color)',
            width: '100%', maxWidth: isMobile ? '100%' : '460px', height: isMobile ? '100%' : 'auto', maxHeight: isMobile ? '100%' : '100%',
            boxSizing: 'border-box', overflow: 'hidden', boxShadow: '0 24px 80px rgba(0, 0, 0, 0.38)', display: 'flex', flexDirection: 'column',
          }}
        >
          <div style={{ padding: isMobile ? '10px 12px' : '14px 20px', borderBottom: '1px solid var(--border-color)', background: 'linear-gradient(180deg, rgba(56, 189, 248, 0.10) 0%, rgba(15, 23, 42, 0) 100%)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexShrink: 0 }}>
            <div style={{ minWidth: 0 }}>
              <h3 style={{ fontSize: isMobile ? '17px' : '20px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 2px 0', lineHeight: 1.1 }}>
                {DAYS[date.getDay()]}
              </h3>
              <p style={{ fontSize: isMobile ? '12px' : '13px', color: 'var(--text-secondary)', margin: 0 }}>
                {date.getDate()} {MONTH_NAMES[date.getMonth()]} {date.getFullYear()}
              </p>
            </div>
            <button type="button" aria-label="Close" onClick={() => setSelectedDate(null)} style={{ width: '36px', height: '36px', padding: 0, border: '1px solid var(--border-color)', background: 'var(--hover-bg)', borderRadius: '10px', cursor: 'pointer', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <div style={{ padding: isMobile ? '8px 10px 10px' : '12px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: isMobile ? '7px' : '9px', flex: 1, minHeight: 0 }}>
            {note && (
              <div style={{ padding: isMobile ? '11px' : '14px', borderRadius: '12px', background: `${note.color}26`, border: `1px solid ${note.color}`, flexShrink: 0 }}>
                <p style={{ ...smallLabel, fontSize: '11px', color: note.color, marginBottom: note.text === note.label ? 0 : '6px' }}>{note.label}</p>
                {note.text !== note.label && (
                  <p style={{ fontSize: isMobile ? '12px' : '13px', color: 'var(--text-primary)', margin: 0, lineHeight: 1.5 }}>{note.text}</p>
                )}
              </div>
            )}

            {(closedReason || classes.length === 0) && (
              <div style={{ ...box, textAlign: 'center', padding: isMobile ? '14px 12px' : '20px 16px', color: 'var(--text-secondary)', borderRadius: '12px', fontSize: isMobile ? '12px' : '13px', flexShrink: 0 }}>
                {closedReason || 'No classes scheduled for this day'}
              </div>
            )}

            {classes.length > 0 && (
              <div style={{ ...box, display: 'flex', flexDirection: 'column', gap: isMobile ? '6px' : '8px', flexShrink: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                  <p style={smallLabel}>{extraClasses ? 'Extra class on this day' : isFutureDate(date) ? 'Classes on this day' : 'Attendance for this day'}</p>
                  {!extraClasses && <span style={{ fontSize: isMobile ? '10px' : '11px', color: 'var(--text-tertiary)' }}>{classes.length} {classes.length === 1 ? 'class' : 'classes'}</span>}
                </div>

                {markable && !extraClasses && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: isMobile ? '6px' : '8px' }}>
                    <button type="button" onClick={() => markAllForDay(date, 'present')} style={allDayButton(GREEN)}>Present all day</button>
                    <button type="button" onClick={() => markAllForDay(date, 'absent')} style={allDayButton(RED)}>Absent all day</button>
                  </div>
                )}

                {classes.map((cls, idx) => {
                  // A lab and a lecture of one subject have their own codes, so each hour is marked on its own
                  const attendanceCode = cls.attendanceCode || cls.code;
                  const status = dayData[attendanceCode];
                  const subjectIndex = subjects.findIndex((s) => s.code === cls.code);
                  const statusColor = status === 'absent' ? RED : status === 'present' ? GREEN : null;
                  const details = [cls.code, cls.room, TIME_SLOTS[cls.slotIndex]].filter(Boolean).join(' • ');
                  return (
                    <div key={`${cls.code}-${cls.slotIndex}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '6px' : '10px', padding: isMobile ? '7px 8px' : '8px 10px', background: statusColor ? `${statusColor}12` : 'var(--card-bg)', borderRadius: '9px', border: '1px solid var(--border-color)', borderLeft: `3px solid ${statusColor || getSubjectColor(subjectIndex >= 0 ? subjectIndex : 0)}` }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <h4 title={cls.name} style={{ fontSize: isMobile ? '12px' : '13px', fontWeight: 700, color: 'var(--text-primary)', margin: '0 0 2px 0', lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {cls.name}
                          {cls.isLab && <span style={{ fontSize: isMobile ? '10px' : '11px', color: 'var(--text-secondary)', marginLeft: '6px', fontStyle: 'italic' }}>(Lab)</span>}
                        </h4>
                        <p title={details} style={{ fontSize: isMobile ? '10px' : '11px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{details}</p>
                      </div>
                      {!viewOnly && (markable || status) && (
                        <>
                          {(markable || status === 'present') && (
                            <button type="button" aria-pressed={status === 'present'} onClick={() => toggleAttendance(date, attendanceCode, status === 'present' ? null : 'present')} style={markButton(status === 'present', GREEN)}>
                              Present
                            </button>
                          )}
                          {(markable || status === 'absent') && (
                            <button type="button" aria-pressed={status === 'absent'} onClick={() => toggleAttendance(date, attendanceCode, status === 'absent' ? null : 'absent')} style={markButton(status === 'absent', RED)}>
                              {status === 'absent' ? 'Missed' : 'Miss'}
                            </button>
                          )}
                        </>
                      )}
                      {viewOnly && (
                        <span style={{ color: statusColor || 'var(--text-secondary)', fontWeight: 600, fontSize: isMobile ? '11px' : '12px', flexShrink: 0 }}>
                          {status === 'present' ? 'Present' : status === 'absent' ? 'Missed' : 'Unmarked'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!viewOnly && !officialHoliday(date) && (!closedReason || isHoliday(date)) && (
              <button
                type="button"
                onClick={() => toggleHoliday(date)}
                style={{ ...box, minHeight: '42px', color: isHoliday(date) ? RED : 'var(--text-primary)', borderColor: isHoliday(date) ? RED : 'var(--border-color)', fontWeight: 600, fontSize: isMobile ? '12px' : '13px', cursor: 'pointer', flexShrink: 0 }}
              >
                {isHoliday(date) ? 'Remove Holiday' : 'Mark as Holiday'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  // The same box GradeX's own calendar gets: it fills the window and grows
  // past it on a short phone, where the page scrolls.
  const screenHeight = isMobile
    ? 'var(--bitm-screen-height, calc(100dvh - 62px - env(safe-area-inset-top, 0px) - var(--gx-mobile-nav-clearance, 86px)))'
    : 'var(--bitm-screen-height, calc(100vh - 68px))';
  const pageStyle = {
    width: '100%',
    maxWidth: isMobile ? undefined : 'var(--gxd-col, 1280px)',
    margin: '0 auto',
    minHeight: isMobile ? screenHeight : '600px',
    height: isMobile ? undefined : screenHeight,
    boxSizing: 'border-box',
    display: 'flex',
    flexDirection: 'column',
  };

  if (!snapshot) return <CalendarSkeleton pageStyle={pageStyle} isMobile={isMobile} />;

  return (
    <div style={pageStyle}>
      {/* Month Navigation */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: isMobile ? '4px' : '6px', background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '4px', padding: isMobile ? '4px 8px' : '6px 10px', flexShrink: 0 }}>
        <button type="button" aria-label="Previous month" onClick={() => navigateMonth(-1)} style={navButton}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        <h2 style={{ fontSize: isMobile ? '12px' : '14px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
          {MONTH_NAMES[currentDate.getMonth()]} {currentDate.getFullYear()}
        </h2>
        <button type="button" aria-label="Next month" onClick={() => navigateMonth(1)} style={navButton}>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>

      <SemesterDates todayKey={formatDateKey(new Date())} isMobile={isMobile} />

      {/* Calendar Grid */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '4px', overflow: 'hidden', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
          {DAY_NAMES.map((day, idx) => (
            <div key={day} style={{ padding: isMobile ? '4px 2px' : '6px 3px', textAlign: 'center', fontSize: isMobile ? '9px' : '11px', fontWeight: 600, color: (idx === 0 || idx === 6) ? RED : 'var(--text-secondary)', textTransform: 'uppercase' }}>
              {day}
            </div>
          ))}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gridAutoRows: 'minmax(min-content, 1fr)', flex: 1, minHeight: 0 }}>
          {getCalendarDays().map(({ date, isCurrentMonth }, idx) => {
            const { total = 0, present = 0, absent = 0 } = getDayStatus(date) || {};
            const attendanceColor = total === 0
              ? null
              : absent === total ? RED : absent > 0 ? AMBER : present === total ? GREEN : null;
            // A day only part marked has no bar yet, so its present classes show as dots.
            const dots = absent > 0 ? { count: absent, color: RED, word: 'missed' } : { count: attendanceColor ? 0 : present, color: GREEN, word: 'present' };
            const today = isToday(date);
            const weekend = isWeekend(date);
            const holidayName = holidayNameOn(date);
            const dayOff = weekend || Boolean(holidayName) || isOutsideClasses(date);
            const note = noteOn(date);

            return (
              <div
                key={idx}
                onClick={() => isCurrentMonth && setSelectedDate(date)}
                style={{
                  padding: isMobile ? '4px 2px' : '6px 4px',
                  borderRight: (idx + 1) % 7 !== 0 ? '1px solid var(--border-color)' : 'none',
                  borderBottom: idx < 35 ? '1px solid var(--border-color)' : 'none',
                  background: dayOff ? 'rgba(248, 113, 113, 0.15)' : today ? 'rgba(74, 222, 128, 0.15)' : 'transparent',
                  opacity: isCurrentMonth ? 1 : 0.3,
                  cursor: isCurrentMonth ? 'pointer' : 'default',
                  transition: 'background 0.2s',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  minHeight: isMobile ? '60px' : '80px',
                  boxSizing: 'border-box',
                  overflow: 'hidden',
                  boxShadow: attendanceColor ? `inset 0 -3px 0 ${attendanceColor}` : 'none',
                }}
              >
                {today && (
                  <div style={{ position: 'absolute', width: isMobile ? '28px' : '36px', height: isMobile ? '6px' : '7px', borderRadius: '4px', background: GREEN, bottom: isMobile ? '6px' : '8px', left: '50%', transform: 'translateX(-50%)', zIndex: 2 }} />
                )}

                <div style={{ fontSize: isMobile ? '14px' : '16px', fontWeight: today ? 700 : 500, color: weekend ? RED : 'var(--text-primary)', marginTop: isMobile ? '4px' : '6px', marginBottom: isMobile ? '2px' : '3px', flexShrink: 0, textAlign: 'center', width: '100%' }}>
                  {date.getDate()}
                </div>

                {dots.count > 0 && (
                  <div
                    title={`${dots.count} ${dots.word}`}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: isMobile ? '2px' : '3px', minHeight: isMobile ? '5px' : '6px', marginTop: isMobile ? '5px' : '7px', marginBottom: isMobile ? '1px' : '2px' }}
                  >
                    {Array.from({ length: Math.min(dots.count, 6) }).map((_, dot) => (
                      <span key={dot} style={{ width: isMobile ? '4px' : '5px', height: isMobile ? '4px' : '5px', borderRadius: '50%', background: dots.color }} />
                    ))}
                    {dots.count > 6 && (
                      <span style={{ color: dots.color, fontSize: isMobile ? '7px' : '8px', fontWeight: 700, lineHeight: 1 }}>+{dots.count - 6}</span>
                    )}
                  </div>
                )}

                {/* A ribbon on the phone, the words themselves on a computer */}
                {note && (isMobile ? (
                  <div title={note.text} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '3px', background: note.color, opacity: 0.9, zIndex: 2 }} />
                ) : (
                  <div title={note.text} style={{ fontSize: '10px', fontWeight: 500, color: note.color === BLUE ? 'var(--text-secondary)' : note.color, textAlign: 'center', lineHeight: 1.2, width: '100%', padding: '0 2px', marginTop: '4px', overflowWrap: 'break-word', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', flexShrink: 0 }}>
                    {note.text}
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {selectedDate && renderDay(selectedDate)}
    </div>
  );
}

const navButton = { padding: '4px 6px', border: '1px solid var(--border-color)', background: 'transparent', borderRadius: '4px', cursor: 'pointer', color: 'var(--text-primary)', display: 'flex', alignItems: 'center' };

/** The month's shape, pulsing, until the student's data arrives. */
function CalendarSkeleton({ pageStyle, isMobile }) {
  const bone = { background: 'var(--hover-bg)', borderRadius: '4px' };
  const gap = isMobile ? '4px' : '6px';
  return (
    <div style={pageStyle} aria-busy="true" aria-label="Calendar">
      <style>{`
        @keyframes bitmCalendarPulse { 50% { opacity: 0.4; } }
        .bitm-calendar-bones { animation: bitmCalendarPulse 1.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .bitm-calendar-bones { animation: none; } }
      `}</style>
      <div className="bitm-calendar-bones" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap }}>
        <div style={{ ...bone, height: isMobile ? '32px' : '38px' }} />
        <div style={{ ...bone, height: isMobile ? '36px' : '38px' }} />
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gridTemplateRows: `20px repeat(6, minmax(${isMobile ? 60 : 80}px, 1fr))`, gap: '2px' }}>
          {Array.from({ length: 49 }).map((_, idx) => <div key={idx} style={bone} />)}
        </div>
      </div>
    </div>
  );
}

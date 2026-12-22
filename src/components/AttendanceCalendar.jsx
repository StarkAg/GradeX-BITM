import React, { useState, useEffect } from 'react';
import { useAcademicSnapshot, useSetDailyAttendanceStatus, useSetHoliday } from '../lib/academic-data';
import { DEFAULT_TIMETABLE, getSubjectColor } from '../lib/subjects';
import { buildDayClasses } from '../lib/attendance-codes';
import { logActivity } from '../lib/activity-log';
import { isViewOnlyMode } from '../lib/view-only';
import { OFFICIAL_HOLIDAYS } from '../lib/official-holidays';
import { eventsOn, noClassesReason } from '../lib/semester-dates';
import SemesterDates, { EVENT_COLOR } from './SemesterDates';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Holidays are drawn as a diagonal strike across the whole day card, in amber
// so they stay distinct from the red weekend / pre-session tint.
const HOLIDAY_COLOR = '#f59e0b';
const HOLIDAY_STRIKE = `linear-gradient(to top right, transparent calc(50% - 1px), ${HOLIDAY_COLOR} calc(50% - 1px), ${HOLIDAY_COLOR} calc(50% + 1px), transparent calc(50% + 1px))`;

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
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);
  const [hoveredDate, setHoveredDate] = useState(null);
  const [viewOnly, setViewOnly] = useState(false);

  useEffect(() => {
    setViewOnly(isViewOnlyMode());
  }, []);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 768);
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

  // Disable scroll on this page
  // Lock scroll on Calendar page (mobile and desktop)
  useEffect(() => {
    const originalBodyOverflow = document.body.style.overflow;
    const originalBodyHeight = document.body.style.height;
    const originalBodyPosition = document.body.style.position;
    const originalBodyWidth = document.body.style.width;
    const originalHtmlOverflow = document.documentElement.style.overflow;
    const originalHtmlHeight = document.documentElement.style.height;
    
    document.body.style.overflow = 'hidden';
    document.body.style.height = isMobile ? '100dvh' : '100vh';
    document.body.style.position = 'fixed';
    document.body.style.width = '100%';
    document.documentElement.style.overflow = 'hidden';
    document.documentElement.style.height = isMobile ? '100dvh' : '100vh';
    
    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.body.style.height = originalBodyHeight;
      document.body.style.position = originalBodyPosition;
      document.body.style.width = originalBodyWidth;
      document.documentElement.style.overflow = originalHtmlOverflow;
      document.documentElement.style.height = originalHtmlHeight;
    };
  }, [isMobile]);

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

  if (!snapshot) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '300px' }}>
        <div style={{ width: '40px', height: '40px', border: '3px solid var(--border-color)', borderTopColor: 'var(--text-primary)', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
        <style>{`
          @keyframes spin { 
            to { transform: rotate(360deg); } 
          }
          @keyframes fadeInScale {
            from {
              opacity: 0;
              transform: scale(0.95);
            }
            to {
              opacity: 1;
              transform: scale(1);
            }
          }
        `}</style>
      </div>
    );
  }

  return (
    <div style={{ 
      width: '100%', 
      margin: '0 auto', 
      height: isMobile ? 'calc(100dvh - 50px - 70px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))' : 'calc(100vh - 55px)',
      paddingBottom: isMobile ? `calc(20px + env(safe-area-inset-bottom, 0px))` : '20px',
      overflow: 'hidden', 
      display: 'flex', 
      flexDirection: 'column' 
    }}>

        {/* Month Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: isMobile ? '4px' : '6px', background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '6px', padding: isMobile ? '4px 8px' : '6px 10px', flexShrink: 0 }}>
          <button onClick={() => navigateMonth(-1)} style={{ padding: '4px 6px', border: '1px solid var(--border-color)', background: 'transparent', borderRadius: '4px', cursor: 'pointer', color: 'var(--text-primary)', display: 'flex', alignItems: 'center' }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <h2 style={{ fontSize: isMobile ? '12px' : '14px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
            {MONTH_NAMES[currentDate.getMonth()]} {currentDate.getFullYear()}
          </h2>
          <button onClick={() => navigateMonth(1)} style={{ padding: '4px 6px', border: '1px solid var(--border-color)', background: 'transparent', borderRadius: '4px', cursor: 'pointer', color: 'var(--text-primary)', display: 'flex', alignItems: 'center' }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>

        <SemesterDates todayKey={formatDateKey(new Date())} isMobile={isMobile} />

      {/* Calendar Grid */}
      <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-color)', borderRadius: '12px', overflow: 'hidden', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, padding: isMobile ? '0' : '0 12px 16px 12px' }}>
        {/* Day Headers */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', borderBottom: '1px solid var(--border-color)', flexShrink: 0 }}>
          {DAY_NAMES.map((day, idx) => (
            <div key={day} style={{ padding: isMobile ? '4px 2px' : '6px 3px', textAlign: 'center', fontSize: isMobile ? '9px' : '11px', fontWeight: 600, color: (idx === 0 || idx === 6) ? '#f87171' : 'var(--text-secondary)', textTransform: 'uppercase' }}>
              {day}
            </div>
          ))}
        </div>

        {/* Calendar Days */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', flex: 1, minHeight: 0 }}>
          {getCalendarDays().map(({ date, isCurrentMonth }, idx) => {
            const dayStatus = getDayStatus(date);
            const today = isToday(date);
            const weekend = isWeekend(date);
            const outsideClasses = isOutsideClasses(date); // red styling only - future dates aren't red, just unmarkable
            const cannotMark = cannotMarkAttendance(date);
            const dayClasses = getClassesForDay(date.getDay());
            const hasClasses = dayClasses.length > 0;
            const holiday = isHoliday(date);
            const events = eventsOn(formatDateKey(date));
            const cellBackground = today
              ? (weekend ? 'rgba(74, 222, 128, 0.2)' : 'rgba(74, 222, 128, 0.15)')
              : holiday
                ? 'rgba(245, 158, 11, 0.12)'
                : ((weekend || outsideClasses) ? 'rgba(248, 113, 113, 0.08)' : 'transparent');

            return (
              <div
                key={idx}
                onClick={() => isCurrentMonth && setSelectedDate(date)}
                onMouseEnter={() => !isMobile && isCurrentMonth && setHoveredDate(date)}
                onMouseLeave={() => !isMobile && setHoveredDate(null)}
                style={{
                  padding: isMobile ? '4px 2px' : '8px 6px',
                  borderRight: (idx + 1) % 7 !== 0 ? '1px solid var(--border-color)' : 'none',
                  borderBottom: idx < 35 ? '1px solid var(--border-color)' : 'none',
                  background: cellBackground,
                  opacity: isCurrentMonth ? 1 : 0.3,
                  cursor: isCurrentMonth ? 'pointer' : 'default',
                  transition: 'background 0.2s',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: isMobile ? '35px' : '50px',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                <div style={{ fontSize: isMobile ? '10px' : '20px', fontWeight: today ? 700 : 500, color: (weekend || outsideClasses) ? '#f87171' : 'var(--text-primary)', marginBottom: isMobile ? '1px' : '2px' }}>
                  {date.getDate()}
                </div>
                
                {dayStatus && dayStatus.total > 0 && (!outsideClasses || dayStatus.present + dayStatus.absent > 0) && (
                  <div style={{ display: 'flex', gap: isMobile ? '2px' : '3px', flexWrap: 'wrap', justifyContent: 'center', maxWidth: '100%' }}>
                    {/* Show green dots for present hours */}
                    {Array.from({ length: dayStatus.present }).map((_, idx) => (
                      <span 
                        key={`present-${idx}`}
                        style={{ 
                          width: isMobile ? '4px' : '10px', 
                          height: isMobile ? '4px' : '10px', 
                          borderRadius: '50%', 
                          background: '#4ade80',
                          flexShrink: 0
                        }} 
                        title={`${dayStatus.present} present`} 
                      />
                    ))}
                    {/* Show red dots for absent hours */}
                    {Array.from({ length: dayStatus.absent }).map((_, idx) => (
                      <span 
                        key={`absent-${idx}`}
                        style={{ 
                          width: isMobile ? '4px' : '10px', 
                          height: isMobile ? '4px' : '10px', 
                          borderRadius: '50%', 
                          background: '#f87171',
                          flexShrink: 0
                        }} 
                        title={`${dayStatus.absent} absent`} 
                      />
                    ))}
                    {/* Show gray dots for unmarked hours */}
                    {Array.from({ length: dayStatus.total - dayStatus.present - dayStatus.absent }).map((_, idx) => (
                      <span 
                        key={`unmarked-${idx}`}
                        style={{ 
                          width: isMobile ? '4px' : '10px', 
                          height: isMobile ? '4px' : '10px', 
                          borderRadius: '50%', 
                          background: 'rgba(128, 128, 128, 0.3)',
                          flexShrink: 0
                        }} 
                        title={`Unmarked`} 
                      />
                    ))}
                  </div>
                )}

                {/* Academic calendar date - blue bar along the bottom */}
                {events.length > 0 && (
                  <div
                    title={events.map((event) => event.name).join(', ')}
                    style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: isMobile ? '3px' : '4px', background: EVENT_COLOR }}
                  />
                )}

                {/* Holiday - diagonal strike across the whole card */}
                {holiday && (
                  <div
                    title={officialHoliday(date) || holidays[formatDateKey(date)] || 'Holiday'}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      background: HOLIDAY_STRIKE,
                      pointerEvents: 'none',
                      zIndex: 5
                    }}
                  />
                )}

                {/* Hover Icons - Enhanced Glass Overlay (Desktop only) */}
                {!isMobile && isCurrentMonth && hoveredDate && hoveredDate.getTime() === date.getTime() && (
                  <div 
                    style={{ 
                      position: 'absolute', 
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      display: 'flex', 
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      padding: '4px',
                      background: 'rgba(0, 0, 0, 0.55)',
                      backdropFilter: 'blur(12px) saturate(180%)',
                      WebkitBackdropFilter: 'blur(12px) saturate(180%)',
                      borderRadius: '0',
                      zIndex: 10,
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.1), 0 8px 32px rgba(0, 0, 0, 0.3)',
                      animation: 'fadeInScale 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                      boxSizing: 'border-box',
                      width: '100%',
                      height: '100%'
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!viewOnly && !cannotMark && hasClasses && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          markAllForDay(date, 'present');
                        }}
                        style={{
                          padding: '8px 6px',
                          border: '2px solid rgba(74, 222, 128, 0.6)',
                          background: 'rgba(74, 222, 128, 0.15)',
                          color: '#4ade80',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px',
                          borderRadius: '8px',
                          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                          backdropFilter: 'blur(8px)',
                          WebkitBackdropFilter: 'blur(8px)',
                          boxShadow: '0 2px 8px rgba(74, 222, 128, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
                          flex: 1,
                          minWidth: 0,
                          fontWeight: 500,
                          fontSize: '9px',
                          letterSpacing: '0.3px'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = '#4ade80';
                          e.currentTarget.style.color = '#000';
                          e.currentTarget.style.transform = 'scale(1.05)';
                          e.currentTarget.style.borderColor = '#4ade80';
                          e.currentTarget.style.boxShadow = '0 4px 12px rgba(74, 222, 128, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.2)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'rgba(74, 222, 128, 0.15)';
                          e.currentTarget.style.color = '#4ade80';
                          e.currentTarget.style.transform = 'scale(1)';
                          e.currentTarget.style.borderColor = 'rgba(74, 222, 128, 0.6)';
                          e.currentTarget.style.boxShadow = '0 2px 8px rgba(74, 222, 128, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.1)';
                        }}
                        title="Mark All Present"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 6L9 17l-5-5"/>
                        </svg>
                        <span style={{ fontSize: '8px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>All</span>
                      </button>
                    )}
                    {!viewOnly && !cannotMark && hasClasses && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          markAllForDay(date, 'absent');
                        }}
                        style={{
                          padding: '8px 6px',
                          border: '2px solid rgba(248, 113, 113, 0.6)',
                          background: 'rgba(248, 113, 113, 0.15)',
                          color: '#f87171',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px',
                          borderRadius: '8px',
                          transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                          backdropFilter: 'blur(8px)',
                          WebkitBackdropFilter: 'blur(8px)',
                          boxShadow: '0 2px 8px rgba(248, 113, 113, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
                          flex: 1,
                          minWidth: 0,
                          fontWeight: 500,
                          fontSize: '9px',
                          letterSpacing: '0.3px'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = '#f87171';
                          e.currentTarget.style.color = '#000';
                          e.currentTarget.style.transform = 'scale(1.05)';
                          e.currentTarget.style.borderColor = '#f87171';
                          e.currentTarget.style.boxShadow = '0 4px 12px rgba(248, 113, 113, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.2)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'rgba(248, 113, 113, 0.15)';
                          e.currentTarget.style.color = '#f87171';
                          e.currentTarget.style.transform = 'scale(1)';
                          e.currentTarget.style.borderColor = 'rgba(248, 113, 113, 0.6)';
                          e.currentTarget.style.boxShadow = '0 2px 8px rgba(248, 113, 113, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.1)';
                        }}
                        title="Mark All Absent"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18"/>
                          <line x1="6" y1="6" x2="18" y2="18"/>
                        </svg>
                        <span style={{ fontSize: '8px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>All</span>
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDate(date);
                      }}
                      style={{
                        padding: '8px 6px',
                        border: '2px solid rgba(147, 197, 253, 0.6)',
                        background: 'rgba(147, 197, 253, 0.15)',
                        color: '#93c5fd',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '4px',
                        borderRadius: '8px',
                        transition: 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                        backdropFilter: 'blur(8px)',
                        WebkitBackdropFilter: 'blur(8px)',
                        boxShadow: '0 2px 8px rgba(147, 197, 253, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
                        flex: 1,
                        minWidth: 0,
                        fontWeight: 500,
                        fontSize: '9px',
                        letterSpacing: '0.3px'
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = '#93c5fd';
                        e.currentTarget.style.color = '#000';
                        e.currentTarget.style.transform = 'scale(1.05)';
                        e.currentTarget.style.borderColor = '#93c5fd';
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(147, 197, 253, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.2)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'rgba(147, 197, 253, 0.15)';
                        e.currentTarget.style.color = '#93c5fd';
                        e.currentTarget.style.transform = 'scale(1)';
                        e.currentTarget.style.borderColor = 'rgba(147, 197, 253, 0.6)';
                        e.currentTarget.style.boxShadow = '0 2px 8px rgba(147, 197, 253, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.1)';
                      }}
                      title="Edit Attendance"
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                      </svg>
                      <span style={{ fontSize: '8px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.3px' }}>Edit</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>


      {/* Day Detail Modal */}
      {selectedDate && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0, 0, 0, 0.9)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 10000, padding: '20px'
          }}
          onClick={() => setSelectedDate(null)}
        >
          <div
            style={{
              background: 'var(--card-bg)', borderRadius: '16px',
              border: '1px solid var(--border-color)', width: '100%',
              maxWidth: '400px', maxHeight: '80vh', overflow: 'hidden'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ padding: '20px', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <div>
                  <h3 style={{ fontSize: '18px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 4px 0' }}>
                    {DAYS[selectedDate.getDay()]}
                  </h3>
                  <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
                    {selectedDate.getDate()} {MONTH_NAMES[selectedDate.getMonth()]} {selectedDate.getFullYear()}
                  </p>
                  {isHoliday(selectedDate) && (
                    <span style={{ display: 'inline-block', marginTop: '6px', padding: '3px 8px', borderRadius: '999px', background: 'rgba(245, 158, 11, 0.15)', border: `1px solid ${HOLIDAY_COLOR}`, color: HOLIDAY_COLOR, fontSize: '10px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      {officialHoliday(selectedDate) || 'Holiday'}
                    </span>
                  )}
                  {eventsOn(formatDateKey(selectedDate)).map((event) => (
                    <p key={event.name} style={{ margin: '6px 0 0 0', paddingLeft: '8px', borderLeft: `3px solid ${EVENT_COLOR}`, fontSize: '13px', color: 'var(--text-primary)' }}>
                      {event.name}
                    </p>
                  ))}
                </div>
                <button onClick={() => setSelectedDate(null)} style={{ padding: '8px', border: '1px solid var(--border-color)', background: 'transparent', borderRadius: '8px', cursor: 'pointer', color: 'var(--text-secondary)', display: 'flex' }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
              </div>
              {/* Full Day Buttons */}
              {!viewOnly && isOutsideClasses(selectedDate) && (
                <div style={{ padding: '8px 12px', background: 'rgba(248, 113, 113, 0.1)', borderRadius: '8px', fontSize: '12px', color: '#f87171' }}>
                  {noClassesReason(formatDateKey(selectedDate))} Attendance can't be added here.
                </div>
              )}
              {!viewOnly && !isOutsideClasses(selectedDate) && isFutureDate(selectedDate) && (
                <div style={{ padding: '8px 12px', background: 'var(--hover-bg)', borderRadius: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                  This class hasn't happened yet - attendance can be marked once it's over.
                </div>
              )}
              {!viewOnly && !cannotMarkAttendance(selectedDate) && getClassesForDay(selectedDate.getDay()).length > 0 && (
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    onClick={() => {
                      markAllForDay(selectedDate, 'present');
                    }}
                    style={{ flex: 1, padding: isMobile ? '8px' : '10px', borderRadius: '8px', cursor: 'pointer', background: 'rgba(74, 222, 128, 0.15)', color: '#4ade80', fontWeight: 600, fontSize: isMobile ? '11px' : '13px', border: '1px solid #4ade80', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                  >
                    ✓ {isMobile ? 'All Present' : 'Mark All Present'}
                  </button>
                  <button
                    onClick={() => {
                      markAllForDay(selectedDate, 'absent');
                    }}
                    style={{ flex: 1, padding: isMobile ? '8px' : '10px', borderRadius: '8px', cursor: 'pointer', background: 'rgba(248, 113, 113, 0.15)', color: '#f87171', fontWeight: 600, fontSize: isMobile ? '11px' : '13px', border: '1px solid #f87171', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
                  >
                    ✗ {isMobile ? 'All Absent' : 'Mark All Absent'}
                  </button>
                </div>
              )}
              {!viewOnly && !officialHoliday(selectedDate) && (!isOutsideClasses(selectedDate) || isHoliday(selectedDate)) && (
                <button
                  onClick={() => toggleHoliday(selectedDate)}
                  style={{
                    width: '100%',
                    marginTop: '10px',
                    padding: isMobile ? '8px' : '10px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    background: isHoliday(selectedDate) ? HOLIDAY_COLOR : 'rgba(245, 158, 11, 0.15)',
                    color: isHoliday(selectedDate) ? '#000' : HOLIDAY_COLOR,
                    fontWeight: 600,
                    fontSize: isMobile ? '11px' : '13px',
                    border: `1px solid ${HOLIDAY_COLOR}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px'
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                    <line x1="16" y1="2" x2="16" y2="6"/>
                    <line x1="8" y1="2" x2="8" y2="6"/>
                    <line x1="4" y1="21" x2="20" y2="5"/>
                  </svg>
                  {isHoliday(selectedDate) ? 'Remove Holiday' : 'Mark as Holiday'}
                </button>
              )}
            </div>

            {/* Classes List */}
            <div style={{ padding: '16px', overflowY: 'auto', maxHeight: 'calc(80vh - 100px)' }}>
              {(() => {
                const scheduledClasses = getClassesForDay(selectedDate.getDay());
                const dateStr = formatDateKey(selectedDate);
                const dayData = dailyAttendance[dateStr] || {};
                const isWeekendDay = selectedDate.getDay() === 0 || selectedDate.getDay() === 6;
                
                // On weekends with no scheduled classes, show all subjects for extra class marking
                const dayClasses = scheduledClasses.length > 0 ? scheduledClasses : 
                  (isWeekendDay ? subjects.map(s => ({ ...s, room: s.room || 'LH-11' })) : []);
                // With no classes on, only list marks made earlier, so they can be removed
                const classes = isOutsideClasses(selectedDate)
                  ? dayClasses.filter((cls) => dayData[cls.attendanceCode || cls.code])
                  : dayClasses;

                if (classes.length === 0) {
                  return (
                    <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)' }}>
                      No classes scheduled for this day
                    </div>
                  );
                }
                
                const showExtraClassNote = isWeekendDay && !isOutsideClasses(selectedDate) && scheduledClasses.length === 0;

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {showExtraClassNote && (
                      <div style={{ padding: '10px 12px', background: 'rgba(248, 113, 113, 0.1)', borderRadius: '8px', fontSize: '12px', color: '#f87171', marginBottom: '4px' }}>
                        Extra class? Mark attendance for any subject below.
                      </div>
                    )}
                    {classes.map((cls, idx) => {
                      // Use attendanceCode (different for lab vs normal) for separate tracking
                      const attendanceCode = cls.attendanceCode || cls.code;
                      const status = dayData[attendanceCode];
                      const subjectIndex = subjects.findIndex(s => s.code === cls.code);
                      return (
                        <div key={`${cls.code}-${cls.slotIndex}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: 'var(--hover-bg)', borderRadius: '10px', borderLeft: `4px solid ${getSubjectColor(subjectIndex >= 0 ? subjectIndex : 0)}` }}>
                          <div style={{ flex: 1 }}>
                            <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 2px 0' }}>
                              {cls.name}
                              {cls.isLab && <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginLeft: '6px', fontStyle: 'italic' }}>(Lab)</span>}
                            </h4>
                            <p style={{ fontSize: '11px', color: 'var(--text-secondary)', margin: 0 }}>{cls.code} • {cls.room}</p>
                          </div>
                          {!viewOnly && (!cannotMarkAttendance(selectedDate) || status) && (
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button
                                onClick={() => {
                                  const newStatus = status === 'present' ? null : 'present';
                                  // Use attendanceCode - lab and normal are tracked separately (2 different hours)
                                  toggleAttendance(selectedDate, attendanceCode, newStatus);
                                }}
                                style={{
                                  padding: '8px 16px', borderRadius: '6px', cursor: 'pointer',
                                  background: status === 'present' ? '#4ade80' : 'var(--card-bg)',
                                  color: status === 'present' ? '#000' : 'var(--text-secondary)',
                                  fontWeight: 600, fontSize: '12px',
                                  border: status === 'present' ? 'none' : '1px solid var(--border-color)'
                                }}
                              >
                                ✓
                              </button>
                              <button
                                onClick={() => {
                                  const newStatus = status === 'absent' ? null : 'absent';
                                  // Use attendanceCode - lab and normal are tracked separately (2 different hours)
                                  toggleAttendance(selectedDate, attendanceCode, newStatus);
                                }}
                                style={{
                                  padding: '8px 16px', borderRadius: '6px', cursor: 'pointer',
                                  background: status === 'absent' ? '#f87171' : 'var(--card-bg)',
                                  color: status === 'absent' ? '#000' : 'var(--text-secondary)',
                                  fontWeight: 600, fontSize: '12px',
                                  border: status === 'absent' ? 'none' : '1px solid var(--border-color)'
                                }}
                              >
                                ✗
                              </button>
                            </div>
                          )}
                          {viewOnly && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 16px' }}>
                              {status === 'present' && (
                                <span style={{ color: '#4ade80', fontWeight: 600, fontSize: '12px' }}>✓ Present</span>
                              )}
                              {status === 'absent' && (
                                <span style={{ color: '#f87171', fontWeight: 600, fontSize: '12px' }}>✗ Absent</span>
                              )}
                              {!status && (
                                <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>Unmarked</span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

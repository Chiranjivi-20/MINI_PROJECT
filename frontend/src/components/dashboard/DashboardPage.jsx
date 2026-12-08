// Renders the dashboard, member directory, profile tools, rewards, and community.
import { useEffect, useMemo, useState } from 'react';
import ThemeToggle from '../ThemeToggle';
import LiveKitCallPanel from './LiveKitCallPanel';
import './DashboardPage.css';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'matches', label: 'Matches', icon: 'users' },
  { id: 'chat', label: 'Chat', icon: 'chat' },
  { id: 'meetings', label: 'Meetings', icon: 'calendar' },
  { id: 'progress', label: 'Progress', icon: 'chart' },
  { id: 'community', label: 'Community', icon: 'globe' },
];

const ACCOUNT_MENU = [
  { id: 'profile', label: 'Profile', icon: 'person' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
  { id: 'rewards', label: 'Rewards', icon: 'star' },
  { id: 'saved', label: 'BookMark', icon: 'bookmark' },
  { id: 'help', label: 'Help Center', icon: 'help' },
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const SKILL_FILTER_OPTIONS = [
  'JavaScript', 'Python', 'Java', 'C++', 'C#', 'TypeScript', 'HTML', 'CSS', 'React', 'Node.js',
  'SQL', 'Data Analysis', 'Machine Learning', 'Artificial Intelligence', 'Graphic Design', 'UI Design', 'UX Design', 'Figma', 'Photoshop', 'Illustration',
  'Photography', 'Video Editing', 'Public Speaking', 'Creative Writing', 'Copywriting', 'Technical Writing', 'Blogging', 'Content Creation', 'Digital Marketing', 'SEO',
  'Social Media Marketing', 'Project Management', 'Agile', 'Leadership', 'Communication', 'Negotiation', 'Time Management', 'Critical Thinking', 'Problem Solving', 'Research',
  'Statistics', 'Excel', 'Power BI', 'Tableau', 'Data Visualization', 'Accounting', 'Finance', 'Entrepreneurship', 'Business Strategy', 'Sales',
  'Customer Service', 'Teaching', 'Tutoring', 'Lesson Planning', 'English', 'Spanish', 'French', 'German', 'Japanese', 'Mandarin',
  'Korean', 'Sign Language', 'Guitar', 'Piano', 'Singing', 'Music Production', 'Music Theory', 'Dancing', 'Yoga', 'Meditation',
  'Cooking', 'Baking', 'Nutrition', 'Gardening', 'Woodworking', 'Interior Design', 'Fashion Design', 'Sewing', 'Makeup Artistry', 'First Aid',
  'Fitness Training', 'Running', 'Swimming', 'Chess', 'Public Relations', 'Podcasting', 'Animation', '3D Modeling', 'Cybersecurity', 'Cloud Computing',
  'DevOps', 'Database Design', 'Web Development', 'Mobile App Development', 'Game Development', 'Git', 'Linux', 'Robotics', 'Electronics', 'Blockchain',
];

function splitProfileList(value) {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function localDateTimeValue(date) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function calendarStatusMessage(status) {
  if (status === 'connected') return 'Google Calendar connected. You can now schedule a meeting.';
  const messages = {
    'not-configured': 'Google Calendar is not configured on the backend.',
    'access-denied': 'Google Calendar access was cancelled.',
    'permission-denied': 'Grant calendar.events permission to schedule meetings.',
    'reconnect-required': 'Google did not provide a new Calendar token. Remove SkillSwap access from your Google Account, then connect again.',
  };
  return messages[status] || 'Could not connect Google Calendar. Please try again.';
}

async function backendApiResult(response, serviceErrorMessage) {
  const body = await response.text();
  let result;
  try {
    result = body ? JSON.parse(body) : null;
  } catch {
    result = null;
  }

  if (!response.ok) {
    if (result && typeof result.error === 'string') throw new Error(result.error);
    throw new Error(
      `${serviceErrorMessage} (HTTP ${response.status}).`,
    );
  }
  if (!result || typeof result !== 'object') {
    throw new Error('Notification service returned an invalid response.');
  }
  return result;
}

async function callApiResult(response) {
  const body = await response.text();
  let result;
  try {
    result = body ? JSON.parse(body) : null;
  } catch {
    result = null;
  }
  if (!response.ok) {
    throw new Error(result?.error || `Call service request failed (HTTP ${response.status}).`);
  }
  if (!result || typeof result !== 'object') {
    throw new Error('The call service returned an invalid response.');
  }
  return result;
}

function Icon({ name, size = 20 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
    chat: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    chart: <><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-5 5" /></>,
    globe: <><circle cx="12" cy="12" r="10" /><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    person: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
    settings: <><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" /><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V2a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9Z" /></>,
    card: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
    bookmark: <><path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z" /></>,
    help: <><circle cx="12" cy="12" r="10" /><path d="M9.6 9a2.5 2.5 0 1 1 4.3 1.8c-1.1 1.1-1.9 1.3-1.9 3M12 17.5v.1" /></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
    chevronLeft: <path d="m15 18-6-6 6-6" />,
    chevronRight: <path d="m9 18 6-6-6-6" />,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z" />,
    phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.4 19.4 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.6A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 3a2 2 0 0 1-.4 2.1L8.1 10a16 16 0 0 0 6 6l1.2-1.3a2 2 0 0 1 2.1-.4c1 .3 2 .6 3 .7a2 2 0 0 1 1.6 1.9Z" />,
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function ProfileAvatar({ name, avatar = '', className = '' }) {
  const initials = name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'S';
  return <span className={`ss2-avatar ${className}`} aria-hidden="true">{avatar ? <img src={avatar} alt="" /> : initials}</span>;
}

function ProfileList({ title, values }) {
  return (
    <section className="ss2-profile-list">
      <h3>{title}</h3>
      {values.length
        ? <ul>{values.map((value) => <li key={value}>{value}</li>)}</ul>
        : <p>Not added yet</p>}
    </section>
  );
}

function CalendarPanel({ month, selectedDate, today, onMonthChange, onDateSelect }) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const dayCount = new Date(year, monthIndex + 1, 0).getDate();
  const previousMonthDays = new Date(year, monthIndex, 0).getDate();
  const cellCount = Math.ceil((firstWeekday + dayCount) / 7) * 7;
  const monthLabel = month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  return (
    <section className="ss2-panel ss2-calendar-panel" aria-label="Calendar">
      <header className="ss2-calendar-heading">
        <button type="button" className="ss2-calendar-arrow" aria-label="Previous month" onClick={() => onMonthChange(-1)}>
          <Icon name="chevronLeft" />
        </button>
        <h2>{monthLabel}</h2>
        <button type="button" className="ss2-calendar-arrow" aria-label="Next month" onClick={() => onMonthChange(1)}>
          <Icon name="chevronRight" />
        </button>
      </header>
      <div className="ss2-calendar-grid ss2-weekdays" aria-hidden="true">
        {WEEKDAYS.map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="ss2-calendar-grid ss2-calendar-days">
        {Array.from({ length: cellCount }, (_, index) => {
          const dayNumber = index - firstWeekday + 1;
          const date = new Date(year, monthIndex, dayNumber);
          const inCurrentMonth = dayNumber >= 1 && dayNumber <= dayCount;
          const isSelected = date.toDateString() === selectedDate.toDateString();
          const isToday = date.toDateString() === today.toDateString();
          const visibleDay = dayNumber < 1
            ? previousMonthDays + dayNumber
            : dayNumber > dayCount ? dayNumber - dayCount : dayNumber;
          return (
            <button
              className={`ss2-calendar-day${inCurrentMonth ? '' : ' is-outside'}${isSelected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
              type="button"
              key={date.toISOString()}
              aria-label={date.toLocaleDateString(undefined, { dateStyle: 'full' })}
              aria-pressed={isSelected}
              onClick={() => onDateSelect(date)}
            >
              {visibleDay}
            </button>
          );
        })}
      </div>
      <div className="ss2-calendar-key"><span /> Selected day</div>
    </section>
  );
}

function MatchCards({
  onChoose,
  onViewProfile = () => {},
  savedProfileIds = [],
  onToggleSave = () => {},
  requestedProfileIds = [],
  onSendRequest = () => {},
  matches = [],
  large = false,
  loading = false,
  error = '',
  emptyMessage = 'No other members have joined yet.',
}) {
  return (
    <section className="ss2-panel ss2-matches-panel" id="matches">
      <div className="ss2-panel-heading">
        <div><p className="ss2-kicker">PEOPLE TO LEARN WITH</p><h2>Matches</h2></div>
        <button className="ss2-quiet-link" type="button" onClick={() => onChoose('matches')}>see all <Icon name="arrow" size={16} /></button>
      </div>
      {error && <p className="ss2-empty-state" role="alert">{error}</p>}
      {loading && matches.length === 0 && <p className="ss2-empty-state" role="status">Loading members…</p>}
      {!loading && !error && matches.length === 0 && <p className="ss2-empty-state">{emptyMessage}</p>}
      {matches.length > 0 && (
        <div className={`ss2-match-grid${large ? ' ss2-match-grid--large' : ''}`}>
          {matches.map((match) => (
            <article className="ss2-match-card" key={match.id}>
              <div className={`ss2-match-cover ss2-match-cover--${match.color}`} aria-hidden="true">
                <ProfileAvatar name={match.name} avatar={match.avatar} className="ss2-match-avatar" />
                <span className="ss2-online-dot" />
              </div>
              <div className="ss2-match-info">
                <strong>{match.name}</strong>
                <span>{match.skill}</span>
                <p>{match.detail}</p>
                <div className="ss2-match-actions">
                  <button type="button" onClick={() => onViewProfile(match.id)}>View profile <Icon name="arrow" size={14} /></button>
                  <button
                    type="button"
                    className={`ss2-send-request${requestedProfileIds.includes(match.id) ? ' is-requested' : ''}`}
                    aria-label={requestedProfileIds.includes(match.id) ? `Request sent to ${match.name}` : `Send request to ${match.name}`}
                    title={requestedProfileIds.includes(match.id) ? 'Request sent' : 'Send request'}
                    disabled={requestedProfileIds.includes(match.id)}
                    onClick={() => onSendRequest(match)}
                  >
                    <Icon name="arrow" size={16} />
                  </button>
                  <button
                    type="button"
                    className={`ss2-save-match${savedProfileIds.includes(match.id) ? ' is-saved' : ''}`}
                    aria-label={savedProfileIds.includes(match.id) ? `Remove ${match.name} from saved profiles` : `Save ${match.name} profile`}
                    aria-pressed={savedProfileIds.includes(match.id)}
                    onClick={() => onToggleSave(match.id)}
                  >
                    <Icon name="bookmark" size={15} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function DashboardPage({ theme, onToggleTheme }) {
  const [user, setUser] = useState(null);
  const [userLoaded, setUserLoaded] = useState(false);
  const [members, setMembers] = useState([]);
  const [requestedProfileIds, setRequestedProfileIds] = useState([]);
  const [communityStories, setCommunityStories] = useState([]);
  const [topContributors, setTopContributors] = useState([]);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState('');
  const [showStoryForm, setShowStoryForm] = useState(false);
  const [communityStoryDraft, setCommunityStoryDraft] = useState('');
  const [communityStorySaving, setCommunityStorySaving] = useState(false);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState('');
  const [activeView, setActiveView] = useState(() => (
    new URLSearchParams(window.location.search).get('calendar') === '1' ? 'calendar' : 'dashboard'
  ));
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [memberProfileDetails, setMemberProfileDetails] = useState(null);
  const [memberProfileLoading, setMemberProfileLoading] = useState(false);
  const [memberProfileError, setMemberProfileError] = useState('');
  const [profileDraft, setProfileDraft] = useState({
    name: '',
    description: '',
    teachingSkills: '',
    learningSkills: '',
    languages: '',
    avatar: '',
    linkedinUrl: '',
    resume: null,
  });
  const [savedProfileIds, setSavedProfileIds] = useState([]);
  const [showPublicProfile, setShowPublicProfile] = useState(false);
  const [today] = useState(() => new Date());
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date(today));
  const [minimumSessionStart] = useState(() => localDateTimeValue(new Date()));
  const [sessionStartsAt, setSessionStartsAt] = useState(() => localDateTimeValue(new Date(Date.now() + 60 * 60 * 1000)));
  const [sessionPeerId, setSessionPeerId] = useState('');
  const [sessionTitle, setSessionTitle] = useState('SkillSwap session');
  const [sessionDescription, setSessionDescription] = useState('');
  const [sessionPriceCP, setSessionPriceCP] = useState('');
  const [calendarSessions, setCalendarSessions] = useState([]);
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [calendarEmail, setCalendarEmail] = useState('');
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(false);
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [calendarError, setCalendarError] = useState('');
  const [sessionSaving, setSessionSaving] = useState(false);
  const [editingMeetingId, setEditingMeetingId] = useState('');
  const [meetingEditDraft, setMeetingEditDraft] = useState(null);
  const [meetingActionId, setMeetingActionId] = useState('');
  const [meetingError, setMeetingError] = useState('');
  const [activityRange, setActivityRange] = useState('Today');
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notificationsError, setNotificationsError] = useState('');
  const [respondingNotificationIds, setRespondingNotificationIds] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState('');
  const [selectedConversationId, setSelectedConversationId] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatDraft, setChatDraft] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatAttachment, setChatAttachment] = useState(null);
  const [editingMessageId, setEditingMessageId] = useState('');
  const [editingMessageDraft, setEditingMessageDraft] = useState('');
  const [calls, setCalls] = useState([]);
  const [callServiceConfigured, setCallServiceConfigured] = useState(false);
  const [callConfigurationError, setCallConfigurationError] = useState('');
  const [callServiceError, setCallServiceError] = useState('');
  const [callActionError, setCallActionError] = useState('');
  const [callActionBusy, setCallActionBusy] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [toast, setToast] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('calendar') === '1'
      ? calendarStatusMessage(params.get('calendarStatus'))
      : '';
  });
  const [search, setSearch] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [chatWith, setChatWith] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileDeleting, setProfileDeleting] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => (
    localStorage.getItem('skillswap-notifications') !== 'off'
  ));

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) return null;
        const result = await response.json();
        return result.user || null;
      })
      .then((currentUser) => {
        if (active) {
          setUser(currentUser);
          if (currentUser) {
            setProfileDraft({
              name: currentUser.name || '',
              description: currentUser.description || '',
              teachingSkills: (currentUser.teachingSkills || []).join(', '),
              learningSkills: (currentUser.learningSkills || []).join(', '),
              languages: (currentUser.languages || []).join(', '),
              avatar: currentUser.avatar || '',
              linkedinUrl: currentUser.linkedinUrl || '',
              resume: currentUser.resume || null,
            });
            setSavedProfileIds(currentUser.savedProfileIds || []);
          }
        }
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setUserLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('calendar') !== '1') return;
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

  useEffect(() => {
    if (!userLoaded || !user) return undefined;
    let active = true;
    const loadCalendar = async () => {
      try {
        const response = await fetch('/api/calendar', { credentials: 'same-origin' });
        const result = await backendApiResult(response, 'Could not reach the calendar service.');
        if (!Array.isArray(result.sessions)
          || typeof result.calendarConnected !== 'boolean'
          || typeof result.googleOAuthConfigured !== 'boolean') {
          throw new Error('The calendar service returned an invalid response.');
        }
        if (active) {
          setCalendarSessions(result.sessions);
          setCalendarConnected(result.calendarConnected);
          setCalendarEmail(result.calendarEmail || '');
          setGoogleOAuthConfigured(result.googleOAuthConfigured);
          setCalendarError('');
        }
      } catch (error) {
        if (active) {
          console.error('Could not load calendar sessions.', error);
          setCalendarError(error.message || 'Could not load your calendar.');
        }
      } finally {
        if (active) setCalendarLoading(false);
      }
    };

    loadCalendar();
    window.addEventListener('focus', loadCalendar);
    return () => {
      active = false;
      window.removeEventListener('focus', loadCalendar);
    };
  }, [user, userLoaded]);

  useEffect(() => {
    if (!userLoaded || !user) return undefined;
    let active = true;
    const loadNotifications = async () => {
      try {
        const response = await fetch('/api/notifications', { credentials: 'same-origin' });
        const result = await backendApiResult(
          response,
          'Could not reach notifications. Start the service with "python backend\\connection_notifications.py"',
        );
        if (!Array.isArray(result.notifications)) {
          throw new Error('The notification service returned an invalid response.');
        }
        if (active) {
          setNotifications(result.notifications);
          setNotificationsError('');
        }
        fetch('/api/auth/me', { credentials: 'same-origin' })
          .then(async (userResponse) => {
            if (!userResponse.ok) throw new Error(`Could not refresh account balance (${userResponse.status}).`);
            const userResult = await userResponse.json();
            if (active && userResult.user) setUser(userResult.user);
          })
          .catch((error) => console.error('Could not refresh account balance.', error));
      } catch (error) {
        if (active) {
          console.error('Could not load notifications.', error);
          setNotificationsError(error.message || 'Could not load notifications.');
        }
      }
    };

    loadNotifications();
    const refreshTimer = window.setInterval(loadNotifications, 15_000);
    window.addEventListener('focus', loadNotifications);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('focus', loadNotifications);
    };
  }, [user, userLoaded]);

  useEffect(() => {
    if (!userLoaded || !user) return undefined;
    let active = true;
    let loading = false;
    const loadConversations = async () => {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch('/api/conversations', { credentials: 'same-origin' });
        const result = await backendApiResult(
          response,
          'Could not reach chat. Start the service with "python backend\\chat_service.py"',
        );
        if (!Array.isArray(result.conversations)) {
          throw new Error('The chat service returned an invalid conversation list.');
        }
        if (active) {
          setConversations(result.conversations);
          setSelectedConversationId((current) => {
            const preferred = result.conversations.find((conversation) => (
              conversation.name === chatWith
            ));
            if (preferred) return preferred.id;
            if (result.conversations.some((conversation) => conversation.id === current)) {
              return current;
            }
            return result.conversations[0]?.id || '';
          });
          setConversationsError('');
        }
      } catch (error) {
        if (active) {
          console.error('Could not load accepted connections.', error);
          setConversationsError(error.message || 'Could not load accepted connections.');
        }
      } finally {
        loading = false;
        if (active) setConversationsLoading(false);
      }
    };

    loadConversations();
    const refreshTimer = window.setInterval(loadConversations, 15_000);
    window.addEventListener('focus', loadConversations);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('focus', loadConversations);
    };
  }, [chatWith, user, userLoaded]);

  useEffect(() => {
    if (!userLoaded || !user) return undefined;
    let active = true;
    let loading = false;
    const loadCalls = async () => {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch('/api/calls', { credentials: 'same-origin' });
        const result = await callApiResult(response);
        if (!Array.isArray(result.calls) || typeof result.liveKitConfigured !== 'boolean') {
          throw new Error('The call service returned an invalid call list.');
        }
        if (active) {
          setCalls(result.calls.filter((call) => call.callType === 'voice'));
          setCallServiceConfigured(true);
          setCallConfigurationError(result.configurationError || '');
          setCallServiceError('');
        }
      } catch (error) {
        if (active) {
          console.error('Could not load call invitations.', error);
          setCallServiceError(error.message || 'Could not load call invitations.');
        }
      } finally {
        loading = false;
      }
    };

    loadCalls();
    const refreshTimer = window.setInterval(loadCalls, 2500);
    window.addEventListener('focus', loadCalls);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('focus', loadCalls);
    };
  }, [user, userLoaded]);

  useEffect(() => {
    if (activeView !== 'chat' || !selectedConversationId) {
      setChatMessages([]);
      setChatLoading(false);
      return undefined;
    }

    let active = true;
    let loading = false;
    const loadMessages = async () => {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch(
          `/api/conversations/${encodeURIComponent(selectedConversationId)}/messages`,
          { credentials: 'same-origin' },
        );
        const result = await backendApiResult(
          response,
          'Could not reach chat. Start the service with "python backend\\chat_service.py"',
        );
        if (!Array.isArray(result.messages)) {
          throw new Error('The chat service returned an invalid message list.');
        }
        if (active) {
          setChatMessages(result.messages);
          setChatError('');
        }
      } catch (error) {
        if (active) {
          console.error('Could not load chat messages.', error);
          setChatError(error.message || 'Could not load chat messages.');
        }
      } finally {
        loading = false;
        if (active) setChatLoading(false);
      }
    };

    setChatLoading(true);
    setChatError('');
    loadMessages();
    const refreshTimer = window.setInterval(loadMessages, 5_000);
    window.addEventListener('focus', loadMessages);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('focus', loadMessages);
    };
  }, [activeView, selectedConversationId]);

  useEffect(() => {
    if (activeView !== 'community') return undefined;
    let active = true;
    const loadCommunity = async () => {
      try {
        const response = await fetch('/api/community', { credentials: 'same-origin' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || `Could not load community activity (${response.status}).`);
        if (!Array.isArray(result.stories) || !Array.isArray(result.contributors)) {
          throw new Error('The community returned an invalid response.');
        }
        if (active) {
          setCommunityStories(result.stories);
          setTopContributors(result.contributors);
          setCommunityError('');
        }
      } catch (error) {
        if (active) {
          console.error('Could not load community activity.', error);
          setCommunityError(error.message || 'Could not load community activity. Please try again.');
        }
      } finally {
        if (active) setCommunityLoading(false);
      }
    };

    loadCommunity();
    const refreshTimer = window.setInterval(loadCommunity, 30_000);
    window.addEventListener('focus', loadCommunity);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('focus', loadCommunity);
    };
  }, [activeView]);

  useEffect(() => {
    let active = true;
    const loadMembers = async () => {
      try {
        const response = await fetch('/api/users', { credentials: 'same-origin' });
        let result;
        try {
          result = await response.json();
        } catch {
          if (!response.ok) {
            throw new Error(`Member directory service unavailable (HTTP ${response.status}). Start it with "python backend\\user_directory.py".`);
          }
          throw new Error('Member directory returned an invalid response.');
        }
        if (!response.ok) throw new Error(result.error || `Could not load members (${response.status}).`);
        if (!Array.isArray(result.users)) throw new Error('The member directory returned an invalid response.');
        if (active) {
          setMembers(result.users);
          setMembersError('');
        }
      } catch (error) {
        if (active) {
          console.error('Could not load members.', error);
          setMembersError(error.message || 'Could not load members. Please try again.');
        }
      } finally {
        if (active) setMembersLoading(false);
      }
    };

    loadMembers();
    const refreshTimer = window.setInterval(loadMembers, 30_000);
    window.addEventListener('focus', loadMembers);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('focus', loadMembers);
    };
  }, []);

  useEffect(() => {
    if (activeView !== 'member-profile' || !selectedMemberId) return undefined;
    let active = true;

    const loadMemberProfile = async () => {
      try {
        const response = await fetch(
          `/api/users/${encodeURIComponent(selectedMemberId)}`,
          { credentials: 'same-origin' },
        );
        const body = await response.text();
        let result;
        try {
          result = body ? JSON.parse(body) : null;
        } catch {
          result = null;
        }
        if (!response.ok) {
          throw new Error(result?.error || `Could not load profile (${response.status}).`);
        }
        if (!result?.profile || result.profile.id !== selectedMemberId) {
          throw new Error('The member directory returned an invalid profile.');
        }
        if (active) {
          setMemberProfileDetails(result.profile);
          setMemberProfileError('');
        }
      } catch (error) {
        if (active) {
          console.error('Could not load member profile.', error);
          setMemberProfileError(error.message || 'Could not load profile details.');
        }
      } finally {
        if (active) setMemberProfileLoading(false);
      }
    };

    loadMemberProfile();
    return () => {
      active = false;
    };
  }, [activeView, selectedMemberId]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';
  const displayName = user?.name || 'SkillSwap learner';
  const directoryLoading = membersLoading || !userLoaded;
  const memberMatches = useMemo(() => (
    members
      .filter((member) => member.id !== user?.id)
      .map((member, index) => {
        const teachingSkills = Array.isArray(member.teachingSkills) ? member.teachingSkills : [];
        const skills = teachingSkills.filter((skill) => typeof skill === 'string' && skill.trim());
        return {
          ...member,
          skill: skills.length ? skills.join(' · ') : 'Skills not listed yet',
          detail: member.description || 'No profile description yet.',
          color: ['violet', 'cyan', 'rose'][index % 3],
        };
      })
  ), [members, user?.id]);
  const filteredMatches = useMemo(() => {
    const query = search.trim().toLowerCase();
    const skill = skillFilter.toLowerCase();
    return memberMatches.filter((match) => (
      `${match.name} ${match.skill} ${match.detail}`.toLowerCase().includes(query)
      && (!skill || match.skill.toLowerCase().includes(skill))
    ));
  }, [memberMatches, search, skillFilter]);
  const selectedConversation = conversations.find(
    (conversation) => conversation.id === selectedConversationId,
  ) || null;
  const activeCall = calls.find((call) => (
    call.status === 'ringing' || call.status === 'accepted'
  )) || null;
  const incomingCall = calls.find((call) => (
    call.status === 'ringing' && !call.initiatedByMe
  )) || null;
  const selectedMember = members.find((member) => member.id === selectedMemberId) || null;

  const navigate = (view, person = '') => {
    if (view === 'community') setCommunityLoading(true);
    setActiveView(view);
    setSelectedMemberId('');
    setMemberProfileLoading(false);
    setMemberProfileError('');
    setChatWith(person);
    setShowPublicProfile(false);
    setNotificationOpen(false);
    setProfileOpen(false);
  };

  const openMemberProfile = (memberId) => {
    setSelectedMemberId(memberId);
    setMemberProfileDetails(null);
    setMemberProfileLoading(true);
    setMemberProfileError('');
    setActiveView('member-profile');
    setShowPublicProfile(false);
    setNotificationOpen(false);
    setProfileOpen(false);
  };

  const handleProfileSubmit = async (event) => {
    event.preventDefault();
    setProfileSaving(true);
    const updates = {
      name: profileDraft.name.trim(),
      description: profileDraft.description.trim(),
      teachingSkills: splitProfileList(profileDraft.teachingSkills),
      learningSkills: splitProfileList(profileDraft.learningSkills),
      languages: splitProfileList(profileDraft.languages),
      avatar: profileDraft.avatar,
      linkedinUrl: profileDraft.linkedinUrl.trim(),
      resume: profileDraft.resume,
    };
    try {
      const response = await fetch('/api/profile', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Profile save failed (${response.status}).`);
      setUser(result.user);
      setProfileDraft({
        name: result.user.name,
        description: result.user.description,
        teachingSkills: result.user.teachingSkills.join(', '),
        learningSkills: result.user.learningSkills.join(', '),
        languages: result.user.languages.join(', '),
        avatar: result.user.avatar,
        linkedinUrl: result.user.linkedinUrl || '',
        resume: result.user.resume || null,
      });
      setToast('Your profile has been saved.');
    } catch (error) {
      console.error('Could not save your profile.', error);
      setToast(error.message || 'Could not save your profile. Please try again.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleProfileDelete = async () => {
    if (!window.confirm('Permanently delete your profile and account data? This cannot be undone.')) return;

    setProfileDeleting(true);
    try {
      const response = await fetch('/api/profile', {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const result = await response.json();
      if (!response.ok || result.deleted !== true) {
        throw new Error(result.error || `Profile deletion failed (${response.status}).`);
      }
      window.location.assign('/login');
    } catch (error) {
      console.error('Could not delete your profile.', error);
      setToast(error.message || 'Could not delete your profile. Please try again.');
      setProfileDeleting(false);
    }
  };

  const handleAvatarChange = async (event) => {
    const [file] = event.currentTarget.files || [];
    event.currentTarget.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setToast('Choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 10_000_000) {
      setToast('Choose an image smaller than 10 MB.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser could not prepare this image.');
      const cropSize = Math.min(bitmap.width, bitmap.height);
      context.drawImage(
        bitmap,
        (bitmap.width - cropSize) / 2,
        (bitmap.height - cropSize) / 2,
        cropSize,
        cropSize,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      bitmap.close();
      const compressed = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Your browser could not prepare this image.'));
        }, 'image/jpeg', 0.82);
      });
      if (compressed.size > 1_000_000) throw new Error('That image is too large to upload. Choose another image.');
      const avatar = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read the selected image.'));
        reader.readAsDataURL(compressed);
      });
      setProfileDraft((current) => ({ ...current, avatar }));
      setToast('Avatar updated. Save your profile to keep this photo.');
    } catch (error) {
      console.error('Could not prepare the selected avatar.', error);
      setToast(error.message || 'Could not prepare the selected image.');
    }
  };

  const handleAvatarRemove = () => {
    setProfileDraft((current) => ({ ...current, avatar: '' }));
    setToast('Avatar removed. Save your profile to apply this change.');
  };

  const handleResumeChange = async (event) => {
    const [file] = event.currentTarget.files || [];
    event.currentTarget.value = '';
    if (!file) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setToast('Choose a PDF resume.');
      return;
    }
    if (file.size > 3_000_000) {
      setToast('Choose a resume smaller than 3 MB.');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (new TextDecoder().decode(bytes.subarray(0, 5)) !== '%PDF-') {
        throw new Error('The selected file is not a valid PDF.');
      }
      const resume = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, data: reader.result });
        reader.onerror = () => reject(new Error('Could not read the selected resume.'));
        reader.readAsDataURL(file);
      });
      setProfileDraft((current) => ({ ...current, resume }));
      setToast('Resume added. Save your profile to keep it.');
    } catch (error) {
      console.error('Could not prepare the selected resume.', error);
      setToast(error.message || 'Could not prepare the selected resume.');
    }
  };

  const handleSavedProfileToggle = async (profileId) => {
    const nextSavedIds = savedProfileIds.includes(profileId)
      ? savedProfileIds.filter((id) => id !== profileId)
      : [...savedProfileIds, profileId];
    try {
      const response = await fetch('/api/profile', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ savedProfileIds: nextSavedIds }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Could not update saved profiles (${response.status}).`);
      setSavedProfileIds(result.user.savedProfileIds);
      setUser((current) => ({ ...current, savedProfileIds: result.user.savedProfileIds }));
      const match = members.find((candidate) => candidate.id === profileId);
      setToast(`${match?.name || 'Profile'} ${nextSavedIds.includes(profileId) ? 'saved' : 'removed from saved profiles'}.`);
    } catch (error) {
      console.error('Could not update saved profiles.', error);
      setToast(error.message || 'Could not update saved profiles. Please try again.');
    }
  };

  const handleSendRequest = async (match) => {
    if (requestedProfileIds.includes(match.id)) return;
    setRequestedProfileIds((current) => (
      current.includes(match.id) ? current : [...current, match.id]
    ));
    try {
      const response = await fetch('/api/notifications', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId: match.id }),
      });
      await notificationApiResult(response);
      setToast(`Connection request sent to ${match.name}.`);
    } catch (error) {
      setRequestedProfileIds((current) => current.filter((id) => id !== match.id));
      console.error('Could not send connection request.', error);
      setToast(error.message || 'Could not send the connection request. Please try again.');
    }
  };

  const handleConnectionRequestResponse = async (notification, action) => {
    if (respondingNotificationIds.includes(notification.id)) return;
    setRespondingNotificationIds((current) => [...current, notification.id]);
    try {
      const response = await fetch(
        `/api/notifications/${encodeURIComponent(notification.id)}/respond`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        },
      );
      const result = await backendApiResult(
        response,
        'Could not reach notifications. Start the service with "python backend\\connection_notifications.py"',
      );
      if (!result.notification || result.notification.id !== notification.id) {
        throw new Error('The notification service returned an invalid response.');
      }
      setNotifications((current) => current.map((item) => (
        item.id === notification.id ? result.notification : item
      )));
      setToast(action === 'accept' ? 'Connection request accepted.' : 'Connection request rejected.');
    } catch (error) {
      console.error(`Could not ${action} connection request.`, error);
      setToast(error.message || `Could not ${action} this connection request. Please try again.`);
    } finally {
      setRespondingNotificationIds((current) => (
        current.filter((id) => id !== notification.id)
      ));
    }
  };

  const handleMeetingProposalResponse = async (notification, action) => {
    if (respondingNotificationIds.includes(notification.id)) return;
    setRespondingNotificationIds((current) => [...current, notification.id]);
    try {
      const response = await fetch(
        `/api/calendar/${encodeURIComponent(notification.relatedSessionId)}/respond`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        },
      );
      const result = await backendApiResult(response, 'Could not reach the meeting service.');
      if (!result.notification || result.notification.id !== notification.id || !result.user) {
        throw new Error('The meeting service returned an invalid response.');
      }
      setNotifications((current) => current.map((item) => (
        item.id === notification.id ? result.notification : item
      )));
      setUser(result.user);
      setCalendarSessions((current) => (
        result.accepted
          ? current.map((session) => (
            session.id === result.session.id ? result.session : session
          ))
          : current.filter((session) => session.id !== notification.relatedSessionId)
      ));
      setToast(result.accepted
        ? `Meeting accepted. ${notification.priceCP} CP paid to the host.`
        : result.reason === 'insufficient_credits'
          ? 'Meeting cancelled because you do not have enough CP to pay.'
          : 'Meeting rejected and cancelled.');
    } catch (error) {
      console.error(`Could not ${action} meeting proposal.`, error);
      setToast(error.message || `Could not ${action} this meeting proposal. Please try again.`);
    } finally {
      setRespondingNotificationIds((current) => (
        current.filter((id) => id !== notification.id)
      ));
    }
  };

  const handleChatSubmit = async (event) => {
    event.preventDefault();
    const message = chatDraft.trim();
    if ((!message && !chatAttachment) || !selectedConversationId || chatSending) return;

    setChatSending(true);
    try {
      const response = await fetch('/api/messages', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipientId: selectedConversationId,
          message,
          ...(chatAttachment ? { attachment: chatAttachment } : {}),
        }),
      });
      const result = await backendApiResult(
        response,
        'Could not reach chat. Start the service with "python backend\\chat_service.py"',
      );
      if (!result.message || typeof result.message.id !== 'string') {
        throw new Error('The chat service returned an invalid message.');
      }
      setChatMessages((current) => [...current, result.message]);
      setChatDraft('');
      setChatAttachment(null);
      setChatError('');
    } catch (error) {
      console.error('Could not send chat message.', error);
      setChatError(error.message || 'Could not send your message. Please try again.');
    } finally {
      setChatSending(false);
    }
  };

  const handleChatAttachment = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 2_000_000) {
      setChatError('Documents must be 2 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setChatAttachment({
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
        data: String(reader.result),
      });
      setChatError('');
    };
    reader.onerror = () => setChatError('Could not read the selected document.');
    reader.readAsDataURL(file);
  };

  const handleEditMessage = async (messageId) => {
    const message = editingMessageDraft.trim();
    if (!message) return;
    try {
      const response = await fetch(`/api/messages/${encodeURIComponent(messageId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
      const result = await backendApiResult(response, 'Could not edit the chat message.');
      setChatMessages((current) => current.map((item) => (
        item.id === messageId ? result.message : item
      )));
      setEditingMessageId('');
      setEditingMessageDraft('');
      setChatError('');
    } catch (error) {
      setChatError(error.message || 'Could not edit the chat message.');
    }
  };

  const handleDeleteMessage = async (messageId) => {
    if (!window.confirm('Delete this message?')) return;
    try {
      const response = await fetch(`/api/messages/${encodeURIComponent(messageId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      await backendApiResult(response, 'Could not delete the chat message.');
      setChatMessages((current) => current.filter((item) => item.id !== messageId));
      setChatError('');
    } catch (error) {
      setChatError(error.message || 'Could not delete the chat message.');
    }
  };

  const handleStartCall = async (conversation) => {
    if (activeCall || callActionBusy) return;
    setCallActionBusy(`start:${conversation.id}`);
    setCallActionError('');
    try {
      const response = await fetch('/api/calls', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ peerId: conversation.id, callType: 'voice' }),
      });
      const result = await callApiResult(response);
      if (!result.call || typeof result.call.id !== 'string') {
        throw new Error('The call service returned an invalid call invitation.');
      }
      setCalls((current) => [result.call, ...current.filter((call) => call.id !== result.call.id)]);
    } catch (error) {
      console.error('Could not start call.', error);
      setCallActionError(error.message || 'Could not start the call.');
    } finally {
      setCallActionBusy('');
    }
  };

  const handleCallAction = async (callId, action) => {
    if (callActionBusy) return;
    setCallActionBusy(`${action}:${callId}`);
    setCallActionError('');
    try {
      const response = await fetch(`/api/calls/${encodeURIComponent(callId)}/${action}`, {
        method: 'POST',
        credentials: 'same-origin',
      });
      const result = await callApiResult(response);
      if (!result.call || result.call.id !== callId) {
        throw new Error('The call service returned an invalid call update.');
      }
      setCalls((current) => [result.call, ...current.filter((call) => call.id !== callId)]);
    } catch (error) {
      console.error(`Could not ${action} call.`, error);
      setCallActionError(error.message || `Could not ${action} the call.`);
    } finally {
      setCallActionBusy('');
    }
  };

  const handleNotificationSetting = (enabled) => {
    try {
      localStorage.setItem('skillswap-notifications', enabled ? 'on' : 'off');
      setNotificationsEnabled(enabled);
      setToast(`Notifications ${enabled ? 'enabled' : 'disabled'}.`);
    } catch (error) {
      console.error('Could not save notification preference.', error);
      setToast('Could not save this setting. Please check your browser storage.');
    }
  };

  const changeMonth = (amount) => {
    setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  };

  const handleCalendarDateSelect = (date) => {
    setSelectedDate(date);
    const time = sessionStartsAt.split('T')[1] || '10:00';
    const [hours, minutes] = time.split(':').map(Number);
    const nextStart = new Date(date);
    nextStart.setHours(hours, minutes, 0, 0);
    if (nextStart.getTime() <= Date.now()) {
      nextStart.setTime(Date.now() + 60 * 60 * 1000);
    }
    setSessionStartsAt(localDateTimeValue(nextStart));
  };

  const handleScheduleSession = async (event) => {
    event.preventDefault();
    setSessionSaving(true);
    setCalendarError('');
    try {
      const startsAt = new Date(sessionStartsAt);
      if (!Number.isFinite(startsAt.getTime())) {
        throw new Error('Choose a valid meeting date and time.');
      }
      const response = await fetch('/api/calendar', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          peerId: sessionPeerId,
          title: sessionTitle,
          description: sessionDescription,
          startsAt: startsAt.toISOString(),
          priceCP: Number(sessionPriceCP),
        }),
      });
      const result = await backendApiResult(response, 'Could not reach the calendar service.');
      if (!result.session || typeof result.session.id !== 'string') {
        throw new Error('The calendar service returned an invalid meeting.');
      }
      setCalendarSessions((current) => [...current, result.session]
        .sort((left, right) => left.startsAt.localeCompare(right.startsAt)));
      setCalendarError('');
      setSelectedDate(startsAt);
      setToast('Meeting proposal sent. The candidate must accept the price before it is confirmed.');
    } catch (error) {
      console.error('Could not schedule a meeting.', error);
      setCalendarError(error.message || 'Could not schedule the meeting. Please try again.');
    } finally {
      setSessionSaving(false);
    }
  };

  const startEditingMeeting = (session) => {
    setMeetingError('');
    setEditingMeetingId(session.id);
    setMeetingEditDraft({
      title: session.title,
      description: session.description || '',
      startsAt: localDateTimeValue(new Date(session.startsAt)),
    });
  };

  const handleUpdateMeeting = async (event) => {
    event.preventDefault();
    if (!meetingEditDraft || !editingMeetingId) return;

    setMeetingActionId(editingMeetingId);
    setMeetingError('');
    try {
      const startsAt = new Date(meetingEditDraft.startsAt);
      if (!Number.isFinite(startsAt.getTime())) {
        throw new Error('Choose a valid meeting date and time.');
      }
      const response = await fetch(`/api/calendar/${encodeURIComponent(editingMeetingId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: meetingEditDraft.title,
          description: meetingEditDraft.description,
          startsAt: startsAt.toISOString(),
        }),
      });
      const result = await backendApiResult(response, 'Could not reach the calendar service.');
      if (!result.session || result.session.id !== editingMeetingId) {
        throw new Error('The calendar service returned an invalid meeting.');
      }
      setCalendarSessions((current) => current.map((session) => (
        session.id === result.session.id ? result.session : session
      )).sort((left, right) => left.startsAt.localeCompare(right.startsAt)));
      setEditingMeetingId('');
      setMeetingEditDraft(null);
      setToast('Meeting updated. Google Calendar sent the changes.');
    } catch (error) {
      console.error('Could not update meeting.', error);
      setMeetingError(error.message || 'Could not update the meeting. Please try again.');
    } finally {
      setMeetingActionId('');
    }
  };

  const handleDeleteMeeting = async (session) => {
    if (!window.confirm(
      `Delete "${session.title}" and cancel it for all attendees? The candidate will be refunded if it is before the scheduled start time.`,
    )) return;

    setMeetingActionId(session.id);
    setMeetingError('');
    try {
      const response = await fetch(`/api/calendar/${encodeURIComponent(session.id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      const result = await backendApiResult(response, 'Could not reach the calendar service.');
      if (result.ok !== true) throw new Error('The calendar service did not delete the meeting.');
      setCalendarSessions((current) => current.filter((item) => item.id !== session.id));
      if (result.user) setUser(result.user);
      if (editingMeetingId === session.id) {
        setEditingMeetingId('');
        setMeetingEditDraft(null);
      }
      setToast(result.refunded
        ? `Meeting cancelled. ${result.refundCP} CP refunded to the candidate.`
        : 'Meeting deleted. Google Calendar notified the attendees.');
    } catch (error) {
      console.error('Could not delete meeting.', error);
      setMeetingError(error.message || 'Could not delete the meeting. Please try again.');
    } finally {
      setMeetingActionId('');
    }
  };

  const handleSignOut = async () => {
    try {
      const response = await fetch('/api/auth/signout', { method: 'POST', credentials: 'same-origin' });
      if (!response.ok) throw new Error(`Sign out failed (${response.status}).`);
      window.location.assign('/login');
    } catch (error) {
      console.error('Could not sign out.', error);
      setToast('Could not sign out. Please try again.');
    }
  };

  const handleShareReferral = async () => {
    const referralUrl = new URL('/signup', window.location.origin);
    if (user?.id) referralUrl.searchParams.set('ref', user.id);
    const shareData = {
      title: 'Join me on SkillSwap Campus',
      text: 'Learn something new and share what you know with me on SkillSwap Campus.',
      url: referralUrl.toString(),
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      if (!navigator.clipboard?.writeText) {
        throw new Error('Sharing is not available in this browser.');
      }
      await navigator.clipboard.writeText(shareData.url);
      setToast('Your invite link has been copied.');
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.error('Could not share the referral link.', error);
      setToast(error.message || 'Could not share your invite link.');
    }
  };

  const handleCommunityStorySubmit = async (event) => {
    event.preventDefault();
    setCommunityStorySaving(true);
    try {
      const response = await fetch('/api/community/stories', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ story: communityStoryDraft.trim() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Could not share your story (${response.status}).`);
      if (!result.story || typeof result.story.id !== 'string') {
        throw new Error('The community returned an invalid story response.');
      }
      setCommunityStories((current) => [result.story, ...current.filter((story) => story.id !== result.story.id)]);
      setCommunityStoryDraft('');
      setShowStoryForm(false);
      setToast('Your story has been shared with the community.');
    } catch (error) {
      console.error('Could not share your community story.', error);
      setToast(error.message || 'Could not share your story. Please try again.');
    } finally {
      setCommunityStorySaving(false);
    }
  };

  const renderCalendar = () => (
    <CalendarPanel
      month={calendarMonth}
      selectedDate={selectedDate}
      today={today}
      onMonthChange={changeMonth}
      onDateSelect={handleCalendarDateSelect}
    />
  );

  const renderProfile = () => (
    <div className="ss2-view-page ss2-profile-page">
      <div className="ss2-view-heading">
        <p className="ss2-kicker">MAKE YOUR SKILLS VISIBLE</p>
        <h1>{showPublicProfile ? 'Public profile' : 'Your profile'}</h1>
        <p>{showPublicProfile ? 'This is how your profile appears to other SkillSwap members.' : 'Tell the community who you are and what you would like to swap.'}</p>
      </div>
      {showPublicProfile ? (
        <section className="ss2-panel ss2-public-profile">
          <div className="ss2-public-profile-header">
            <ProfileAvatar name={user?.name} avatar={user?.avatar} className="ss2-public-avatar" />
            <div><h2>{user?.name || 'Your name'}</h2><p>{user?.description || 'Add a short bio to introduce yourself.'}</p></div>
          </div>
          <div className="ss2-public-profile-columns">
            <ProfileList title="Skills I can teach" values={user?.teachingSkills || []} />
            <ProfileList title="Languages" values={user?.languages || []} />
          </div>
          <button type="button" className="ss2-secondary-button" onClick={() => setShowPublicProfile(false)}>Back to edit profile</button>
        </section>
      ) : (
        <form className="ss2-panel ss2-profile-form" onSubmit={handleProfileSubmit}>
          <div className="ss2-avatar-editor">
            <ProfileAvatar name={profileDraft.name} avatar={profileDraft.avatar} className="ss2-edit-avatar" />
            <label className="ss2-primary-button ss2-avatar-upload">
              Change Avatar
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleAvatarChange} />
            </label>
            {profileDraft.avatar && (
              <button
                type="button"
                className="ss2-secondary-button ss2-avatar-remove"
                disabled={profileSaving || profileDeleting}
                onClick={handleAvatarRemove}
              >
                Remove Avatar
              </button>
            )}
            <span>PNG, JPEG or WebP. Images are cropped to a square.</span>
          </div>
          <div className="ss2-profile-fields">
            <label className="ss2-field">
              <span>Your name</span>
              <input value={profileDraft.name} maxLength={100} required onChange={(event) => setProfileDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Your name" />
            </label>
            <label className="ss2-field">
              <span>Profile description</span>
              <textarea value={profileDraft.description} maxLength={500} rows={3} onChange={(event) => setProfileDraft((current) => ({ ...current, description: event.target.value }))} placeholder="A short introduction about you" />
            </label>
            <label className="ss2-field">
              <span>Skills you want to teach</span>
              <input value={profileDraft.teachingSkills} maxLength={1000} onChange={(event) => setProfileDraft((current) => ({ ...current, teachingSkills: event.target.value }))} placeholder="e.g. Python, photography" />
              <small>Separate skills with commas.</small>
            </label>
            {splitProfileList(profileDraft.teachingSkills).length > 0 && (
              <>
                <label className="ss2-field">
                  <span>LinkedIn profile URL</span>
                  <input type="url" value={profileDraft.linkedinUrl} maxLength={500} onChange={(event) => setProfileDraft((current) => ({ ...current, linkedinUrl: event.target.value }))} placeholder="https://www.linkedin.com/in/your-profile" />
                </label>
                <div className="ss2-field">
                  <span>Resume (PDF, max 3 MB)</span>
                  <label className="ss2-secondary-button ss2-resume-upload">
                    {profileDraft.resume ? 'Replace Resume' : 'Upload Resume'}
                    <input type="file" accept="application/pdf,.pdf" onChange={handleResumeChange} />
                  </label>
                  {profileDraft.resume && (
                    <div className="ss2-resume-current">
                      <span>{profileDraft.resume.name}</span>
                      <button type="button" className="ss2-text-button" onClick={() => setProfileDraft((current) => ({ ...current, resume: null }))}>Remove</button>
                    </div>
                  )}
                  <small>Your resume is saved with your profile.</small>
                </div>
              </>
            )}
            <label className="ss2-field">
              <span>Skills you want to learn</span>
              <input value={profileDraft.learningSkills} maxLength={1000} onChange={(event) => setProfileDraft((current) => ({ ...current, learningSkills: event.target.value }))} placeholder="e.g. Frontend development, guitar" />
              <small>Separate skills with commas.</small>
            </label>
            <label className="ss2-field">
              <span>Languages you speak</span>
              <input value={profileDraft.languages} maxLength={1000} onChange={(event) => setProfileDraft((current) => ({ ...current, languages: event.target.value }))} placeholder="e.g. English, Hindi" />
              <small>Separate languages with commas.</small>
            </label>
            <div className="ss2-profile-actions">
              <button className="ss2-primary-button" type="submit" disabled={profileSaving || profileDeleting}>{profileSaving ? 'Saving…' : 'Save Profile'}</button>
              <button className="ss2-secondary-button" type="button" disabled={profileDeleting} onClick={() => setShowPublicProfile(true)}>View My Public Profile</button>
            </div>
            {user && (
              <div className="ss2-profile-delete">
                <p>Deleting your profile permanently removes your account and its associated platform data.</p>
                <button className="ss2-danger-button" type="button" disabled={profileDeleting || profileSaving} onClick={handleProfileDelete}>
                  {profileDeleting ? 'Deleting profile…' : 'Delete Profile'}
                </button>
              </div>
            )}
            {!user && <p className="ss2-profile-notice">Sign in to save changes to your profile.</p>}
          </div>
        </form>
      )}
    </div>
  );

  const renderMemberProfile = () => {
    const profile = memberProfileDetails || selectedMember;
    return (
      <div className="ss2-view-page ss2-profile-page">
        <div className="ss2-view-heading">
          <p className="ss2-kicker">PEOPLE TO LEARN WITH</p>
          <h1>{profile ? `${profile.name}’s profile` : 'Profile unavailable'}</h1>
          <p>{profile ? 'Get to know this SkillSwap member and the skills they want to share.' : 'This member may no longer be available in the directory.'}</p>
        </div>
        {memberProfileLoading && <p className="ss2-empty-state" role="status">Loading profile details…</p>}
        {memberProfileError && <p className="ss2-empty-state" role="alert">{memberProfileError}</p>}
        {profile && (
          <section className="ss2-panel ss2-public-profile">
            <div className="ss2-public-profile-header">
              <ProfileAvatar name={profile.name} avatar={profile.avatar} className="ss2-public-avatar" />
              <div><h2>{profile.name}</h2><p>{profile.description || 'No profile description yet.'}</p></div>
            </div>
            <div className="ss2-public-profile-columns">
              <ProfileList title="Skills I can teach" values={profile.teachingSkills || []} />
              <ProfileList title="Languages" values={profile.languages || []} />
            </div>
            {(profile.linkedinUrl || profile.resume) && (
              <div className="ss2-public-profile-links">
                {profile.linkedinUrl && (
                  <div><strong>LinkedIn</strong><a href={profile.linkedinUrl} target="_blank" rel="noopener noreferrer">View LinkedIn profile</a></div>
                )}
                {profile.resume && (
                  <div><strong>Resume</strong><a href={profile.resume.data} download={profile.resume.name}>Download {profile.resume.name}</a></div>
                )}
              </div>
            )}
          </section>
        )}
        <button type="button" className="ss2-secondary-button" onClick={() => navigate('matches')}>Back to matches</button>
      </div>
    );
  };

  const renderPage = () => {
    if (activeView === 'profile') return renderProfile();
    if (activeView === 'member-profile') return renderMemberProfile();

    if (activeView === 'settings') {
      return (
        <div className="ss2-view-page">
          <div className="ss2-view-heading"><p className="ss2-kicker">MAKE IT YOURS</p><h1>Settings</h1><p>Manage your appearance and account preferences.</p></div>
          <section className="ss2-panel ss2-settings-list">
            <div className="ss2-setting-row"><div><strong>Appearance</strong><span>Choose the dashboard color theme.</span></div><ThemeToggle theme={theme} onToggleTheme={onToggleTheme} /></div>
            <div className="ss2-setting-row"><div><strong>Notifications</strong><span>Show notification indicators and updates.</span></div><button className={`ss2-switch${notificationsEnabled ? ' is-on' : ''}`} type="button" role="switch" aria-checked={notificationsEnabled} aria-label="Enable notifications" onClick={() => handleNotificationSetting(!notificationsEnabled)}><span /></button></div>
            <div className="ss2-setting-row"><div><strong>Profile details</strong><span>Update your name, photo, and skill preferences.</span></div><button className="ss2-secondary-button" type="button" onClick={() => navigate('profile')}>Edit profile</button></div>
          </section>
        </div>
      );
    }

    if (activeView === 'rewards') {
      return (
        <div className="ss2-view-page ss2-rewards-page">
          <div className="ss2-view-heading"><p className="ss2-kicker">SHARE KNOWLEDGE, EARN REWARDS</p><h1>Rewards</h1><p>Invite your community and keep growing your skills to earn Credit Points.</p></div>
          <section className="ss2-panel ss2-reward-referral">
            <div className="ss2-reward-icon"><Icon name="users" size={22} /></div>
            <div className="ss2-reward-copy">
              <p className="ss2-kicker">SPREAD THE WORD</p>
              <h2>Invite your people</h2>
              <p>Share SkillSwap with a friend, family member, relative, or anyone who loves learning. Earn <strong>100 CP</strong> when someone joins through your invite.</p>
              <button className="ss2-primary-button" type="button" onClick={handleShareReferral}><Icon name="arrow" size={16} /> Share an invite</button>
            </div>
            <div className="ss2-reward-amount"><strong>100</strong><span>CP per invite</span></div>
          </section>
          <section className="ss2-panel ss2-level-rewards">
            <div className="ss2-rewards-section-heading"><div><p className="ss2-kicker">LEVEL UP</p><h2>Milestone rewards</h2><p>Every new level earns CP. At each fifth level, the level-up reward multiplier increases.</p></div><span className="ss2-reward-icon"><Icon name="star" size={22} /></span></div>
            <div className="ss2-milestone-grid">
              {[
                { level: 'Levels 1–4', reward: '5 CP', note: 'per level' },
                { level: 'Level 5', reward: '10 CP', note: '5 CP × 2' },
                { level: 'Level 10', reward: '15 CP', note: '5 CP × 3' },
                { level: 'Level 15', reward: '20 CP', note: '5 CP × 4' },
              ].map((milestone) => (
                <article className="ss2-milestone" key={milestone.level}>
                  <span>{milestone.level}</span><strong>{milestone.reward}</strong><small>{milestone.note}</small>
                </article>
              ))}
            </div>
            <p className="ss2-milestone-footnote">The multiplier keeps increasing by ×1 at every fifth level.</p>
          </section>
        </div>
      );
    }

    if (activeView === 'saved') {
      const savedMatches = memberMatches.filter((match) => savedProfileIds.includes(match.id));
      return (
        <div className="ss2-view-page">
          <div className="ss2-view-heading"><p className="ss2-kicker">PEOPLE YOU BOOKMARKED</p><h1>Saved Profiles</h1><p>Keep interesting skill partners close at hand.</p></div>
          {directoryLoading || membersError
            ? <MatchCards large matches={savedMatches} savedProfileIds={savedProfileIds} onToggleSave={handleSavedProfileToggle} requestedProfileIds={requestedProfileIds} onSendRequest={handleSendRequest} onChoose={navigate} onViewProfile={openMemberProfile} loading={directoryLoading} error={membersError} />
            : savedMatches.length
              ? <MatchCards large matches={savedMatches} savedProfileIds={savedProfileIds} onToggleSave={handleSavedProfileToggle} requestedProfileIds={requestedProfileIds} onSendRequest={handleSendRequest} onChoose={navigate} onViewProfile={openMemberProfile} />
              : <section className="ss2-panel ss2-saved-empty"><span className="ss2-chat-icon"><Icon name="bookmark" /></span><h2>No saved profiles yet</h2><p>Save a profile from Matches to find it here later.</p><button className="ss2-primary-button" type="button" onClick={() => navigate('matches')}>Browse matches</button></section>}
        </div>
      );
    }

    if (activeView === 'help') {
      return (
        <div className="ss2-view-page ss2-help-page">
          <div className="ss2-view-heading"><p className="ss2-kicker">HERE TO HELP</p><h1>Help Center</h1><p>Quick answers to common SkillSwap questions.</p></div>
          <section className="ss2-panel ss2-faq-list">
            <details><summary>How does a skill swap work?</summary><p>Find someone whose skills complement yours, agree on a session, and take turns teaching and learning.</p></details>
            <details><summary>How do I update my profile?</summary><p>Open the account menu, choose Profile, update your details, then select Save Profile.</p></details>
            <details><summary>How do I save a profile?</summary><p>Open Matches and select the bookmark button on a profile. Saved people appear under Saved Profiles.</p></details>
            <details><summary>Can I change my profile photo?</summary><p>Choose Change Avatar on your Profile page, select a PNG, JPEG, or WebP image, and save your profile.</p></details>
          </section>
          <section className="ss2-panel ss2-help-actions"><div><h2>Need more help?</h2><p>Check how SkillSwap works or review your profile settings.</p></div><button type="button" className="ss2-secondary-button" onClick={() => navigate('profile')}>Open profile</button></section>
          <section className="ss2-panel ss2-report-issue">
            <div>
              <p className="ss2-kicker">WE’RE HERE TO HELP</p>
              <h2>Report issue</h2>
              <p>If something isn’t working as expected, email our developers and include a short description of the issue.</p>
            </div>
            <ul aria-label="Developer contact emails">
              <li><a href="mailto:1da24cs045@drait.edu.in">1da24cs045@drait.edu.in</a></li>
              <li><a href="mailto:1da24cs047@drait.edu.in">1da24cs047@drait.edu.in</a></li>
              <li><a href="mailto:1da24cs067@drait.edu.in">1da24cs067@drait.edu.in</a></li>
            </ul>
          </section>
        </div>
      );
    }

    if (activeView === 'dashboard') {
      return (
        <div className="ss2-dashboard-grid">
          <div className="ss2-main-column">
            <section className="ss2-panel ss2-activity-panel">
              <div className="ss2-panel-heading">
                <h1>Activity</h1>
                <label className="ss2-range-select">
                  <span className="ss2-visually-hidden">Activity time range</span>
                  <select value={activityRange} onChange={(event) => setActivityRange(event.target.value)}>
                    <option>Today</option><option>This week</option><option>This month</option>
                  </select>
                </label>
              </div>
              <div className="ss2-empty-activity">
                <span className="ss2-activity-orbit"><Icon name="calendar" size={27} /></span>
                <h2>Ready for your first SkillSwap session?</h2>
                <p>Book a session to start tracking<br className="ss2-desktop-break" /> your activity and earning XP.</p>
                <button className="ss2-primary-button" type="button" onClick={() => navigate('calendar')}>
                  Schedule a session
                </button>
                <span className="ss2-range-caption">Showing activity for {activityRange.toLowerCase()}</span>
              </div>
            </section>
            <MatchCards matches={memberMatches} savedProfileIds={savedProfileIds} onToggleSave={handleSavedProfileToggle} requestedProfileIds={requestedProfileIds} onSendRequest={handleSendRequest} onChoose={navigate} onViewProfile={openMemberProfile} loading={directoryLoading} error={membersError} />
          </div>
          <div className="ss2-side-column">
            {renderCalendar()}
            <section className="ss2-panel ss2-up-next">
              <p className="ss2-kicker">YOUR NEXT STEP</p>
              <h2>Make time for learning</h2>
              <p>Pick a day on the calendar and find someone to swap skills with.</p>
              <button type="button" className="ss2-text-button" onClick={() => navigate('matches')}>
                Explore matches <Icon name="arrow" size={16} />
              </button>
            </section>
          </div>
        </div>
      );
    }

    if (activeView === 'matches') {
      return (
        <div className="ss2-view-page">
          <div className="ss2-view-heading"><p className="ss2-kicker">YOUR NEXT COLLABORATION</p><h1>Find your match</h1><p>Meet people who can teach what you want to learn.</p></div>
          <div className="ss2-match-filters">
            <label className="ss2-match-search"><span className="ss2-visually-hidden">Search matches</span><Icon name="users" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search people and skills" /></label>
            <label className="ss2-skill-filter">
              <span className="ss2-visually-hidden">Filter by skill</span>
              <select value={skillFilter} onChange={(event) => setSkillFilter(event.target.value)}>
                <option value="">All skills</option>
                {SKILL_FILTER_OPTIONS.map((skill) => <option key={skill} value={skill}>{skill}</option>)}
              </select>
            </label>
          </div>
          <MatchCards
            large
            matches={filteredMatches}
            savedProfileIds={savedProfileIds}
            onToggleSave={handleSavedProfileToggle}
            requestedProfileIds={requestedProfileIds}
            onSendRequest={handleSendRequest}
            onChoose={navigate}
            onViewProfile={openMemberProfile}
            loading={directoryLoading}
            error={membersError}
            emptyMessage={memberMatches.length ? 'No matches found. Try a different search.' : 'No other members have joined yet.'}
          />
        </div>
      );
    }

    if (activeView === 'meetings') {
      return (
        <div className="ss2-view-page ss2-meetings-page">
          <div className="ss2-view-heading">
            <p className="ss2-kicker">YOUR SCHEDULE</p>
            <h1>Meetings</h1>
            <p>View upcoming meetings and manage the ones you scheduled.</p>
            <button type="button" className="ss2-primary-button" onClick={() => navigate('calendar')}>
              Schedule a meeting
            </button>
          </div>
          {meetingError && <p className="ss2-calendar-error" role="alert">{meetingError}</p>}
          {calendarLoading && user ? (
            <p className="ss2-calendar-note" role="status">Loading meetings…</p>
          ) : calendarSessions.length ? (
            <div className="ss2-meetings-list">
              {calendarSessions.map((session) => (
                <article className="ss2-panel ss2-meeting-card" key={session.id}>
                  {editingMeetingId === session.id && session.canManage && meetingEditDraft ? (
                    <form className="ss2-calendar-form ss2-meeting-edit-form" onSubmit={handleUpdateMeeting}>
                      <label className="ss2-field">
                        <span>Meeting title</span>
                        <input
                          required
                          maxLength={120}
                          value={meetingEditDraft.title}
                          onChange={(event) => setMeetingEditDraft((current) => ({ ...current, title: event.target.value }))}
                        />
                      </label>
                      <label className="ss2-field">
                        <span>Date and time</span>
                        <input
                          required
                          type="datetime-local"
                          min={minimumSessionStart}
                          value={meetingEditDraft.startsAt}
                          onChange={(event) => setMeetingEditDraft((current) => ({ ...current, startsAt: event.target.value }))}
                        />
                      </label>
                      <label className="ss2-field">
                        <span>Notes (optional)</span>
                        <textarea
                          rows={3}
                          maxLength={1000}
                          value={meetingEditDraft.description}
                          onChange={(event) => setMeetingEditDraft((current) => ({ ...current, description: event.target.value }))}
                        />
                      </label>
                      <div className="ss2-meeting-actions">
                        <button className="ss2-secondary-button" type="button" onClick={() => {
                          setEditingMeetingId('');
                          setMeetingEditDraft(null);
                        }}>Cancel</button>
                        <button className="ss2-primary-button" type="submit" disabled={meetingActionId === session.id}>
                          {meetingActionId === session.id ? 'Saving…' : 'Save changes'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="ss2-meeting-details">
                        <strong>{session.title}</strong>
                        <span>With {session.peerName}</span>
                        <time dateTime={session.startsAt}>
                          {new Date(session.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                          {' · '}{session.durationMinutes} min · {session.priceCP} CP
                        </time>
                        {session.status === 'pending_acceptance' && (
                          <span className="ss2-notification-status">
                            {session.canManage ? 'Waiting for candidate approval' : 'Review this proposal in notifications'}
                          </span>
                        )}
                        {session.description && <p>{session.description}</p>}
                      </div>
                      <div className="ss2-meeting-actions">
                        {session.status === 'scheduled' && session.meetUrl ? (
                          <a className="ss2-meeting-link" href={session.meetUrl} target="_blank" rel="noreferrer">Join Meet</a>
                        ) : session.status === 'scheduled' && session.eventUrl ? (
                          <a className="ss2-meeting-link" href={session.eventUrl} target="_blank" rel="noreferrer">Open event</a>
                        ) : session.status !== 'scheduled' ? (
                          <span className="ss2-notification-status">Awaiting candidate acceptance</span>
                        ) : null}
                        {session.canManage && session.status === 'scheduled' && (
                          <button
                            className="ss2-secondary-button"
                            type="button"
                            disabled={meetingActionId === session.id}
                            onClick={() => startEditingMeeting(session)}
                          >Edit</button>
                        )}
                        {session.canManage && ['scheduled', 'pending_acceptance'].includes(session.status) && (
                          <>
                            <button
                              className="ss2-danger-button"
                              type="button"
                              disabled={meetingActionId === session.id}
                              onClick={() => handleDeleteMeeting(session)}
                            >{meetingActionId === session.id ? 'Deleting…' : 'Delete'}</button>
                          </>
                        )}
                      </div>
                    </>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <section className="ss2-panel ss2-calendar-empty">
              <h2>No meetings scheduled</h2>
              <p>Your upcoming meetings will appear here.</p>
            </section>
          )}
        </div>
      );
    }

    if (activeView === 'calendar') {
      return (
        <div className="ss2-calendar-view">
          <div className="ss2-view-heading">
            <p className="ss2-kicker">MAKE TIME FOR A SKILL SWAP</p>
            <h1>Your calendar</h1>
            <p>Choose a day and schedule a Google Meet with an accepted connection.</p>
          </div>
          {renderCalendar()}
          {calendarError && <p className="ss2-calendar-error" role="alert">{calendarError}</p>}
          <section className="ss2-panel ss2-calendar-booking">
            <div className="ss2-panel-heading">
              <div><p className="ss2-kicker">PLAN A SESSION</p><h2>Schedule a meeting</h2></div>
            </div>
            {calendarLoading && user ? (
              <p className="ss2-calendar-note" role="status">Checking Google Calendar connection…</p>
            ) : !user ? (
              <div className="ss2-calendar-connect">
                <p>Sign in to connect Google Calendar and schedule a meeting.</p>
                <a className="ss2-primary-button" href="/login">Sign in</a>
              </div>
            ) : calendarConnected ? (
              <p className="ss2-calendar-connected" role="status">
                Google Calendar connected as {calendarEmail}. <a href="/api/calendar/google/connect">Reconnect</a>
              </p>
            ) : googleOAuthConfigured ? (
              <div className="ss2-calendar-connect">
                <p>Connect Google Calendar to create an event, invite your partner, and generate a Google Meet link.</p>
                <a className="ss2-primary-button" href="/api/calendar/google/connect">Connect Google Calendar</a>
              </div>
            ) : (
              <p className="ss2-calendar-connect-notice">
                Google Calendar is not configured. Set up the Google OAuth client and enable the Calendar API using the backend README.
              </p>
            )}
            {calendarConnected && !calendarLoading && (
              conversationsError ? (
                <p className="ss2-calendar-error" role="alert">{conversationsError}</p>
              ) : conversationsLoading ? (
                <p className="ss2-calendar-note" role="status">Loading accepted connections…</p>
              ) : conversations.length ? (
                <form className="ss2-calendar-form" onSubmit={handleScheduleSession}>
                  <label className="ss2-field">
                    <span>Meet with</span>
                    <select required value={sessionPeerId} onChange={(event) => setSessionPeerId(event.target.value)}>
                      <option value="">Choose an accepted connection</option>
                      {conversations.map((conversation) => (
                        <option key={conversation.id} value={conversation.id}>{conversation.name}</option>
                      ))}
                    </select>
                  </label>
                  <label className="ss2-field">
                    <span>Meeting title</span>
                    <input required maxLength={120} value={sessionTitle} onChange={(event) => setSessionTitle(event.target.value)} />
                  </label>
                  <div className="ss2-calendar-form-row">
                    <label className="ss2-field">
                      <span>Date and time</span>
                      <input
                        required
                        type="datetime-local"
                        min={minimumSessionStart}
                        value={sessionStartsAt}
                        onChange={(event) => {
                          setSessionStartsAt(event.target.value);
                          if (event.target.value) setSelectedDate(new Date(event.target.value));
                        }}
                      />
                    </label>
                    <label className="ss2-field">
                      <span>Price (CP)</span>
                      <input
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={sessionPriceCP}
                        onChange={(event) => setSessionPriceCP(event.target.value)}
                        placeholder="Enter whole CP amount"
                      />
                    </label>
                  </div>
                  <label className="ss2-field">
                    <span>Notes (optional)</span>
                    <textarea rows={3} maxLength={1000} value={sessionDescription} onChange={(event) => setSessionDescription(event.target.value)} placeholder="What would you like to cover?" />
                  </label>
                  <button className="ss2-primary-button" type="submit" disabled={sessionSaving}>
                    {sessionSaving ? 'Scheduling…' : 'Schedule meeting'}
                  </button>
                </form>
              ) : (
                <div className="ss2-calendar-connect">
                  <p>Accept a connection request before scheduling a meeting with someone.</p>
                  <button type="button" className="ss2-primary-button" onClick={() => navigate('matches')}>Find a match</button>
                </div>
              )
            )}
          </section>
          <section className="ss2-panel ss2-calendar-upcoming">
            <div className="ss2-panel-heading">
              <div><p className="ss2-kicker">YOUR UPCOMING SESSIONS</p><h2>Scheduled meetings</h2></div>
            </div>
            {calendarLoading && user ? (
              <p className="ss2-calendar-note" role="status">Loading sessions…</p>
            ) : calendarSessions.length ? (
              <div className="ss2-calendar-session-list">
                {calendarSessions.map((session) => (
                  <article className="ss2-calendar-session" key={session.id}>
                    <div>
                      <strong>{session.title}</strong>
                      <span>With {session.peerName} · {new Date(session.startsAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · {session.durationMinutes} min · {session.priceCP} CP · {session.status === 'pending_acceptance' ? (session.canManage ? 'Awaiting candidate acceptance' : 'Awaiting your acceptance') : 'Confirmed'}</span>
                    </div>
                    {session.status !== 'scheduled' ? (
                      <span className="ss2-calendar-note">{session.canManage ? 'Waiting for candidate acceptance' : 'Review the proposal in notifications'}</span>
                    ) : session.meetUrl ? (
                      <a href={session.meetUrl} target="_blank" rel="noreferrer">Join Google Meet</a>
                    ) : session.eventUrl ? (
                      <a href={session.eventUrl} target="_blank" rel="noreferrer">Open calendar event</a>
                    ) : (
                      <span className="ss2-calendar-note">Meet link is being prepared</span>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <div className="ss2-calendar-empty">
                <h2>No sessions scheduled</h2>
                <p>Your upcoming sessions will appear here.</p>
              </div>
            )}
          </section>
        </div>
      );
    }

    if (activeView === 'chat') {
      return (
        <div className="ss2-view-page ss2-chat-page">
          <div className="ss2-view-heading"><p className="ss2-kicker">YOUR CONVERSATIONS</p><h1>{selectedConversation ? `Chat with ${selectedConversation.name}` : 'Chat'}</h1><p>Message people who have accepted your connection request.</p></div>
          <div className="ss2-chat-layout">
            <section className="ss2-panel ss2-chat-conversations" aria-label="Connected users">
              <h2>Connected users</h2>
              {conversationsError && <p className="ss2-chat-error" role="alert">{conversationsError}</p>}
              {conversationsLoading
                ? <p className="ss2-chat-list-empty">Loading connections…</p>
                : conversations.length
                  ? conversations.map((conversation) => (
                    <div className={`ss2-chat-contact-row${selectedConversationId === conversation.id ? ' is-active' : ''}`} key={conversation.id}>
                      <button
                        className={`ss2-chat-contact${selectedConversationId === conversation.id ? ' is-active' : ''}`}
                        type="button"
                        aria-pressed={selectedConversationId === conversation.id}
                        onClick={() => setSelectedConversationId(conversation.id)}
                      >
                        <ProfileAvatar name={conversation.name} avatar={conversation.avatar} />
                        <span><strong>{conversation.name}</strong><small>{conversation.lastMessage || 'Start a conversation'}</small></span>
                      </button>
                      <div className="ss2-chat-contact-actions">
                        <button
                          type="button"
                          aria-label={`Start a voice call with ${conversation.name}`}
                          title="Voice call"
                          disabled={Boolean(activeCall) || Boolean(callActionBusy)}
                          onClick={() => handleStartCall(conversation, 'voice')}
                        ><Icon name="phone" size={16} /></button>
                      </div>
                    </div>
                  ))
                  : <p className="ss2-chat-list-empty">Accepted connections will appear here.</p>}
            </section>
            <section className="ss2-panel ss2-chat-conversation" aria-label="Chat messages">
              {selectedConversation
                ? <>
                  <header className="ss2-chat-header">
                    <ProfileAvatar name={selectedConversation.name} avatar={selectedConversation.avatar} />
                    <div><h2>{selectedConversation.name}</h2><span>Connected</span></div>
                    <div className="ss2-chat-header-actions">
                      <button
                        type="button"
                        aria-label={`Start a voice call with ${selectedConversation.name}`}
                        title="Voice call"
                        disabled={Boolean(activeCall) || Boolean(callActionBusy)}
                        onClick={() => handleStartCall(selectedConversation, 'voice')}
                      ><Icon name="phone" size={17} /></button>
                    </div>
                  </header>
                  {(callActionError || chatError) && (
                    <div className="ss2-chat-statuses">
                      {callActionError && <p className="ss2-chat-error" role="alert">{callActionError}</p>}
                      {chatError && <p className="ss2-chat-error" role="alert">{chatError}</p>}
                    </div>
                  )}
                  <div className="ss2-chat-message-list" aria-live="polite">
                    {chatLoading && chatMessages.length === 0
                      ? <p className="ss2-chat-list-empty">Loading messages…</p>
                      : chatMessages.length
                        ? chatMessages.map((message) => (
                          <article
                            className={`ss2-chat-message${message.senderId === user?.id ? ' is-own' : ''}`}
                            key={message.id}
                          >
                            <div className="ss2-chat-bubble">
                              {editingMessageId === message.id ? (
                                <div className="ss2-chat-edit">
                                  <input
                                    aria-label="Edit message"
                                    maxLength={2000}
                                    value={editingMessageDraft}
                                    onChange={(event) => setEditingMessageDraft(event.target.value)}
                                  />
                                  <button type="button" onClick={() => handleEditMessage(message.id)}>Save</button>
                                  <button type="button" onClick={() => {
                                    setEditingMessageId('');
                                    setEditingMessageDraft('');
                                  }}>Cancel</button>
                                </div>
                              ) : (
                                <>
                                  {message.message && <span>{message.message}</span>}
                                  {message.attachment && (
                                    <a
                                      className="ss2-chat-document"
                                      href={message.attachment.data}
                                      download={message.attachment.name}
                                    >
                                      <span aria-hidden="true">DOC</span>
                                      <strong>{message.attachment.name}</strong>
                                      <small>{Math.max(1, Math.ceil(message.attachment.size / 1024))} KB</small>
                                    </a>
                                  )}
                                </>
                              )}
                            </div>
                            {message.senderId === user?.id && editingMessageId !== message.id && (
                              <div className="ss2-chat-message-actions">
                                {!message.attachment && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingMessageId(message.id);
                                      setEditingMessageDraft(message.message || '');
                                    }}
                                  >Edit</button>
                                )}
                                <button type="button" onClick={() => handleDeleteMessage(message.id)}>Delete</button>
                              </div>
                            )}
                            <time dateTime={message.createdAt}>
                              {new Date(message.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                              {message.updatedAt ? ' · edited' : ''}
                            </time>
                          </article>
                        ))
                        : <p className="ss2-chat-list-empty">No messages yet. Send a message to get started.</p>}
                  </div>
                  <form className="ss2-chat-composer" onSubmit={handleChatSubmit}>
                    {chatAttachment && (
                      <div className="ss2-chat-attachment-preview">
                        <span>{chatAttachment.name}</span>
                        <button type="button" aria-label="Remove document" onClick={() => setChatAttachment(null)}>×</button>
                      </div>
                    )}
                    <label className="ss2-chat-attach" title="Attach document">
                      <input type="file" accept=".pdf,.doc,.docx,.txt,.xls,.xlsx,.ppt,.pptx,.csv,.zip" onChange={handleChatAttachment} />
                      <span aria-hidden="true">+</span>
                    </label>
                    <input
                      aria-label="Message"
                      maxLength={2000}
                      value={chatDraft}
                      onChange={(event) => setChatDraft(event.target.value)}
                      placeholder={`Message ${selectedConversation.name}`}
                    />
                    <button type="submit" disabled={chatSending || (!chatDraft.trim() && !chatAttachment)}>
                      {chatSending ? 'Sending…' : 'Send'}
                    </button>
                  </form>
                </>
                : <div className="ss2-chat-empty">
                  <span className="ss2-chat-icon"><Icon name="chat" size={27} /></span>
                  <h2>No accepted connections yet</h2>
                  <p>Accept a connection request to start chatting.</p>
                </div>}
            </section>
          </div>
        </div>
      );
    }

    if (activeView === 'progress') {
      return (
        <div className="ss2-view-page">
          <div className="ss2-view-heading"><p className="ss2-kicker">SMALL STEPS ADD UP</p><h1>Your progress</h1><p>Every session is a step toward a new skill.</p></div>
          <div className="ss2-progress-grid"><article className="ss2-panel ss2-progress-card"><span className="ss2-progress-icon"><Icon name="star" /></span><p>TOTAL EXPERIENCE</p><strong>0 <small>XP</small></strong><span>Start a session to earn your first XP.</span></article><article className="ss2-panel ss2-progress-card"><span className="ss2-progress-icon"><Icon name="chart" /></span><p>CURRENT LEVEL</p><strong>Level 1</strong><span>Your learning journey starts here.</span><div className="ss2-progress-track"><span /></div></article><article className="ss2-panel ss2-progress-card"><span className="ss2-progress-icon"><Icon name="calendar" /></span><p>TIME SHARED</p><strong>0 <small>hrs</small></strong><span>Teach a skill to make an impact.</span></article></div>
        </div>
      );
    }

    return (
      <div className="ss2-view-page ss2-community-page">
        <div className="ss2-view-heading"><p className="ss2-kicker">LEARN TOGETHER</p><h1>Community</h1><p>Celebrate the stories and learning milestones shared by SkillSwap members.</p></div>
        <section className="ss2-community-section" aria-labelledby="ss2-stories-heading">
          <div className="ss2-community-section-heading">
            <div><p className="ss2-kicker">REAL PEOPLE, REAL PROGRESS</p><h2 id="ss2-stories-heading">Success stories</h2></div>
            <button className="ss2-primary-button" type="button" onClick={() => {
              if (!user) {
                window.location.assign('/login');
                return;
              }
              setShowStoryForm(true);
            }}>Share your story</button>
          </div>
          {communityError && <p className="ss2-empty-state" role="alert">{communityError}</p>}
          {communityLoading && communityStories.length === 0 && <p className="ss2-empty-state" role="status">Loading community stories…</p>}
          {!communityLoading && !communityError && communityStories.length === 0 && (
            <p className="ss2-community-empty">No stories shared yet. Be the first to share a learning milestone.</p>
          )}
          {communityStories.length > 0 && (
            <div className="ss2-story-grid">
              {communityStories.map((story) => (
                <article className="ss2-story-card" key={story.id}>
                  <div className="ss2-story-author"><ProfileAvatar name={story.name} /><strong>{story.name}</strong></div>
                  <blockquote>{story.story}</blockquote>
                  <time dateTime={story.createdAt}>{new Date(story.createdAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}</time>
                </article>
              ))}
            </div>
          )}
        </section>
        {showStoryForm && (
          <div className="ss2-modal-backdrop" role="presentation" onMouseDown={(event) => {
            if (event.target === event.currentTarget && !communityStorySaving) setShowStoryForm(false);
          }}>
            <section className="ss2-modal ss2-story-modal" role="dialog" aria-modal="true" aria-labelledby="ss2-story-modal-title">
              <button className="ss2-modal-close" type="button" aria-label="Close" disabled={communityStorySaving} onClick={() => setShowStoryForm(false)}><Icon name="close" /></button>
              <p className="ss2-kicker">YOUR JOURNEY MATTERS</p>
              <h2 id="ss2-story-modal-title">Share your story</h2>
              <p>Tell the community what you learned, taught, or achieved through SkillSwap.</p>
              <form onSubmit={handleCommunityStorySubmit}>
                <label htmlFor="ss2-community-story">Your story</label>
                <textarea id="ss2-community-story" value={communityStoryDraft} maxLength={1000} rows={5} required placeholder="Share a learning moment or milestone…" onChange={(event) => setCommunityStoryDraft(event.target.value)} />
                <small>{communityStoryDraft.length}/1000 characters</small>
                <button className="ss2-primary-button" type="submit" disabled={communityStorySaving}>{communityStorySaving ? 'Sharing…' : 'Post story'}</button>
              </form>
            </section>
          </div>
        )}
        <section className="ss2-community-section" aria-labelledby="ss2-contributors-heading">
          <div className="ss2-community-section-heading"><div><p className="ss2-kicker">CELEBRATING GENEROSITY</p><h2 id="ss2-contributors-heading">Top contributors</h2></div></div>
          {!communityLoading && !communityError && topContributors.length === 0 && (
            <p className="ss2-community-empty">Top contributors will appear here as members earn XP.</p>
          )}
          {topContributors.length > 0 && (
            <div className="ss2-contributor-grid">
              {topContributors.map((contributor, index) => (
                <article className="ss2-contributor-card" key={contributor.id}>
                  <strong className="ss2-contributor-rank">#{index + 1}</strong>
                  <ProfileAvatar name={contributor.name} />
                  <div><strong>{contributor.name}</strong><span>{contributor.experiencePoints.toLocaleString()} XP</span></div>
                </article>
              ))}
            </div>
          )}
        </section>
        <MatchCards matches={memberMatches} savedProfileIds={savedProfileIds} onToggleSave={handleSavedProfileToggle} requestedProfileIds={requestedProfileIds} onSendRequest={handleSendRequest} onChoose={navigate} onViewProfile={openMemberProfile} loading={directoryLoading} error={membersError} />
      </div>
    );
  };

  return (
    <div className={`ss2-app${theme === 'light' ? ' ss2-app--light' : ''}`}>
      <aside className="ss2-sidebar">
        <a className="ss2-brand" href="/" aria-label="SkillSwap Campus home">
          <span>SkillSwap</span> <span className="ss2-brand-campus">Campus</span>
        </a>
        <nav className="ss2-navigation" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => (
            <button className={`ss2-nav-item${activeView === item.id ? ' is-active' : ''}`} key={item.id} type="button" aria-current={activeView === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}>
              <Icon name={item.icon} size={22} /><span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="ss2-sidebar-bottom">
          <a className="ss2-sidebar-help" href="/about"><span>?</span> How SkillSwap works</a>
          <div className="ss2-sidebar-profile"><ProfileAvatar name={displayName} avatar={user?.avatar} /><div><strong>{displayName}</strong><span>{user?.email || 'Your learning journey'}</span></div></div>
        </div>
      </aside>

      <main className="ss2-main">
        <nav className="ss2-topbar" aria-label="Account navigation">
          <button className="ss2-points" type="button" onClick={() => setToast('Credit points are earned by sharing your skills.')}>
            <span className="ss2-points-coin">✦</span><strong>{Number.isFinite(user?.creditPoints) ? user.creditPoints : 200} CP</strong><span className="ss2-points-add"><Icon name="plus" size={19} /></span>
          </button>
          <div className="ss2-top-actions">
            <div className="ss2-popover-wrap">
              <button className="ss2-top-icon" type="button" aria-label="Notifications" aria-expanded={notificationOpen} onClick={() => setNotificationOpen((open) => !open)}><Icon name="bell" />{notificationsEnabled && notifications.length > 0 && <span className="ss2-notification-dot" />}</button>
              {notificationOpen && (
                <div className="ss2-popover ss2-notifications-popover">
                  <strong>{notificationsEnabled ? 'Notifications' : 'Notifications are off'}</strong>
                  {!notificationsEnabled
                    ? <><span>You can turn notifications on in Settings.</span><button type="button" onClick={() => navigate('settings')}>Open settings</button></>
                    : notificationsError
                      ? <span>{notificationsError}</span>
                      : notifications.length
                        ? <div className="ss2-notification-list">{notifications.map((notification) => (
                          <article className="ss2-notification-item" key={notification.id}>
                            <span>{notification.message}</span>
                            <time dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString()}</time>
                            {notification.type === 'meeting_proposal'
                              && notification.status === 'pending'
                              ? <div className="ss2-notification-actions">
                                <button
                                  type="button"
                                  disabled={respondingNotificationIds.includes(notification.id)}
                                  aria-label={`Accept meeting at ${notification.priceCP} CP`}
                                  onClick={() => handleMeetingProposalResponse(notification, 'accept')}
                                >Accept · pay {notification.priceCP} CP</button>
                                <button
                                  type="button"
                                  disabled={respondingNotificationIds.includes(notification.id)}
                                  aria-label="Reject meeting price"
                                  onClick={() => handleMeetingProposalResponse(notification, 'reject')}
                                >Reject</button>
                              </div>
                              : notification.type === 'meeting_proposal'
                                ? <span className="ss2-notification-status">Proposal {notification.status}.</span>
                                : notification.type === 'connection_request'
                              && (notification.status || 'pending') === 'pending'
                              ? <div className="ss2-notification-actions">
                                <button
                                  type="button"
                                  disabled={respondingNotificationIds.includes(notification.id)}
                                  aria-label={`Accept connection request from ${notification.senderName}`}
                                  onClick={() => handleConnectionRequestResponse(notification, 'accept')}
                                >Accept</button>
                                <button
                                  type="button"
                                  disabled={respondingNotificationIds.includes(notification.id)}
                                  aria-label={`Reject connection request from ${notification.senderName}`}
                                  onClick={() => handleConnectionRequestResponse(notification, 'reject')}
                                >Reject</button>
                              </div>
                              : notification.type === 'connection_request'
                                ? <span className="ss2-notification-status">Request {notification.status}.</span>
                                : null}
                          </article>
                        ))}</div>
                        : <span>No notifications yet.</span>}
                </div>
              )}
            </div>
            <ThemeToggle theme={theme} onToggleTheme={onToggleTheme} />
            <div className="ss2-popover-wrap">
              <button className="ss2-profile-button" type="button" aria-expanded={profileOpen} onClick={() => setProfileOpen((open) => !open)}>
                <ProfileAvatar name={displayName} avatar={user?.avatar} /><span>{firstName === 'there' ? 'Learner' : firstName}</span><Icon name="chevronRight" size={17} />
              </button>
              {profileOpen && (
                <div className="ss2-popover ss2-account-menu">
                  <div className="ss2-account-menu-user"><ProfileAvatar name={displayName} avatar={user?.avatar} /><div><strong>{displayName}</strong><span>{user?.email || 'Signed in to SkillSwap'}</span></div></div>
                  {ACCOUNT_MENU.map((item) => (
                    <button className="ss2-account-menu-item" key={item.id} type="button" onClick={() => navigate(item.id)}>
                      <Icon name={item.icon} size={17} /><span>{item.label}</span>
                    </button>
                  ))}
                  <button className="ss2-account-menu-item ss2-account-menu-logout" type="button" onClick={handleSignOut}><Icon name="logout" size={17} /><span>Log Out</span></button>
                </div>
              )}
            </div>
          </div>
        </nav>

        <div className="ss2-content">
          {activeView === 'dashboard' && <div className="ss2-welcome"><span className="ss2-welcome-glow" /><div><p className="ss2-kicker"><span className="ss2-kicker-dot" /> YOUR SKILLS, IN MOTION</p><h1>Good to see you, {firstName}<span>✳</span></h1><p>Make today a little more interesting. What would you like to learn?</p></div><div className="ss2-welcome-art" aria-hidden="true"><span className="ss2-orbit ss2-orbit-one" /><span className="ss2-orbit ss2-orbit-two" /><span className="ss2-art-spark">✳</span><span className="ss2-art-coin">↔</span><span className="ss2-art-label">SKILLS · SHARED</span></div></div>}
          {renderPage()}
          <footer className="ss2-footer"><span>Learn something. Teach something. Repeat.</span><a href="/about">About SkillSwap</a></footer>
        </div>
      </main>
      {incomingCall && (
        <div className="ss2-call-backdrop">
          <section className="ss2-incoming-call" role="alertdialog" aria-modal="true" aria-labelledby="ss2-incoming-call-title">
            <p className="ss2-kicker">INCOMING VOICE CALL</p>
            <h2 id="ss2-incoming-call-title">{incomingCall.peerName}</h2>
            <p>Would you like to accept this call?</p>
            <div className="ss2-incoming-call-actions">
              <button
                type="button"
                className="is-accept"
                disabled={Boolean(callActionBusy)}
                onClick={() => handleCallAction(incomingCall.id, 'accept')}
              >Accept</button>
              <button
                type="button"
                className="is-danger"
                disabled={Boolean(callActionBusy)}
                onClick={() => handleCallAction(incomingCall.id, 'decline')}
              >Decline</button>
            </div>
            {callActionError && <p className="ss2-chat-error" role="alert">{callActionError}</p>}
          </section>
        </div>
      )}
      {activeCall?.status === 'ringing' && activeCall.initiatedByMe && (
        <div className="ss2-call-backdrop">
          <section className="ss2-incoming-call" role="dialog" aria-modal="true" aria-labelledby="ss2-outgoing-call-title">
            <p className="ss2-kicker">CALLING</p>
            <h2 id="ss2-outgoing-call-title">{activeCall.peerName}</h2>
            <p>Waiting for them to answer…</p>
            <button
              type="button"
              className="is-danger"
              disabled={Boolean(callActionBusy)}
              onClick={() => handleCallAction(activeCall.id, 'cancel')}
            >Cancel call</button>
            {callActionError && <p className="ss2-chat-error" role="alert">{callActionError}</p>}
          </section>
        </div>
      )}
      {activeCall?.status === 'accepted' && (
        <LiveKitCallPanel
          key={activeCall.id}
          call={activeCall}
          onEnd={(callId) => handleCallAction(callId, 'end')}
        />
      )}
      {toast && <div className="ss2-toast" role="status">{toast}</div>}
    </div>
  );
}

export default DashboardPage;

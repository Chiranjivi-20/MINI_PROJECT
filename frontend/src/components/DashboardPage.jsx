// Renders the classic dashboard with skill discovery and session summaries.
import { useEffect, useMemo, useState } from 'react';
import ThemeToggle from './ThemeToggle';
import './DashboardPage.css';

const SKILLS = [
  { name: 'Figma for beginners', category: 'Design', teacher: 'Maya Chen', rating: '4.9', sessions: 28, duration: '45 min', initials: 'MC', color: 'lilac', icon: '✳' },
  { name: 'Build your first website', category: 'Technology', teacher: 'Jordan Lee', rating: '5.0', sessions: 42, duration: '60 min', initials: 'JL', color: 'mint', icon: '</>' },
  { name: 'Conversational Spanish', category: 'Languages', teacher: 'Sofia Rivera', rating: '4.8', sessions: 19, duration: '30 min', initials: 'SR', color: 'peach', icon: 'Aa' },
  { name: 'Guitar: chords to songs', category: 'Music', teacher: 'Alex Morgan', rating: '4.9', sessions: 36, duration: '45 min', initials: 'AM', color: 'blue', icon: '♫' },
  { name: 'Present with confidence', category: 'Personal growth', teacher: 'Priya Nair', rating: '4.9', sessions: 24, duration: '30 min', initials: 'PN', color: 'pink', icon: '✦' },
  { name: 'Everyday photography', category: 'Creative', teacher: 'Noah Kim', rating: '4.7', sessions: 16, duration: '45 min', initials: 'NK', color: 'gold', icon: '◉' },
];

const SESSIONS = [
  { day: 'TODAY', time: '4:30 PM', title: 'Intro to Figma components', person: 'with Maya Chen', initials: 'MC', color: 'lilac', type: 'Learning' },
  { day: 'THU, JUN 20', time: '11:00 AM', title: 'Spanish conversation', person: 'with Sofia Rivera', initials: 'SR', color: 'peach', type: 'Teaching' },
];

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: 'grid' },
  { id: 'discover', label: 'Discover skills', icon: 'compass' },
  { id: 'sessions', label: 'My sessions', icon: 'calendar', count: '2' },
];

function Icon({ name, size = 18 }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    compass: <><circle cx="12" cy="12" r="9" /><path d="m15.8 8.2-2.4 5.2-5.2 2.4 2.4-5.2 5.2-2.4Z" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 16l.9 2.1L22 19l-2.1.9L19 22l-.9-2.1L16 19l2.1-.9L19 16Z" /></>,
    chevron: <path d="m9 18 6-6-6-6" />,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function DashboardPage({ theme, onToggleTheme }) {
  const [user, setUser] = useState(null);
  const [mySkills, setMySkills] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('For you');
  const [requestedSkills, setRequestedSkills] = useState([]);
  const [showNewSkill, setShowNewSkill] = useState(false);
  const [toast, setToast] = useState('');
  const [notificationOpen, setNotificationOpen] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) return null;
        const result = await response.json();
        return result.user || null;
      })
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        if (active) setUser(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const filteredSkills = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...mySkills, ...SKILLS].filter((skill) => {
      const matchesSearch = !query
        || `${skill.name} ${skill.category} ${skill.teacher}`.toLowerCase().includes(query);
      const matchesCategory = category === 'For you'
        || category === 'Trending'
        || skill.category === category;
      return matchesSearch && matchesCategory;
    });
  }, [category, mySkills, search]);

  const handleRequest = (skill) => {
    setRequestedSkills((current) => current.includes(skill.name) ? current : [...current, skill.name]);
    setToast(`Request to ${skill.teacher} added in this preview.`);
  };

  const handleCreateSkill = (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = formData.get('skill').trim();
    const skillCategory = formData.get('category');
    const ownerName = user?.name || 'You';
    setMySkills((current) => [{
      name,
      category: skillCategory,
      teacher: ownerName,
      rating: 'New',
      sessions: 0,
      duration: '45 min',
      initials: ownerName.slice(0, 2).toUpperCase(),
      color: 'gold',
      icon: '✦',
      isOwn: true,
    }, ...current]);
    setShowNewSkill(false);
    setCategory('For you');
    setSearch('');
    setToast(`${name} added to your skills in this preview.`);
  };

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'there';

  return (
    <div className="swap-dashboard" data-theme={theme}>
      <aside className="swap-sidebar">
        <a className="swap-brand" href="/" aria-label="SkillSwap home">
          <span className="swap-brand-mark" aria-hidden="true"><span /></span>
          <span>skillswap<span className="swap-brand-dot">.</span></span>
        </a>

        <p className="swap-nav-label">WORKSPACE</p>
        <nav className="swap-nav" aria-label="Dashboard">
          {NAV_ITEMS.map((item) => (
            <a
              className={`swap-nav-item${item.id === 'overview' ? ' is-active' : ''}`}
              href={`#${item.id}`}
              key={item.id}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.count && <span className="swap-nav-count">{item.count}</span>}
            </a>
          ))}
        </nav>

        <div className="swap-sidebar-spacer" />
        <section className="swap-credit-card" aria-label="Time credit balance">
          <div className="swap-credit-heading">
            <span className="swap-credit-icon">◷</span>
            <span>TIME CREDITS</span>
          </div>
          <strong>2.5 <small>hrs</small></strong>
          <p>Teach a skill to earn more.</p>
          <a href="#discover">Explore skills <Icon name="arrow" size={15} /></a>
        </section>
        <div className="swap-sidebar-profile">
          <span className="swap-avatar swap-avatar--profile">{user?.name?.slice(0, 1).toUpperCase() || 'S'}</span>
          <span className="swap-profile-copy">
            <strong>{user?.name || 'SkillSwap learner'}</strong>
            <small>{user?.email || 'Your learning journey'}</small>
          </span>
          <Icon name="chevron" size={16} />
        </div>
      </aside>

      <main className="swap-main">
        <header className="swap-topbar">
          <div className="swap-breadcrumb"><span>Workspace</span><Icon name="chevron" size={14} /><strong>Overview</strong></div>
          <div className="swap-top-actions">
            <label className="swap-search">
              <Icon name="search" size={17} />
              <input
                type="search"
                placeholder="Search skills, people..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Search skills and people"
              />
              <kbd>⌘ K</kbd>
            </label>
            <div className="swap-notification-wrap">
              <button
                className="swap-icon-button"
                type="button"
                aria-label="Notifications"
                aria-expanded={notificationOpen}
                onClick={() => setNotificationOpen((open) => !open)}
              >
                <Icon name="bell" />
                <span className="swap-notification-dot" />
              </button>
              {notificationOpen && (
                <div className="swap-notification-popover">
                  <strong>You’re all caught up</strong>
                  <span>New session updates will show up here.</span>
                </div>
              )}
            </div>
            <ThemeToggle theme={theme} onToggleTheme={onToggleTheme} />
            <span className="swap-avatar swap-avatar--top">{user?.name?.slice(0, 1).toUpperCase() || 'S'}</span>
          </div>
        </header>

        <div className="swap-content">
          <section className="swap-welcome" id="overview">
            <div className="swap-welcome-copy">
              <p className="swap-eyebrow"><span className="swap-live-dot" /> YOUR SKILLS, IN MOTION</p>
              <h1>Good to see you, {firstName}<span className="swap-wave">✳</span></h1>
              <p>Make today a little more interesting. What would you like to learn?</p>
              <a className="swap-primary-button" href="#discover">
                Find your next skill <Icon name="arrow" size={17} />
              </a>
            </div>
            <div className="swap-welcome-art" aria-hidden="true">
              <span className="swap-art-orbit swap-art-orbit--one" />
              <span className="swap-art-orbit swap-art-orbit--two" />
              <span className="swap-art-spark swap-art-spark--one">✳</span>
              <span className="swap-art-spark swap-art-spark--two">✦</span>
              <div className="swap-art-coin"><span>↔</span></div>
              <span className="swap-art-label">TIME WELL SPENT</span>
            </div>
          </section>

          <section className="swap-stats" aria-label="Your progress">
            <article className="swap-stat-card">
              <span className="swap-stat-icon swap-stat-icon--mint"><Icon name="spark" /></span>
              <div><p>TOTAL EXPERIENCE</p><strong>0 <small>XP</small></strong></div>
              <span className="swap-stat-note">Your journey starts here</span>
            </article>
            <article className="swap-stat-card">
              <span className="swap-stat-icon swap-stat-icon--lilac">↗</span>
              <div><p>CURRENT LEVEL</p><strong>Level 1</strong></div>
              <span className="swap-stat-note">Keep learning to level up</span>
            </article>
            <article className="swap-stat-card">
              <span className="swap-stat-icon swap-stat-icon--peach"><Icon name="clock" /></span>
              <div><p>TIME SHARED</p><strong>0 <small>hrs</small></strong></div>
              <span className="swap-stat-note">Every hour makes a difference</span>
            </article>
          </section>

          <section className="swap-section swap-section--sessions" id="sessions">
            <div className="swap-section-heading">
              <div>
                <p className="swap-eyebrow">KEEP THE MOMENTUM</p>
                <h2>Coming up</h2>
              </div>
              <a className="swap-text-link" href="#sessions">View schedule <Icon name="arrow" size={15} /></a>
            </div>
            <div className="swap-session-list">
              {SESSIONS.map((session) => (
                <article className="swap-session" key={session.title}>
                  <div className="swap-session-date"><strong>{session.day}</strong><span>{session.time}</span></div>
                  <span className={`swap-avatar swap-avatar--${session.color}`}>{session.initials}</span>
                  <div className="swap-session-copy"><strong>{session.title}</strong><span>{session.person}</span></div>
                  <span className={`swap-session-type swap-session-type--${session.type.toLowerCase()}`}>{session.type}</span>
                  <button className="swap-session-more" type="button" aria-label={`More options for ${session.title}`} onClick={() => setToast(`Session details: ${session.title}`)}>
                    <Icon name="chevron" size={17} />
                  </button>
                </article>
              ))}
            </div>
          </section>

          <section className="swap-section swap-section--discover" id="discover">
            <div className="swap-section-heading swap-discover-heading">
              <div>
                <p className="swap-eyebrow">A LITTLE KNOWLEDGE GOES A LONG WAY</p>
                <h2>Find your next thing</h2>
              </div>
              <button className="swap-outline-button" type="button" onClick={() => setShowNewSkill(true)}>
                <Icon name="plus" size={17} /> Share a skill
              </button>
            </div>
            <div className="swap-skill-filters" role="group" aria-label="Filter skills">
              {['For you', 'Trending', 'Design', 'Technology', 'Languages', 'Music'].map((filter) => (
                <button
                  type="button"
                  className={category === filter ? 'is-selected' : ''}
                  key={filter}
                  onClick={() => setCategory(filter)}
                >
                  {filter}
                </button>
              ))}
            </div>
            {filteredSkills.length ? (
              <div className="swap-skill-grid">
                {filteredSkills.map((skill) => (
                  <article className="swap-skill-card" key={skill.name}>
                    <div className={`swap-skill-art swap-skill-art--${skill.color}`}>
                      <span className="swap-skill-art-mark">{skill.icon}</span>
                      <span className="swap-skill-category">{skill.category}</span>
                      <span className="swap-skill-art-spark">✳</span>
                    </div>
                    <div className="swap-skill-card-body">
                      <h3>{skill.name}</h3>
                      <div className="swap-skill-teacher">
                        <span className={`swap-avatar swap-avatar--${skill.color}`}>{skill.initials}</span>
                        <span>{skill.teacher}</span>
                        <span className="swap-rating">{skill.rating === 'New' ? 'NEW' : `★ ${skill.rating}`}</span>
                      </div>
                      <div className="swap-skill-card-footer">
                        <span><Icon name="clock" size={14} /> {skill.duration}</span>
                        <button
                          type="button"
                          className={skill.isOwn || requestedSkills.includes(skill.name) ? 'is-requested' : ''}
                          onClick={() => handleRequest(skill)}
                          disabled={skill.isOwn || requestedSkills.includes(skill.name)}
                        >
                          {skill.isOwn ? 'Your listing' : requestedSkills.includes(skill.name) ? 'Requested' : 'Request'}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="swap-empty-state">
                <Icon name="search" size={24} />
                <strong>No skills found</strong>
                <span>Try another search or choose a different category.</span>
              </div>
            )}
          </section>

          <footer className="swap-footer">
            <span>Small exchanges. Big possibilities.</span>
            <a href="/">About SkillSwap</a>
          </footer>
        </div>
      </main>

      {showNewSkill && (
        <div className="swap-modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowNewSkill(false);
        }}>
          <section className="swap-modal" role="dialog" aria-modal="true" aria-labelledby="swap-modal-title">
            <button className="swap-modal-close" type="button" aria-label="Close" onClick={() => setShowNewSkill(false)}>
              <Icon name="close" />
            </button>
            <p className="swap-eyebrow">GIVE WHAT YOU KNOW</p>
            <h2 id="swap-modal-title">Share a skill</h2>
            <p className="swap-modal-copy">Every skill has value. Tell the community what you can teach.</p>
            <form onSubmit={handleCreateSkill}>
              <label htmlFor="swap-skill-name">Skill name</label>
              <input id="swap-skill-name" name="skill" placeholder="e.g. Intro to watercolor" required />
              <label htmlFor="swap-skill-category">Category</label>
              <select id="swap-skill-category" name="category" defaultValue="Creative">
                <option>Creative</option>
                <option>Technology</option>
                <option>Languages</option>
                <option>Music</option>
                <option>Personal growth</option>
              </select>
              <button className="swap-primary-button" type="submit">Save skill draft <Icon name="arrow" size={16} /></button>
            </form>
          </section>
        </div>
      )}
      {toast && <div className="swap-toast" role="status">{toast}</div>}
    </div>
  );
}

export default DashboardPage;

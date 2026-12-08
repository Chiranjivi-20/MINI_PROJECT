// Builds the home page with its skill categories, 3D globe, and contact details.
import SkillGlobe from './SkillGlobe';
import Navbar from '../components/Navbar';
import './landing.css';

const CATEGORIES = [
  { tone: 'tech', label: 'Tech' },
  { tone: 'design', label: 'Design and media' },
  { tone: 'music', label: 'Music' },
  { tone: 'language', label: 'Languages' },
  { tone: 'life', label: 'Life skills' },
];

const SKILLS = [
  { label: 'Python', tone: 'tech' },
  { label: 'Guitar', tone: 'music' },
  { label: 'Spanish', tone: 'language' },
  { label: 'Sketching', tone: 'design' },
  { label: 'Public speaking', tone: 'life' },
  { label: 'React', tone: 'tech' },
  { label: 'Piano', tone: 'music' },
  { label: 'Hindi', tone: 'language' },
  { label: 'UI design', tone: 'design' },
  { label: 'Resume review', tone: 'life' },
  { label: 'Data analysis', tone: 'tech' },
  { label: 'Singing', tone: 'music' },
  { label: 'Kannada', tone: 'language' },
  { label: 'Photography', tone: 'design' },
  { label: 'Chess', tone: 'life' },
  { label: 'Excel', tone: 'tech' },
  { label: 'Music production', tone: 'music' },
  { label: 'French', tone: 'language' },
  { label: 'Video editing', tone: 'design' },
  { label: 'Cooking', tone: 'life' },
];

const CONTACTS = [
  { name: 'Chinmayi R', email: '1da24cs045@drait.edu.in' },
  { name: 'Chiranjivi M Raju', email: '1da24cs047@drait.edu.in' },
  { name: 'Haardik Suresh', email: '1da24cs067@drait.edu.in' },
];

export default function LandingPage({ theme, onToggleTheme }) {
  return (
    <div className="ss" data-theme={theme}>
      <Navbar
        currentPage="home"
        theme={theme}
        onToggleTheme={onToggleTheme}
      />

      <main>
        <section className="ss-hero">
          <div className="ss-copy">
            <h1>Teach what you know. Learn what you don’t.</h1>
            <p>
              Swap an hour of your skill for an hour of someone else’s. Students,
              teachers and working professionals trade time credits instead of money.
            </p>
            <ul className="ss-legend" aria-label="Skill categories">
              {CATEGORIES.map((c) => (
                <li key={c.tone} className={`ss-legend-item tone-${c.tone}`}>
                  {c.label}
                </li>
              ))}
            </ul>
          </div>

          <div className="ss-stage" aria-hidden="true">
            <SkillGlobe />
          </div>
        </section>

        <section className="ss-skill-showcase" aria-labelledby="skill-showcase-title">
          <div className="ss-skill-showcase-heading">
            <p className="ss-skill-showcase-eyebrow">Share what skill you know</p>
            <h2 id="skill-showcase-title">For example</h2>
          </div>
          <div className="ss-skill-marquee">
            <div className="ss-skill-track">
              {[false, true].map((duplicate) => (
                <ul
                  className="ss-skill-group"
                  key={duplicate ? 'duplicate' : 'skills'}
                  aria-hidden={duplicate || undefined}
                >
                  {SKILLS.map(({ label, tone }) => (
                    <li className={`ss-skill-pill tone-${tone}`} key={label}>
                      {label}
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="ss-footer">
        <h2>Contact details</h2>
        <ul className="ss-contacts">
          {CONTACTS.map(({ name, email }) => (
            <li className="ss-contact" key={email}>
              <h3>{name}</h3>
              <a href={`mailto:${email}`}>{email}</a>
            </li>
          ))}
        </ul>
      </footer>
    </div>
  );
}

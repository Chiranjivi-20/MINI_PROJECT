// Presents the platform overview, process steps, and an example skill exchange.
import Navbar from '../components/Navbar';
import './landing.css';
import './about.css';

const PLATFORM_STEPS = [
  {
    title: 'User Registration',
    text: 'Users register and create an account on the platform.',
  },
  {
    title: 'Profile and Skill Selection',
    text: 'Users specify skills they can teach, skills they want to learn, proficiency, availability, and preferred learning mode.',
  },
  {
    title: 'Skill Matching and Recommendations',
    text: 'The system compares user profiles and recommends compatible partners based on skills, availability, ratings, and exchange history.',
  },
  {
    title: 'Exchange Request and Scheduling',
    text: 'Users send, accept, or decline exchange requests and arrange a mutually convenient session.',
  },
  {
    title: 'Skill Exchange',
    text: 'The selected partner teaches the chosen skill through an online or in-person session.',
  },
  {
    title: 'Time-Credit Transfer',
    text: 'After both participants confirm completion, credits are transferred from the learner to the skill provider, and the transaction is recorded.',
  },
  {
    title: 'Ratings and Feedback',
    text: 'Participants rate and review the completed session, helping build trust and improve future recommendations.',
  },
];

const EXAMPLE_STEPS = [
  'Both persons register on the platform and add their teaching and learning skills to their profiles.',
  'The matching system identifies that their skills complement each other and recommends them as potential partners.',
  'They send and accept an exchange request and schedule a mutually convenient session.',
  'Person B teaches graphic design to Person A. After the session is completed and confirmed, Person B earns time credits.',
  'Person A can use those credits to learn another skill from a different person, such as web development.',
  'Both persons submit ratings and feedback after their session, and the system updates their exchange histories.',
];

export default function AboutPage({ theme, onToggleTheme }) {
  return (
    <div className="ss ss-about-page" data-theme={theme}>
      <Navbar currentPage="about" theme={theme} onToggleTheme={onToggleTheme} />

      <main className="ss-about">
        <section className="ss-about-intro" aria-labelledby="about-title">
          <p className="ss-about-eyebrow">Learn together. Grow together.</p>
          <h1 id="about-title">About SkillSwap Campus</h1>
          <p>
            SkillSwap Campus is a web-based, peer-to-peer skill exchange platform
            designed to connect students, teachers, working professionals, and
            other individuals who want to learn new skills and share their
            existing knowledge without monetary payments. The platform allows
            every user to act as both a learner and a skill provider by creating
            a profile, listing the skills they can teach, identifying the skills
            they want to learn, and specifying their availability and preferred
            learning mode, either online or in person.
          </p>
          <p>
            Traditional learning platforms often require paid subscriptions or
            course fees, while informal learning methods lack proper
            organization, partner matching, scheduling, and progress tracking.
            SkillSwap Campus addresses these limitations by providing a
            centralized platform for structured and collaborative learning. It
            uses a time-credit-based exchange system, where users earn credits
            by teaching others and spend those credits to learn from other users.
          </p>
          <p>
            The platform incorporates a reciprocal skill-matching and
            recommendation system that identifies suitable learning partners
            based on skill compatibility, availability, proficiency, ratings,
            and previous exchanges. It also provides session scheduling, credit
            management, exchange history, and feedback facilities to encourage
            fairness, accountability, and trust. Overall, SkillSwap Campus aims
            to create an accessible and collaborative learning environment that
            promotes knowledge sharing, continuous skill development, and
            community interaction.
          </p>
        </section>

        <section className="ss-about-section" aria-labelledby="platform-steps-title">
          <div className="ss-about-section-heading">
            <p className="ss-about-eyebrow">From sign-up to shared knowledge</p>
            <h2 id="platform-steps-title">How the platform works</h2>
          </div>
          <ol className="ss-about-steps">
            {PLATFORM_STEPS.map(({ title, text }) => (
              <li className="ss-about-step" key={title}>
                <span className="ss-about-step-number" aria-hidden="true" />
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="ss-about-section ss-about-example" aria-labelledby="example-title">
          <div className="ss-about-section-heading">
            <p className="ss-about-eyebrow">A simple skill swap</p>
            <h2 id="example-title">Example of how the platform works</h2>
          </div>
          <p className="ss-about-example-intro">
            Person A knows Python programming but wants to learn graphic design.
            Person B knows graphic design and wants to learn Python.
          </p>
          <ol className="ss-about-example-steps">
            {EXAMPLE_STEPS.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <aside className="ss-about-credit-note">
            <h3>Time credits value time, not money</h3>
            <p>
               One hour of teaching earns one
              credit, and one hour of learning costs one credit.
            </p>
          </aside>
        </section>
      </main>

      
    </div>
  );
}

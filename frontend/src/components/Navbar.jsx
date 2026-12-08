// Renders the site navigation, current-page links, and optional theme switch.
import ThemeToggle from './ThemeToggle';

function Navbar({ currentPage, theme, onToggleTheme }) {
  const isAboutPage = currentPage === 'about';

  return (
    <header className={`ss-nav${isAboutPage ? '' : ' ss-nav--home'}`}>
      <a className="ss-brand" href="/">
        <span className="ss-brand-coin" aria-hidden="true" />
        SkillSwap Campus
      </a>
      <nav className="ss-nav-links" aria-label="Main">
        {onToggleTheme && <ThemeToggle theme={theme} onToggleTheme={onToggleTheme} />}
        {isAboutPage && <a href="/">Home</a>}
        <a href="/about" aria-current={isAboutPage ? 'page' : undefined}>
          About
        </a>
        <a className="ss-btn ss-btn--small" href="/login">
          <span className="ss-nav-cta-full">Get Started</span>
          <span className="ss-nav-cta-short">Sign In</span>
        </a>
      </nav>
    </header>
  );
}

export default Navbar;

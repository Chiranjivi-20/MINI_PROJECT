// Renders an accessible sun-icon control for switching themes.
import './ThemeToggle.css';

function ThemeToggle({ theme, onToggleTheme }) {
  const isDarkMode = theme === 'dark';

  return (
    <button
      className="ss-theme-toggle"
      type="button"
      aria-label={`Switch to ${isDarkMode ? 'light' : 'dark'} mode`}
      aria-pressed={isDarkMode}
      onClick={onToggleTheme}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {isDarkMode ? (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
          </>
        )}
      </svg>
    </button>
  );
}

export default ThemeToggle;

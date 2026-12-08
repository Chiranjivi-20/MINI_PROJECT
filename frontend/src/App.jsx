// Selects the page to render and manages the app's loading and theme state.
import React, { useEffect, useState } from "react";
import Loading from "./components/Loading";
import Landingpage from "./LandingPage/Landingpage";
import AboutPage from "./LandingPage/AboutPage";
import AuthPage from "./components/AuthPage";
import DashboardPage from "./components/dashboard/DashboardPage";
import "./App.css";

const THEME_STORAGE_KEY = "skillswap-home-theme";

function App() {
  const [loading, setLoading] = useState(true);
  const [theme, setTheme] = useState(() => (
    localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark"
  ));
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const isAboutPage = path === "/about";
  const isAuthPage = path === "/login" || path === "/signup";

  useEffect(() => {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  useEffect(() => {
    // Demo loading duration: 1.5 seconds
    const timer = setTimeout(() => {
      setLoading(false);
    }, 1500);

    return () => clearTimeout(timer);
  }, []);

  const onToggleTheme = () => {
    setTheme((currentTheme) => currentTheme === "dark" ? "light" : "dark");
  };

  if (loading) return <Loading />;

  if (isAuthPage) {
    return <AuthPage theme={theme} onToggleTheme={onToggleTheme} />;
  }

  if (path === "/dashboard") {
    return <DashboardPage theme={theme} onToggleTheme={onToggleTheme} />;
  }

  return isAboutPage
    ? <AboutPage theme={theme} onToggleTheme={onToggleTheme} />
    : <Landingpage theme={theme} onToggleTheme={onToggleTheme} />;
}

export default App;
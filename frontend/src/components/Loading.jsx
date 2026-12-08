// Displays the branded loading screen shown while the app initializes.
import React from "react";
import "./Loading.css";

function Loader() {
  return (
    <div className="loader-screen">
      <div className="loader-content">
        <div className="loader-spinner"></div>

        <h2 className="loader-title">
          SkillSwap <span>Campus</span>
        </h2>

        <p className="loader-subtitle">
          Connecting skills. Building community.
        </p>

        <div className="loader-progress">
          <div className="loader-progress-bar"></div>
        </div>

        <p className="loader-status">Preparing your experience...</p>
      </div>
    </div>
  );
}

export default Loader;

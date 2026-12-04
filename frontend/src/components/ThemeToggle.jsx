import { Button } from "react-bootstrap";
import { FaMoon, FaSun } from "react-icons/fa";

function ThemeToggle({ theme, onToggle, compact = false }) {
  const targetLabel = theme === "dark" ? "Light Mode" : "Dark Mode";

  return (
    <Button
      className="theme-toggle-btn d-inline-flex align-items-center justify-content-center gap-2"
      onClick={onToggle}
      type="button"
      aria-label={`Switch to ${targetLabel}`}
      title={`Switch to ${targetLabel}`}
    >
      {theme === "dark" ? <FaSun aria-hidden="true" /> : <FaMoon aria-hidden="true" />}
      <span className={compact ? "visually-hidden" : ""}>{targetLabel}</span>
    </Button>
  );
}

export default ThemeToggle;

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { initSearchEngine } from "./search/searchEngine";
import "bootstrap/dist/css/bootstrap.min.css";
import "./styles/index.css";

// Load the Rust/WASM search engine in the background (non-blocking).
// Falls back to JS automatically if the WASM package isn't built yet.
initSearchEngine();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);

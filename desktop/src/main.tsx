import ReactDOM from "react-dom/client";
import App from "./App";
import { Island } from "./components/Island";
import "./styles.css";
import { initializePreferences, isIsland } from "./lib/preferences";

initializePreferences();
document.documentElement.classList.toggle("island-document", isIsland);
ReactDOM.createRoot(document.getElementById("root")!).render(
  isIsland ? <Island /> : <App />,
);

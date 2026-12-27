import ReactDOM from "react-dom/client";
import "./styles.css";
import { initializePreferences, isIsland } from "./lib/preferences";
import { returnToPlace } from "./lib/rest";
import { Recover } from "./components/Recover";

initializePreferences();
if (!isIsland) returnToPlace();
document.documentElement.classList.toggle("island-document", isIsland);
const root = ReactDOM.createRoot(document.getElementById("root")!);
// Each window loads only its own half, which keeps the one in the tray small.
if (isIsland)
  void import("./components/Island").then(({ Island }) =>
    root.render(
      <Recover quiet>
        <Island />
      </Recover>,
    ),
  );
else
  void import("./App").then(({ default: App }) =>
    root.render(
      <Recover>
        <App />
      </Recover>,
    ),
  );

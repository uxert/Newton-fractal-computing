import "./style.css";
import { createConfigPanel } from "./configPanel";
import { createMap } from "./map";
import { waitForBackend } from "./api";

const app = document.querySelector<HTMLDivElement>("#app")!;

app.innerHTML = `
  <div id="backend-loading" role="status">
    <div class="spinner"></div>
    <p>Please wait while we spin the backend up</p>
  </div>
`;

await waitForBackend();

app.innerHTML = `
  <div id="map"></div>
  <div id="config-panel"></div>
`;

createConfigPanel("config-panel");
createMap("map");

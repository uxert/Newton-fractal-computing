import L from "leaflet";
import { formatPolynomial, parseCoefficients } from "./polynomial";
import { setParameters } from "./map";
import type {config} from "./model.ts";
import {DEFAULTS, LIMITS} from "./constants.ts";

function isIntegerInRange(value: number, max: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= max;
}

export function createConfigPanel(elementId: string) {
  const panel = document.querySelector<HTMLDivElement>(`#${elementId}`);

  if (!panel) {
    throw new Error(`Config panel #${elementId} not found`);
  }

panel.innerHTML = `
  <button id="config-fab" class="config-fab" hidden>⚙ Config</button>

  <div id="config-content" class="config-content">
    <div class="config-header">
      <h3>Parameters config</h3>
      <button id="minimize-config" type="button">×</button>
    </div>

    <label>
      Coefficients
      <input
        id="coefficients"
        type="text"
        value="${DEFAULTS.DEFAULT_COEFFICIENTS_PLACEHOLDER}"
        placeholder="e.g. ${DEFAULTS.DEFAULT_COEFFICIENTS_PLACEHOLDER}"
      />
    </label>

    <div id="polynomial-preview"></div>

    <label title="Max ${LIMITS.MAX_N}, which already produces a very sharp image">
      Pixels per unit (resolution)
      <input
        id="n"
        type="number"
        value="${DEFAULTS.DEFAULT_N}"
        placeholder="${DEFAULTS.DEFAULT_N}"
        min="1"
        max="${LIMITS.MAX_N}"
      />
    </label>

    <label title="Max ${LIMITS.MAX_ITERS}">
      Iterations
      <input
        id="iterations"
        type="number"
        value="${DEFAULTS.DEFAULT_ITERS}"
        min="1"
        max="${LIMITS.MAX_ITERS}"
      />
    </label>

    <button id="save-btn">Save</button>

    <div id="status"></div>
  </div>
  `;

      // hide and show the panel
  const fab = panel.querySelector<HTMLButtonElement>("#config-fab");
  const content = panel.querySelector<HTMLDivElement>("#config-content");
  const minimizeBtn = panel.querySelector<HTMLButtonElement>("#minimize-config");

  if (!fab || !content || !minimizeBtn || !panel) {
    throw new Error("Config panel controls not found");
  }

  function setConfigMinimized(minimized: boolean) {
  if (!fab || !content || !minimizeBtn || !panel) {
    throw new Error("Config panel controls not found");
  }
    fab.hidden = !minimized;
    content.hidden = minimized;
    panel.classList.toggle("config-panel-minimized", minimized);
  }

  minimizeBtn.addEventListener("click", () => {
    setConfigMinimized(true);
    L.DomUtil.setPosition(panel, L.point(0, 0)); // undo dragging, back to the corner
  });

  fab.addEventListener("click", () => {
    setConfigMinimized(false);
  });

  // drag the panel by its header
  new L.Draggable(panel, panel.querySelector<HTMLElement>(".config-header")!).enable();

  // Inputs

  const coefficientsInput =
    panel.querySelector<HTMLInputElement>("#coefficients")!;

  const nInput =
      panel.querySelector<HTMLInputElement>("#n")!;

  const iterationsInput =
      panel.querySelector<HTMLInputElement>("#iterations")!;

  const polynomialPreview =
    panel.querySelector<HTMLDivElement>("#polynomial-preview")!;

  const saveButton =
    panel.querySelector<HTMLButtonElement>("#save-btn")!;

  const status =
    panel.querySelector<HTMLDivElement>("#status")!;

  function updatePreview() {
    const coefficients = parseCoefficients(coefficientsInput.value);

    if (!coefficients) {
      polynomialPreview.textContent = "Invalid polynomial";
      return;
    }

    polynomialPreview.innerHTML = formatPolynomial(coefficients);
  }

  async function onFormSubmit() {
    const coefficients = parseCoefficients(coefficientsInput.value);
    console.log("Button sth sth")

    if (!coefficients || coefficients.length < 1 || coefficients.length > LIMITS.MAX_COEFFICIENTS) {
      status.textContent = "Invalid coefficients";
      return;
    }
    if (!isIntegerInRange(nInput.valueAsNumber, LIMITS.MAX_N)) {
      status.textContent = `Resolution must be an integer from 1 to ${LIMITS.MAX_N}`;
      return;
    }
    if (!isIntegerInRange(iterationsInput.valueAsNumber, LIMITS.MAX_ITERS)) {
      status.textContent = `Iterations must be an integer from 1 to ${LIMITS.MAX_ITERS}`;
      return;
    }
    status.textContent = "";
    const configObj: config = {
        coeffs: coefficients,
        n: nInput.valueAsNumber,
        iterations: iterationsInput.valueAsNumber,
    }
    setParameters(configObj);
  }

  saveButton.addEventListener("click", onFormSubmit);

  coefficientsInput.addEventListener("input", updatePreview);

  const allInputs = content.querySelectorAll<HTMLInputElement>("input");
  allInputs.forEach((input) => {
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        saveButton.click();
      }
    });
  });

  updatePreview();
}
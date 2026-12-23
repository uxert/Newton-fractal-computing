import { API_BASE_URL } from "./constants";

export type PolynomialConfig = {
  coefficients: number[];
};

export async function saveConfig(config: PolynomialConfig) {
  const response = await fetch("http://localhost:8000/config", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(config),
  });

  if (!response.ok) {
    throw new Error("Backend error");
  }
}

async function isBackendHealthy(): Promise<boolean> {
  try {
    const response = await fetch(`${API_BASE_URL}/api/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function waitForBackend(): Promise<void> {
  while (!(await isBackendHealthy())) {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

/**
 * Settings for the demo, read once from the environment. The defaults run on
 * a laptop; change the secrets before exposing the backend to a network.
 */
export const config = {
  port: Number(process.env.PORT ?? 3000),
  /** The password every charger sends (security profile 1, Basic Auth). */
  chargerPassword: process.env.CHARGER_PASSWORD ?? "demo-password",
  /** Bearer token for /health and /metrics. */
  metricsToken: process.env.METRICS_TOKEN ?? "demo-metrics-token",
  /** Token for the board at /board. */
  boardToken: process.env.BOARD_TOKEN ?? "demo-board-token",
  /** STATIONS=1 starts the simulated chargers next to the CSMS. */
  startStations: process.env.STATIONS === "1",
};

/** The URL chargers connect to: ws://host:port/ocpp/<identity>. */
export const ocppEndpoint = `ws://localhost:${config.port}/ocpp`;

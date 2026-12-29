import "@fontsource-variable/sofia-sans/wght.css";
import "@fontsource-variable/sofia-sans-semi-condensed/wght.css";
import "./styles/tokens.css";
import "./styles/ui.css";
import "./styles/shell.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App";
import { bridge, connect } from "./core/bridge";
import { startReadings } from "./core/readings";
import { openStores } from "./core/store";
import { timer } from "./core/timer";
import { problem } from "./core/ui";

await connect();
await openStores(problem);
startReadings();
timer.arm();

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);

// Show the window only once there is something in it.
requestAnimationFrame(() => requestAnimationFrame(() => bridge.ready()));

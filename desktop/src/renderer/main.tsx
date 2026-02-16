import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@livekit/components-styles";
import "@web/styles/global.css";
import App from "@web/App";
import ScreenSharePicker from "./ScreenSharePicker";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <ScreenSharePicker />
  </StrictMode>
);

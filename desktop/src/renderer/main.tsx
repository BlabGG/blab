import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import "@livekit/components-styles";
import "@web/styles/global.css";
import { routes } from "@web/routes-lib";
import ScreenSharePicker from "./ScreenSharePicker";
import DesktopTitleBar from "./DesktopTitleBar";

const router = createMemoryRouter(routes);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <DesktopTitleBar>
      <RouterProvider router={router} />
      <ScreenSharePicker />
    </DesktopTitleBar>
  </StrictMode>,
);

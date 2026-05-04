import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import "@livekit/components-styles";
import "@web/styles/global.css";
import { routes } from "@web/routes-lib";
import MacWindowControls from "./MacWindowControls";
import ScreenSharePicker from "./ScreenSharePicker";

const router = createMemoryRouter(routes);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MacWindowControls />
    <RouterProvider router={router} />
    <ScreenSharePicker />
  </StrictMode>,
);

/**
 * Library-mode route configuration for React Router.
 * Used by the desktop (Electron) app with createMemoryRouter.
 *
 * Maps framework-mode clientLoader → library-mode loader,
 * and wraps components that expect { loaderData } props to use useLoaderData().
 */
import type { RouteObject } from "react-router";
import { useLoaderData } from "react-router";
import { createElement } from "react";

// Route loaders (clientLoader in framework mode → loader in library mode)
import { clientLoader as indexLoader } from "./routes/_index";
import { clientLoader as serverLayoutLoader } from "./routes/servers.$serverId";
import { clientLoader as serverIndexLoader } from "./routes/servers.$serverId._index";
import { clientLoader as channelLoader } from "./routes/servers.$serverId.channels.$roomId";
import { clientLoader as dmLoader } from "./routes/servers.$serverId.dms.$conversationId";
import { clientLoader as serverSettingsLoader } from "./routes/servers.$serverId.settings";
import { clientLoader as channelSettingsLoader } from "./routes/servers.$serverId.channels.$roomId.settings";

// Route components
import IndexRoute from "./routes/_index";
import AddServerRoute from "./routes/add-server";
import ServerLayout from "./routes/servers.$serverId";
import ServerIndex from "./routes/servers.$serverId._index";
import ChannelRoute from "./routes/servers.$serverId.channels.$roomId";
import DMRoute from "./routes/servers.$serverId.dms.$conversationId";
import ServerSettingsRoute from "./routes/servers.$serverId.settings";
import RolesSettingsRoute from "./routes/servers.$serverId.settings.roles";
import ChannelSettingsRoute from "./routes/servers.$serverId.channels.$roomId.settings";

/**
 * Wraps a framework-mode route component (expects { loaderData } prop)
 * for library mode (uses useLoaderData() hook instead).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function withLoaderData(Component: React.ComponentType<any>) {
  return function LibraryModeWrapper() {
    const loaderData = useLoaderData();
    return createElement(Component, { loaderData });
  };
}

export const routes: RouteObject[] = [
  {
    index: true,
    loader: indexLoader as any,
    Component: IndexRoute,
  },
  {
    path: "add-server",
    Component: AddServerRoute,
  },
  {
    path: "servers/:serverId",
    loader: serverLayoutLoader as any,
    Component: withLoaderData(ServerLayout),
    children: [
      {
        index: true,
        loader: serverIndexLoader as any,
        Component: withLoaderData(ServerIndex),
      },
      {
        path: "channels/:roomId",
        loader: channelLoader as any,
        Component: withLoaderData(ChannelRoute),
      },
      {
        path: "channels/:roomId/settings",
        loader: channelSettingsLoader as any,
        Component: withLoaderData(ChannelSettingsRoute),
      },
      {
        path: "dms/:conversationId",
        loader: dmLoader as any,
        Component: withLoaderData(DMRoute),
      },
      {
        path: "settings",
        loader: serverSettingsLoader as any,
        Component: withLoaderData(ServerSettingsRoute),
      },
      {
        path: "settings/roles",
        Component: RolesSettingsRoute,
      },
    ],
  },
];

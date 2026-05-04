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
import { clientLoader as serverSettingsLoader } from "./routes/servers.$serverId.settings";

// Route components
import IndexRoute from "./routes/_index";
import AddServerRoute from "./routes/add-server";
import ServerLayout from "./routes/servers.$serverId";
import ServerIndex from "./routes/servers.$serverId._index";
import ChannelRoute from "./routes/servers.$serverId.channels.$roomId";
import DMRoute from "./routes/servers.$serverId.dms.$conversationId";
import ServerSettingsRoute from "./routes/servers.$serverId.settings";
import EmojisSettingsRoute from "./routes/servers.$serverId.settings.emojis";
import RolesSettingsRoute from "./routes/servers.$serverId.settings.roles";
import UserSettingsRoute from "./routes/servers.$serverId.user-settings";
import ChannelSettingsRoute from "./routes/servers.$serverId.channels.$roomId.settings";
import CategorySettingsRoute from "./routes/servers.$serverId.categories.$categoryId.settings";

/**
 * Wraps a framework-mode route component (expects { loaderData } prop)
 * for library mode (uses useLoaderData() hook instead).
 */
 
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
        Component: ServerIndex,
      },
      {
        path: "channels/:roomId",
        Component: ChannelRoute,
      },
      {
        path: "channels/:roomId/settings",
        Component: ChannelSettingsRoute,
      },
      {
        path: "categories/:categoryId/settings",
        Component: CategorySettingsRoute,
      },
      {
        path: "dms/:conversationId",
        Component: DMRoute,
      },
      {
        path: "settings",
        loader: serverSettingsLoader as any,
        Component: withLoaderData(ServerSettingsRoute),
      },
      {
        path: "settings/emojis",
        Component: EmojisSettingsRoute,
      },
      {
        path: "settings/roles",
        Component: RolesSettingsRoute,
      },
      {
        path: "user-settings",
        Component: UserSettingsRoute,
      },
    ],
  },
];

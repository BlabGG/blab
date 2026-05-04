import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/_index.tsx"),
  route("add-server", "routes/add-server.tsx"),
  route("servers/:serverId", "routes/servers.$serverId.tsx", [
    index("routes/servers.$serverId._index.tsx"),
    route("channels/:roomId", "routes/servers.$serverId.channels.$roomId.tsx"),
    route("channels/:roomId/settings", "routes/servers.$serverId.channels.$roomId.settings.tsx"),
    route("categories/:categoryId/settings", "routes/servers.$serverId.categories.$categoryId.settings.tsx"),
    route("dms/:conversationId", "routes/servers.$serverId.dms.$conversationId.tsx"),
    route("settings", "routes/servers.$serverId.settings.tsx"),
    route("settings/emojis", "routes/servers.$serverId.settings.emojis.tsx"),
    route("settings/roles", "routes/servers.$serverId.settings.roles.tsx"),
    route("user-settings", "routes/servers.$serverId.user-settings.tsx"),
  ]),
] satisfies RouteConfig;

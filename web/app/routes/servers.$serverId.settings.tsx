import { useNavigate, useOutletContext, useParams } from "react-router";
import type { Route } from "./+types/servers.$serverId.settings";
import ServerSettingsPanel from "../components/settings/ServerSettingsPanel";
import { useMultiServerStore } from "../stores/multiServerStore";
import { useServerStore } from "../stores/serverStore";
import type { ScopedApi } from "../services/api/client";
import type { ServerSettings } from "../types";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  return { serverId: params.serverId };
}

export default function ServerSettingsRoute(_props: Route.ComponentProps) {
  const navigate = useNavigate();
  const params = useParams();
  const { api, serverUrl } = useOutletContext<{ api: ScopedApi; serverUrl: string }>();

  const handleClose = () => {
    navigate(`/servers/${params.serverId}`);
  };

  const handleUpdated = (settings: ServerSettings) => {
    useServerStore.getState().setServerSettings(settings);
    if (params.serverId) {
      useMultiServerStore.getState().updateServer(serverUrl, {
        name: settings.serverName,
        serverIconUrl: settings.serverIconUrl,
      });
    }
  };

  return (
    <ServerSettingsPanel
      api={api}
      onClose={handleClose}
      onUpdated={handleUpdated}
    />
  );
}

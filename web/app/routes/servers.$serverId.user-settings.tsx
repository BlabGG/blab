import { useNavigate, useOutletContext, useParams } from "react-router";
import type { Route } from "./+types/servers.$serverId.user-settings";
import UserSettingsPanel from "../components/settings/UserSettingsPanel";
import { useServerStore } from "../stores/serverStore";
import type { ScopedApi } from "../services/api/client";
import type { User } from "../types";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  return { serverId: params.serverId };
}

export default function UserSettingsRoute(_props: Route.ComponentProps) {
  const navigate = useNavigate();
  const params = useParams();
  const { api } = useOutletContext<{ api: ScopedApi }>();

  const handleClose = () => {
    navigate(`/servers/${params.serverId}`);
  };

  const handleUpdated = (user: User) => {
    useServerStore.getState().setUser(user);
  };

  return (
    <UserSettingsPanel
      api={api}
      onClose={handleClose}
      onUpdated={handleUpdated}
    />
  );
}
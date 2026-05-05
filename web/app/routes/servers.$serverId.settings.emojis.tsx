import { useEffect } from "react";
import { useNavigate, useOutletContext, useParams } from "react-router";
import type { ScopedApi } from "../services/api/client";
import { useServerStore } from "../stores/serverStore";
import EmojisSettingsPanel from "../components/settings/EmojisSettingsPanel";

export default function EmojisSettingsRoute() {
  const navigate = useNavigate();
  const params = useParams();
  const { api } = useOutletContext<{ api: ScopedApi }>();
  const canManageEmojis = useServerStore((s) => s.permissions.manageEmojis);
  const permissionsHydrated = useServerStore((s) => s.permissionsHydrated);

  useEffect(() => {
    if (permissionsHydrated && !canManageEmojis) {
      navigate(`/servers/${params.serverId}`, { replace: true });
    }
  }, [canManageEmojis, navigate, params.serverId, permissionsHydrated]);

  const handleClose = () => {
    navigate(`/servers/${params.serverId}`);
  };

  if (!permissionsHydrated || !canManageEmojis) return null;
  return <EmojisSettingsPanel api={api} onClose={handleClose} />;
}

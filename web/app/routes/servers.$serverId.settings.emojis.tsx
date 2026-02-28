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

  useEffect(() => {
    if (!canManageEmojis) {
      navigate(`/servers/${params.serverId}`, { replace: true });
    }
  }, [canManageEmojis, navigate, params.serverId]);

  const handleClose = () => {
    navigate(`/servers/${params.serverId}`);
  };

  if (!canManageEmojis) return null;
  return <EmojisSettingsPanel api={api} onClose={handleClose} />;
}

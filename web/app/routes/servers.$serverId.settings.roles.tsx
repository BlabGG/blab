import { useNavigate, useOutletContext, useParams } from "react-router";
import RolesSettingsPanel from "../components/settings/RolesSettingsPanel";
import type { ScopedApi } from "../services/api/client";

export default function RolesSettingsRoute() {
  const navigate = useNavigate();
  const params = useParams();
  const { api } = useOutletContext<{ api: ScopedApi }>();

  const handleClose = () => {
    navigate(`/servers/${params.serverId}`);
  };

  return <RolesSettingsPanel api={api} onClose={handleClose} />;
}

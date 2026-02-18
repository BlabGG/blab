import { useNavigate, useParams } from "react-router";
import RolesSettingsPanel from "../components/settings/RolesSettingsPanel";
import { getActiveApi } from "./servers.$serverId";

export default function RolesSettingsRoute() {
  const navigate = useNavigate();
  const params = useParams();
  const api = getActiveApi()!;

  const handleClose = () => {
    navigate(`/servers/${params.serverId}`);
  };

  return <RolesSettingsPanel api={api} onClose={handleClose} />;
}

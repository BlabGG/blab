import { useNavigate } from "react-router";
import { useMultiServerStore } from "../stores/multiServerStore";
import AddServerModal from "../components/auth/AddServerModal";

export default function AddServerRoute() {
  const navigate = useNavigate();
  const servers = useMultiServerStore((s) => s.servers);

  const handleClose = () => {
    if (servers.length > 0) {
      navigate("/");
    }
  };

  return <AddServerModal onClose={handleClose} isInitial={servers.length === 0} />;
}

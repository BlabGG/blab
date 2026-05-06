import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router";
import type { LinksFunction, MetaFunction } from "react-router";
import { useMultiServerStore } from "../stores/multiServerStore";
import AddServerModal from "../components/auth/AddServerModal";
import { decodeServerUrl } from "../utils/serverUrl";

export const meta: MetaFunction = () => [
  { title: "Add a Server - Blab" },
  {
    name: "description",
    content: "Connect to an existing Blab server or create a hosted private chat space for your team.",
  },
];

export const links: LinksFunction = () => [
  { rel: "canonical", href: "https://app.blab.gg/add-server" },
];

function parseKnownServerUrl(search: string): string | undefined {
  const server = new URLSearchParams(search).get("server");
  if (!server) return undefined;
  try {
    return decodeServerUrl(server);
  } catch {
    return undefined;
  }
}

function parseReturnPath(search: string): string | undefined {
  const redirect = new URLSearchParams(search).get("redirect");
  if (!redirect) return undefined;
  if (!redirect.startsWith("/")) return undefined;
  if (redirect.startsWith("//")) return undefined;
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(redirect)) return undefined;
  return redirect;
}

export default function AddServerRoute() {
  const navigate = useNavigate();
  const location = useLocation();
  const servers = useMultiServerStore((s) => s.servers);
  const knownServerUrl = useMemo(() => parseKnownServerUrl(location.search), [location.search]);
  const returnPath = useMemo(() => parseReturnPath(location.search), [location.search]);

  const handleClose = () => {
    if (servers.length > 0) {
      navigate("/");
    }
  };

  return (
    <AddServerModal
      onClose={handleClose}
      isInitial={servers.length === 0}
      initialServerUrl={knownServerUrl}
      returnPath={returnPath}
    />
  );
}

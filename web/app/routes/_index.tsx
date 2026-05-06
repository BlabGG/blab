import { redirect } from "react-router";
import type { LinksFunction, MetaFunction } from "react-router";
import { useMultiServerStore } from "../stores/multiServerStore";
import { encodeServerUrl } from "../utils/serverUrl";

export const meta: MetaFunction = () => [
  { title: "Blab" },
  {
    name: "description",
    content: "Open Blab to continue to your private voice and text chat workspace.",
  },
];

export const links: LinksFunction = () => [
  { rel: "canonical", href: "https://app.blab.gg/" },
];

export async function clientLoader() {
  const { servers, activeServerUrl } = useMultiServerStore.getState();

  if (servers.length === 0) {
    return redirect("/add-server");
  }

  const targetUrl = activeServerUrl ?? servers[0].url;
  const serverId = encodeServerUrl(targetUrl);
  return redirect(`/servers/${serverId}`);
}

export default function Index() {
  return null;
}

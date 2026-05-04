import { useLocation, useNavigate, useOutletContext, useParams } from "react-router";
import CategorySettings from "../components/settings/CategorySettings";
import type { ScopedApi } from "../services/api/client";
import { useServerStore } from "../stores/serverStore";

function getReturnPath(from: unknown, serverId: string | undefined): string {
  const fallback = `/servers/${serverId ?? ""}`;
  if (typeof from !== "string") return fallback;
  if (!from.startsWith("/")) return fallback;
  if (from.startsWith("//")) return fallback;
  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(from)) return fallback;
  if (serverId && (from === `/servers/${serverId}` || from.startsWith(`/servers/${serverId}/`))) {
    return from;
  }
  return fallback;
}

export default function CategorySettingsRoute() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const { api } = useOutletContext<{ api: ScopedApi }>();
  const category = useServerStore((s) => s.categories.find((c) => c.id === params.categoryId));

  const handleClose = () => {
    navigate(getReturnPath((location.state as { from?: unknown } | null)?.from, params.serverId));
  };

  if (!category) return null;

  return (
    <CategorySettings
      api={api}
      category={category}
      onUpdated={(updated) => {
        useServerStore.getState().updateCategory(updated);
        handleClose();
      }}
      onDeleted={() => {
        useServerStore.getState().removeCategory(category.id);
        handleClose();
      }}
      onClose={handleClose}
    />
  );
}

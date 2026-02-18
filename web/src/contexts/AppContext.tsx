import { createContext, useContext } from "react";
import type { Room, User, Conversation, Role, Category } from "../types";
import type { Permissions } from "../hooks/usePermissions";

export interface AppContextValue {
  user: User;
  currentRoomId: string | null;
  onSelectRoom: (room: Room) => void;
  onOpenSettings: (room: Room) => void;
  onLeaveVoice: () => void;
  hasUnread: (roomId: string) => boolean;
  getMentionCount: (roomId: string) => number;
  onSendMessage: (user: User) => void;
  conversations: Conversation[];
  serverName: string;
  onOpenServerSettings: () => void;
  onLogout: () => void;
  onUserUpdate: (user: User) => void;
  onAddServer: () => void;
  roles: Role[];
  permissions: Permissions;
  onOpenRolesSettings: () => void;
  categories: Category[];
  onOpenCategorySettings: (category: Category) => void;
  onOpenCreateCategory: () => void;
  onOpenCreateChannel: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}

export const AppProvider = AppContext.Provider;

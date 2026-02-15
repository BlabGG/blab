import { createContext, useContext } from "react";

interface ActiveServerContextValue {
  serverUrl: string;
  token: string;
}

export const ActiveServerContext = createContext<ActiveServerContextValue | null>(null);

export function useActiveServer(): ActiveServerContextValue | null {
  return useContext(ActiveServerContext);
}

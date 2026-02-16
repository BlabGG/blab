import { useState, useEffect, useMemo } from "react";
import type { User } from "../types";
import { listUsers } from "../api/client";
import { logError } from "../utils/logger";

export function useUsers() {
  const [users, setUsers] = useState<User[]>([]);

  useEffect(() => {
    listUsers().then(setUsers).catch((e) => logError("Users.listUsers", e));
  }, []);

  const usersByName = useMemo(
    () => new Map(users.map((u) => [u.username, u])),
    [users],
  );

  return { users, usersByName };
}

import { useState, useEffect, useMemo } from "react";
import type { User } from "../types";
import { listUsers } from "../api/client";

export function useUsers() {
  const [users, setUsers] = useState<User[]>([]);

  useEffect(() => {
    listUsers().then(setUsers).catch(() => {});
  }, []);

  const usersByName = useMemo(
    () => new Map(users.map((u) => [u.username, u])),
    [users],
  );

  return { users, usersByName };
}

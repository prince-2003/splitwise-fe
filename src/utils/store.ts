
import type { Group } from "@/components/cards";
import {create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

interface User {
  name: string;
  id: string;
  email: string;
  
}




interface UserStore {
  user: User | null;
  setUser: (user: User) => void;
  clearUser: () => void;
}

interface GroupStore{
  groups: Group[];
  setGroups: (group : Group[]) => void;
  clearGroups: ()=>void;
}

export const UseUserStore = create<UserStore>()(
  persist(
    (set) => ({
      user: null,
      setUser: (user) => set({ user }),
      clearUser: () => set({ user: null }),
    }),
    {
      name: "user-storage", 
      storage: createJSONStorage(() => localStorage),
    }
  )
)


export const UseGroupStore = create<GroupStore>()(
  persist(
    (set) => ({
      groups: [],
      setGroups: (groups: Group[]) => set({ groups }),
      clearGroups: () => set({ groups: [] }),
    }),
    {
      name: "group-storage",
      storage: createJSONStorage(() => localStorage),
    }
  )
)

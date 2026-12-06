import { Role } from "@prisma/client";
import { NavbarClient } from "./NavbarClient";

export interface NavbarUser {
  fullName: string;
  username: string;
  role: Role;
  isDefaultPassword?: boolean;
}

export function Navbar({ user }: { user: NavbarUser | null }) {
  return <NavbarClient user={user} />;
}

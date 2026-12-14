import {
  LayoutDashboard,
  Users,
  Package,
  Warehouse,
  ShoppingCart,
  Zap,
  BarChart3,
  Wrench,
  MapPin,
  ScrollText,
} from "lucide-react";
import type { ReactNode } from "react";
import type { UserRole } from "../../types";

interface NavItem {
  label: string;
  path: string;
  icon: ReactNode;
}

const navItems: NavItem[] = [
  {
    label: "Dashboard",
    path: "/dashboard",
    icon: <LayoutDashboard size={20} />,
  },
  { label: "Members", path: "/members", icon: <Users size={20} /> },
  { label: "Inventory", path: "/inventory", icon: <Warehouse size={20} /> },
  { label: "Products", path: "/products", icon: <Package size={20} /> },
  {
    label: "Transactions",
    path: "/transactions",
    icon: <ShoppingCart size={20} />,
  },
  { label: "AI Records", path: "/ai-records", icon: <Zap size={20} /> },
  { label: "Analytics", path: "/analytics", icon: <BarChart3 size={20} /> },
  { label: "Technicians", path: "/technicians", icon: <Wrench size={20} /> },
  { label: "Locations", path: "/locations", icon: <MapPin size={20} /> },
  { label: "Logs", path: "/logs", icon: <ScrollText size={20} /> },
];

export const getNavigation = (role?: UserRole): NavItem[] => {
  switch (role) {
    case "ADMIN":
      return navItems;
    case "WORKER":
      return navItems.filter(({ path }) => path === "/members" || path === "/inventory");
    case "TECHNICIAN":
      return navItems.filter(({ path }) => path === "/locations" || path === "/ai-records");
    default:
      return [];
  }
};
